import type { Activity, Failure, Job, JobKind, UsageWindow, Work } from '../types'
import { cellWidth, isActive, isSameWindow, shortTokens, timeLabel } from './band'
import type { Messages } from './i18n'
import { fit, spanWidth, toolName } from './lens'
import type { Span } from './lens'

// Pure logic of what goes on beside the conversation: agents, background shells and monitors.

export const NONE: Work = { jobs: [], failed: [], from: null, since: 0 }
const GRACE_MS = 2_000
const QUIET_MS = 300_000
const NOTICE = '<task-notification>'

// what an agent does now, and since when; with no tool named, a request is open
export type Pulse = { doing: string | null; since: number; tokens: number; out: number }

// ---------- what starts and ends ----------

export const agentsOf = (w: Work): Job[] => w.jobs.filter(j => j.kind === 'agent')

export function started(w: Work, job: Job, now: number, windows: UsageWindow[]): Work {
  const jobs = [...w.jobs.filter(j => j.id !== job.id), job]
  if (job.kind !== 'agent') return { ...w, jobs }
  return { ...w, jobs, from: w.from ?? windows, since: agentsOf(w).length ? w.since : now }
}

// The same end can be told more than once: only the first one counts. The shells of a workflow's agent end with it, and no
// notice says so; those of any other agent go on.
export function ended(w: Work, id: string, hasFailed: boolean, now: number): Work {
  const job = w.jobs.find(j => j.id === id)
  if (!job) return w
  const jobs = w.jobs.filter(j => j !== job && (j.kind === 'agent' || j.parentId !== id || job.runId === undefined))
  return { ...w, jobs, failed: hasFailed ? [{ id, kind: job.kind, label: job.label, at: now }, ...w.failed] : w.failed }
}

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
export function settled(w: Work, tasks: readonly { id: string; type: string; description: string }[], now: number): Work {
  const listed = new Set(tasks.map(task => task.id))
  const hasRun = tasks.some(task => task.type === 'workflow')
  const stays = (job: Job | undefined, depth = 0): boolean =>
    job !== undefined &&
    depth < 9 &&
    (listed.has(job.id) ||
      (job.startedAt !== null && now - job.startedAt < GRACE_MS) ||
      (job.runId !== undefined && hasRun) ||
      (job.parentId !== undefined && stays(w.jobs.find(j => j.id === job.parentId), depth + 1)))
  const jobs = w.jobs.filter(job => stays(job))
  for (const { id, type, description } of tasks) {
    if ((type !== 'shell' && type !== 'monitor') || jobs.some(j => j.id === id)) continue
    jobs.push({ id, kind: type, label: clean(description), startedAt: null })
  }
  return { ...w, jobs }
}

// The end of a background task, from the notice Claude gets. The event of a monitor has no status: it goes on.
export function noticeEnd(text: string): { id: string; hasFailed: boolean } | null {
  if (!text.trimStart().startsWith(NOTICE)) return null
  const id = /<task-id>([^<]+)<\/task-id>/.exec(text)?.[1]
  const status = /<status>(\w+)<\/status>/.exec(text)?.[1]
  return id && status && status !== 'running' ? { id, hasFailed: status === 'failed' } : null
}

// ---------- what the band shows ----------

