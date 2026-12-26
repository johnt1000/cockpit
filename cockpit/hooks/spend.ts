import type { Loop, ModelSpend, Spend, Spending, Turns, UsageWindow } from '../types'
import { bar, CELLS, COLD_MIN_TOKENS, cellWidth, isAhead, RISE_VISIBLE_MS, shortTokens, timeLabel, windowName } from './band'
import type { Messages } from './i18n'
import { fit, spanWidth } from './lens'
import type { Span } from './lens'
import { SLOT_MS, WEEK_MS, windowDuration } from './pace'

// Pure logic of what each model used. Claude Code gives a mod the quota as a whole, so every session
// writes down the tokens of its own requests, and the rows add up what the sessions of this machine wrote.

// `fresh` is what the model read for the first time or wrote. What it reads again from the prompt cache is left out of the figures: there
// is far more of it, and it weighs far less.
// `load` is what all of it weighs, that included, as Claude Code itself counts for the shares it tells in /usage: against a token read from
// the cache, one read for the first time weighs 10, one written to the cache 12.5 and one the model writes 50. The family weighs on top, as
// the rows are drawn. Anthropic does not say how a plan counts them: it sets the order and the bars, and no figure says it.
export type Spent = { at: number; model: string; fresh: number; load?: number }
type Usage = { model?: string; input_tokens?: number | null; output_tokens?: number | null; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null }
const WEIGHT = { read: 1, input: 10, written: 12.5, output: 50 }
// what a token of each family weighs, by the same count; of any other as much as of Sonnet
const FAMILY_WEIGHTS: readonly [RegExp, number][] = [[/fable/i, 10], [/opus/i, 5], [/haiku/i, 1]]
const familyWeight = (model: string): number => FAMILY_WEIGHTS.find(([family]) => family.test(model))?.[1] ?? 3

// Requests are added up in slots of ten minutes, and forgotten once the longest window is past them.
const slotOf = (at: number) => at - (at % SLOT_MS)
const KEEP_MS = WEEK_MS + SLOT_MS
export const SPEND_PREFIX = 'spend:'
// the entry of the sessions that went silent, which is no session
export const PAST = 'past'

export function toSpent(usage: Usage | null | undefined, model: string, now: number): Spent | null {
  if (!usage) return null
  const input = usage.input_tokens ?? 0
  const written = usage.cache_creation_input_tokens ?? 0
  const output = usage.output_tokens ?? 0
  const fresh = input + written + output
  const load = Math.round((usage.cache_read_input_tokens ?? 0) * WEIGHT.read + input * WEIGHT.input + written * WEIGHT.written + output * WEIGHT.output)
  return fresh > 0 ? { at: slotOf(now), model: usage.model || model, fresh, load } : null
}

// An older version of the mod wrote no load: a sum with one of those has none either.
function added(a: Spent, b: Spent): Spent {
  const sum: Spent = { at: a.at, model: a.model, fresh: a.fresh + b.fresh }
  return a.load === undefined || b.load === undefined ? sum : { ...sum, load: a.load + b.load }
}

// Both lists as one, with one entry for each model and slot.
export function withSpent(held: readonly Spent[], more: readonly Spent[], now: number): Spent[] {
  const all = new Map<string, Spent>()
  for (const one of [...held, ...more]) {
    if (now - one.at > KEEP_MS || isAhead(one.at, now)) continue
    const id = `${one.at} ${one.model}`
    const past = all.get(id)
    all.set(id, past ? added(past, one) : one)
  }
  return [...all.values()]
}

// What the store holds was written by some version of this mod, not necessarily this one.
export function readSpent(value: unknown): Spent[] {
  if (!Array.isArray(value)) return []
  return (value as (Partial<Spent> | null)[]).flatMap(one =>
    typeof one?.model === 'string' && Number.isFinite(one.at) && Number.isFinite(one.fresh)
      ? [{ at: one.at as number, model: one.model, fresh: one.fresh as number, ...(Number.isFinite(one.load) ? { load: one.load as number } : {}) }]
      : [],
  )
}

