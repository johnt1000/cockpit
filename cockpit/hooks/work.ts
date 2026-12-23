import type { Activity, Doing, Ended, Job, JobKind, Peer, UsageWindow, Wake, Work } from '../types'
import { cellWidth, isActive, isSameWindow, modelName, shortTokens, timeLabel, wakeLabel } from './band'
import type { Messages } from './i18n'
import { fit, toolName } from './lens'
import type { Span, View } from './lens'
import { isHeld } from './peers'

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

export function started(w: Work, job: Job, now: number, windows: UsageWindow[]): Work {
  const isNew = !w.jobs.some(j => j.id === job.id)
  const jobs = [...w.jobs.filter(j => j.id !== job.id), job]
  // its first agents may begin before the workflow is told of
  if (job.kind === 'workflow') return { ...w, jobs: jobs.map(j => (j === job ? { ...j, run: { begun: jobs.filter(one => isOfRun(one, job, jobs)).length, over: 0 } } : j)) }
  if (job.kind !== 'agent') return { ...w, jobs }
  if (isNew) for (const [i, j] of jobs.entries()) if (j.run && isOfRun(job, j, jobs)) jobs[i] = { ...j, run: { ...j.run, begun: j.run.begun + 1 } }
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
    .map(j => (outcome !== 'stopped' && j.run && isOfRun(job, j, w.jobs) ? { ...j, run: { ...j.run, over: j.run.over + 1 } } : j))
  if (outcome === 'stopped') return { ...w, jobs }
  const over = (it: Job, spent: number): Ended => ({ id: it.id, kind: it.kind, label: it.label, at: now, model: it.model, ms: it.startedAt === null ? undefined : now - it.startedAt, tokens: spent })
  const one = over(job, tokens)
  if (outcome === 'failed') return { ...w, jobs, failed: [one, ...w.failed] }
  const last = w.jobs.filter(j => isOfRun(j, job, w.jobs)).map(j => over(j, tokensOf(j.id)))
  return { ...w, jobs, done: [one, ...last, ...doneOf(w, now)] }
}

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