// How much a window went up since the agents began; after a reset, all that is in it.
export function crewRise(w: Work, now: UsageWindow): number {
  const from = w.from?.find(one => one.kind === now.kind)
  if (!from) return 0
  const start = isSameWindow(from, now) ? from.percentUsed : 0
  return Math.max(0, Math.round((now.percentUsed - start) * 10) / 10)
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
    .replace(/[\p{Extended_Pictographic}\p{Cf}\uFE0F]/gu, '')
    .replace(/[\s\p{Cc}]+/gu, ' ')
    .trim()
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

// What a call is about, in the words of its input. Never the command or the prompt: they are long, and can hold a secret.
function targetOf(input: unknown): string {
  if (typeof input !== 'object' || input === null) return ''
  const fields = input as Record<string, unknown>
  const key = TARGETS.find(one => typeof fields[one] === 'string' && fields[one] !== '')
  if (!key) return ''
  const value = String(fields[key])
  if (key === 'url') return /^[a-z]+:\/\/(?:[^/?#@]*@)?([^/?#:]+)/i.exec(value)?.[1] ?? ''
  return clean(key === 'file_path' || key === 'notebook_path' ? (value.split(/[\\/]/).pop() ?? '') : value)
}

// The tools an agent has just asked for: the first one with its target, and how many more.
export function doingOf(toolUses: readonly { name: string; input?: unknown }[]): string | null {
  // the engine's own, at the end of a run
  const uses = toolUses.filter(use => use.name !== 'SubagentHandback')
  const first = uses[0]
  if (!first) return null
  const target = targetOf(first.input)
  return `${toolName(first.name)}${target ? ` ${target}` : ''}${uses.length > 1 ? ` +${uses.length - 1}` : ''}`
}

// ---------- the rows ----------

const LABEL_MAX = 28
const DOING = { min: 10, max: 40 }
const FIGURE = 5
const FAILED_MAX = 3
const MARKS: Record<JobKind, Span> = { agent: { text: '●', color: 'claude' }, shell: { text: '▪', color: 'inactive' }, monitor: { text: '▪', color: 'inactive' } }

type Row = { mark: Span; label: string; doing: string; suffix: string; color?: Span['color']; time: string; tokens: number }

const failedRow = (one: Failure, t: Messages, now: number): Row => ({
  mark: { text: '✗', color: 'error' },
  label: one.label,
  doing: `${t.work.failed} ${timeLabel(one.at, now, t)}`,
  suffix: '',
  color: 'error',
  time: '',
  tokens: 0,
})

function jobRow(job: Job, one: Pulse | undefined, isQuiet: boolean, t: Messages, now: number): Row {
  const still = one ? now - one.since : 0
  return {
    mark: MARKS[job.kind],
    label: job.label,
    doing: job.kind === 'agent' ? (one ? (one.doing ?? t.work.thinking) : '') : t.work[job.kind],
    suffix: still >= 60_000 ? ` · ${age(still)}` : '',
    color: isQuiet ? 'warning' : undefined,
    time: job.startedAt === null ? '' : age(now - job.startedAt),
    tokens: one?.tokens ?? 0,
  }
}

const cut = (text: string, columns: number) => fit([{ text }], columns).map(one => one.text).join('')

function padded(text: string, columns: number): string {
  const short = cut(text, columns)
  return short + ' '.repeat(Math.max(0, columns - spanWidth([{ text: short }])))
}

// One row for each thing at work: failures first, then what has been still for long.
// At most `rows` of them, the last one counting what is left out, and none wider than `columns`.
// A single row goes to the first thing: the band itself has the count.
export function workRows(w: Work, pulse: ReadonlyMap<string, Pulse>, t: Messages, now: number, columns: number, rows: number): Span[][] {
  if (rows < 1) return []
  const parents = new Set(agentsOf(w).map(j => j.parentId))
  const isQuiet = (j: Job) => j.kind === 'agent' && !parents.has(j.id) && now - (pulse.get(j.id)?.since ?? now) >= QUIET_MS
  const rank = (j: Job) => (j.kind !== 'agent' ? 2 : isQuiet(j) ? 0 : 1)
  const jobs = [...w.jobs].sort((a, b) => rank(a) - rank(b) || (a.startedAt ?? Number.MAX_VALUE) - (b.startedAt ?? Number.MAX_VALUE))
  const total = w.failed.length + jobs.length
  if (total === 0) return [fit([{ text: `  ${t.work.empty}`, isDim: true }], columns)]
  const entries = [...w.failed.slice(0, FAILED_MAX).map(one => failedRow(one, t, now)), ...jobs.map(j => jobRow(j, pulse.get(j.id), isQuiet(j), t, now))]
  const shown = entries.length === total && total <= rows ? entries : entries.slice(0, Math.max(1, rows - 1))
  const more: Span[][] = shown.length < total && rows > 1 ? [fit([{ text: `  +${total - shown.length}`, isDim: true }], columns)] : []

  const widest = (text: (one: Row) => string) => Math.max(0, ...shown.map(one => cellWidth(text(one))))
  const doing = Math.min(DOING.max, widest(one => one.doing + one.suffix))
  const label = Math.min(LABEL_MAX, Math.floor(columns * 0.4), widest(one => one.label))
  const time = shown.some(one => one.time) ? 2 + FIGURE : 0
  const tokens = shown.some(one => one.tokens > 0) ? 2 + FIGURE : 0
  const left = columns - 4 - label - 2
  // tokens go first, then the time, then what it is doing
  const size = [{ time, tokens }, { time, tokens: 0 }, { time: 0, tokens: 0 }].find(one => left - one.time - one.tokens >= Math.min(DOING.min, doing))
  const top = Math.max(0, ...shown.map(one => one.tokens))
  const hasTop = shown.filter(one => one.tokens > 0).length > 1

  const line = (one: Row): Span[] => {
    const head: Span[] = [{ text: '  ' }, one.mark, { text: ' ' }]
    if (!size) return fit([...head, { text: one.label }], columns)
    const room = Math.min(doing, left - size.time - size.tokens)
    const words = cut(one.doing, room - cellWidth(one.suffix)) + one.suffix
    const spans: Span[] = [...head, { text: padded(one.label, label) }, { text: '  ' }, { text: padded(words, room), ...(one.color ? { color: one.color } : { isDim: true }) }]
    if (size.time) spans.push({ text: one.time.padStart(size.time), isDim: true })
    if (size.tokens) {
      const figure = (one.tokens ? shortTokens(one.tokens, t) : '').padStart(size.tokens)
      spans.push(hasTop && one.tokens === top ? { text: figure, isBold: true } : { text: figure, isDim: true })
    }
    return spans
  }
  return [...shown.map(line), ...more]
}
