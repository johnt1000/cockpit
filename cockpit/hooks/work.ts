import type { Activity, Doing, Ended, FlowPhase, Job, JobKind, Peer, PeerJob, Turns, UsageWindow, Wake, Work } from '../types'
import { cellWidth, isActive, isSameWindow, modelName, shortTokens, timeLabel, wakeLabel } from './band'
import type { Messages } from './i18n'
import { fit, toolName } from './lens'
import type { Span, View } from './lens'
import { callOf, isHeld, shortTarget } from './peers'
import { phaseAt } from './phases'
import { messageLine, totalOf } from './spend'

// Pure logic of what goes on beside the conversation: agents, workflows, background shells and monitors.

export const NONE: Work = { jobs: [], failed: [], from: null, since: 0 }
export const GRACE_MS = 2_000
const QUIET_MS = 300_000
// the band speaks of it later than the rows do
const QUIET_ON_BAND_MS = 600_000
// a command may take a little longer than the time it was given to say that it is over
const LATE_MS = 60_000
const NOTICE = '<task-notification>'

// what an agent does now, and since when; with no tool named, a request is open
// `heardAt`: when the model last wrote something in it; `limit`: the time the call it waits for was given
export type Pulse = { doing: Doing | null; since: number; tokens: number; out: number; heardAt?: number; limit?: number }

// The conversation itself, while a turn of it is open: its row is that of an agent.
export type Here = { model: string | null; startedAt: number; pulse: Pulse }

// Silence, and not a long step: an agent that goes on writing, or waits for a command within the time it was given, is at work.
export function isQuiet(one: Pulse | undefined, now: number, after = QUIET_MS): boolean {
  if (!one) return false
  return now - Math.max(one.since, one.heardAt ?? 0) >= Math.max(after, (one.limit ?? 0) + LATE_MS)
}

// ---------- what starts and ends ----------

export const agentsOf = (w: Work): Job[] => w.jobs.filter(j => j.kind === 'agent')

// Whether an agent is of that workflow. The list of background tasks names a workflow without its run: alone, it has every agent no other one has.
export function isOfRun(agent: Job, flow: Job, jobs: readonly Job[]): boolean {
  if (agent.kind !== 'agent' || agent.runId === undefined || flow.kind !== 'workflow') return false
  if (flow.runId !== undefined) return agent.runId === flow.runId
  const flows = jobs.filter(j => j.kind === 'workflow')
  return !flows.some(j => j.runId === agent.runId) && flows.filter(j => j.runId === undefined).length === 1
}

// The count of a workflow once one of its agents has begun or is over, and that of the phase it is of. One with no place in the plan shows that the
// plan is not what runs: from there on the workflow has no phases to tell.
type Run = NonNullable<Job['run']>
function recounted(flow: Job, agent: Job, change: (one: FlowPhase) => FlowPhase, run: Run): Run {
  const { phases, ...rest } = run
  const at = flow.plan && phases ? phaseAt(flow.plan, agent.label) : -1
  return phases && at >= 0 ? { ...rest, phases: phases.map((one, i) => (i === at ? change(one) : one)) } : rest
}
const begunIn = (agent: Job, now: number) => (one: FlowPhase): FlowPhase => ({ ...one, begun: one.begun + 1, since: one.since ?? agent.startedAt ?? now })
const beganIn = (flow: Job, agent: Job, now: number): Run => {
  const run = flow.run ?? { begun: 0, over: 0 }
  return recounted(flow, agent, begunIn(agent, now), { begun: run.begun + 1, over: run.over, ...(run.phases ? { phases: run.phases } : {}) })
}

export function started(w: Work, job: Job, now: number, windows: UsageWindow[]): Work {
  const isNew = !w.jobs.some(j => j.id === job.id)
  // a workflow taken up again is a new task of the same run: it takes the place of the one that was halted
  const isReplaced = (j: Job): boolean => j.id === job.id || (job.kind === 'workflow' && job.runId !== undefined && j.kind === 'workflow' && j.runId === job.runId)
  const jobs = [...w.jobs.filter(j => !isReplaced(j)), job]
  // its first agents may begin before the workflow is told of
  if (job.kind === 'workflow') {
    const fresh: Job = { ...job, run: { begun: 0, over: 0, ...(job.plan ? { phases: job.plan.titles.map(() => ({ begun: 0, over: 0, tokens: 0 })) } : {}) } }
    const flow = jobs.filter(one => isOfRun(one, job, jobs)).reduce((one, agent) => ({ ...one, run: beganIn(one, agent, now) }), fresh)
    return { ...w, jobs: jobs.map(j => (j === job ? flow : j)) }
  }
  if (job.kind !== 'agent') return { ...w, jobs }
  if (isNew) for (const [i, j] of jobs.entries()) if (j.run && isOfRun(job, j, jobs)) jobs[i] = { ...j, run: beganIn(j, job, now) }
  return { ...w, jobs, from: w.from ?? windows, since: agentsOf(w).length ? w.since : now }
}

// The same end can be told more than once: only the first one counts. The shells of a workflow's agent end with it, and no
// notice says so; those of any other agent go on. A workflow takes along the agents it has left: its notice can come before the end of the last
// of them, and one that is stopped says nothing of them.
export type Outcome = 'done' | 'failed' | 'stopped'
export function ended(w: Work, id: string, outcome: Outcome, now: number, tokens = 0, tokensOf: (id: string) => number = () => 0): Work {
  const job = w.jobs.find(j => j.id === id)
  if (!job) return w
  const jobs = w.jobs
    .filter(j => j !== job && (j.kind === 'agent' || j.parentId !== id || job.runId === undefined) && !isOfRun(j, job, w.jobs))
    .map(j => {
      if (!j.run || !isOfRun(job, j, w.jobs)) return j
      // one that was stopped begins again, under another id, if its workflow goes on
      if (outcome === 'stopped') return { ...j, run: recounted(j, job, one => ({ ...one, begun: one.begun - 1 }), { ...j.run, begun: j.run.begun - 1, haltedAt: now }) }
      return { ...j, run: recounted(j, job, one => ({ ...one, over: one.over + 1, tokens: one.tokens + tokens, endedAt: now }), { ...j.run, over: j.run.over + 1 }) }
    })
  if (outcome === 'stopped') return { ...w, jobs }
  const over = (it: Job, spent: number): Ended => ({ id: it.id, kind: it.kind, label: it.label, at: now, model: it.model, ms: it.startedAt === null ? undefined : now - it.startedAt, tokens: spent })
  const one = over(job, tokens)
  if (outcome === 'failed') return { ...w, jobs, failed: [one, ...w.failed] }
  const last = w.jobs.filter(j => isOfRun(j, job, w.jobs)).map(j => over(j, tokensOf(j.id)))
  return { ...w, jobs, done: [one, ...last, ...doneOf(w, now)] }
}

