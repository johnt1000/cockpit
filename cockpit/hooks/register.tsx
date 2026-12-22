import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionState } from 'claude-code'

import { DEMO_MS, demoFrame } from './demo'
import type { Scene } from './demo'
import type { Activity, ContextUsage, Detail, Doing, Effect, Job, Lens, ModelSpend, Peer, Reading, SharedQuota, Spend, UsageWindow, Work } from '../types'
import {
  CACHE_COUNTDOWN_MS,
  CELLS,
  COLD_MIN_TOKENS,
  RISE_VISIBLE_MS,
  TICK_MS,
  alertLevel,
  bar,
  barParts,
  cellWidth,
  coldCache,
  compactedContext,
  contextCount,
  effortIcon,
  effortLabel,
  estimateTokens,
  fixedTokens,
  icon,
  isActive,
  isBlinkOn,
  isCut,
  isExpired,
  fullerModel,
  isPlanRule,
  isRunning,
  isSameAccount,
  isSameModel,
  isSameQuota,
  isSameWindow,
  isTipOn,
  levelAt,
  levels,
  liveContext,
  loadedContext,
  localNumber,
  modelColor,
  modelName,
  morphFrame,
  morphStep,
  paceEta,
  paceStaleAt,
  pickFit,
  readShared,
  runsOutLabel,
  shortTokens,
  squeezedBar,
  timeLabel,
  toContextUsage,
  toShared,
  toWindows,
  topLevel,
  REST_ICON,
  breath,
  unusedShare,
  windowName,
  withLimit,
} from './band'
import { MESSAGES, resolveLocale } from './i18n'
import type { Locale, Messages } from './i18n'
import { HEADED, fit, imageExcess, lensOf, lensRows, rowGaps } from './lens'
import type { View } from './lens'
import { HEARTBEAT_MS, PEER_PREFIX, isSamePeer, isSilent, livePeers, readPeer, shortTarget } from './peers'
import { SPEND_PREFIX, isSpendWindow, readSpent, spendRows, sumSpent, toSpent, windowStart, withSpent } from './spend'
import type { Spent } from './spend'
import { NONE, agentsOf, clean, crewRise, doingOf, doneOf, ended, forgiven, noticeEnd, rejoined, rested, settled, shellLabel, shownActivity, started, workRows } from './work'
import { AGENT_ICON } from './work'
import type { Outcome, Pulse } from './work'

const IDLE: Activity = { phase: 'idle', since: 0 }

const reading = atom({ plugin: 'cockpit', key: 'reading' } as const, null)
const activity = atom({ plugin: 'cockpit', key: 'activity' } as const, IDLE)
const effects = atom({ plugin: 'cockpit', key: 'effects' } as const, [])
const work = atom({ plugin: 'cockpit', key: 'work' } as const, NONE)
const detail = atom({ plugin: 'cockpit', key: 'detail' } as const, null)
const waiting = atom({ plugin: 'cockpit', key: 'waiting' } as const, 0)
const live = atom({ plugin: 'cockpit', key: 'live' } as const, null)
const isOff = atom({ plugin: 'cockpit', key: 'isOff' } as const, false)
const tick = atom({ plugin: 'cockpit', key: 'tick' } as const, 0)

type Timer = { cancel: () => void }

// Work nothing waits for: when it fails the band stays as it was, and no error is left loose in the session.
function aside(work: Promise<unknown>): void {
  work.catch(() => undefined)
}

// Under the pointer a Button swaps its colors, which garbles a colored item: it keeps them, and its name is underlined.
const CALM = { inverse: false } as const
const DETAIL_ROWS = 7
const WORK_ROWS = 10
const SPAWNED_MAX = 200

const usageColor = (p: number, top = 90) => (p >= top ? 'error' : p >= 70 ? 'warning' : 'success')

function messagesFor(data: Reading): Messages {
  return MESSAGES[(data.locale ?? 'en') as Locale] ?? MESSAGES.en
}

async function save($: EngineInterface, change: (previous: Reading) => Reading): Promise<void> {
  await update($, reading, previous => change(previous ?? { windows: [], model: null, effort: null }))
}

// ---------- reading the session ----------

async function fromConfig($: EngineInterface, keys: string[]): Promise<string | null> {
  try {
    const row = (await $.config.list()).find(r => keys.includes(r.key))
    return typeof row?.value === 'string' && row.value !== '' ? row.value : null
  } catch {
    return null
  }
}

async function detectLocale($: EngineInterface, option: unknown): Promise<Locale> {
  const claudeLanguage = await fromConfig($, ['language'])
  let system: string | undefined
  try {
    system = (await $.env.get('LC_ALL')) || (await $.env.get('LC_MESSAGES')) || (await $.env.get('LANG'))
  } catch {
    system = undefined
  }
  return resolveLocale(option, claudeLanguage, system)
}

// A 'summary' breakdown is estimated locally and sends no request.
async function refreshContextLimit($: EngineInterface): Promise<void> {
  try {
    const { breakdown } = (await $.session.usage({ breakdown: 'summary' })).context
    if (!breakdown) return
    // with this variable set, compaction runs earlier than the figure it reports
    const isOverridden = Boolean(await $.env.get('CLAUDE_AUTOCOMPACT_PCT_OVERRIDE'))
    await save($, previous => ({
      ...previous,
      contextLimit: breakdown.rawMaxTokens ?? previous.contextLimit,
      compactAt: isOverridden ? null : (breakdown.autoCompactThreshold ?? null),
    }))
  } catch {
    // the last limits stand
  }
}

// ---------- one clock for every animation ----------
// It runs only while something moves. Effects carry when they started, and the drawing works out the frame.

let ticker: Timer | null = null
let wakes = 0
let isAdvancing = false

function wake($: EngineInterface): void {
  wakes += 1
  if (ticker !== null) return
  ticker = $.clock.every(TICK_MS, () => {
    aside(advance($))
  })
}

function sleep(): void {
  ticker?.cancel()
  ticker = null
}

async function advance($: EngineInterface): Promise<void> {
  if (isAdvancing) return
  isAdvancing = true
  try {
    // nothing is drawn: turning the band on starts the clock again
    if (await read($, isOff)) return sleep()
    const seen = wakes
    const now = await $.clock.now()
    const isClimbing = await climb($, now)
    const running = (await read($, effects)).filter(one => isRunning(one, now))
    if (running.length < (await read($, effects)).length) {
      await update($, effects, list => list.filter(one => isRunning(one, now)))
    }
    const state = await read($, activity)
    const isBusy = isActive(state, now)
    if (!isBusy && state.phase !== 'idle') await update($, activity, one => (one.since === state.since ? IDLE : one))
    await update($, tick, n => (n + 1) % 1_000_000)
    // a wake that came meanwhile has something new to play
    const hasAgents = agentsOf(await read($, work)).length > 0
    if (!isBusy && !hasAgents && !isClimbing && running.length === 0 && seen === wakes) sleep()
  } finally {
    isAdvancing = false
  }
}

async function play($: EngineInterface, effect: Effect): Promise<void> {
  await update($, effects, list => [...list.filter(one => one.kind !== effect.kind || one.id !== effect.id), effect])
  wake($)
}

async function enter($: EngineInterface, phase: Activity['phase']): Promise<void> {
  const since = await $.clock.now()
  await update($, activity, () => ({ phase, since }))
  if (phase !== 'idle') wake($)
}

// ---------- agents, shells and monitors ----------
// What the band counts is state. What an agent is doing stays in memory: it changes at every step, and only the open rows read it.

const spawned = new Map<string, Pick<Job, 'label' | 'model' | 'runId' | 'parentId'>>()
// when the turn each agent has open started
const begun = new Map<string, number>()
const pulse = new Map<string, Pulse>()

// An agent counts once it is known and has a turn open. The two are told in either order.
async function agentStarted($: EngineInterface, id: string, isAnimated: boolean): Promise<void> {
  const known = spawned.get(id)
  const startedAt = begun.get(id)
  if (!known || startedAt === undefined) return
  const windows = (await read($, reading))?.windows ?? []
  await update($, work, one => (begun.has(id) ? started(one, { id, kind: 'agent', ...known, startedAt }, startedAt, windows) : one))
  announce($)
  if (isAnimated) wake($)
}

async function taskStarted($: EngineInterface, id: string, kind: 'shell' | 'monitor', label: string, parentId?: string): Promise<void> {
  const now = await $.clock.now()
  await update($, work, one => started(one, { id, kind, label: clean(label), startedAt: now, parentId }, now, []))
}

