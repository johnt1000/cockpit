import type { ModelSpend, Spend, UsageWindow } from '../types'
import { bar, CELLS, RISE_VISIBLE_MS, cellWidth, isAhead, shortTokens, timeLabel, windowName } from './band'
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

// The part one session has in what all of them used since `start`, by weight, from 0 to 100; null with nothing used. Where an older version of the
// mod wrote some of it, with no weight, it goes by the tokens.
export function shareOf(mine: readonly Spent[], all: readonly Spent[], start: number): number | null {
  const isIn = (one: Spent): boolean => one.at >= slotOf(start)
  const isWeighed = all.every(one => !isIn(one) || one.load !== undefined)
  const sum = (list: readonly Spent[]): number => list.filter(isIn).reduce((n, one) => n + (isWeighed ? (one.load ?? 0) * familyWeight(one.model) : one.fresh), 0)
  const total = sum(all)
  return total > 0 ? Math.min(100, (sum(mine) / total) * 100) : null
}

// the same cells as the bars on the band
const BAR = CELLS

// What the figures cover, the windows, then one row for each model with its share of each window.
// A narrow band gives up the bars. With few rows the title goes first; a single one goes to the first model.
// The model of this session stands in the color it has on the band, and what a model gained in the latest burst of work is told beside it for a minute.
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
  const heads = rows > 3 ? 2 : rows > 1 ? 1 : 0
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
      if (hasBars) line.push(...bar(filled).map(({ text, tone }): Span => (tone === 'empty' ? { text, color: 'subtle' } : isMine ? { text, color: 'text' } : { text, isDim: true })), { text: '  ' })
      const figure = (part.figures[k] ?? '').padStart(part.width)
      line.push(filled > 0 ? { text: figure, isBold: true } : { text: figure, isDim: true })
    }
    const rise = one.rise && one.roseAt !== undefined && now - one.roseAt < RISE_VISIBLE_MS ? `  ↑${shortTokens(one.rise, t)}` : ''
    // cut in the middle it would say another figure
    if (rise && spanWidth(line) + cellWidth(rise) <= columns) line.push({ text: rise, isDim: true })
    return fit(line.filter(span => span.text !== ''), columns)
  })
  const more = models.length > shown.length && room > 1 ? [dim(`+${models.length - shown.length}`)] : []
  return [...[title, fit(header, columns)].slice(2 - heads), ...body, ...more]
}