// Claude Code tells a mod of no pause. It stops the agents of the workflow, and begins none: one that goes on is never without them for more than
// a moment.
const HALTED_MS = 10_000
export const isPaused = (flow: Job, w: Work, now: number): boolean =>
  flow.run?.haltedAt !== undefined && now - flow.run.haltedAt >= HALTED_MS && !w.jobs.some(one => isOfRun(one, flow, w.jobs))

// What finished well stays on the rows for a minute.
const DONE_MS = 60_000
export const doneOf = (w: Work, now: number): Ended[] => (w.done ?? []).filter(one => now - one.at < DONE_MS)

// The session rests: no agent is left. Shells and monitors may be.
export const rested = (w: Work): Work => (w.from || agentsOf(w).length ? { ...w, jobs: w.jobs.filter(j => j.kind !== 'agent'), from: null } : w)

// What was at work before the conversation was swapped, beside what began meanwhile.
export const rejoined = (w: Work, before: Work, isAlive: (job: Job) => boolean): Work => ({
  ...w,
  jobs: [...before.jobs.filter(job => isAlive(job) && !w.jobs.some(j => j.id === job.id)), ...w.jobs],
  from: before.from ?? w.from,
  since: before.since || w.since,
})

export const forgiven = (w: Work): Work => (w.failed.length ? { ...w, failed: [] } : w)

// Claude Code lists as a monitor the watch it keeps on an artifact the session published or edited. It waits, for hours, for a comment on
// the page to wake the session: no work of it, and only its address tells it apart from a monitor of the session.
const ARTIFACT_WATCH = /^Live updates for artifact https:\/\//
type Task = { id: string; type: string; description: string; command?: string; name?: string; server?: string; tool?: string }

// The list of background tasks, drawn up as a turn ends, has the last word: what it leaves out is over.
// It names a workflow but not its agents, and may miss what began as it was drawn up.
export function settled(w: Work, all: readonly Task[], now: number, alive: ReadonlySet<string> | null = null): Work {
  const tasks = all.filter(task => !(task.type === 'monitor' && ARTIFACT_WATCH.test(task.description)))
  const watches = all.length - tasks.length
  const listed = new Set(tasks.map(task => task.id))
  const hasRun = tasks.some(task => task.type === 'workflow')
  const stays = (job: Job | undefined, depth = 0): boolean =>
    job !== undefined &&
    depth < 9 &&
    (listed.has(job.id) ||
      (job.kind === 'agent' && alive?.has(job.id) === true) ||
      (job.startedAt !== null && now - job.startedAt < GRACE_MS) ||
      (job.kind === 'agent' && job.runId !== undefined && hasRun) ||
      (job.parentId !== undefined && stays(w.jobs.find(j => j.id === job.parentId), depth + 1)))
  const jobs = w.jobs.filter(job => stays(job))
  for (const { id, type, description, command, name, server, tool } of tasks) {
    const kind = type === 'shell' || type === 'monitor' || type === 'workflow' ? type : type === 'MCP task' ? 'task' : null
    if (!kind || jobs.some(j => j.id === id)) continue
    // a call to a server's tool goes by the names of both: what it was described as can be anything it was asked
    const label = kind === 'workflow' ? clean(name || description) : kind === 'task' ? clean([server, tool].filter(Boolean).join(' ')) || 'MCP' : shellLabel(description, command)
    jobs.push({ id, kind, label, startedAt: null, seenAt: now })
  }
  return { ...w, jobs, watches }
}

// The end of a background task, from the notice Claude gets. The event of a monitor has no status: it goes on.
export function noticeEnd(text: string): { id: string; outcome: Outcome } | null {
  if (!text.trimStart().startsWith(NOTICE)) return null
  const id = /<task-id>([^<]+)<\/task-id>/.exec(text)?.[1]
  const status = /<status>(\w+)<\/status>/.exec(text)?.[1]
  if (!id || !status || status === 'running') return null
  return { id, outcome: status === 'failed' ? 'failed' : status === 'completed' ? 'done' : 'stopped' }
}

// ---------- what the band shows ----------

// How much a window went up since the agents began; after a reset, all that is in it.
export function crewRise(w: Work, now: UsageWindow): number {
  const from = w.from?.find(one => one.kind === now.kind)
  if (!from) return 0
  const start = isSameWindow(from, now) ? from.percentUsed : 0
  return Math.max(0, Math.round((now.percentUsed - start) * 10) / 10)
}

// An agent that waits for one of its own is as quiet as it should be.
const parentsOf = (w: Work): Set<string | undefined> => new Set(agentsOf(w).map(j => j.parentId))

// Of the agents that seem stuck, how long the longest one has been at its step; null with none. It holds up whatever comes after it,
// with a count beside it that looks like health.
export function stuckFor(w: Work, pulse: ReadonlyMap<string, Pulse>, now: number): number | null {
  const parents = parentsOf(w)
  const steps = agentsOf(w).flatMap(({ id }) => {
    const one = pulse.get(id)
    return one && !parents.has(id) && isQuiet(one, now, QUIET_ON_BAND_MS) ? [now - one.since] : []
  })
  return steps.length ? Math.max(...steps) : null
}

// Agents keep the icon breathing while the conversation rests; a compaction or a failure still shows over them. What is over is said to be once
// no workflow of its own goes on. A command left running, as a server, holds nothing back: it has a sign of its own, and the other sessions are told the same.
export function shownActivity(activity: Activity, w: Work, now: number): Activity {
  if (activity.phase !== 'done' && activity.phase !== 'idle') return activity
  if (agentsOf(w).length) return { phase: 'working', since: w.since }
  return isActive(activity, now) && !w.jobs.some(job => job.kind === 'workflow') ? activity : { phase: 'idle', since: activity.since }
}

// ---------- what the other sessions are told ----------

// as many as their rows could ever show
const PUBLISHED_MAX = 30
// a workflow's name is what its script says of itself: one written as a sentence is not told
const FLOW_NAME = /^[\w-]{1,40}$/

// Whether a name is the start of the prompt, as the one Claude Code makes for an agent of a workflow that was given none. A script's own names
// are short: one as long as the made ones, which are cut near 60, is not told either, since the prompt is not always the one that was run.
const MADE_NAME = 50
export const isOfPrompt = (name: string, prompt: string): boolean => name.length >= MADE_NAME || (name !== '' && clean(prompt).startsWith(name))