export const isSpendWindow = (kind: string): boolean => kind === 'five_hour' || kind === 'seven_day'

// When the window began. One with no reset ahead has not begun: nothing was used in it.
export function windowStart(w: UsageWindow, now: number): number {
  const length = windowDuration(w.kind) ?? 0
  const reset = w.resetsAt ? Date.parse(w.resetsAt) : Number.NaN
  if (!Number.isNaN(reset) && reset > now) return reset - length
  return w.percentUsed > 0 ? now - length : now
}

// One entry for each model, with what it used since each of the starts, in tokens, and its share of all of them by weight. The one that
// weighs most in the last one, the longest, comes first. Two ids of one model (with and without its date) count as one, through the name on
// show. A window that holds something an older version wrote, with no weight, goes by the tokens until that is out of it.
export function sumSpent(all: readonly Spent[], starts: readonly number[], nameOf: (id: string) => string): ModelSpend[] {
  const from = starts.map(slotOf)
  const isWeighed = from.map(start => all.every(one => one.at < start || one.load !== undefined))
  const models = new Map<string, { fresh: number[]; load: number[] }>()
  for (const one of all) {
    const name = nameOf(one.model)
    const past = models.get(name) ?? { fresh: from.map(() => 0), load: from.map(() => 0) }
    const since = (list: number[], more: (i: number) => number) => list.map((n, i) => n + (one.at >= (from[i] ?? 0) ? more(i) : 0))
    const weight = (one.load ?? 0) * familyWeight(one.model)
    models.set(name, { fresh: since(past.fresh, () => one.fresh), load: since(past.load, i => (isWeighed[i] ? weight : one.fresh)) })
  }
  const totals = from.map((_, i) => [...models.values()].reduce((n, one) => n + (one.load[i] ?? 0), 0))
  const last = (one: ModelSpend) => one.share?.at(-1) ?? 0
  return [...models]
    .map(([name, { fresh, load }]) => ({ name, fresh, share: load.map((n, i) => (totals[i] ? (n / (totals[i] ?? 0)) * 100 : 0)) }))
    .filter(one => one.fresh.some(n => n > 0))
    // with the same share, by name: the rows never trade places for nothing
    .sort((a, b) => last(b) - last(a) || a.name.localeCompare(b.name))
}

// the names of the project folders 0.22 and 0.23 kept beside what each session spent: nothing reads them any more
export const FOLDER_PREFIX = 'folder:'

// ---------- what a message took ----------

export const NO_TURNS: Turns = { loops: {} }
// what the engine asks for itself: a summary of the conversation, and the agents of long ago in a message that started very many
export const OTHER = 'other'
// and the agents of long ago among them, told apart so that they are still counted as agents
export const OLD_AGENTS = 'old-agents'
const LOOPS_MAX = 200
// of a size that is only estimated, a cache that falls short by less than this part of it was most likely found whole
const GUESS_SLACK = 0.2
// less than this written again is not worth a word: what the band takes for a cold cache as well
export const AGAIN_MIN = COLD_MIN_TOKENS

// The API says how much was read from the cache and how much was not, and not whether it had been sent before. The size of the request before
// it tells: whatever of that was not found in the cache this time is the same content, sent again. With no request before it, all is new.
export function splitUsage(usage: Usage, held: number | undefined, isGuess = false): Loop {
  const read = usage.cache_read_input_tokens ?? 0
  const sent = (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0)
  const lost = Math.max(0, (held ?? 0) - read)
  const again = isGuess && lost < (held ?? 0) * GUESS_SLACK ? 0 : Math.min(lost, sent)
  const fresh = sent - again + (usage.output_tokens ?? 0)
  // a server that keeps no cache lost none: what is sent with every request is only read again
  const hasCache = read + (usage.cache_creation_input_tokens ?? 0) > 0
  return { fresh, again: hasCache ? again : 0, reread: hasCache ? read : again, held: read + sent || held }
}

