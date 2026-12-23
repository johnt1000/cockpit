import type { SessionContextBreakdown } from 'claude-code'

import type { Lens, LensPart, Named } from '../types'
import { cellWidth, fixedTokens, isConversation, shortTokens } from './band'
import type { ModelColor } from './band'
import type { Messages } from './i18n'

// Pure logic of the context rows: what fills it, and the names that weigh the most.

const BAR = { min: 12, max: 40 }
const NAME_CELLS = 16
const FREE = '·'
const LIMIT = '┆'

const TOPS = { tools: 3, fixed: 2 }

// a run of text in one tone, for the rows under the band
export type Span = { text: string; color?: ModelColor | 'text' | 'subtle' | 'suggestion' | 'success' | 'warning' | 'error'; isDim?: boolean; isBold?: boolean }

export const spanWidth = (spans: readonly Span[]) => spans.reduce((n, one) => n + cellWidth(one.text), 0)

// At most `columns` wide: what does not fit ends in "…".
export function fit(spans: readonly Span[], columns: number): Span[] {
  if (spanWidth(spans) <= columns) return [...spans]
  if (columns < 1) return []
  const kept: Span[] = []
  let left = columns - 1
  for (const one of spans) {
    let text = ''
    for (const c of one.text) {
      if (cellWidth(c) > left) return [...kept, { ...one, text: `${text}…` }]
      text += c
      left -= cellWidth(c)
    }
    kept.push({ ...one, text })
  }
  return kept
}

// Rows to draw, and the ones that want an empty row above them, the most wanted first.
export type View = { rows: Span[][]; breaks: number[] }
// under a headline, where a bar or a title is followed by a table
export const HEADED = [0, 1]

// Empty rows above each row, as far as there is room to spare.
export function rowGaps(view: View, spare: number): number[] {
  const given = new Set(view.breaks.filter(i => i < view.rows.length).slice(0, Math.max(0, spare)))
  return view.rows.map((_, i) => (given.has(i) ? 1 : 0))
}

// In the order they stand on the bar. The shading tells them apart without the color.
const PARTS: readonly { id: LensPart; glyph: string; color: NonNullable<Span['color']> }[] = [
  { id: 'fixed', glyph: '░', color: 'inactive' },
  { id: 'attachments', glyph: '▒', color: 'inactive' },
  { id: 'messages', glyph: '▓', color: 'inactive' },
  { id: 'tools', glyph: '█', color: 'text' },
]

// An MCP tool is told by its own name: "mcp__server__search" would be cut before it says anything.
export function toolName(name: string): string {
  return fit([{ text: name.replace(/^mcp__.+?__/, '') }], NAME_CELLS).map(one => one.text).join('')
}

// Claude Code estimates an image by the length of its data, a hundred times what it takes: that much is set apart here,
// for the person's messages (under "") and for the results of each tool.
const IMAGE_TOKENS = 1_500
type Block = { type: string; [field: string]: unknown }
export function imageExcess(messages: readonly { content: readonly Block[] }[]): Map<string, number> {
  const excess = new Map<string, number>()
  const names = new Map<unknown, string>()
  const weigh = (blocks: unknown, from: string) => {
    if (!Array.isArray(blocks)) return
    for (const one of blocks as Block[]) {
      const data = one.type === 'image' ? (one.source as { data?: unknown } | undefined)?.data : undefined
      if (typeof data === 'string') excess.set(from, (excess.get(from) ?? 0) + Math.max(0, data.length / 4 - IMAGE_TOKENS))
      if (one.type === 'tool_use') names.set(one.id, String(one.name))
      if (one.type === 'tool_result') weigh(one.content, names.get(one.tool_use_id) ?? '')
    }
  }
  for (const { content } of messages) weigh(content, '')
  return excess
}

// listed among the attachments, and already in the fixed part
const IN_FIXED = new Set(['prompt_snapshot', 'skill_listing', 'agent_listing_delta', 'mcp_instructions_delta', 'instructions'])