// What is at work beside the conversation, by the names its own rows have, and nothing of what each one is doing. What gives the figures of the
// summary comes first: the workflows, then what runs with no agent, and the agents last.
export function publishedWork(w: Work, now: number): PeerJob[] {
  const flows = w.jobs.filter(job => job.kind === 'workflow').sort((a, b) => knownSince(a) - knownSince(b))
  const told = (job: Job): PeerJob => ({
    kind: job.kind,
    label: job.kind === 'workflow' ? (FLOW_NAME.test(job.label) ? job.label : '') : job.isPrivate ? '' : shortTarget(job.label),
    ...(knownSince(job) === Number.MAX_VALUE ? {} : { since: knownSince(job) }),
    ...(job.startedAt === null ? { isAbout: true } : {}),
    ...(job.model ? { model: job.model } : {}),
    ...(job.run?.begun ? { over: job.run.over, begun: job.run.begun } : {}),
    ...(job.kind === 'workflow' && isPaused(job, w, now) ? { isPaused: true } : {}),
  })
  const agents = agentsOf(w).sort((a, b) => knownSince(a) - knownSince(b))
  const all = [
    ...flows.map(told),
    ...w.jobs.filter(job => job.kind !== 'agent' && job.kind !== 'workflow').map(told),
    ...agents.map(agent => {
      const flow = flows.findIndex(one => isOfRun(agent, one, w.jobs))
      return flow < 0 ? told(agent) : { ...told(agent), flow }
    }),
  ]
  return all.slice(0, PUBLISHED_MAX)
}

// Since when something has run beside the conversation, agents or not: null with nothing. A workflow that was paused runs nothing.
export function runningSince(w: Work, now: number): number | null {
  const running = w.jobs.filter(job => !(job.kind === 'workflow' && isPaused(job, w, now)))
  return running.length ? Math.min(now, ...running.map(knownSince)) : null
}

// ---------- words ----------

// One line, with nothing in it whose width the terminal and cellWidth could disagree on.
export function clean(text: string): string {
  return text
    // an accent written apart takes no cell of its own, and would be counted as one
    .normalize('NFC')
    .replace(/[\p{Extended_Pictographic}\p{Cf}\uFE0F]/gu, '')
    .replace(/[\s\p{Cc}]+/gu, ' ')
    .trim()
}