// The list of background tasks, drawn up as a turn ends, has the last word: what it leaves out is over.
// It names a workflow but not its agents, and may miss what began as it was drawn up.
export function settled(w: Work, tasks: readonly { id: string; type: string; description: string; command?: string; name?: string }[], now: number, alive: ReadonlySet<string> | null = null): Work {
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
  for (const { id, type, description, command, name } of tasks) {
    if ((type !== 'shell' && type !== 'monitor' && type !== 'workflow') || jobs.some(j => j.id === id)) continue
    jobs.push({ id, kind: type, label: type === 'workflow' ? clean(name || description) : shellLabel(description, command), startedAt: null, seenAt: now })
  }
  return { ...w, jobs }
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

// Agents keep the icon breathing while the conversation rests; a compaction or a failure still shows over them.
export function shownActivity(activity: Activity, w: Work, now: number): Activity {
  if (!agentsOf(w).length || (activity.phase !== 'done' && isActive(activity, now))) return activity
  return { phase: 'working', since: w.since }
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
const FAILED_MAX = 3
// an agent, when its icon does not move
export const AGENT_ICON = '✶'
// one that spends this much more than the next one stands out
const HEAVY = 1.5
// what runs in the background with no agent of its own to follow, and what only waits for something to happen there
const TASK: Span = { text: '▪' }
const WATCH: Span = { text: '▪', isDim: true }

// `tool` has a column of its own, with `words` beside it; with no tool, the words take both
// `isName`: a folder's name, written as it is; `brief`: what the suffix says with no room for its words
type Row = { mark: Span; isName?: boolean; label: string; model: string; tool: string; words: string; suffix: string; brief?: string; color?: Span['color']; time: string; tokens: number }
const BLANK: Omit<Row, 'mark' | 'label'> = { model: '', tool: '', words: '', suffix: '', time: '', tokens: 0 }

function endedRow(one: Ended, hasFailed: boolean, t: Messages, now: number): Row {
  return {
    mark: hasFailed ? { text: '✗', color: 'error' } : { text: '✓', isDim: true },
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
function jobRow(job: Job, one: Pulse | undefined, isStuck: boolean, beat: string, t: Messages, now: number): Row {
  const step = one ? now - one.since : 0
  return {
    mark: job.kind === 'monitor' ? WATCH : job.kind !== 'agent' ? TASK : isStuck ? { text: '⚠', color: 'warning' } : { text: beat, isDim: true },
    label: job.label,
    model: job.model ? modelName(job.model, t) : '',
    tool: one?.doing?.tool ?? '',
    words: job.kind !== 'agent' ? `${t.work[job.kind]}${job.run?.begun ? ` ${job.run.over}/${job.run.begun}` : ''}` : one ? (one.doing ? one.doing.target : t.work.thinking) : '',
    suffix: step >= 60_000 ? ` · ${age(step)}` : '',
    color: isStuck ? 'warning' : undefined,
    // since it is known, where nobody saw it start: it has been at it for longer, and the first minute of that says nothing
    time: job.startedAt !== null ? age(now - job.startedAt) : now - (job.seenAt ?? now) >= 60_000 ? `~${age(now - (job.seenAt ?? now))}` : '',
    tokens: one?.tokens ?? 0,
  }
}

const countOf = (kind: JobKind, n: number, t: Messages) => t.counts[kind][n === 1 ? 0 : 1].replace('{n}', String(n))

// What it brings is the person's own words, and is not told.
function wakeRow(one: Wake, t: Messages, now: number): Row {
  return { ...BLANK, mark: { text: '☾', color: 'inactive' }, isName: true, label: `${one.isRecurring ? '~' : ''}${wakeLabel(one.at, now, t)}`, words: t.work.wake + (one.isRecurring ? ` · ${t.work.repeats}` : '') }
}

function peerRow(one: Peer, t: Messages, now: number): Row {
  const isWaiting = one.status === 'waiting'
  const row = { ...BLANK, isName: true, label: one.name, model: one.model ? modelName(one.model, t) : '', time: age(now - one.since) }
  // held by the quota: with the sign the band has for when it comes back
  if (one.freeAt !== undefined && isHeld(one, now)) return { ...row, mark: { text: '✗', color: 'error' }, words: `↺ ${timeLabel(one.freeAt, now, t)}` }
  if (one.failedAt !== undefined && one.freeAt === undefined) return { ...row, mark: { text: '✗', color: 'error' }, words: `${t.work.failed} ${timeLabel(one.failedAt, now, t)}`, color: 'error' }
  if (isWaiting) return { ...row, mark: { text: '◆', color: 'warning' }, words: t.work.waiting, color: 'warning' }
  const mark: Span = { text: '▸', isDim: true }
  // its agents go on by themselves
  if (!one.isInTurn) return { ...row, mark, words: one.agents ? countOf('agent', one.agents, t) : '' }
  const crew = one.agents ? { suffix: ` · ${countOf('agent', one.agents, t)}`, brief: ` · ×${one.agents}` } : {}
  return { ...row, mark, tool: one.doing?.tool ?? '', words: one.doing ? one.doing.target : t.work.thinking, ...crew }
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
  const tool = Math.min(TOOL_MAX, widest(one => one.tool))
  const besideTool = (one: Row) => (one.tool ? tool + (one.words || one.suffix ? 2 : 0) : 0)
  const words = Math.min(DOING.max, Math.max(0, ...all.map(one => besideTool(one) + cellWidth(one.words + one.suffix))))
  // what an agent does changes all the time, and the figures beside it stay in place. With none, they stand by the words
  const doing = all.some(one => one.model) ? Math.max(DOING.usual, words) : words
  const full = {
    model: widest(one => one.model) && 2 + widest(one => one.model),
    time: all.some(one => one.time) ? 2 + FIGURE : 0,
    tokens: all.some(one => one.tokens > 0) ? 2 + FIGURE : 0,
  }
  const spare = columns - 6 - full.model - full.time - full.tokens - doing
  const label = Math.min(widest(one => one.label), Math.max(Math.min(LABEL_MAX, Math.floor(columns * 0.4)), spare))
  const left = columns - 4 - label - 2
  // how long an agent has been at its step, and how many another session has, are told before the figures: cut, they would say others
  const whole = Math.max(DOING.min, ...all.map(one => (one.suffix ? besideTool(one) + cellWidth(one.suffix) : 0)))
  // the model gives way to them as well, but not to words that have a shorter form
  const least = Math.max(DOING.besideModel, ...all.map(one => (one.suffix ? besideTool(one) + cellWidth(one.brief ?? one.suffix) : 0)))
  const size = [full, { ...full, model: 0 }, { ...full, model: 0, tokens: 0 }, { model: 0, time: 0, tokens: 0 }].find(
    one => left - one.model - one.time - one.tokens >= Math.min(one.model ? least : one.time ? whole : DOING.min, words),
  )
  const [first = 0, second = 0] = all.map(one => one.tokens).sort((a, b) => b - a)

  return all.map((one): Span[] => {
    const head: Span[] = [{ text: '  ' }, one.mark, { text: ' ' }]
    if (!size) return fit([...head, { text: one.isName ? one.label : capital(one.label) }], columns)
    const room = Math.min(doing, left - size.model - size.time - size.tokens)
    const tone: Pick<Span, 'color' | 'isDim'> = one.color ? { color: one.color } : { isDim: true }
    const spans: Span[] = [...head, { text: padded(one.isName ? one.label : capital(one.label), label) }]
    if (size.model) spans.push({ text: `  ${padded(one.model, size.model - 2)}`, isDim: true })
    spans.push({ text: '  ' })
    const inTool = Math.min(room, besideTool(one))
    if (inTool) spans.push({ text: padded(one.tool, inTool), ...(one.color ? { color: one.color } : {}) })
    const beside = room - inTool
    // the count of another session's agents gives up its words before the file is cut, and what does not fit whole is left out
    const short = one.brief && cellWidth(one.words + one.suffix) > beside ? one.brief : one.suffix
    const suffix = cellWidth(short) <= beside ? short : ''
    spans.push({ text: padded(cut(one.words, beside - cellWidth(suffix)) + suffix, beside), ...tone })
    if (size.time) spans.push({ text: one.time.padStart(size.time), isDim: true })
    if (size.tokens) {
      const isHeavy = one.tokens === first && second > 0 && first >= second * HEAVY
      spans.push({ text: (one.tokens ? shortTokens(one.tokens, t) : '').padStart(size.tokens), ...(isHeavy ? { isBold: true } : { isDim: true }) })
    }
    return fit(spans, columns)
  })
}

// How many of each kind are at work, or have just finished when none is. The tokens stay on the rows: added up,
// they would read as what was spent.
function title(w: Work, t: Messages, now: number): string {
  const isOver = w.jobs.length === 0
  const all = isOver ? doneOf(w, now) : w.jobs
  const counts = (['agent', 'workflow', 'shell', 'monitor'] as const).map(kind => ({ kind, n: all.filter(j => j.kind === kind).length })).filter(one => one.n > 0)
  if (counts.length === 0) return t.work.empty
  return counts.map(one => `${isOver ? '✓ ' : ''}${countOf(one.kind, one.n, t)}`).join(' · ')
}

// A title, then one row for each thing at work: failures first, then what has been still for long, then the wake-ups to come, and at the
// end what has just finished. The other sessions come under them, and keep two rows when there is much to show.
// At most `rows` rows, none wider than `columns`. A single one goes to the first thing: the band itself has the count.
export function workRows(w: Work, pulse: ReadonlyMap<string, Pulse>, peers: readonly Peer[], t: Messages, now: number, columns: number, rows: number, beat = AGENT_ICON, wakes: readonly Wake[] = []): View {
  if (rows < 1) return { rows: [], breaks: [] }
  const dim = (text: string) => fit([{ text: `  ${text}`, isDim: true }], columns)
  const parents = parentsOf(w)
  const isStuck = (j: Job) => j.kind === 'agent' && !parents.has(j.id) && isQuiet(pulse.get(j.id), now)
  // a workflow comes before the agents at work, which are mostly its own, and what only waits comes last
  const rank = (j: Job) => (isStuck(j) ? 0 : { workflow: 1, agent: 2, shell: 3, monitor: 4 }[j.kind])
  const since = (j: Job) => j.startedAt ?? j.seenAt ?? Number.MAX_VALUE
  const jobs = [...w.jobs].sort((a, b) => rank(a) - rank(b) || since(a) - since(b))
  const total = w.failed.length + jobs.length + wakes.length
  const own = [
    ...w.failed.slice(0, FAILED_MAX).map(one => endedRow(one, true, t, now)),
    ...jobs.map(j => jobRow(j, pulse.get(j.id), isStuck(j), beat, t, now)),
    ...wakes.map(one => wakeRow(one, t, now)),
    // news of what is over never takes the place of what goes on
    ...doneOf(w, now).map(one => endedRow(one, false, t, now)),
  ]
  const hidden = w.failed.length - Math.min(w.failed.length, FAILED_MAX)

  const heads = (own.length ? rows > 3 : peers.length === 0) ? 1 : 0
  const kept = peers.length > 0 && rows >= 7 ? 1 + Math.min(2, peers.length) : 0
  const room = rows - heads - kept
  // what is over is dropped without a word
  const counted = total - hidden
  const shown = own.slice(0, (counted > room || hidden > 0) && room > 1 ? room - 1 : room)
  const missing = hidden + Math.max(0, counted - shown.length)
  const more = missing > 0 && room > 1 ? [dim(`+${missing}`)] : []
  const left = rows - heads - shown.length - more.length
  const others = peers.slice(0, Math.max(0, left - 1))

  const lines = table([...shown, ...others.map(one => peerRow(one, t, now))], t, columns)
  const top = [...(heads ? [dim(title(w, t, now))] : []), ...lines.slice(0, shown.length), ...more]
  if (others.length === 0) return { rows: top, breaks: heads ? [0, 1] : [0] }
  const rest = peers.length - others.length
  return { rows: [...top, dim(`${t.work.others}${rest ? ` · +${rest}` : ''}`), ...lines.slice(shown.length)], breaks: [0, ...(top.length ? [top.length] : []), ...(heads && top.length > 1 ? [1] : [])] }
}

// ---------- the turn of the conversation ----------

// What the band says of a response that takes its time: that nothing has come for a while, the tool it waits for, or how long it has been at it.
export type Turn = { isOpen: boolean; doing: Doing | null; startedAt: number; heardAt: number; isStreaming: boolean; toolAt: number | null; tools?: readonly string[] }
const TURN_LONG_MS = 60_000
const SILENCE_MS = 30_000
// a model can think for a good while with nothing told of it: only well past that is it worth a color
const SILENCE_LONG_MS = 3 * 60_000
// these wait for the person, or are counted on their own
const NOT_WAITED = /^(Agent|Task|Workflow|AskUserQuestion|ExitPlanMode|EnterPlanMode)$/
export function turnSign(turn: Turn, now: number): { text: string; isQuiet: boolean; isLong: boolean } | null {
  if (!turn.isOpen) return null
  const quiet = now - turn.heardAt
  if (turn.isStreaming && quiet >= SILENCE_MS) return { text: `… ${age(quiet)}`, isQuiet: true, isLong: quiet >= SILENCE_LONG_MS }
  // of several at once nothing tells which is still running
  const { tools = [] } = turn
  const tool = tools.length > 1 ? '' : (turn.doing?.tool ?? '')
  if (turn.toolAt !== null && tools.some(name => NOT_WAITED.test(name))) return null
  if (turn.toolAt !== null && tool && !NOT_WAITED.test(tool) && now - turn.toolAt >= TURN_LONG_MS) return { text: `${tool} ${age(now - turn.toolAt)}`, isQuiet: false, isLong: false }
  if (turn.toolAt !== null && NOT_WAITED.test(tool)) return null
  return now - turn.startedAt >= TURN_LONG_MS ? { text: age(now - turn.startedAt), isQuiet: false, isLong: false } : null
}

// ---------- what runs in the background ----------

// Commands, and workflows with none of their agents at work to follow: how many, and since when the first of them. A monitor is left out: it waits.
export function tasksOf(w: Work): { count: number; since: number | null; isAbout: boolean } {
  const all = w.jobs.filter(job => job.kind === 'shell' || (job.kind === 'workflow' && !w.jobs.some(one => isOfRun(one, job, w.jobs))))
  const known = all.map(job => ({ at: job.startedAt ?? job.seenAt ?? null, isAbout: job.startedAt === null })).filter((one): one is { at: number; isAbout: boolean } => one.at !== null)
  const first = known.sort((a, b) => a.at - b.at)[0]
  return { count: all.length, since: first?.at ?? null, isAbout: first?.isAbout ?? false }
}
