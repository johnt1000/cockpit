import type { AgentInfo, EngineInterface } from 'claude-code'

import type { FlowPlan, Job, Reading, Rhythm, Work } from '../../types'
import { agentsOf, clean, crewRise, ended, GRACE_MS, rejoined, rested, started } from '../work'
import type { Outcome } from '../work'
import { attend } from './clock'
import { announce } from './others'
import { newOf, noteStopped } from './turns'
import { changeIsOff, changeReading, changeRhythm, changeWork, pulse, readIsOff, readReading, readRhythm, readWork, save } from './state'
import { armRise } from './waits'

// Agents, shells and monitors. What the band counts is state. What an agent is doing stays in memory: it changes at every step,
// and only the open rows read it.

export const spawned = new Map<string, Pick<Job, 'label' | 'model' | 'runId' | 'parentId' | 'isPrivate'>>()
// when the turn each agent has open started
export const begun = new Map<string, number>()
export { pulse }
// their names are kept, up to this many
export const SPAWNED_MAX = 200

// An agent counts once it is known and has a turn open. The two are told in either order.
export async function agentStarted($: EngineInterface, id: string): Promise<void> {
  const known = spawned.get(id)
  const startedAt = begun.get(id)
  if (!known || startedAt === undefined) return
  const windows = (await readReading($))?.windows ?? []
  await changeWork($, one => (begun.has(id) ? started(one, { id, kind: 'agent', ...known, startedAt }, startedAt, windows) : one))
  announce($)
  attend($)
}

// What an agent runs on is what its requests ask for: Claude Code goes on with another model when one is flagged, or finds no room.
export async function agentRunsOn($: EngineInterface, id: string, model: string): Promise<void> {
  const known = spawned.get(id)
  if (!known || known.model === model) return
  spawned.set(id, { ...known, model })
  await changeWork($, one => ({ ...one, jobs: one.jobs.map(job => (job.id === id ? { ...job, model } : job)) }))
}

export async function taskStarted($: EngineInterface, id: string, kind: 'shell' | 'monitor' | 'workflow', label: string, parentId?: string, runId?: string, plan?: FlowPlan | null): Promise<void> {
  const now = await $.clock.now()
  await changeWork($, one => started(one, { id, kind, label: clean(label), startedAt: now, parentId, ...(runId === undefined ? {} : { runId }), ...(plan ? { plan } : {}) }, now, []))
  announce($)
}

// The notice that an agent is over can come before its last turn ends: whichever is first takes its tokens along.
export async function jobEnded($: EngineInterface, id: string, outcome: Outcome): Promise<void> {
  // after a reload it has no pulse until its next request
  const tokensOf = (one: string): number => pulse.get(one)?.tokens || newOf(one)
  const tokens = tokensOf(id)
  const now = await $.clock.now()
  // the agent that waited for it has just been given something to go on with
  const before = (await readWork($)).jobs
  const parent = before.find(job => job.id === id)?.parentId
  const waiting = parent === undefined ? undefined : pulse.get(parent)
  if (parent !== undefined && waiting) pulse.set(parent, { ...waiting, heardAt: now })
  await changeWork($, one => ended(one, id, outcome, now, tokens, tokensOf))
  // those it took along are over as well
  const left = new Set((await readWork($)).jobs.map(job => job.id))
  for (const job of before) {
    if (job.id !== id && !left.has(job.id)) forget(job.id)
    // what was stopped, or went with what was, did not finish: one that had already is not taken back
    if (outcome === 'stopped' && !left.has(job.id)) await noteStopped($, job.id)
  }
  announce($)
}

// The agents Claude Code says are at work, or null where it does not say. An agent with a name goes on once the turn that started it is over, with
// the session at rest, and the list of background tasks has it under another id: this is the one word on all of them. One that has finished is
// still listed as waiting for as long as a command it left behind runs.
async function agentsAlive($: EngineInterface): Promise<AgentInfo[] | null> {
  try {
    return (await $.agent.list()).filter(one => one.taskStatus !== 'completed' && (one.status === 'running' || one.status === 'waiting' || one.status === 'pending'))
  } catch {
    return null
  }
}
export async function aliveIds($: EngineInterface): Promise<Set<string> | null> {
  const alive = await agentsAlive($)
  return alive && new Set(alive.map(one => one.id))
}