const plus = (a: Spending | undefined, b: Spending): Spending => ({ fresh: (a?.fresh ?? 0) + b.fresh, again: (a?.again ?? 0) + b.again, reread: (a?.reread ?? 0) + b.reread })

export function withLoop(turns: Turns, id: string, one: Loop, isAtWork: (id: string) => boolean = () => true, isAgent = false): Turns {
  const past = turns.loops[id]
  const agents = isAgent ? 1 : past?.agents
  const loops = { ...turns.loops, [id]: { ...plus(past, one), held: one.held, all: (past?.all ?? 0) + one.fresh, ...(agents ? { agents } : {}) } }
  // a message can start hundreds of agents: the first of those that are over are told as one
  const kept = ['main', OTHER, OLD_AGENTS, id]
  for (const old of Object.keys(loops).filter(name => !kept.includes(name) && !isAtWork(name)).slice(0, Math.max(0, Object.keys(loops).length - LOOPS_MAX))) {
    const gone = loops[old] as Loop
    const into = gone.agents ? OLD_AGENTS : OTHER
    loops[into] = { ...plus(loops[into], gone), ...(gone.agents ? { agents: (loops[into]?.agents ?? 0) + gone.agents } : {}) }
    delete loops[old]
  }
  return { ...turns, loops }
}

export function withStopped(turns: Turns, id: string): Turns {
  const one = turns.loops[id]
  return one ? { ...turns, loops: { ...turns.loops, [id]: { ...one, isStopped: true } } } : turns
}

// The person wrote: all of it starts over, but for what each one's cache should hold and what an agent took since it began. `stays`: those that
// go on, where not all of them do.
export const restarted = (turns: Turns, stays: (id: string) => boolean = id => id !== OTHER && id !== OLD_AGENTS): Turns => ({
  loops: Object.fromEntries(Object.entries(turns.loops).flatMap(([id, { held, all, agents }]) => (stays(id) ? [[id, { fresh: 0, again: 0, reread: 0, held, all, ...(agents ? { agents } : {}) }]] : []))),
})

// Another conversation, or a shorter one, took the place of this: what it sent last says nothing of what comes next.
export const unheld = (turns: Turns): Turns => (turns.loops.main ? { ...turns, loops: { ...turns.loops, main: { ...turns.loops.main, held: undefined } } } : turns)

export const totalOf = (turns: Turns): Spending => Object.values(turns.loops).reduce<Spending>(plus, { fresh: 0, again: 0, reread: 0 })

// What the message took, in at most `columns`: the parts go one by one, and none is cut. What was found in the cache is left out: it is the
// largest figure by far, and nothing is to be done about it.
export function messageLine(all: Spending, isOver: boolean, t: Messages, columns: number): string {
  if (all.fresh <= 0) return ''
  const of = (text: string, n: number) => text.replace('{n}', shortTokens(n, t))
  const again = all.again >= AGAIN_MIN ? [of(t.message.again, all.again)] : []
  const least = [isOver ? t.message.last : t.message.now, of(t.message.fresh, all.fresh)]
  const lines = [[...least, ...again], least].map(parts => parts.join(' · '))
  return lines.find(line => cellWidth(line) <= columns) ?? ''
}

// ---------- the rows of the models ----------

// the same cells as the bars on the band
const BAR = CELLS