// What a shell is called: its description or, with none, the program it runs. Never more of the command, which can hold a
// secret, in the values set before the program too. Claude Code may give the command itself as the description.
// Only what is written plainly is taken apart: a value in any other form is not told from the program, and the shell goes with no name.
const VALUES_SET = /^(?:\w+=(?:"[^"\\]*"|'[^']*'|[^\s"'\\`();&|<>]*)\s+)+/
const PROGRAM = /^[\p{L}\p{N}_.~/\\@:+$-]+$/u
export function shellLabel(description: string | undefined, command: string | undefined): string {
  const [said, run] = [clean(description ?? ''), clean(command ?? '')]
  if (said && said !== run) return said
  const first = run.replace(VALUES_SET, '').split(' ')[0] ?? ''
  return PROGRAM.test(first) ? first : ''
}

// At most 5 cells.
export function age(ms: number): string {
  const s = Math.floor(Math.max(0, ms) / 1_000)
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  return h < 24 ? `${h}h${String(m % 60).padStart(2, '0')}` : `${Math.floor(h / 24)}d`
}

const TARGETS = ['description', 'file_path', 'notebook_path', 'pattern', 'query', 'url'] as const
// The site of an address, and nothing of the name and password that may stand before it: these can hold any character, an @ as well.
// One written in any other way has no site to show.
const SITE = /^[a-z][a-z\d+.-]*:\/\/(?:[^/?#\\]*@)?([\p{L}\p{N}.-]+)(?::\d*)?(?:[/?#\\]|$)/iu
// A tool of a server may take an address where a file's path is asked for, and what follows its last / can hold a key: it is told as any other
// address is. One letter before the colon is a disk of Windows.
const ADDRESS = /^\s*(?!file:)[a-z][a-z\d+.-]+:\/\//i

// What a call is about, in the words of its input. Never the command or the prompt: they are long, and can hold a secret.
// Words the model wrote (a description, a search) can hold a secret: they are shown to the person, and told to no
// other session. A file's name and a site are.
function targetOf(input: unknown): { text: string; isPrivate: boolean } {
  if (typeof input !== 'object' || input === null) return { text: '', isPrivate: false }
  const fields = input as Record<string, unknown>
  const key = TARGETS.find(one => typeof fields[one] === 'string' && fields[one] !== '')
  if (!key) return { text: '', isPrivate: false }
  const value = String(fields[key])
  const isFile = key === 'file_path' || key === 'notebook_path'
  if (key === 'url' || (isFile && ADDRESS.test(value))) return { text: SITE.exec(value)?.[1] ?? '', isPrivate: false }
  return { text: clean(isFile ? (value.split(/[\\/]/).pop() ?? '') : value), isPrivate: !isFile }
}

// The time the calls an agent waits for were given: the longest, since they run together. A server's tool may count in other units.
export function limitOf(toolUses: readonly { name: string; input?: unknown }[]): number | undefined {
  const limits = toolUses.map(({ name, input }) => (name.startsWith('mcp__') ? 0 : Number((input as { timeout?: unknown } | null | undefined)?.timeout))).filter(ms => ms > 0 && Number.isFinite(ms))
  return limits.length ? Math.max(...limits) : undefined
}

// The tools an agent has just asked for: the first one with its target, and how many more.
export function doingOf(toolUses: readonly { name: string; input?: unknown }[]): Doing | null {
  // the engine's own, at the end of a run
  const uses = toolUses.filter(use => use.name !== 'SubagentHandback')
  const first = uses[0]
  if (!first) return null
  const { text, isPrivate } = targetOf(first.input)
  // in brackets: a bare +N is the count of rows that did not fit
  const target = [text, uses.length > 1 ? `(+${uses.length - 1})` : ''].filter(Boolean).join(' ')
  return isPrivate ? { tool: toolName(first.name), target, isPrivate } : { tool: toolName(first.name), target }
}

// ---------- the rows ----------

// as long as there is room, all of it
const LABEL_MAX = 28
const TOOL_MAX = 12
// kept wide, so that the figures stay in place as the words change
const DOING = { min: 10, besideModel: 24, usual: 30, max: 48 }
const FIGURE = 5
// an agent, when its icon does not move
export const AGENT_ICON = '✶'
// one that spends this much more than the next one stands out
const HEAVY = 1.5
// What is alive is lit; what is over, or only waits for something to happen, is dim. This is what runs in the background with no agent of its own
// to follow, and what only waits there
const TASK: Span = { text: '▪' }
const WATCH: Span = { text: '▪', isDim: true }

// `tool` has a column of its own, with `words` beside it; with no tool, the words take both
// `isName`: a folder's name, written as it is; `brief`: what the suffix says with no room for its words
// `isStill`: over, or only waiting; `isWhole`: its words are what it is there for, and the figures of the others go before any of them is cut
// `forms`: the words in fewer and fewer of them, in place of `words`, of which the first that fits is written
// `indent`: how far in it stands, under what it is part of
// `keeps`: of the suffix, what the figures give way to, where that is less than all of it
// `isSum`: its tokens are those of other rows put together, and it is not one to compare them with
type Row = { indent?: number; isSum?: boolean; keeps?: string; mark: Span; forms?: readonly string[]; isName?: boolean; isStill?: boolean; isWhole?: boolean; label: string; model: string; tool: string; words: string; suffix: string; brief?: string; color?: Span['color']; time: string; tokens: number }
const BLANK: Omit<Row, 'mark' | 'label'> = { model: '', tool: '', words: '', suffix: '', time: '', tokens: 0 }

function endedRow(one: Ended, hasFailed: boolean, t: Messages, now: number): Row {
  return {
    mark: hasFailed ? { text: '✗', color: 'error' } : { text: '✓', isDim: true },
    isStill: !hasFailed,
    label: one.label,
    model: one.model ? modelName(one.model, t) : '',
    tool: '',
    words: `${hasFailed ? t.work.failed : t.work.done} ${timeLabel(one.at, now, t)}`,
    suffix: '',
    color: hasFailed ? 'error' : undefined,
    time: one.ms === undefined ? '' : age(one.ms),
    tokens: one.tokens ?? 0,
  }
}

// An agent at work breathes with the band; one silent for long has a ⚠ in place of its icon, and its row in the warning color.
function jobRow(job: Job, one: Pulse | undefined, isStuck: boolean, beat: string, t: Messages, now: number, counted = 0, isHalted = false): Row {
  const step = one ? now - one.since : 0
  return {
    mark: job.kind === 'monitor' || isHalted ? WATCH : job.kind !== 'agent' ? TASK : isStuck ? { text: '⚠', color: 'warning' } : { text: beat },
    isStill: job.kind === 'monitor' || isHalted,
    label: job.label,
    model: job.model ? modelName(job.model, t) : '',
    tool: one?.doing?.tool ?? '',
    words: job.kind !== 'agent' ? `${t.work[job.kind]}${isHalted ? ` · ${t.work.paused}` : job.run?.begun ? ` ${job.run.over}/${job.run.begun}` : ''}` : one ? (one.doing ? one.doing.target : t.work.thinking) : '',
    suffix: step >= 60_000 ? ` · ${age(step)}` : '',
    color: isStuck ? 'warning' : undefined,
    // since it is known, where nobody saw it start: it has been at it for longer, and the first minute of that says nothing
    time: job.startedAt !== null ? age(now - job.startedAt) : now - (job.seenAt ?? now) >= 60_000 ? `~${age(now - (job.seenAt ?? now))}` : '',
    // after a reload it has no pulse until its next request
    tokens: one?.tokens || counted,
  }
}

// How far a phase is. It is over once one after it has begun since its last agent was: until then more of its own may come.
type Stage = 'over' | 'on' | 'ahead'
function stageOf(phases: readonly FlowPhase[], at: number): Stage {
  const one = phases[at]
  if (!one?.begun) return 'ahead'
  const { endedAt } = one
  return one.over >= one.begun && endedAt !== undefined && phases.slice(at + 1).some(it => it.begun > 0 && (it.since ?? 0) >= endedAt) ? 'over' : 'on'
}
const farIn = (one: FlowPhase) => `${one.over}/${one.begun}`

// A phase, under its workflow: one that is over in a single row, with all it took, and one still to come by its name alone.
function phaseRow(title: string, one: FlowPhase, stage: Stage): Row {
  const row: Row = { ...BLANK, indent: 1, isSum: true, mark: stage === 'over' ? { text: '✓', isDim: true } : { text: ' ' }, isStill: stage !== 'on', label: title }
  if (stage === 'ahead') return row
  return { ...row, words: farIn(one), ...(stage === 'over' ? { time: age((one.endedAt ?? 0) - (one.since ?? 0)), tokens: one.tokens } : {}) }
}

const countOf = (kind: JobKind, n: number, t: Messages) => t.counts[kind][n === 1 ? 0 : 1].replace('{n}', String(n))
const KINDS = ['agent', 'workflow', 'shell', 'task', 'monitor'] as const
const kindsOf = (all: readonly { kind: JobKind }[]) => KINDS.map(kind => ({ kind, n: all.filter(one => one.kind === kind).length })).filter(one => one.n > 0)
// how many of each kind there are, in words
export const countsSaid = (all: readonly { kind: JobKind }[], t: Messages): string[] => kindsOf(all).map(one => countOf(one.kind, one.n, t))

// What it brings is the person's own words, and is not told.
function wakeRow(one: Wake, t: Messages, now: number): Row {
  return { ...BLANK, mark: { text: '☾', color: 'inactive' }, isName: true, isStill: true, label: `${one.isRecurring ? '~' : ''}${wakeLabel(one.at, now, t)}`, words: t.work.wake + (one.isRecurring ? ` · ${t.work.repeats}` : '') }
}

// One row for all the artifacts that would wake the session: what tells them apart is an address, too long to say anything.
function watchRow(n: number, t: Messages): Row {
  const label = t.counts.artifact[n === 1 ? 0 : 1].replace('{n}', String(n))
  return { ...BLANK, mark: { text: '☾', color: 'inactive' }, isName: true, isStill: true, label, words: t.work.commented }
}

// `isListed`: what it has at work has its rows right under it, and counting it as well would say it twice
function peerRow(one: Peer, t: Messages, now: number, isListed = false): Row {
  const isWaiting = one.status === 'waiting'
  const row = { ...BLANK, isName: true, label: one.name, model: one.model ? modelName(one.model, t) : '', time: age(now - one.since) }
  // the signs of these are those of this session's own work as well: the row says that it is not, before it says when
  const { elsewhere } = t.needs
  const said = (word: string, at: number) => ({ forms: [`${word} ${timeLabel(at, now, t)} · ${elsewhere}`, `${word} · ${elsewhere}`, elsewhere] })
  if (one.freeAt !== undefined && isHeld(one, now)) {
    const held = t.needs.held.replace('{time}', timeLabel(one.freeAt, now, t))
    return { ...row, isStill: true, mark: { text: '✗', color: 'error' }, forms: [`${held} · ${elsewhere}`, held, elsewhere] }
  }
  if (one.failedAt !== undefined && one.freeAt === undefined) return { ...row, ...said(t.work.failed, one.failedAt), mark: { text: '✗', color: 'error' }, color: 'error' }
  if (one.status === 'finished') return { ...row, ...said(t.work.done, one.since), mark: { text: '✓' } }
  if (isWaiting) return { ...row, isWhole: true, mark: { text: '◆', color: 'warning' }, words: one.asks ? t.needs[one.asks] : t.work.waiting, color: 'warning' }
  const mark: Span = { text: '▸' }
  // how many of each kind it has beside its conversation: in words, or with the signs of the band
  const rest = (one.work ?? []).filter(job => job.kind !== 'agent')
  const lone = rest.filter(job => job.kind !== 'workflow' || (!job.isPaused && !one.work?.some(agent => agent.flow === one.work?.indexOf(job)))).length
  const long = isListed ? '' : [...(one.agents ? [countOf('agent', one.agents, t)] : []), ...countsSaid(rest, t)].join(' · ')
  const short = isListed ? '' : [one.agents ? `×${one.agents}` : '', lone ? `▪${lone}` : ''].filter(Boolean).join(' ')
  // its agents go on by themselves
  if (!one.isInTurn) return { ...row, mark, ...(long ? { forms: [long, short || long] } : {}) }
  // its agents are told before the figures, and its other counts only where they fit
  const crew = long ? { suffix: ` · ${long}`, brief: short ? ` · ${short}` : '', keeps: ` · ${one.agents ? countOf('agent', one.agents, t) : short}` } : {}
  return { ...row, mark, tool: one.doing?.tool ?? '', words: one.doing ? one.doing.target : t.work.thinking, ...crew }
}

// What another session has at work, under its row: each workflow with its agents, its other agents, and what runs with none.
function peerJobRow(job: PeerJob, indent: number, beat: string, t: Messages, now: number): Row {
  const isStill = job.kind === 'monitor' || job.isPaused === true
  const kind = t.work[job.kind]
  return {
    ...BLANK,
    indent,
    mark: isStill ? WATCH : job.kind === 'agent' ? { text: beat } : TASK,
    isStill,
    label: job.label || kind,
    model: job.model ? modelName(job.model, t) : '',
    words: job.kind === 'agent' ? '' : `${kind}${job.isPaused ? ` · ${t.work.paused}` : job.begun ? ` ${job.over ?? 0}/${job.begun}` : ''}`,
    time: job.since === undefined ? '' : `${job.isAbout ? '~' : ''}${age(now - job.since)}`,
  }
}

// Each row starts with a capital, as a line of text does.
const capital = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1)

const cut = (text: string, columns: number) => fit([{ text }], columns).map(one => one.text).join('')

function padded(text: string, columns: number): string {
  const short = cut(text, columns)
  return short + ' '.repeat(Math.max(0, columns - cellWidth(short)))
}

// The rows of one table, in columns as wide as what they hold. A narrow band gives up the model first, then the tokens,
// the time, and what each one is doing.
function table(all: readonly Row[], t: Messages, columns: number): Span[][] {
  const widest = (text: (one: Row) => string): number => Math.max(0, ...all.map(one => cellWidth(text(one))))
  const inset = (one: Row) => 2 * (one.indent ?? 0)
  const tool = Math.min(TOOL_MAX, widest(one => one.tool))
  const besideTool = (one: Row) => (one.tool ? tool + (one.words || one.suffix ? 2 : 0) : 0)
  const words = Math.min(DOING.max, Math.max(0, ...all.map(one => besideTool(one) + cellWidth((one.forms?.[0] ?? one.words) + one.suffix))))
  // what an agent does changes all the time, and the figures beside it stay in place. With none, they stand by the words
  const doing = all.some(one => one.model) ? Math.max(DOING.usual, words) : words
  const full = {
    model: widest(one => one.model) && 2 + widest(one => one.model),
    time: all.some(one => one.time) ? 2 + FIGURE : 0,
    tokens: all.some(one => one.tokens > 0) ? 2 + FIGURE : 0,
  }
  const spare = columns - 6 - full.model - full.time - full.tokens - doing
  const label = Math.min(widest(one => ' '.repeat(inset(one)) + one.label), Math.max(Math.min(LABEL_MAX, Math.floor(columns * 0.4)), spare))
  const left = columns - 4 - label - 2
  // how long an agent has been at its step, and how many another session has, are told before the figures: cut, they would say others
  const asked = Math.max(0, ...all.map(one => (one.isWhole ? cellWidth(one.words) : cellWidth(one.forms?.[1] ?? ''))))
  const whole = Math.max(DOING.min, asked, ...all.map(one => (one.suffix ? besideTool(one) + cellWidth(one.keeps ?? one.suffix) : 0)))
  // the model gives way to them as well, but not to words that have a shorter form
  const least = Math.max(DOING.besideModel, asked, ...all.map(one => (one.suffix ? besideTool(one) + cellWidth(one.brief ?? one.suffix) : 0)))
  const size = [full, { ...full, model: 0 }, { ...full, model: 0, tokens: 0 }, { model: 0, time: 0, tokens: 0 }].find(
    one => left - one.model - one.time - one.tokens >= Math.min(one.model ? least : one.time ? whole : DOING.min, words),
  )
  const [first = 0, second = 0] = all.filter(one => !one.isSum).map(one => one.tokens).sort((a, b) => b - a)

  return all.map((one): Span[] => {
    const head: Span[] = [{ text: ' '.repeat(2 + inset(one)) }, one.mark, { text: ' ' }]
    if (!size) return fit([...head, { text: one.isName ? one.label : capital(one.label), ...(one.isStill ? { isDim: true } : {}) }], columns)
    const room = Math.min(doing, left - size.model - size.time - size.tokens)
    const tone: Pick<Span, 'color' | 'isDim'> = one.color ? { color: one.color } : { isDim: true }
    const spans: Span[] = [...head, { text: padded(one.isName ? one.label : capital(one.label), label - inset(one)), ...(one.isStill ? { isDim: true } : {}) }]
    if (size.model) spans.push({ text: `  ${padded(one.model, size.model - 2)}`, isDim: true })
    spans.push({ text: '  ' })
    const inTool = Math.min(room, besideTool(one))
    if (inTool) spans.push({ text: padded(one.tool, inTool), ...(one.color ? { color: one.color } : {}) })
    const beside = room - inTool
    // the count of another session's agents gives up its words before the file is cut, and what does not fit whole is left out
    const short = one.brief && cellWidth(one.words + one.suffix) > beside ? one.brief : one.suffix
    const suffix = cellWidth(short) <= beside ? short : ''
    const said = one.forms?.find(form => cellWidth(form) <= beside) ?? one.forms?.at(-1) ?? one.words
    spans.push({ text: padded(cut(said, beside - cellWidth(suffix)) + suffix, beside), ...tone })
    if (size.time) spans.push({ text: one.time.padStart(size.time), isDim: true })
    if (size.tokens) {
      const isHeavy = !one.isSum && one.tokens === first && second > 0 && first >= second * HEAVY
      spans.push({ text: (one.tokens ? shortTokens(one.tokens, t) : '').padStart(size.tokens), ...(isHeavy ? { isBold: true } : { isDim: true }) })
    }
    return fit(spans, columns)
  })
}

// The agents of the message that are over: how many finished, of how many in all, and what they took that was new. Null while each of them still
// has its own row, which says as much. What failed has a row that stays, and is in neither figure of the tokens.
export function overOf(w: Work, turns: Turns, now: number): { n: number; all: number; tokens: number } | null {
  const running = new Set(agentsOf(w).map(job => job.id))
  const failed = new Set(w.failed.filter(one => one.kind === 'agent').map(one => one.id))
  const over = Object.entries(turns.loops).filter(([id, one]) => one.agents && one.fresh > 0 && !running.has(id) && !failed.has(id))
  const told = new Set(doneOf(w, now).map(one => one.id))
  if (!over.some(([id]) => !told.has(id))) return null
  const n = over.reduce((sum, [, one]) => sum + (one.isStopped ? 0 : (one.agents ?? 0)), 0)
  const all = over.reduce((sum, [, one]) => sum + (one.agents ?? 0), running.size + failed.size)
  return n > 0 ? { n, all, tokens: over.reduce((sum, [, one]) => sum + one.fresh, 0) } : null
}

// What is over, after what goes on: what finished a moment ago and, once an agent of the message has left, one row for all of them, with those
// still shown under it, and what the conversation took beside them, unless it has its row at the top.
function overRows(w: Work, message: Message | null, hasOwn: boolean, t: Messages, now: number): Row[] {
  const done = doneOf(w, now)
  const rows = done.map(one => endedRow(one, false, t, now))
  const agents = message ? overOf(w, message.turns, now) : null
  if (!message || !agents) return rows
  const said = agents.n === agents.all ? t.counts.finished[agents.n === 1 ? 0 : 1] : t.counts.finishedOf
  const sum: Row = { ...BLANK, mark: { text: '✓', isDim: true }, isStill: true, isSum: true, label: said.replace('{n}', String(agents.n)).replace('{all}', String(agents.all)), tokens: agents.tokens }
  const beside = Object.values(message.turns.loops).reduce((n, one) => n + (one.agents ? 0 : one.fresh), 0)
  const own: Row[] = hasOwn || beside <= 0 ? [] : [{ ...BLANK, mark: { text: ' ' }, isStill: true, isSum: true, label: t.needs.here, tokens: beside }]
  return [...rows.filter((_, i) => done[i]?.kind !== 'agent'), sum, ...rows.flatMap((row, i) => (done[i]?.kind === 'agent' ? [{ ...row, indent: 1 }] : [])), ...own]
}

// How many of each kind are at work, or have just finished when none is, and how many other sessions are at work: those that need
// the person have their rows right under it. The conversation has its
// row and is not counted.
function countsOf(w: Work, peers: number, t: Messages, now: number): string {
  const isOver = w.jobs.length === 0
  const all = isOver ? doneOf(w, now) : w.jobs
  const said = kindsOf(all).map(one => `${isOver ? '✓ ' : ''}${countOf(one.kind, one.n, t)}`)
  if (peers > 0) said.push(t.needs.sessions[peers === 1 ? 0 : 1].replace('{n}', String(peers)))
  return said.join(' · ')
}

// What the person's last message took, the agents it started included. `isOver`: neither the conversation nor an agent is at it any more.
export type Message = { turns: Turns; isOver: boolean }

// The counts, and what the message took as far as it fits. A conversation at work, alone, needs no count.
// `isListed`: each thing has its row, and counting them over the rows would say it twice. With other sessions in the rows, what the message took
// says that it is of this one.
function title(w: Work, peers: readonly Peer[], isInTurn: boolean, message: Message | null, t: Messages, now: number, columns: number, isListed: boolean): string {
  const counts = countsOf(w, peers.filter(one => one.status === 'busy').length, t, now)
  // one that only has something for the person says so in its own row
  const empty = counts || isInTurn || peers.length > 0 || (message && !message.isOver) ? '' : t.work.empty
  const head = isListed ? empty : counts || empty
  const room = columns - (head ? cellWidth(head) + 3 : 0)
  const taken = (cells: number): string => (message ? messageLine(totalOf(message.turns), message.isOver, t, cells) : '')
  const mine = peers.length > 0 ? taken(room - cellWidth(t.needs.here) - 3) : ''
  // on a band too narrow to say whose it is, it is told all the same
  return [head, mine ? `${t.needs.here} · ${mine}` : taken(room)].filter(Boolean).join(' · ')
}

// when it was started or, where nobody saw that, first known
const knownSince = (job: Job): number => job.startedAt ?? job.seenAt ?? Number.MAX_VALUE

// The jobs in the order they are told: what seems stuck, each workflow with its agents, the other agents, commands, and what only waits.
function inOrder(w: Work, isStuck: (job: Job) => boolean): Job[] {
  const flows = w.jobs.filter(j => j.kind === 'workflow').sort((a, b) => knownSince(a) - knownSince(b))
  const rank = (j: Job): number => {
    if (isStuck(j)) return -1
    const flow = flows.findIndex(one => one === j || isOfRun(j, one, w.jobs))
    if (flow >= 0) return j.kind === 'workflow' ? flow : flow + 0.5
    return flows.length + { workflow: 0, agent: 1, shell: 2, task: 2, monitor: 3 }[j.kind]
  }
  return [...w.jobs].sort((a, b) => rank(a) - rank(b) || knownSince(a) - knownSince(b))
}

// What there may be a row for, and which goes first when not all fit: the lower `rank` is the last to go. `of`: the row it is part of, without which
// it is not shown. `isFlow`: a workflow, which says how many of its agents are not. `isElsewhere`: of another session, whose own row has the figures.
// `phase`: how far that phase is, which its workflow says where it has no row; `under`: the row of the phase an agent is of.
// `listed`: the row of another session as it stands when all of `parts`, the rows of what it has at work, are shown.
type Told = { row: Row; rank: number; of?: Told; isFlow?: boolean; isElsewhere?: boolean; phase?: { stage: Stage; said: string }; under?: Told; listed?: Row; parts?: readonly Told[] }
// the first to go: the agents of the other sessions, then the phases of the workflows here, those that are over or to come before the one they
// are at, then their agents, then what else the other sessions run
const DETAIL = { elsewhere: 7, flowAgent: 8, phaseOn: 8.5, phase: 8.6, peerAgent: 9 }

function detailsOf(one: Peer, parent: Told, beat: string, t: Messages, now: number): Told[] {
  const work = one.work ?? []
  const row = (job: PeerJob, indent: number) => peerJobRow(job, indent, beat, t, now)
  const under = (job: PeerJob, indent: number, of: Told, nth: number): Told => ({ row: row(job, indent), rank: (job.kind === 'agent' ? DETAIL.peerAgent : DETAIL.elsewhere) + nth / 1_000, of, isElsewhere: true })
  const isFlowOf = (at: number | undefined) => at !== undefined && work[at]?.kind === 'workflow'
  const flows = work.flatMap((job, at) => {
    if (job.kind !== 'workflow') return []
    const flow: Told = { ...under(job, 1, parent, 0), isFlow: true }
    return [flow, ...work.filter(agent => agent.kind === 'agent' && agent.flow === at).map((agent, nth) => under(agent, 2, flow, nth))]
  })
  const agents = work.filter(job => job.kind === 'agent' && !isFlowOf(job.flow))
  const others = work.filter(job => job.kind !== 'agent' && job.kind !== 'workflow')
  return [...flows, ...agents.map((job, nth) => under(job, 1, parent, nth)), ...others.map(job => under(job, 1, parent, 0))]
}
// of what failed or finished, this many before what is at work
const NEWS_MAX = 3
// of the other sessions at work, where there is room for this many rows
const PEERS_MIN = 2
const ROOMY = 7

// A title, then one row for each thing, in the order of three questions. What needs the person: the other sessions that wait, failed or finished,
// and what failed here. What is at work: what has been still for long, this session, its agents, what runs in the background, the wake-ups to
// come and the other sessions. And what is over.
// At most `rows` rows, none wider than `columns`. Of what does not fit the last row has the number. One thing at work stays from three rows up,
// and then come the sessions that wait, three of those that failed or finished, two of the other sessions at work, the rest of what is at work,
// more of what failed or finished, and what only waits. This session gives its row up before any of that: the band itself is about it. A single
// row goes to the first thing: the band has the count.
export function workRows(w: Work, pulse: ReadonlyMap<string, Pulse>, peers: readonly Peer[], t: Messages, now: number, columns: number, rows: number, beat = AGENT_ICON, wakes: readonly Wake[] = [], here: Here | null = null, message: Message | null = null): View {
  if (rows < 1) return { rows: [], breaks: [] }
  const dim = (text: string) => fit([{ text: `  ${text}`, isDim: true }], columns)
  const parents = parentsOf(w)
  const isStuck = (j: Job) => j.kind === 'agent' && !parents.has(j.id) && isQuiet(pulse.get(j.id), now)
  const calling = (call: ReturnType<typeof callOf>) => peers.filter(one => callOf(one, now) === call)
  const groupsOf = (all: readonly Peer[], rank: (row: Row) => number): Told[] =>
    all.flatMap(one => {
      const row = peerRow(one, t, now)
      const parent: Told = { row, rank: rank(row) }
      const parts = detailsOf(one, parent, beat, t, now)
      // one from before 0.25.0 counts agents that it does not name
      if (parts.length > 0 && (one.work ?? []).filter(job => job.kind === 'agent').length >= one.agents) Object.assign(parent, { parts, listed: peerRow(one, t, now, true) })
      return [parent, ...parts]
    })
  const working = (row: Row): Told => ({ row, rank: row.isStill ? 6 : 4 })
  const jobRowOf = (j: Job) => jobRow(j, pulse.get(j.id), isStuck(j), beat, t, now, message?.turns.loops[j.id]?.all, isPaused(j, w, now))
  const jobs = inOrder(w, isStuck)
  // each workflow is followed by its agents, which stand under it, by phase where its phases are known
  const jobRows = (all: readonly Job[]): Told[] => {
    const flows = all.filter(j => j.kind === 'workflow')
    const flowOf = (j: Job) => (isStuck(j) ? undefined : flows.find(one => isOfRun(j, one, w.jobs)))
    return all.flatMap((j): Told[] => {
      if (j.kind !== 'workflow') return flowOf(j) ? [] : [working(jobRowOf(j))]
      const flow: Told = { ...working(jobRowOf(j)), isFlow: true }
      const agents = all.filter(one => flowOf(one) === j)
      // shared out between the workflows: the first of each stays longest
      const agentRow = (one: Job, under?: Told): Told => ({ row: { ...jobRowOf(one), indent: under ? 2 : 1 }, rank: DETAIL.flowAgent + (agents.indexOf(one) + 1) / 1_000, of: flow, ...(under ? { under } : {}) })
      const { plan, run } = j
      const phases = run?.phases
      if (!plan || !phases?.some(one => one.begun > 0)) return [flow, ...agents.map(one => agentRow(one))]
      return [flow, ...plan.titles.flatMap((title, at) => {
        const one = phases[at] ?? { begun: 0, over: 0, tokens: 0 }
        const stage = stageOf(phases, at)
        const row: Told = { row: phaseRow(title, one, stage), rank: (stage === 'on' ? DETAIL.phaseOn : DETAIL.phase) + at / 1_000, of: flow, phase: { stage, said: `${title} ${farIn(one)}` } }
        return [row, ...agents.filter(agent => phaseAt(plan, agent.label) === at).map(agent => agentRow(agent, row))]
      })]
    })
  }
  let news = 0
  const newsRank = () => (news++ < NEWS_MAX ? 2 : 5)
  const needs: Told[] = [
    ...groupsOf(calling('waiting'), () => 1),
    ...groupsOf(calling('failed'), newsRank),
    ...w.failed.map(one => ({ row: endedRow(one, true, t, now), rank: newsRank() })),
    ...groupsOf(calling('finished'), newsRank),
  ]
  const own: Told[] = here ? [working(jobRow({ id: '', kind: 'agent', label: t.needs.here, startedAt: here.startedAt, model: here.model ?? undefined }, here.pulse, false, beat, t, now, message?.turns.loops.main?.fresh))] : []
  const quiet = calling(null)
  const [busy, held] = [quiet.filter(one => one.status === 'busy'), quiet.filter(one => one.status !== 'busy')]
  let sessions = 0
  const others: Told[] = [...groupsOf(busy, () => (rows >= ROOMY && sessions++ < PEERS_MIN ? 3 : 4)), ...groupsOf(held, row => (row.isStill ? 6 : 4))]
  const waking = [...wakes.map(one => wakeRow(one, t, now)), ...(w.watches ? [watchRow(w.watches, t)] : [])].map(working)
  const over = overRows(w, message, here !== null, t, now)
  const atWork = (hasOwn: boolean): Told[] => [...jobRows(jobs.filter(isStuck)), ...(hasOwn ? own : []), ...jobRows(jobs.filter(j => !isStuck(j))), ...waking, ...others]

  // those that did not fit and no row tells of: a workflow says how many of its agents, and another session's row has its figures
  const lost = (all: readonly Told[], kept: ReadonlySet<Told>) => all.filter(one => !kept.has(one) && !one.isElsewhere && !one.phase && !(one.of && kept.has(one.of))).length
  // Which of them fit, under a title that counts them or does not.
  const laid = (isListed: boolean) => {
    const said = title(w, peers, here !== null, message, t, now, columns - 2, isListed)
    const isAny = needs.length + own.length + atWork(false).length + over.length > 0
    const isHeaded = said !== '' && (isAny ? rows > 3 : true)
    const room = rows - (isHeaded ? 1 : 0)
    // what stands under another row takes no place from this session's
    const isFull = [...needs, ...atWork(true)].filter(one => !one.of).length > room
    const work = atWork(!(isFull && atWork(false).some(one => !one.row.isStill && !one.of)))
    const all = [...needs, ...work]
    const first = room >= 3 ? work.find(one => !one.row.isStill && !one.of) : undefined
    const rankOf = (one: Told): number => (one === first ? 0 : one.rank)
    const ranked = [...all].sort((a, b) => rankOf(a) - rankOf(b))
    let kept = new Set(ranked.slice(0, room))
    if (room > 1 && lost(all, kept) > 0) kept = new Set(ranked.slice(0, room - 1))
    return { said, isHeaded, room, all, kept }
  }
  // the counts come back as soon as something has no row
  const whole = laid(true)
  const { said, isHeaded, room, all, kept } = whole.all.every(one => whole.kept.has(one) || one.isElsewhere || one.phase) ? whole : laid(false)
  const shown = all.filter(one => kept.has(one)).map(one => {
    // the phase it is of has no row
    if (one.under && !kept.has(one.under)) return { ...one.row, indent: 1 }
    if (one.listed && one.parts?.every(it => kept.has(it))) return one.listed
    if (!one.isFlow) return one.row
    const left = all.filter(it => it.of === one && !kept.has(it))
    const hidden = left.filter(it => !it.phase).length
    const words = [one.row.words, ...left.flatMap(it => (it.phase?.stage === 'on' ? [it.phase.said] : [])), ...(hidden > 0 ? [`+${hidden}`] : [])]
    return { ...one.row, words: words.join(' · ') }
  })
  const missing = lost(all, kept)
  const top = isHeaded ? [dim(said)] : []
  // news of what is over never takes the place of what goes on, and is dropped without a word
  const lines = table([...shown, ...(missing > 0 ? [] : over.slice(0, room - shown.length))], t, columns)
  const asking = needs.filter(one => kept.has(one)).length
  return {
    rows: [...top, ...lines, ...(missing > 0 && room > 1 ? [dim(`+${missing}`)] : [])],
    breaks: [0, ...(asking > 0 && asking < lines.length ? [top.length + asking] : []), ...(isHeaded && lines.length > 0 ? [1] : [])],
  }
}

// ---------- the turn of the conversation ----------

// What the band says of the response coming in: that nothing has come for a while, or the tool it waits for.
export type Turn = { isOpen: boolean; doing: Doing | null; startedAt: number; heardAt: number; isStreaming: boolean; toolAt: number | null; tools?: readonly string[] }
export type Sign = { text: string; isQuiet: boolean; isLong: boolean }
// most tools are over sooner, and would only flicker
export const TOOL_SHOWN_MS = 5_000
const SILENCE_MS = 30_000
// with nothing that moves it is looked at once a minute: from here on nothing came between two looks
const SILENCE_STILL_MS = 90_000
// a model can think for a good while with nothing told of it: only well past that is it worth a color
const SILENCE_LONG_MS = 3 * 60_000
// these wait for the person, or are counted on their own
const NOT_WAITED = /^(Agent|Task|Workflow|AskUserQuestion|ExitPlanMode|EnterPlanMode)$/
// `isStill`: with nothing that moves the seconds would stand still, and a silence takes longer to be known
export function turnSign(turn: Turn, now: number, t: Messages, isStill = false): Sign | null {
  if (!turn.isOpen) return null
  const quiet = now - turn.heardAt
  if (turn.isStreaming) return quiet >= (isStill ? SILENCE_STILL_MS : SILENCE_MS) ? { text: `… ${age(quiet)}`, isQuiet: true, isLong: quiet >= SILENCE_LONG_MS } : null
  const { tools = [], doing, toolAt } = turn
  if (toolAt === null || !doing || now - toolAt < TOOL_SHOWN_MS || [doing.tool, ...tools].some(name => NOT_WAITED.test(name))) return null
  // of several at once nothing tells which is still running
  const tool = new Set(tools).size > 1 ? t.lens.tools : cut(doing.tool, TOOL_MAX)
  return { text: isStill && now - toolAt < 60_000 ? tool : `${tool} ${age(now - toolAt)}`, isQuiet: false, isLong: false }
}

// The row of the conversation among what is at work, or null with no turn open. Its step is the tool it waits for, or the model since it was last
// heard.
export const hereOf = (turn: Turn, model: string | null): Here | null =>
  turn.isOpen ? { model, startedAt: turn.startedAt, pulse: { doing: turn.doing, since: turn.toolAt ?? turn.heardAt, tokens: 0, out: 0 } } : null

// ---------- what goes on beside it ----------

type Crew = { count: number; since: number | null; isAbout: boolean }
// how many, and since when the first of them
function crewOf(all: readonly Job[]): Crew {
  const known = all.map(job => ({ at: job.startedAt ?? job.seenAt ?? null, isAbout: job.startedAt === null })).filter((one): one is { at: number; isAbout: boolean } => one.at !== null)
  const first = known.sort((a, b) => a.at - b.at)[0]
  return { count: all.length, since: first?.at ?? null, isAbout: first?.isAbout ?? false }
}

// What runs in the background with no agent to follow: commands, monitors, tasks, and workflows with none of their agents at work.
export const tasksIn = (w: Work, now: number): Job[] =>
  w.jobs.filter(job => job.kind !== 'agent' && (job.kind !== 'workflow' || (!w.jobs.some(one => isOfRun(one, job, w.jobs)) && !isPaused(job, w, now))))
export const tasksOf = (w: Work, now: number): Crew => crewOf(tasksIn(w, now))

// For how long, as the band writes it: from a minute on, with a space before it.
export const crewAge = ({ since, isAbout }: Crew, now: number): string => (since !== null && now - since >= 60_000 ? ` ${isAbout ? '~' : ''}${age(now - since)}` : '')

export const agentsAge = (w: Work, now: number): string => crewAge(crewOf(agentsOf(w)), now)