// The notice that an agent is over can come before its last turn ends: whichever is first takes its tokens along.
async function jobEnded($: EngineInterface, id: string, outcome: Outcome): Promise<void> {
  const tokens = pulse.get(id)?.tokens ?? 0
  const now = await $.clock.now()
  await update($, work, one => ended(one, id, outcome, now, tokens))
  announce($)
}

// The session rests: no agent is left. What the quota went up by stays one more minute, as any rise does.
async function restWork($: EngineInterface): Promise<void> {
  const past = await read($, work)
  begun.clear()
  pulse.clear()
  await update($, work, rested)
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
let carried: { reading: Reading | null; work: Work; isOff: boolean } | null = null

async function carryOver($: EngineInterface): Promise<void> {
  carried = { reading: await read($, reading), work: await read($, work), isOff: await read($, isOff) }
}

async function restoreCarried($: EngineInterface, isAnimated: boolean): Promise<void> {
  if (!carried) return
  const before = carried
  carried = null
  await update($, reading, one => one ?? before.reading)
  await update($, isOff, one => one || before.isOff)
  await update($, work, one => rejoined(one, before.work, job => job.kind !== 'agent' || begun.has(job.id)))
  if (isAnimated && agentsOf(await read($, work)).length) wake($)
}

// After a reload the agents of before may still be at work; in a session at rest there are none.
async function resumeWork($: EngineInterface, isAnimated: boolean): Promise<void> {
  if (agentsOf(await read($, work)).length === 0) return
  let isBusy = false
  try {
    isBusy = (await $.session.info()).state?.status !== 'idle'
  } catch {
    isBusy = false
  }
  if (!isBusy) await update($, work, rested)
  else if (isAnimated) wake($)
}

// ---------- the context count, live ----------
// The exact figure comes at the end of each model request. Until then the text streaming in is counted roughly.

let compactions = 0
let anchor: number | null = null
let streamed = 0
// whether the anchor was measured during this turn
let isMeasured = false

function liveTarget(): number | null {
  return anchor === null ? null : Math.round(anchor + streamed)
}

function forgetLive(): void {
  anchor = null
  streamed = 0
  isMeasured = false
}

// Moves the count a step closer to its target. It never goes back during a response; the correction waits for the end.
async function climb($: EngineInterface, now: number): Promise<boolean> {
  const target = liveTarget()
  if (target === null) return false
  const data = await read($, reading)
  const shown = await read($, live)
  const from = shown ?? data?.context?.tokens ?? target
  const gap = target - from
  if (gap <= 0) return false
  const next = Math.min(target, from + Math.max(1, Math.ceil(gap * 0.25)))
  await update($, live, () => next)
  if (data) {
    const before = liveContext(data, from)?.percent
    const after = liveContext(data, next)?.percent
    if (before !== undefined && after !== undefined && after > before) {
      const rise: Effect = { kind: 'level', id: 'context', startedAt: now, from: before, to: after }
      await update($, effects, list => [...list.filter(one => one.kind !== 'level' || one.id !== 'context'), rise])
    }
  }
  return next < target
}

// The response is over: what is left to climb still climbs, and an estimate that ran high is corrected.
async function settleLive($: EngineInterface, isAnimated: boolean): Promise<void> {
  const target = liveTarget()
  if (target === null) return
  const shown = await read($, live)
  if (!isAnimated || shown === null || shown > target) await update($, live, () => target)
  else if (shown < target) wake($)
}

// What the turn added: the difference between two exact totals, or nothing.
async function saveGrowth($: EngineInterface): Promise<void> {
  const total = isMeasured && streamed === 0 ? anchor : null
  await save($, previous => ({
    ...previous,
    endedAt: total,
    growth: total !== null && previous.endedAt != null ? Math.max(0, total - previous.endedAt) : null,
  }))
}

// ---------- the rows under the band ----------

let detailTimer: Timer | null = null
// counts openings and closings, so a measurement that comes back late changes nothing
let detailTurn = 0
let refreshTurn = 0
let opening: Detail['kind'] | null = null

async function closeDetail($: EngineInterface, kind?: Detail['kind']): Promise<void> {
  const open = await read($, detail)
  if (kind && open && open.kind !== kind) return
  detailTurn += 1
  detailTimer?.cancel()
  detailTimer = null
  spendSeen = null
  if (open) await update($, detail, () => null)
}

// What came in since the rows were measured is conversation: the rows add up to the count on the band.
const aheadLens = (lens: Lens, ahead: number): Lens => (ahead > 0 ? { ...lens, parts: { ...lens.parts, messages: lens.parts.messages + ahead } } : lens)

// Goes over the conversation for the length of its images, and keeps nothing else.
async function measureImages($: EngineInterface): Promise<Map<string, number>> {
  try {
    const messages = await $.session.messages({ as: 'api' })
    return imageExcess(Array.isArray(messages) ? messages : [])
  } catch {
    return new Map()
  }
}

async function measureLens($: EngineInterface): Promise<Lens | null> {
  try {
    const open = lensOf((await $.session.usage({ breakdown: 'summary' })).context.breakdown, await measureImages($))
    const data = await read($, reading)
    return open && data?.context && compactions === 0 ? { ...open, compactAt: data.compactAt ?? null } : null
  } catch {
    return null
  }
}

async function measureDetail($: EngineInterface, kind: Detail['kind']): Promise<Detail | null> {
  if (kind === 'work') return { kind, peers: await readPeers($) }
  if (kind === 'context') {
    const lens = await measureLens($)
    return lens && { kind, lens }
  }
  const spend = await measureSpend($)
  return spend && { kind, spend }
}

// Opens the rows of one item in place of another's, or closes them. What cannot be measured stays closed.
async function toggleDetail($: EngineInterface, kind: Detail['kind']): Promise<void> {
  if ((await read($, detail))?.kind === kind) return closeDetail($)
  detailTurn += 1
  // asked for twice before it could open: the second one takes it back
  if (opening === kind) {
    opening = null
    return
  }
  opening = kind
  const turn = detailTurn
  const next = await measureDetail($, kind)
  if (turn !== detailTurn) return
  opening = null
  if (!next) return
  detailTimer?.cancel()
  detailTimer = null
  await update($, detail, () => next)
  // the times of the agents move by themselves, with the animations off too; other sessions write when they please
  if (kind === 'work') {
    emptyFor = 0
    let seconds = 0
    detailTimer = $.clock.every(1_000, () => {
      seconds += 1
      aside(followWork($, seconds % PEERS_EVERY === 0))
    })
  } else if (kind === 'spend') {
    detailTimer = $.clock.every(SPEND_MS, () => {
      aside(refreshDetail($))
    })
  }
}

// Rows with nothing left to tell close by themselves, after long enough to read that there is nothing.
const EMPTY_S = 5
let emptyFor = 0
async function followWork($: EngineInterface, isRead: boolean): Promise<void> {
  const open = await read($, detail)
  if (open?.kind !== 'work') return
  const one = await read($, work)
  const isEmpty = one.jobs.length + one.failed.length + doneOf(one, await $.clock.now()).length + open.peers.length === 0
  emptyFor = isEmpty ? emptyFor + 1 : 0
  if (emptyFor >= EMPTY_S) return closeDetail($, 'work')
  await (isRead ? refreshDetail($) : update($, tick, n => (n + 1) % 1_000_000))
}

async function refreshDetail($: EngineInterface): Promise<void> {
  const kind = (await read($, detail))?.kind
  if (!kind) return
  const turn = detailTurn
  refreshTurn += 1
  const mine = refreshTurn
  const next = await measureDetail($, kind)
  // of two measurements under way, the one asked for last is the one to keep
  if (next && turn === detailTurn && mine === refreshTurn) await update($, detail, () => next)
}

// ---------- the demo ----------

// A minute of made-up figures, kept apart from everything the session holds: nothing of it is saved or told to others.
let demoSince: number | null = null
let demoTimer: { cancel(): void } | null = null

async function startDemo($: EngineInterface, isAnimated: boolean): Promise<void> {
  demoSince = await $.clock.now()
  demoTimer?.cancel()
  // with animations off the scenes still follow one another, a second at a time
  demoTimer = $.clock.every(isAnimated ? TICK_MS : 1_000, () => {
    aside((async () => {
      if (demoSince !== null && (await $.clock.now()) - demoSince >= DEMO_MS) await stopDemo($)
      else await update($, tick, n => n + 1)
    })())
  })
  await update($, tick, n => n + 1)
}

async function stopDemo($: EngineInterface): Promise<void> {
  if (demoSince === null) return
  demoSince = null
  demoTimer?.cancel()
  demoTimer = null
  await update($, tick, n => n + 1)
}

async function demoScene($: EngineInterface, held: Reading | null): Promise<Scene | null> {
  if (demoSince === null) return null
  const elapsed = (await $.clock.now()) - demoSince
  if (elapsed < 0 || elapsed >= DEMO_MS) return null
  const locale = held?.locale ?? 'en'
  return demoFrame(elapsed, demoSince, MESSAGES[locale as Locale] ?? MESSAGES.en, locale)
}

// ---------- what the sessions tell each other ----------

const PEERS_EVERY = 3
const WATCH_MS = 5_000
let watchTimer: Timer | null = null
const ANNOUNCE_MS = 2_000
// what this session says of itself; one with no one at the keyboard says nothing
let isPresent = false
let presence: { status: 'busy' | 'waiting' | 'idle'; since: number } = { status: 'idle', since: 0 }
let mainDoing: Doing | null = null
let announced: { key: string; peer: Peer } | null = null
let announceTimer: Timer | null = null

// Soon, and once for all that changes meanwhile.
function announce($: EngineInterface): void {
  if (!isPresent) return
  announceTimer ??= $.clock.after(ANNOUNCE_MS, () => {
    announceTimer = null
    aside(tellOthers($))
  })
}

async function setPresence($: EngineInterface, status: 'busy' | 'waiting' | 'idle'): Promise<void> {
  if (presence.status === status) return
  presence = { status, since: await $.clock.now() }
  announce($)
}

async function tellOthers($: EngineInterface): Promise<void> {
  if (!isPresent) return
  const { status, since } = presence
  if (status === 'idle') return leaveOthers($)
  try {
    const now = await $.clock.now()
    const key = `${PEER_PREFIX}${await $.session.id()}`
    const peer: Peer = {
      at: now,
      name: clean((await $.session.root()).split(/[\\/]/).filter(Boolean).pop() ?? ''),
      model: (await read($, reading))?.model ?? null,
      status,
      since,
      doing: mainDoing && { tool: mainDoing.tool, target: mainDoing.isPrivate ? '' : shortTarget(mainDoing.target) },
      isInTurn,
      agents: agentsOf(await read($, work)).length,
    }
    if (announced?.key === key && isSamePeer(announced.peer, peer) && now - announced.peer.at < HEARTBEAT_MS) return
    if (announced && announced.key !== key) await $.store.delete(announced.key)
    announced = { key, peer }
    await $.store.set(key, peer)
    // it left while this was on its way
    if (announced === null) await $.store.delete(key)
  } catch {
    // the others do without
  }
}

async function leaveOthers($: EngineInterface): Promise<void> {
  announceTimer?.cancel()
  announceTimer = null
  if (!announced) return
  const { key } = announced
  announced = null
  try {
    await $.store.delete(key)
  } catch {
    // it goes silent, and they drop it
  }
}

// A menu the person opened waits for no answer.
const toStatus = (state: SessionState | undefined): SessionState['status'] =>
  state?.status === 'waiting' && state.waitingFor === 'dialog open' ? (isInTurn ? 'busy' : 'idle') : (state?.status ?? 'idle')

// The band tells how many of the others wait for the person, with no rows open.
async function watchPeers($: EngineInterface): Promise<void> {
  if (!(await read($, isOff))) await readPeers($)
}

async function readPeers($: EngineInterface): Promise<Peer[]> {
  try {
    const now = await $.clock.now()
    const mine = `${PEER_PREFIX}${await $.session.id()}`
    const names = (await $.store.keys()).filter(one => one.startsWith(PEER_PREFIX) && one !== mine)
    const peers = livePeers(await Promise.all(names.map(async one => readPeer(await $.store.get(one)))), now)
    const count = peers.filter(one => one.status === 'waiting').length
    if ((await read($, waiting)) !== count) await update($, waiting, () => count)
    return peers
  } catch {
    return []
  }
}

// ---------- what each model used ----------
// Every session writes to a key of its own, so two of them never add to the same value.

const SPEND_MS = 10_000
const SPEND_TRIES = 3
let unsaved: Spent[] = []
let spendTimer: Timer | null = null

async function recordSpent($: EngineInterface, usage: Parameters<typeof toSpent>[0], model: string): Promise<void> {
  const now = await $.clock.now()
  const one = toSpent(usage, model, now)
  if (!one) return
  unsaved = withSpent(unsaved, [one], now)
  spendTimer ??= $.clock.after(SPEND_MS, () => {
    aside(saveSpent($))
  })
}

// Adds what is not written yet. Where another process has the same session open, it starts over from what that one wrote.
async function saveSpent($: EngineInterface): Promise<void> {
  spendTimer?.cancel()
  spendTimer = null
  const more = unsaved
  if (more.length === 0) return
  unsaved = []
  const now = await $.clock.now()
  try {
    const key = `${SPEND_PREFIX}${await $.session.id()}`
    for (let i = 0; i < SPEND_TRIES; i += 1) {
      const held = await $.store.get(key, { isVersioned: true })
      const { isSet } = await $.store.set(key, withSpent(readSpent(held.value), more, now), { ifVersion: held.version })
      if (isSet) return
    }
  } catch {
    // it goes with the next ones
  }
  unsaved = withSpent(more, unsaved, now)
  spendTimer ??= $.clock.after(SPEND_MS, () => {
    aside(saveSpent($))
  })
}

// What each model gained in the latest burst of work, told beside its figure for a minute after it last grew, as `↑` is on the band:
// the rows are seen to move while work goes on, and to settle once it is over. Counted from the moment the rows were opened.
let spendSeen: Map<string, { total: number; rise: number; roseAt: number }> | null = null
function withRise(models: ModelSpend[], now: number): ModelSpend[] {
  const last = (one: ModelSpend) => one.fresh.at(-1) ?? 0
  const isFirst = spendSeen === null
  const seen = (spendSeen ??= new Map())
  return models.map(one => {
    const total = last(one)
    const before = seen.get(one.name)
    if (!before) {
      // what was there when the rows opened is the ground, not a rise; a model that turns up later rose by all it has
      seen.set(one.name, isFirst ? { total, rise: 0, roseAt: 0 } : { total, rise: total, roseAt: now })
    } else if (total > before.total) {
      const rise = (now - before.roseAt < RISE_VISIBLE_MS ? before.rise : 0) + total - before.total
      seen.set(one.name, { total, rise, roseAt: now })
    }
    const after = seen.get(one.name)
    return after && after.rise > 0 ? { ...one, rise: after.rise, roseAt: after.roseAt } : one
  })
}

// The models at work right now: the conversation's while it responds, and those of the agents running.
function workingModels(isAtWork: boolean, jobs: Work, data: Reading, t: Messages): Set<string> {
  const names = new Set(agentsOf(jobs).flatMap(job => (job.model ? [modelName(job.model, t)] : [])))
  if (isAtWork) names.add(modelName(data.model, t))
  return names
}

// The rows of what each model used follow each request as it ends, of the conversation or of an agent.
function followSpend($: EngineInterface): void {
  aside((async () => {
    if ((await read($, detail))?.kind === 'spend') await refreshDetail($)
  })())
}

async function measureSpend($: EngineInterface): Promise<Spend | null> {
  const data = await read($, reading)
  const windows = data?.windows.filter(w => isSpendWindow(w.kind)) ?? []
  if (!data || windows.length === 0) return null
  await saveSpent($)
  try {
    const now = await $.clock.now()
    const starts = windows.map(w => windowStart(w, now))
    const names = (await $.store.keys()).filter(one => one.startsWith(SPEND_PREFIX))
    const all = (await Promise.all(names.map(async one => readSpent(await $.store.get(one))))).flat()
    const since = await $.store.get('spendSince')
    const t = messagesFor(data)
    return {
      windows: windows.map(w => w.kind),
      from: Math.max(Math.min(...starts), typeof since === 'number' ? since : 0),
      models: withRise(sumSpent(all, starts, id => modelName(id, t)), now),
    }
  } catch {
    return null
  }
}

// One key for all the sessions that went silent, so that the store does not grow with each one.
const SPEND_PAST = `${SPEND_PREFIX}past`
const SPEND_QUIET_MS = 6 * 3_600_000
async function keepPast($: EngineInterface, more: Spent[], now: number): Promise<boolean> {
  for (let i = 0; i < SPEND_TRIES * 2; i += 1) {
    const held = await $.store.get(SPEND_PAST, { isVersioned: true })
    const { isSet } = await $.store.set(SPEND_PAST, withSpent(readSpent(held.value), more, now), { ifVersion: held.version })
    if (isSet) return true
  }
  return false
}

// Remembers when the writing began, gathers the sessions long silent, and drops what no window reaches any more.
async function tidySpent($: EngineInterface): Promise<void> {
  try {
    const now = await $.clock.now()
    await $.store.set('spendSince', now, { ifVersion: 0 })
    const mine = `${SPEND_PREFIX}${await $.session.id()}`
    for (const one of (await $.store.keys()).filter(name => name.startsWith(SPEND_PREFIX) && name !== mine && name !== SPEND_PAST)) {
      const { value, version } = await $.store.get(one, { isVersioned: true })
      const kept = withSpent(readSpent(value), [], now)
      if (kept.some(it => now - it.at < SPEND_QUIET_MS)) continue
      // taken away first, so that two sessions tidying at once never count it twice
      const { isDeleted } = await $.store.delete(one, { ifVersion: version })
      if (!isDeleted || kept.length === 0) continue
      // what could not be gathered goes back where it was
      const isKept = await keepPast($, kept, now).catch(() => false)
      if (!isKept) await $.store.set(one, kept, { ifVersion: 0 })
    }
    // the lines of sessions that were killed
    for (const one of (await $.store.keys()).filter(name => name.startsWith(PEER_PREFIX))) {
      const { value, version } = await $.store.get(one, { isVersioned: true })
      if (isSilent(readPeer(value), now)) await $.store.delete(one, { ifVersion: version })
    }
  } catch {
    // another session will
  }
}

// ---------- changes worth showing ----------

// Records the model and, when it is a different one, plays the change.
async function changeModel($: EngineInterface, model: string | null, isAnimated: boolean): Promise<void> {
  const before = await read($, reading)
  if (isPlanRule(model) && before?.model) return
  if (before?.model !== model) await save($, previous => ({ ...previous, model }))
  if (!isAnimated || !before?.model || isPlanRule(before.model)) return
  const t = messagesFor(before)
  const from = modelName(before.model, t)
  const to = modelName(model, t)
  if (!isSameModel(from, to)) await play($, { kind: 'model', id: 'model', startedAt: await $.clock.now(), from, to })
}

// A percentage that went up counts up with its bar; a window that has reset drains and says so.
async function playLevels($: EngineInterface, before: Reading | null, after: Reading, now: number): Promise<void> {
  const old = levels(before)
  for (const { id, percent, window } of levels(after)) {
    if (!window) continue
    const past = old.find(one => one.id === id)
    if (past?.window && percent < past.percent && !isSameWindow(past.window, window)) {
      await play($, { kind: 'level', id, startedAt: now, from: past.percent, to: percent })
      await play($, { kind: 'fresh', id, startedAt: now })
    } else if (Math.round(percent) > Math.round(past?.percent ?? 0)) {
      await play($, { kind: 'level', id, startedAt: now, from: past?.percent ?? 0, to: percent })
    }
  }
}

// Announces an item crossing 70% or 90%, once per level. One seen for the first time is only recorded.
async function syncAlerts(
  $: EngineInterface,
  before: Reading | null,
  after: Reading,
  now: number,
  flags: { hasAlerts: boolean; isAnimated: boolean },
): Promise<void> {
  const t = messagesFor(after)
  const known = levels(before)
  const alerted: Record<string, number> = {}
  for (const { id, percent, window } of levels(after)) {
    const past = known.find(one => one.id === id)
    const isRenewed = Boolean(past?.window && window && !isSameWindow(past.window, window))
    const announced = isRenewed ? 0 : (after.alerted?.[id] ?? 0)
    const reached = alertLevel(percent, announced, window ? 90 : topLevel(after))
    alerted[id] = reached
    if (!flags.hasAlerts || !past || reached <= announced) continue
    const label = window ? windowName(window.kind, t) : t.contextName
    const reset = window?.resetsAt ? timeLabel(Date.parse(window.resetsAt), now, t) : ''
    const text = (reset ? t.alertReset : t.alert)
      .replace('{label}', label)
      .replace('{percent}', String(Math.round(percent)))
      .replace('{time}', reset)
    $.ui.toast(text, { timeoutMs: 8_000 })
    if (flags.isAnimated) await play($, { kind: 'blink', id, startedAt: now })
  }
  await save($, previous => ({ ...previous, alerted }))
}

// The size of what a compaction leaves alone, estimated locally.
async function measureFixed($: EngineInterface): Promise<number | null> {
  try {
    return fixedTokens((await $.session.usage({ breakdown: 'summary' })).context.breakdown)
  } catch {
    return null
  }
}

// The conversation turned out shorter than the band shows: take the exact figure at once.
async function correctContext($: EngineInterface, tokens: number): Promise<void> {
  await update($, live, () => null)
  await save($, previous => {
    if (!previous.context) return previous
    const { window } = previous.context
    return { ...previous, growth: null, endedAt: null, context: { tokens, window, percent: Math.round((tokens / window) * 100) } }
  })
}

// After a compaction the bar falls to the estimated new level. With no estimate it drains, and the item leaves until the next response.
async function dropContext($: EngineInterface, before: ContextUsage | null, after: ContextUsage | null, isAnimated: boolean): Promise<void> {
  const data = await read($, reading)
  const shown = data ? liveContext({ ...data, context: before }, await read($, live)) : null
  forgetLive()
  anchor = after?.tokens ?? null
  await update($, live, () => null)
  await save($, previous => ({ ...previous, growth: null, endedAt: null, context: after, recacheTokens: null, coldTokens: null }))
  if (!shown || !isAnimated) return
  const to = after ? withLimit(after, data?.contextLimit).percent : 0
  await play($, { kind: 'level', id: 'context', startedAt: await $.clock.now(), from: shown.percent, to })
}

// ---------- what sessions share ----------
// Two values in the mod's own store on this machine: the last quota reading, and whether the band is off.

const SHARE_MS = 30_000
let shareTimer: Timer | null = null

async function storedQuota($: EngineInterface): Promise<SharedQuota | null> {
  return readShared(await $.store.get('quota'))
}

// This session has a fresh reading: leave it for the others.
async function shareQuota($: EngineInterface, now: number): Promise<void> {
  try {
    const mine = toShared((await read($, reading))?.windows ?? [], now)
    if (mine.windows.length === 0) return
    const held = await $.store.get('quota', { isVersioned: true })
    const stored = readShared(held.value)
    // an older reading never takes the place of a newer one, and neither does one that came while this was read
    if (isSameQuota(stored, mine) || (stored && stored.at >= mine.at)) return
    await $.store.set('quota', mine, { ifVersion: held.version })
  } catch {
    // the others keep what they have
  }
}

// Another session may have read the quota since. The one that read it gave the notice; here it is only recorded.
async function adoptQuota($: EngineInterface, isAnimated: boolean): Promise<void> {
  const shared = await storedQuota($)
  const before = await read($, reading)
  if (!shared || !before || shared.at <= (before.readAt ?? 0) || !isSameAccount(before.windows, shared.windows)) return
  const now = await $.clock.now()
  await save($, previous => ({ ...previous, windows: toWindows(shared.windows, previous.windows, now), readAt: shared.at }))
  const after = await read($, reading)
  if (!after) return
  if (after.windows.some(w => w.roseAt === now)) armRise($)
  if (isAnimated) await playLevels($, before, after, now)
  await syncAlerts($, before, after, now, { hasAlerts: false, isAnimated })
  await armExpiry($, isAnimated)
}

async function applyOff($: EngineInterface, next: boolean): Promise<void> {
  if ((await read($, isOff)) === next) return
  await closeDetail($)
  await update($, isOff, () => next)
  if (!next) wake($)
}

async function followOthers($: EngineInterface, isAnimated: boolean): Promise<void> {
  try {
    await applyOff($, (await $.store.get('isOff')) === true)
    await adoptQuota($, isAnimated)
  } catch {
    // no store to read: this session goes by itself
  }
}

// ---------- long waits ----------
// Each one is replaced in one go, with nothing awaited between the cancel and the new timer: two calls cannot leave a stray.

let expiryTimer: Timer | null = null
let cacheTimer: Timer | null = null
// a request of the main conversation is warming the cache up
let isInTurn = false
let riseTimer: Timer | null = null
let paceTimer: Timer | null = null

function stopWaits(): void {
  for (const one of [expiryTimer, cacheTimer, riseTimer, paceTimer]) one?.cancel()
  expiryTimer = null
  cacheTimer = null
  riseTimer = null
  paceTimer = null
}

// One redraw when a pace warning stops being true, so an idle band never names a moment already past.
async function armPace($: EngineInterface): Promise<void> {
  const now = await $.clock.now()
  const moments = ((await read($, reading))?.windows ?? []).map(w => paceStaleAt(w, now)).filter(at => at !== null)
  paceTimer?.cancel()
  paceTimer = null
  if (moments.length === 0) return
  paceTimer = $.clock.after(Math.max(0, Math.min(...moments) - now) + 1_000, () => {
    aside((async () => {
      await update($, tick, n => (n + 1) % 1_000_000)
      await armPace($)
    })())
  })
}

// A window that resets while the band is idle goes to zero at that moment, without waiting for the next response.
async function armExpiry($: EngineInterface, isAnimated: boolean): Promise<void> {
  const now = await $.clock.now()
  const before = await read($, reading)
  if (before?.windows.some(w => isExpired(w, now))) {
    await save($, previous => ({
      ...previous,
      windows: previous.windows.map(w => (isExpired(w, now) ? { kind: w.kind, percentUsed: 0 } : w)),
    }))
    const after = await read($, reading)
    if (after && isAnimated) await playLevels($, before, after, now)
  }
  await armPace($)
  const resets = ((await read($, reading))?.windows ?? []).map(w => (w.resetsAt ? Date.parse(w.resetsAt) : Number.NaN)).filter(at => at > now)
  expiryTimer?.cancel()
  expiryTimer = null
  if (resets.length === 0) return
  expiryTimer = $.clock.after(Math.min(...resets) - now + 1_000, () => {
    aside(armExpiry($, isAnimated))
  })
}

// Follows the prompt cache: asleep until its last minute, then a redraw a second for the countdown.
async function armCache($: EngineInterface): Promise<void> {
  let expiresAt: number | null = null
  let recacheTokens: number | null = null
  let coldTokens: number | null = null
  try {
    const cache = (await $.session.usage()).promptCache
    const past = await read($, reading)
    expiresAt = cache?.isWarm ? (cache.expiresAt ?? null) : null
    recacheTokens = cache?.recacheTokens ?? null
    coldTokens = isInTurn ? null : coldCache(cache, Boolean(past?.cacheExpiresAt || past?.coldTokens))
  } catch {
    expiresAt = null
  }
  const now = await $.clock.now()
  const until = expiresAt !== null && expiresAt > now ? expiresAt : null
  await save($, previous => ({ ...previous, cacheExpiresAt: until, recacheTokens, coldTokens }))
  cacheTimer?.cancel()
  cacheTimer = null
  if (until === null) return
  const left = until - now
  if (left > CACHE_COUNTDOWN_MS) {
    cacheTimer = $.clock.after(left - CACHE_COUNTDOWN_MS, () => {
      aside(armCache($))
    })
    return
  }
  cacheTimer = $.clock.every(1_000, () => {
    aside((async () => {
      if ((await $.clock.now()) >= until) return armCache($)
      await update($, tick, n => (n + 1) % 1_000_000)
    })())
  })
}

// Nothing else redraws an idle band, so drop the "↑" from the state once its minute is over.
function armRise($: EngineInterface): void {
  riseTimer?.cancel()
  riseTimer = $.clock.after(RISE_VISIBLE_MS, () => {
    aside((async () => {
      const now = await $.clock.now()
      await save($, previous => ({
        ...previous,
        windows: previous.windows.map(w =>
          w.roseAt !== undefined && now - w.roseAt >= RISE_VISIBLE_MS ? { ...w, rise: undefined, roseAt: undefined } : w,
        ),
      }))
    })())
  })
}

export const register: Register = (on, options) => {
  // a screen reader would read every frame out
  let isAnimated = options.animations !== false
  const hasAlerts = options.alerts !== false

  on('session.start', async ($, e, next) => {
    const r = await next(e)
    try {
      if ((await $.session.info()).isScreenReader) isAnimated = false
    } catch {
      // as the options say
    }
    // a reload can cut an animation short
    await update($, effects, () => [])
    await update($, activity, () => IDLE)
    await closeDetail($)
    const model = await fromConfig($, ['model'])
    const effort = await fromConfig($, ['effortLevel', 'effort'])
    const locale = await detectLocale($, options.language)
    try {
      await update($, isOff, () => false)
      if ((await $.store.get('isOff')) === true) await update($, isOff, () => true)
    } catch {
      // never turned off
    }
    const now = await $.clock.now()
    let windows: UsageWindow[] = []
    let context: ContextUsage | null = null
    try {
      const u = await $.session.usage()
      windows = toWindows(u.rateLimits, [], now)
      context = toContextUsage(u.context)
    } catch {
      windows = []
    }
    await save($, previous => ({
      windows: windows.length ? windows : previous.windows,
      model: isPlanRule(model) ? (previous.model ?? model) : fullerModel(model, previous.model),
      effort: effort ?? previous.effort ?? null,
      context: context ?? (previous.context?.isEstimate ? previous.context : null),
      contextLimit: previous.contextLimit ?? null,
      hasNoQuota: previous.hasNoQuota,
      locale,
    }))
    if (!context) await update($, live, () => null)
    await refreshContextLimit($)
    const loaded = await read($, reading)
    if (loaded) await syncAlerts($, null, loaded, now, { hasAlerts: false, isAnimated })
    await armExpiry($, false)
    await armCache($)
    await resumeWork($, isAnimated)
    await followOthers($, isAnimated)
    await tidySpent($)
    try {
      if (e.isInteractive) {
        isPresent = true
        shareTimer?.cancel()
        shareTimer = $.clock.every(SHARE_MS, () => {
          aside(followOthers($, isAnimated))
          aside(tellOthers($))
        })
        watchTimer?.cancel()
        watchTimer = $.clock.every(WATCH_MS, () => {
          aside(watchPeers($))
        })
      }
      const { description } = MESSAGES[locale].command
      await $.command.register({ name: 'cockpit', description, argumentHint: '[on|off|demo]', immediate: true })
    } catch {
      // the band does without
    }
    try {
      // a reload can come in the middle of a turn
      if (isPresent) await watchPeers($)
      if (isPresent) await setPresence($, toStatus((await $.session.info()).state))
    } catch {
      // the next change of state tells
    }
    return r
  })

  // The choice is kept for the next sessions, and the open ones follow it.
  on('command.run', { command: 'cockpit' }, async ($, e) => {
    const t = MESSAGES[((await read($, reading))?.locale ?? 'en') as Locale] ?? MESSAGES.en
    const word = e.args.trim().toLowerCase()
    if (word === 'demo') {
      const wasOn = demoSince !== null
      await (wasOn ? stopDemo($) : startDemo($, isAnimated))
      return { text: wasOn ? t.command.demoOver : t.command.demo, isTextDisplayOnly: true }
    }
    if (word !== '' && word !== 'on' && word !== 'off') return { text: t.command.usage, isTextDisplayOnly: true }
    let current = await read($, isOff)
    try {
      const stored = await $.store.get('isOff')
      if (typeof stored === 'boolean') current = stored
    } catch {
      // as this session has it
    }
    const next = word === '' ? !current : word === 'off'
    // a demo plays with the band off as well, but not past the moment it is turned off
    if (next) await stopDemo($)
    await applyOff($, next)
    try {
      await $.store.set('isOff', next)
    } catch {
      // it holds for this session
    }
    return { text: next ? t.command.off : t.command.on, isTextDisplayOnly: true }
  })

  // An agent starts, from the Agent tool or a workflow. Its id comes with the answer.
  on('agent.spawn', async ($, e, next) => {
    const r = await next(e)
    if (r.agentId) {
      const label = clean(e.description) || e.subagentType
      // sent back to work, it keeps its name
      // an agent that is over can be woken again, so its name is kept: the oldest go once there are many
      if (spawned.size >= SPAWNED_MAX && !spawned.has(r.agentId)) for (const old of [...spawned.keys()].slice(0, spawned.size - SPAWNED_MAX + 1)) if (!begun.has(old)) spawned.delete(old)
      if (!e.resume || !spawned.has(r.agentId)) spawned.set(r.agentId, { label, model: r.model, runId: e.workflow?.runId, parentId: e.parentAgentId })
      await agentStarted($, r.agentId, isAnimated)
    }
    return r
  })

  // At rest, the session has no turn and no background agent left.
  on('session.state', async ($, e, next) => {
    if (e.status === 'idle') await restWork($)
    await setPresence($, toStatus(e))
    return next(e)
  })

  // A shell or a monitor goes to the background, or Claude stops one. Only these tools: a hook on every tool changes how some behave.
  on('tool.run', { tool: ['Bash', 'Monitor', 'TaskStop'] }, async ($, e, next) => {
    const r = await next(e)
    try {
      const result = (r as { result?: unknown }).result as { backgroundTaskId?: string; taskId?: string; task_id?: string } | undefined
      const label = e.tool === 'TaskStop' ? '' : shellLabel(e.description, e.command)
      if (e.tool === 'Bash' && result?.backgroundTaskId) await taskStarted($, result.backgroundTaskId, 'shell', label, e.agentId)
      if (e.tool === 'Monitor' && result?.taskId) await taskStarted($, result.taskId, 'monitor', label, e.agentId)
      if (e.tool === 'TaskStop' && result?.task_id) await jobEnded($, result.task_id, 'stopped')
    } catch {
      // the list of background tasks puts it right
    }
    return r
  })

  // The notice that a background task is over passes here. So do the person's queued messages: nothing of them is kept.
  on('session.append', { door: 'queue' }, async ($, e, next) => {
    try {
      const end = noticeEnd(e.message.content.map(block => ('text' in block && typeof block.text === 'string' ? block.text : '')).join(''))
      if (end) await jobEnded($, end.id, end.outcome)
    } catch {
      // the list of background tasks puts it right
    }
    return next(e)
  })

  // As a turn ends, Claude Code lists what still runs in the background.
  on('classic.Stop', async ($, e, next) => {
    try {
      const tasks = e.background_tasks
      if (!e.agent_id && Array.isArray(tasks)) {
        const now = await $.clock.now()
        await update($, work, one => settled(one, tasks, now))
      }
    } catch {
      // what was counted stands
    }
    return next(e)
  })

  // The person writes: what failed has been seen. A notice, an agent's report or a schedule is not the person.
  on('prompt.submit', async ($, e, next) => {
    if (['composer', 'bridge', 'sdk'].includes(e.origin.kind)) await update($, work, forgiven)
    // the person is back at work: the band is theirs again
    if (!e.text.startsWith('/')) await stopDemo($)
    return next(e)
  })

  // A turn of the main conversation starts: the icon comes alive, and the count knows where it climbs from.
  on('turn.start', async ($, e, next) => {
    if (!e.agentId) {
      await stopDemo($)
      isInTurn = true
      mainDoing = null
      announce($)
      isMeasured = false
      if ((await read($, reading))?.coldTokens) await save($, previous => ({ ...previous, coldTokens: null }))
      if (anchor === null) {
        const tokens = Math.max((await read($, live)) ?? 0, (await read($, reading))?.context?.tokens ?? 0)
        if (tokens > 0) anchor = tokens
      }
      if (isAnimated) await enter($, 'working')
      else await update($, tick, n => (n + 1) % 1_000_000)
    } else {
      // one that had ended its turn can be sent back to work
      begun.set(e.agentId, await $.clock.now())
      await agentStarted($, e.agentId, isAnimated)
    }
    return next(e)
  })

  // Each model request carries the model and effort actually sent (after any adjustment).
  // turn.step streams the response: the hook only observes, and passes every chunk on as it came.
  on('turn.step', async function* ($, e, next) {
    if (e.agentId) {
      const { agentId } = e
      const past = pulse.get(agentId) ?? { tokens: 0, out: 0 }
      const since = await $.clock.now()
      pulse.set(agentId, { ...past, doing: null, since })
      const stream = next(e)
      let written = 0
      for await (const chunk of stream) {
        if (chunk.kind === 'text' || chunk.kind === 'thinking') written += estimateTokens(chunk.text)
        else if (chunk.kind === 'input') written += estimateTokens(chunk.json)
        if (written >= 1 && begun.has(agentId)) pulse.set(agentId, { ...past, doing: null, since, tokens: past.tokens + Math.round(written) })
        yield chunk
      }
      const r = await stream.result
      try {
        await recordSpent($, r.usage, e.model)
        followSpend($)
        const out = past.out + (r.usage?.output_tokens ?? 0)
        const tokens = r.usage ? r.usage.input_tokens + r.usage.cache_read_input_tokens + r.usage.cache_creation_input_tokens + out : past.tokens
        // one stopped meanwhile has no turn left
        if (begun.has(agentId)) pulse.set(agentId, { doing: doingOf(r.toolUses), since: await $.clock.now(), tokens, out })
      } catch {
        // the step is worth more than its row
      }
      return r
    }
    const effort = typeof e.effort === 'string' ? e.effort : typeof e.effort === 'number' ? String(e.effort) : null
    if (e.model) await changeModel($, e.model, isAnimated)
    // a model without effort levels sends none
    if ((await read($, reading))?.effort !== effort) await save($, previous => ({ ...previous, effort }))

    mainDoing = null
    announce($)
    const stream = next(e)
    for await (const chunk of stream) {
      if (chunk.kind === 'text' || chunk.kind === 'thinking') streamed += estimateTokens(chunk.text)
      else if (chunk.kind === 'input') streamed += estimateTokens(chunk.json)
      else if (chunk.kind === 'stop' && chunk.usage) {
        const u = chunk.usage
        const before = anchor
        anchor = u.input_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens + u.output_tokens
        streamed = 0
        isMeasured = true
        if (isCut(anchor, before)) await correctContext($, anchor)
        await recordSpent($, u, e.model)
        followSpend($)
      }
      yield chunk
    }
    const r = await stream.result
    mainDoing = doingOf(r?.toolUses ?? [])
    announce($)
    return r
  })

  // Quota windows arrive with the API responses and when one of them moves a whole point.
  // Context usage comes in the same event; it is missing right after a compaction, until the next response:
  // the estimate stands in for it meanwhile, and the old figure while the compaction runs.
  on('session.measure', async ($, e, next) => {
    const r = await next(e)
    const now = await $.clock.now()
    const before = await read($, reading)
    const context = toContextUsage(e.context)
    await save($, previous => ({
      ...previous,
      windows: e.rateLimits.length ? toWindows(e.rateLimits, previous.windows, now) : previous.windows,
      readAt: e.rateLimits.length ? now : previous.readAt,
      context: context ?? (compactions > 0 || previous.context?.isEstimate ? previous.context : null),
    }))
    // a figure is back: stop the fall to the estimate
    if (context) await update($, effects, list => list.filter(one => one.kind !== 'level' || one.id !== 'context' || one.to > one.from))
    const after = await read($, reading)
    if (after) {
      if (after.windows.some(w => w.roseAt === now)) armRise($)
      if (isAnimated) await playLevels($, before, after, now)
      await syncAlerts($, before, after, now, { hasAlerts: hasAlerts && !(await read($, isOff)), isAnimated })
      await armExpiry($, isAnimated)
    }
    if (e.changed?.includes('promptCache')) await armCache($)
    if (e.rateLimits.length) await shareQuota($, now)
    await refreshDetail($)
    return r
  })

  on('session.compact', async ($, e, next) => {
    // a precompute installs nothing, and a subagent's transcript is not on the band
    if (e.agentId || e.trigger === 'precompute') return next(e)
    await closeDetail($, 'context')
    const resumed = await read($, activity)
    const before = (await read($, reading))?.context ?? null
    const fixed = await measureFixed($)
    compactions += 1
    try {
      if (isAnimated) await enter($, 'compacting')
      const r = await next(e)
      try {
        if (r.skip === undefined) await dropContext($, before, before && compactedContext(before, fixed, r.tokensAfter), isAnimated)
      } catch {
        // the band is not worth failing a compaction for
      }
      return r
    } finally {
      compactions = Math.max(0, compactions - 1)
      // one that ran in the middle of a turn goes back to it
      await update($, activity, one => (one.phase !== 'compacting' ? one : resumed.phase === 'working' ? resumed : IDLE))
    }
  })

  on('turn.complete', async ($, e, next) => {
    const r = await next(e)
    if (e.agentId) {
      begun.delete(e.agentId)
      await jobEnded($, e.agentId, e.reason === 'answer' ? 'done' : e.reason === 'error' || e.reason === 'refusal' ? 'failed' : 'stopped')
      pulse.delete(e.agentId)
    } else {
      isInTurn = false
      mainDoing = null
      announce($)
      await settleLive($, isAnimated)
      await saveGrowth($)
      aside(refreshDetail($))
      if (e.reason === 'answer') await save($, previous => ({ ...previous, hasNoQuota: previous.windows.length === 0 }))
      const hasFailed = e.reason === 'error' || e.reason === 'refusal'
      if (hasFailed) await enter($, 'failed')
      else if (isAnimated) await enter($, e.reason === 'aborted' ? 'idle' : 'done')
      const model = e.usage?.model
      if (model) await changeModel($, model, isAnimated)
      await refreshContextLimit($)
    }
    return r
  })

  // A rewind, a resume or a branch swaps the conversation: the count starts again from a local estimate of the new one.
  on('session.load', async ($, e, next) => {
    const r = await next(e)
    if (r.skip !== undefined) return r
    await restoreCarried($, isAnimated)
    await closeDetail($)
    forgetLive()
    let context: ContextUsage | null = null
    try {
      // neither an id nor messages: a new, empty conversation
      if (e.id !== undefined || e.messages) context = loadedContext((await $.session.usage({ breakdown: 'summary' })).context)
    } catch {
      context = null
    }
    await update($, live, () => null)
    await save($, previous => ({ ...previous, growth: null, endedAt: null, context }))
    await armExpiry($, isAnimated)
    await armCache($)
    return r
  })

  // A /clear ends the conversation and no session.start follows it: forget what belonged to it, keep the quota.
  on('session.end', async ($, e, next) => {
    await stopDemo($)
    sleep()
    stopWaits()
    await saveSpent($)
    await leaveOthers($)
    mainDoing = null
    await closeDetail($)
    forgetLive()
    compactions = 0
    isInTurn = false
    if (e.reason === 'unload') {
      for (const one of [shareTimer, watchTimer]) one?.cancel()
      shareTimer = null
      watchTimer = null
    }
    if (e.reason !== 'unload') {
      await update($, effects, () => [])
      await update($, activity, () => IDLE)
      await update($, live, () => null)
      if (e.reason === 'clear') {
        // what runs in the background outlives the conversation that started it
        await update($, work, forgiven)
        if (isAnimated && agentsOf(await read($, work)).length) wake($)
      } else {
        for (const one of [spawned, begun, pulse]) one.clear()
        await update($, work, () => NONE)
      }
      await save($, previous => ({ ...previous, growth: null, endedAt: null, context: null, cacheExpiresAt: null, recacheTokens: null, coldTokens: null }))
      if (e.reason === 'clear' || e.reason === 'resume') {
        await armExpiry($, isAnimated)
        armRise($)
        await carryOver($)
      }
    }
    return next(e)
  })

  // A change through /model, /effort or the settings, before the next response.
  on('config.set', async ($, e, next) => {
    const r = await next(e)
    const value = typeof e.value === 'string' && e.value !== '' ? e.value : null
    if (e.key === 'model') await changeModel($, value, isAnimated)
    if (e.key === 'effortLevel' || e.key === 'effort') await save($, previous => ({ ...previous, effort: value }))
    if (e.key === 'language') {
      const locale = await detectLocale($, options.language)
      await save($, previous => ({ ...previous, locale }))
    }
    // the model and the compaction settings both move the context limit
    await refreshContextLimit($)
    return r
  })

  // Open and close the rows under the band, with a draft in the box or not. The key does not wait for the measurement.
  on('ui.key', { component: 'Prompt', key: 'ctrl+x l' }, async ($, e, next) => {
    if (await read($, isOff)) return next(e)
    aside(toggleDetail($, 'context'))
    return {}
  })
  on('ui.key', { component: 'Prompt', key: 'ctrl+x j' }, async ($, e, next) => {
    if (await read($, isOff)) return next(e)
    aside(toggleDetail($, 'work'))
    return {}
  })
  on('ui.key', { component: 'Prompt', key: 'ctrl+x u' }, async ($, e, next) => {
    if (await read($, isOff)) return next(e)
    aside(toggleDetail($, 'spend'))
    return {}
  })

  // Esc ends the demo, and does what it always does otherwise.
  on('ui.key', { component: 'Prompt', key: 'escape' }, async ($, e, next) => {
    if (demoSince === null) return next(e)
    await stopDemo($)
    return {}
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const held = await read($, reading)
    // read before anything can leave: a demo starts on a band that is off as well, and this is what draws it
    await read($, tick)
    // a demo draws its scene in place of what the session holds, off or not, and leaves all of it as it is
    const scene = e.props.hasSurvey ? null : await demoScene($, held)
    const data = scene ? scene.data : held
    if (e.props.hasSurvey || data === null || (!scene && (await read($, isOff)))) return next(e)

    const { Box, Button, Text } = $.ui.resolve(e)
    // elsewhere a Button is drawn as a native one; in a demo nothing opens
    const isClickable = e.surface === 'terminal' && !scene
    const now = await $.clock.now()
    const state = scene ? scene.state : await read($, activity)
    // with the animations off a demo keeps the ✦, which is a sign and not a movement
    const running = (scene ? scene.effects.filter(one => isAnimated || one.kind === 'fresh') : await read($, effects)).filter(one => isRunning(one, now))
    const t = messagesFor(data)
    const isWorking = state.phase === 'working'
    const isCompacting = state.phase === 'compacting'
    const jobs: Work = scene ? scene.jobs : await read($, work)
    const open = scene ? (e.surface === 'terminal' ? scene.open : null) : isClickable ? await read($, detail) : null
    const caption = scene ? scene.caption : ''
    const shownState = shownActivity(state, jobs, now)
    const atWork = agentsOf(jobs).length
    const failures = jobs.failed.filter(one => one.kind === 'agent').length
    const failCount = failures ? `✗${failures}` : ''
    const agentCount = atWork ? `×${atWork}` : ''
    const waitingNow = scene ? scene.waiting : await read($, waiting)
    const waitCount = waitingNow ? `◆${waitingNow}` : ''
    const mark = scene ? scene.mark : ''
    const marks = [agentCount, failCount, waitCount].filter(Boolean).join(' ')
    // agents spend the quota, not this conversation's context
    const hasTip = (id: string) => isAnimated && isTipOn(id === 'context' ? state : shownState, now)
    const hasFailed = state.phase === 'failed' && isActive(state, now)

    const change = running.find(one => one.kind === 'model')
    const nameParts =
      change?.kind === 'model'
        ? morphFrame({ from: change.from, to: change.to, step: morphStep(change, now) })
        : [{ text: modelName(data.model, t), isParticle: false }]
    const effort = effortLabel(data.effort, t)
    // the model of the conversation, in the color of its family
    const tone = modelColor(data.model)

    const item = (id: string, label: string, percent: number, isLive = false) => {
      const move = running.find(one => one.kind === 'level' && one.id === id)
      const from = move?.kind === 'level' ? move.from : percent
      const isRising = move?.kind === 'level' && move.to > move.from
      // the live count already climbs by itself; only its fall is played
      const shown = move?.kind === 'level' && (!isLive || !isRising) ? levelAt(move, now) : percent
      const blink = running.find(one => one.kind === 'blink' && one.id === id)
      return {
        id,
        label,
        color: usageColor(Math.round(shown), id === 'context' ? topLevel(data) : 90),
        bar: bar(shown, isRising ? from : shown),
        // as wide as the figure it is going to, so nothing shifts on the way from 9 to 10
        percent: `${String(Math.round(shown)).padStart(String(Math.round(percent)).length, '\u00a0')}%`,
        isRising,
        isBlinking: blink !== undefined && isBlinkOn(blink, now),
        rise: '',
        warning: '',
        warningWord: '',
        unused: '',
        reset: '',
        isFresh: running.some(one => one.kind === 'fresh' && one.id === id),
        tokens: '',
        isTight: false,
      }
    }

    const items = levels(data)
      .filter(level => level.window)
      .map(({ id, percent, window: w }) => {
        const base = item(id, windowName(id, t), percent)
        if (!w) return base
        const eta = paceEta(w, now)
        const unused = unusedShare(w, now)
        // while agents work, all they added; otherwise the last step, for a minute
        const rise = crewRise(jobs, w) || (w.roseAt !== undefined && now - w.roseAt < RISE_VISIBLE_MS ? (w.rise ?? 0) : 0)
        const resetAt = w.resetsAt ? timeLabel(Date.parse(w.resetsAt), now, t) : ''
        return {
          ...base,
          rise: rise > 0 ? `↑${localNumber(rise, t)}` : '',
          // on pace to run out before the reset: say when, in place of the reset
          warning: eta !== null ? runsOutLabel(eta, now, t) : '',
          warningWord: t.runsOut,
          unused: unused !== null ? `◌ ${t.unused.replace('{n}', String(unused))}` : '',
          reset: eta === null && resetAt ? `↺ ${resetAt}` : '',
        }
      })
    const shownLive = scene ? scene.live : await read($, live)
    // the total a request reported is exact; what is counted from the text coming in is not
    const context = liveContext(data, shownLive, !scene && isMeasured && streamed === 0 && shownLive === anchor)
    if (context) {
      const count = contextCount(context, data, t)
      const base = item('context', t.context, context.percent, true)
      items.push(isCompacting ? { ...base, bar: isAnimated ? squeezedBar(context.percent, state, now) : base.bar, tokens: t.compacting } : { ...base, tokens: count.text, isTight: count.isWarning })
    } else if (running.some(one => one.kind === 'level' && one.id === 'context')) {
      // draining after a compaction
      items.push(item('context', t.context, 0))
    }

    const isPending = data.windows.length === 0 && !data.hasNoQuota
    const cacheLeft = data.cacheExpiresAt ? data.cacheExpiresAt - now : 0
    // with the animations off the activity stays idle, and the turn tells by itself
    const isResting = !isWorking && !isCompacting && (scene !== null || !isInTurn)
    const isCounting = isResting && cacheLeft > 0 && cacheLeft <= CACHE_COUNTDOWN_MS
    const cacheText = (hasTokens: boolean) => {
      if (isCounting) {
        const left = `${Math.floor(cacheLeft / 60_000)}:${String(Math.floor((cacheLeft % 60_000) / 1_000)).padStart(2, '0')}`
        const weight = hasTokens && (data.recacheTokens ?? 0) >= COLD_MIN_TOKENS ? ` · ${shortTokens(data.recacheTokens ?? 0, t)}` : ''
        return `◷ ${t.cache} ${left}${weight}`
      }
      return isResting && hasTokens && cacheLeft <= 0 && data.coldTokens ? `❄ ${t.cache} ${shortTokens(data.coldTokens, t)}` : ''
    }

    const warningText = (one: { warning: string; warningWord: string }, hasWord: boolean) =>
      one.warning ? `⚠ ${hasWord ? `${one.warningWord} ` : ''}${one.warning}` : ''

    // 2 cells between groups, 1 inside a group
    const shape = pickFit(e.props.bodyColumns, d => {
      const head = (mark ? cellWidth(mark) + 2 : 0) + 2 + cellWidth(nameParts.map(p => p.text).join('')) + (marks ? 1 + cellWidth(marks) : 0) + (effort ? 4 + cellWidth(effort) : 0)
      const pending = isPending ? 2 + cellWidth(t.quotaPending) : 0
      const cache = cacheText(d.tokens)
      const tail = cache ? 2 + cellWidth(cache) : 0
      return items.reduce((n, one) => {
        const time = one.isFresh ? '✦' : d.resets ? one.reset : ''
        const parts = [one.label, one.percent, one.rise, warningText(one, d.tokens), d.resets ? one.unused : '', time, d.tokens || one.isTight ? one.tokens : '']
        return n + 1 + (d.bars ? CELLS + 1 : 0) + parts.reduce((m, part) => m + (part ? cellWidth(part) + 1 : 0), 0)
      }, head + pending + tail)
    })

    const cache = cacheText(shape.tokens)
    // the rows an item opens; both quota windows open the same ones
    const opens = (id: string): Detail['kind'] | null => (!isClickable ? null : id === 'context' ? 'context' : isSpendWindow(id) ? 'spend' : null)

    // An item as runs of text with a space between them. A Button lays out only text inline, so the bar stays a run of its own.
    const pieces = (one: (typeof items)[number]) =>
      [
        [
          <Text key="label" color={one.color} inverse={one.isBlinking} underline={open !== null && open.kind === opens(one.id)} hover={opens(one.id) ? { underline: true } : undefined}>
            {one.label}
          </Text>,
        ],
        shape.bars
          ? barParts(one.bar, hasTip(one.id)).map(part =>
              part.tone === 'empty' ? (
                <Text key={part.tone} dimColor>
                  {part.text}
                </Text>
              ) : (
                <Text key={part.tone} color={part.tone === 'filled' ? one.color : 'claude'} dimColor={part.tone === 'tip'}>
                  {part.text}
                </Text>
              ),
            )
          : [],
        [
          <Text key="percent" color={one.isRising ? 'claude' : one.color} bold>
            {one.percent}
          </Text>,
        ],
        one.rise ? [one.warning ? <Text key="rise" color="warning">{one.rise}</Text> : <Text key="rise" dimColor>{one.rise}</Text>] : [],
        one.warning ? [<Text key="warning" color="warning">{warningText(one, shape.tokens)}</Text>] : [],
        shape.resets && one.unused ? [<Text key="unused" color="suggestion">{one.unused}</Text>] : [],
        one.isFresh ? [<Text key="fresh" color="success">✦</Text>] : [],
        !one.isFresh && shape.resets && one.reset ? [<Text key="reset" dimColor>{one.reset}</Text>] : [],
        one.isTight
          ? [<Text key="tokens" color="warning">{one.tokens}</Text>]
          : shape.tokens && one.tokens
            ? [<Text key="tokens" dimColor>{one.tokens}</Text>]
            : [],
      ].filter(piece => piece.length > 0)

    const isWorkOpen = open?.kind === 'work'
    const onHover = isClickable ? { underline: true } : undefined
    // the name opens the rows of what is at work, with anything at work or not
    const name = [
      ...nameParts.map((part, i) => (
        <Text key={`name-${i}`} color={part.isParticle ? 'warning' : tone} bold={!part.isParticle} underline={isWorkOpen} hover={onHover}>
          {part.text}
        </Text>
      )),
      ...(marks ? [<Text key="marks" dimColor>{' '}</Text>] : []),
      agentCount ? [<Text key="count" color={tone} underline={isWorkOpen} hover={onHover}>{agentCount}</Text>] : [],
      agentCount && failCount ? [<Text key="space" dimColor>{' '}</Text>] : [],
      failCount ? [<Text key="failed" color="error" underline={isWorkOpen} hover={onHover}>{failCount}</Text>] : [],
      (agentCount || failCount) && waitCount ? [<Text key="space-2" dimColor>{' '}</Text>] : [],
      waitCount ? [<Text key="waiting" color="warning" underline={isWorkOpen} hover={onHover}>{waitCount}</Text>] : [],
    ].flat()

    // the band keeps its row, so the rest never scrolls; on a short terminal the rows take the margin too
    const maxRows = (e.props.maxRows ?? 24) - (caption ? 1 : 0)
    const room = Math.min(open?.kind === 'work' ? WORK_ROWS : DETAIL_ROWS, maxRows - 1)
    const columns = e.props.bodyColumns ?? 80
    const under = (): View => {
      if (open?.kind === 'work') return workRows(jobs, scene ? scene.pulse : pulse, open.peers, t, now, columns, room, isAnimated ? breath(now) : AGENT_ICON)
      if (open?.kind === 'spend') return { rows: spendRows(open.spend, t, now, columns, room, modelName(data.model, t), workingModels(!isResting, jobs, data, t), isAnimated ? breath(now) : AGENT_ICON), breaks: HEADED }
      return { rows: open?.kind === 'context' && context ? lensRows(aheadLens(open.lens, context.tokens - (data.context?.tokens ?? context.tokens)), t, columns, room) : [], breaks: HEADED }
    }
    const view = under()
    const { rows } = view

    const gaps = rowGaps(view, maxRows - 2 - rows.length)

    return (
      <Box flexDirection="column" marginTop={rows.length > 0 && rows.length + 2 > maxRows ? 0 : 1}>
        <Box gap="md">
          {mark ? <Text color="suggestion">{mark}</Text> : null}
          <Box gap="xs">
            <Text color={hasFailed ? 'error' : tone} bold>
              {isAnimated ? icon(shownState, now) : REST_ICON}
            </Text>
            {isClickable ? (
              <Box key="work-hover">
                <Button key="work" plain hover={CALM} onPress={() => toggleDetail($, 'work')}>
                  {name}
                </Button>
              </Box>
            ) : (
              <Box>{name}</Box>
            )}
          </Box>
          {effort ? (
            <Text color="suggestion">
              {effortIcon(data.effort)} {effort}
            </Text>
          ) : null}
          {isPending ? <Text dimColor>{t.quotaPending}</Text> : null}
          {items.map(one => {
            const kind = opens(one.id)
            return kind ? (
              <Box key={`${one.id}-hover`}>
                <Button key={one.id} plain hover={CALM} onPress={() => toggleDetail($, kind)}>
                  {pieces(one).flatMap((piece, i) => (i === 0 ? piece : [<Text key={`space-${i}`} dimColor>{' '}</Text>, ...piece]))}
                </Button>
              </Box>
            ) : (
              <Box key={one.id} gap="xs">
                {pieces(one).map((piece, i) => (piece.length === 1 ? piece[0] : <Box key={`piece-${i}`}>{piece}</Box>))}
              </Box>
            )
          })}
          {cache ? isCounting ? <Text color="warning">{cache}</Text> : <Text dimColor>{cache}</Text> : null}
        </Box>
        {caption ? (
          <Box key="caption">
            <Text color="suggestion">{fit([{ text: `  ${caption}` }], columns).map(one => one.text).join('')}</Text>
          </Box>
        ) : null}
        {rows.map((row, i) => (
          <Box key={`row-${i}`} marginTop={gaps[i] ?? 0}>
            {row.map((one, k) =>
              one.isDim ? (
                <Text key={`part-${k}`} dimColor>
                  {one.text}
                </Text>
              ) : (
                <Text key={`part-${k}`} color={one.color ?? 'text'} bold={one.isBold}>
                  {one.text}
                </Text>
              ),
            )}
          </Box>
        ))}
      </Box>
    )
  })
}