// The total is measured and the parts are estimated, most often below what they take: each one is scaled by the same factor,
// so that together they make the conversation.
export function lensOf(b: SessionContextBreakdown | undefined, excess: ReadonlyMap<string, number> = new Map()): Lens | null {
  const fixed = fixedTokens(b)
  if (!b || fixed === null || b.rawMaxTokens <= 0) return null
  const conversation = b.totalTokens - fixed
  // the types of older versions leave the id out
  const categories: readonly { id?: string; kind: string; name: string; tokens: number }[] = b.categories
  const heaviest: Named[] = categories
    .filter(one => one.kind === 'used' && !isConversation(one) && one.tokens > 0)
    .sort((x, y) => y.tokens - x.tokens)
    .slice(0, TOPS.fixed)
    .map(({ name, tokens }) => ({ name, tokens }))
  const base = { window: b.rawMaxTokens, compactAt: b.autoCompactThreshold ?? null }
  const inside = b.messageBreakdown
  if (!inside) return { ...base, parts: { fixed, attachments: 0, messages: conversation, tools: 0 }, tops: { tools: [], fixed: heaviest } }
  const over = (name: string) => excess.get(name) ?? 0
  const calls = inside.toolCallsByType.map(one => ({ name: one.name, tokens: Math.max(0, one.callTokens + one.resultTokens - over(one.name)) }))
  const inTools = [...excess].reduce((n, [name, tokens]) => (name === '' ? n : n + tokens), 0)
  const counted = {
    tools: Math.max(0, inside.toolCallTokens + inside.toolResultTokens - inTools),
    messages: Math.max(0, inside.userMessageTokens - over('')) + inside.assistantMessageTokens,
    attachments: Math.max(0, inside.attachmentTokens - inside.attachmentsByType.reduce((n, one) => (IN_FIXED.has(one.name) ? n + one.tokens : n), 0)),
  }
  const sum = counted.tools + counted.messages + counted.attachments
  const scale = (n: number) => (sum > 0 ? Math.round((n * conversation) / sum) : 0)
  const tools = scale(counted.tools)
  const attachments = Math.min(conversation - tools, scale(counted.attachments))
  const named: Named[] = calls
    .sort((x, y) => y.tokens - x.tokens)
    .slice(0, TOPS.tools)
    .map(one => ({ name: toolName(one.name), tokens: scale(one.tokens) }))
    .filter(one => one.tokens > 0)
  return { ...base, parts: { fixed, attachments, messages: conversation - tools - attachments, tools }, tops: { tools: named, fixed: heaviest } }
}

export const lensTotal = (lens: Lens): number => PARTS.reduce((n, { id }) => n + lens.parts[id], 0)

// What came in since the rows were measured, so that they add up to the count on the band: the words of the conversation go to the
// messages, and the rest is what the tools brought. The next measurement puts it right.
export function grownLens(lens: Lens, total: number, said: number): Lens {
  const ahead = total - lensTotal(lens)
  if (ahead <= 0) return lens
  const words = Math.min(ahead, Math.max(0, Math.round(said - (lens.said ?? said))))
  return { ...lens, parts: { ...lens.parts, messages: lens.parts.messages + words, tools: lens.parts.tools + ahead - words } }
}

// Cells of each part, the free room last. Whatever holds tokens gets one; the largest remainders take what is left.
export function lensCells(lens: Pick<Lens, 'parts' | 'window'>, length: number): number[] {
  const tokens = PARTS.map(({ id }) => lens.parts[id])
  const used = tokens.reduce((n, one) => n + one, 0)
  tokens.push(Math.max(0, lens.window - used))
  const total = Math.max(used, lens.window)
  const shares = tokens.map(one => (one / total) * length)
  const cells = shares.map(share => (share > 0 ? Math.max(1, Math.floor(share)) : 0))
  const spare = () => length - cells.reduce((n, one) => n + one, 0)
  const byRemainder = shares.map((share, i) => ({ i, rest: share >= 1 ? share % 1 : 0 })).sort((a, b) => b.rest - a.rest)
  for (const { i } of byRemainder) if (spare() > 0 && (shares[i] ?? 0) >= 1) cells[i] = (cells[i] ?? 0) + 1
  // the one-cell minimum can overshoot: the widest part pays
  while (spare() !== 0) {
    const widest = cells.indexOf(Math.max(...cells))
    cells[widest] = (cells[widest] ?? 0) + Math.sign(spare())
  }
  return cells
}