function forget(id: string): void {
  begun.delete(id)
  pulse.delete(id)
}

// Puts what is counted in line with that list: those that are over leave, and those nobody here saw start come in. Says whether any is at work,
// or null where nothing is known. The agents of a workflow are never on that list: they stay until they end, or their workflow does.
export async function syncAgents($: EngineInterface): Promise<boolean | null> {
  const alive = await agentsAlive($)
  if (!alive) return null
  const ids = new Set(alive.map(one => one.id))
  const now = await $.clock.now()
  const gone = agentsOf(await readWork($)).filter(job => job.runId === undefined && !ids.has(job.id) && now - (job.startedAt ?? 0) >= GRACE_MS)
  for (const { id } of gone) forget(id)
  if (gone.length) {
    await changeWork($, one => ({ ...one, jobs: one.jobs.filter(job => !gone.some(old => old.id === job.id)) }))
    announce($)
  }
  const counted = new Set(agentsOf(await readWork($)).map(job => job.id))
  for (const one of alive) {
    // never its `label`, which is what it is doing in the words of a model: the name goes to the other sessions too
    if (!spawned.has(one.id)) spawned.set(one.id, { label: clean(one.name ?? one.description ?? '') || one.type, model: one.model, parentId: one.parentId })
    if (!begun.has(one.id)) begun.set(one.id, one.startTime)
    if (!counted.has(one.id)) await agentStarted($, one.id)
  }
  // after a reload nobody here remembers them, and what they do next is still to be followed
  const ofRuns = agentsOf(await readWork($)).filter(job => job.runId !== undefined)
  for (const { id, label, model, runId, parentId, isPrivate, startedAt } of ofRuns) {
    if (!spawned.has(id)) spawned.set(id, { label, model, runId, parentId, ...(isPrivate ? { isPrivate } : {}) })
    if (!begun.has(id)) begun.set(id, startedAt ?? now)
  }
  return alive.length + ofRuns.length > 0
}

// The session rests: no agent is left, but for those that go on by themselves. What the quota went up by stays one more minute, as any rise does.
export async function restWork($: EngineInterface): Promise<void> {
  if (await syncAgents($)) return
  const past = await readWork($)
  begun.clear()
  pulse.clear()
  await changeWork($, rested)
  if (!past.from) return
  const now = await $.clock.now()
  await save($, previous => ({
    ...previous,
    windows: previous.windows.map(w => {
      const rise = crewRise(past, w)
      return rise > 0 ? { ...w, rise, roseAt: now } : w
    }),
  }))
  armRise($)
}

// The values of $.state belong to a session id, and a /clear or a /resume changes it: what outlives them crosses over in memory.
let carried: { reading: Reading | null; rhythm: Rhythm | null; work: Work; isOff: boolean } | null = null

export async function carryOver($: EngineInterface): Promise<void> {
  carried = { reading: await readReading($), rhythm: await readRhythm($), work: await readWork($), isOff: await readIsOff($) }
}

export async function restoreCarried($: EngineInterface): Promise<void> {
  if (!carried) return
  const before = carried
  carried = null
  await changeReading($, one => one ?? before.reading)
  await changeRhythm($, one => one ?? before.rhythm)
  await changeIsOff($, one => one || before.isOff)
  await changeWork($, one => rejoined(one, before.work, job => job.kind !== 'agent' || begun.has(job.id)))
  if (agentsOf(await readWork($)).length) attend($)
}

// After a reload the agents of before may still be at work; in a session at rest there are none.
export async function resumeWork($: EngineInterface): Promise<void> {
  if (await syncAgents($)) return attend($)
  const agents = agentsOf(await readWork($))
  if (agents.length === 0) return
  let isBusy = false
  try {
    isBusy = (await $.session.info()).state?.status !== 'idle'
  } catch {
    isBusy = false
  }
  if (!isBusy) {
    await changeWork($, rested)
    return
  }
  // their turns are open, though nobody here saw them start
  for (const { id, startedAt } of agents) if (!begun.has(id)) begun.set(id, startedAt ?? (await $.clock.now()))
  attend($)
}