// What the figures cover, the windows, then one row for each model with its share of each window.
// A narrow band gives up the bars. With few rows the title goes first; a single one goes to the first model.
// The model of this session stands out, and what one gained in the latest burst of work is told beside it for a minute.
// A model at work right now, in the conversation or in an agent, breathes as the icon on the band does.
export function spendRows(
  spend: Spend,
  t: Messages,
  now: number,
  columns: number,
  rows: number,
  mine?: string,
  working: ReadonlySet<string> = new Set(),
  beat = '✻',
): Span[][] {
  if (rows < 1) return []
  const { models, windows } = spend
  const dim = (text: string) => fit([{ text: `  ${text}`, isDim: true }], columns)
  const title = dim(t.spend.since.replace('{time}', timeLabel(spend.from, now, t)))
  if (models.length === 0) return [title, dim(t.spend.empty)].slice(-rows)
  const heads = rows > 5 || rows >= models.length + 2 ? 2 : rows > 1 ? 1 : 0
  const room = rows - heads
  const shown = models.slice(0, models.length > room ? Math.max(1, room - 1) : room)

  const widest = (texts: string[]) => Math.max(...texts.map(cellWidth))
  const pad = (text: string, width: number) => text + ' '.repeat(Math.max(0, width - cellWidth(text)))
  const nameCells = widest(shown.map(one => one.name))
  const parts = windows.map((kind, i) => {
    const label = windowName(kind, t)
    const total = models.reduce((n, one) => n + (one.fresh[i] ?? 0), 0)
    const figures = shown.map(one => shortTokens(one.fresh[i] ?? 0, t))
    // the figure is in tokens, the bar is the share by weight
    const filled = shown.map(one => (one.share?.[i] ?? (total > 0 ? ((one.fresh[i] ?? 0) / total) * 100 : 0)))
    return { label, figures, filled, width: widest([label, ...figures]) }
  })
  // one model alone has the whole of them: its bars would say nothing, and read as two windows used up
  const hasBars = models.length > 1 && 4 + nameCells + parts.reduce((n, part) => n + 4 + BAR + 2 + part.width, 0) <= columns
  const header: Span[] = [{ text: `    ${' '.repeat(nameCells)}` }]
  for (const part of parts) header.push({ text: `    ${hasBars ? pad(part.label, BAR + 2 + part.width) : part.label.padStart(part.width)}`, isDim: true })
  const body = shown.map((one, k): Span[] => {
    const isMine = one.name === mine
    const icon: Span = working.has(one.name) ? { text: `${beat} `, isDim: true } : { text: '  ' }
    const name = pad(one.name, nameCells)
    // this session's model stands out, and the others are as quiet as the band
    const line: Span[] = [{ text: '  ' }, icon, isMine ? { text: name, isBold: true } : { text: name, isDim: true }]
    for (const part of parts) {
      const filled = part.filled[k] ?? 0
      line.push({ text: '    ' })
      // the line of the band; a share of the tokens, and no level to warn of
      if (hasBars) line.push(...bar(filled).map(({ text, tone }): Span => (tone === 'empty' ? { text, isDim: true } : isMine ? { text, color: 'text' } : { text, isDim: true })), { text: '  ' })
      const figure = (part.figures[k] ?? '').padStart(part.width)
      line.push(filled > 0 ? { text: figure, isBold: true } : { text: figure, isDim: true })
    }
    const rise = one.rise && one.roseAt !== undefined && now - one.roseAt < RISE_VISIBLE_MS ? `    ↑${shortTokens(one.rise, t)}` : ''
    // cut in the middle it would say another figure
    if (rise && spanWidth(line) + cellWidth(rise) <= columns) line.push({ text: rise, isDim: true })
    return fit(line.filter(span => span.text !== ''), columns)
  })
  const missing = models.length > shown.length ? `+${models.length - shown.length}` : ''
  const more = missing && room > 1 ? [dim(missing)] : []
  // with a single row left for them, the count of the others stands on it
  const last = body.at(-1)
  if (missing && room <= 1 && last && spanWidth(last) + 2 + cellWidth(missing) <= columns) last.push({ text: `  ${missing}`, isDim: true })
  return [...[title, fit(header, columns)].slice(2 - heads), ...body, ...more]
}