// What each part gained since `past`. What it lost is no news.
export function grownSince(lens: Lens, past: Lens): Record<LensPart, number> {
  const of = (id: LensPart): number => Math.max(0, lens.parts[id] - past.parts[id])
  return { fixed: of('fixed'), attachments: of('attachments'), messages: of('messages'), tools: of('tools') }
}
// less than this is the estimates moving
const GREW_MIN = 1_000

function lensBar(lens: Lens, length: number): Span[] {
  const cells = lensCells(lens, length)
  const free = FREE.repeat(cells[PARTS.length] ?? 0)
  // where automatic compaction runs, as long as it is still ahead
  const at = lens.compactAt === null ? -1 : Math.floor((lens.compactAt / lens.window) * length) - (length - free.length)
  const tail: Span[] =
    at < 0 || at >= free.length
      ? [{ text: free, isDim: true }]
      : [{ text: free.slice(0, at), isDim: true }, { text: LIMIT, color: 'text' }, { text: free.slice(at + 1), isDim: true }]
  return [...PARTS.map(({ glyph, color }, i) => ({ text: glyph.repeat(cells[i] ?? 0), color })), ...tail].filter(one => one.text !== '')
}

// The bar with the room left before automatic compaction, then one row for each part, its heaviest names beside it.
// With fewer rows the last parts go; with fewer columns the names go from the end, then the bar shrinks.
export function lensRows(lens: Lens, t: Messages, columns: number, rows: number): Span[][] {
  const used = lensTotal(lens)
  const room = lens.compactAt === null ? 0 : lens.compactAt - used
  const left = room > 0 ? `  ↓~${shortTokens(room, t)}` : ''
  const length = Math.max(BAR.min, Math.min(BAR.max, columns - 2 - cellWidth(left)))
  const bar: Span[] = [{ text: '  ' }, ...lensBar(lens, length), ...(left ? [{ text: left, isDim: true }] : [])]
  const parts = [...PARTS].reverse().filter(({ id }) => lens.parts[id] > 0)
  const nameCells = Math.max(0, ...parts.map(({ id }) => cellWidth(t.lens[id])))
  const figureCells = Math.max(0, ...parts.map(({ id }) => cellWidth(shortTokens(lens.parts[id], t)) + 1))
  const rises = new Map(parts.flatMap(({ id }) => ((lens.grew?.[id] ?? 0) >= GREW_MIN ? [[id, `↑${shortTokens(lens.grew?.[id] ?? 0, t)}`] as const] : [])))
  const riseCells = Math.max(0, ...[...rises.values()].map(cellWidth))
  const body = parts.map(({ id, glyph, color }): Span[] => {
    const name = t.lens[id] + ' '.repeat(nameCells - cellWidth(t.lens[id]))
    const row: Span[] = [{ text: '  ' }, { text: glyph, color }, { text: ` ${name}  ${`~${shortTokens(lens.parts[id], t)}`.padStart(figureCells)}` }]
    const rise = `  ${(rises.get(id) ?? '').padEnd(riseCells)}`
    if (riseCells > 0 && spanWidth(row) + cellWidth(rise) <= columns) row.push({ text: rise, isBold: true })
    const names = id === 'tools' || id === 'fixed' ? lens.tops[id].map(one => `${one.name} ~${shortTokens(one.tokens, t)}`) : []
    while (names.length > 0 && spanWidth(row) + 2 + cellWidth(names.join(' · ')) > columns) names.pop()
    return names.length > 0 ? [...row, { text: `  ${names.join(' · ')}`, isDim: true }] : row
  })
  return [bar, ...body].slice(0, Math.max(0, rows)).map(row => fit(row, columns))
}
