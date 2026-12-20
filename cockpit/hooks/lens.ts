import type { SessionContextBreakdown } from 'claude-code'

import type { Lens, LensPart, Named } from '../types'
import { cellWidth, fixedTokens, shortTokens } from './band'
import type { Messages } from './i18n'

// Pure logic of the context rows: what fills it, and the names that weigh the most.

const BAR = { min: 12, max: 40 }
const NAME_CELLS = 16
const FREE = '·'
const LIMIT = '┆'

const TOPS = { tools: 3, fixed: 2 }

// a run of text in one tone, for the rows under the band
export type Span = { text: string; color?: 'claude' | 'suggestion' | 'success' | 'inactive' | 'warning' | 'error'; isDim?: boolean; isBold?: boolean }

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

// In the order they stand on the bar. The shading tells them apart without the color.
const PARTS: readonly { id: LensPart; glyph: string; color: NonNullable<Span['color']> }[] = [
  { id: 'fixed', glyph: '░', color: 'inactive' },
  { id: 'attachments', glyph: '▒', color: 'success' },
  { id: 'messages', glyph: '▓', color: 'suggestion' },
  { id: 'tools', glyph: '█', color: 'claude' },
]

// An MCP tool is told by its own name: "mcp__server__search" would be cut before it says anything.
export function toolName(name: string): string {
  return fit([{ text: name.replace(/^mcp__.+?__/, '') }], NAME_CELLS).map(one => one.text).join('')
}

// Claude Code also counts as attachments what the fixed part already holds (the system prompt, the list of skills).
// So tools and messages are taken as they come, and attachments are what is left of the conversation.
export function lensOf(b: SessionContextBreakdown | undefined): Lens | null {
  const fixed = fixedTokens(b)
  if (!b || fixed === null || b.rawMaxTokens <= 0) return null
  const conversation = b.totalTokens - fixed
  // the types of older versions leave the id out
  const categories: readonly { id?: string; kind: string; name: string; tokens: number }[] = b.categories
  const heaviest: Named[] = categories
    .filter(one => one.kind === 'used' && one.id !== 'messages' && one.tokens > 0)
    .sort((x, y) => y.tokens - x.tokens)
    .slice(0, TOPS.fixed)
    .map(({ name, tokens }) => ({ name, tokens }))
  const base = { window: b.rawMaxTokens, compactAt: b.autoCompactThreshold ?? null }
  const inside = b.messageBreakdown
  if (!inside) return { ...base, parts: { fixed, attachments: 0, messages: conversation, tools: 0 }, tops: { tools: [], fixed: heaviest } }
  const counted = {
    tools: inside.toolCallTokens + inside.toolResultTokens,
    messages: inside.userMessageTokens + inside.assistantMessageTokens,
  }
  const sum = counted.tools + counted.messages
  const scale = (n: number) => Math.round(sum > conversation ? (n * conversation) / sum : n)
  const tools = scale(counted.tools)
  const messages = Math.min(conversation - tools, scale(counted.messages))
  const named: Named[] = inside.toolCallsByType
    .slice(0, TOPS.tools)
    .map(one => ({ name: toolName(one.name), tokens: scale(one.callTokens + one.resultTokens) }))
    .filter(one => one.tokens > 0)
  return { ...base, parts: { fixed, attachments: conversation - tools - messages, messages, tools }, tops: { tools: named, fixed: heaviest } }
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

function lensBar(lens: Lens, length: number): Span[] {
  const cells = lensCells(lens, length)
  const free = FREE.repeat(cells[PARTS.length] ?? 0)
  // where automatic compaction runs, as long as it is still ahead
  const at = lens.compactAt === null ? -1 : Math.floor((lens.compactAt / lens.window) * length) - (length - free.length)
  const tail: Span[] =
    at < 0 || at >= free.length
      ? [{ text: free, isDim: true }]
      : [{ text: free.slice(0, at), isDim: true }, { text: LIMIT, color: 'warning' }, { text: free.slice(at + 1), isDim: true }]
  return [...PARTS.map(({ glyph, color }, i) => ({ text: glyph.repeat(cells[i] ?? 0), color })), ...tail].filter(one => one.text !== '')
}

// The bar with the room left before automatic compaction, then one row for each part, its heaviest names beside it.
// With fewer rows the last parts go; with fewer columns the names go from the end, then the bar shrinks.
export function lensRows(lens: Lens, t: Messages, columns: number, rows: number): Span[][] {
  const used = PARTS.reduce((n, { id }) => n + lens.parts[id], 0)
  const room = lens.compactAt === null ? 0 : lens.compactAt - used
  const left = room > 0 ? `  ↓~${shortTokens(room, t)}` : ''
  const length = Math.max(BAR.min, Math.min(BAR.max, columns - 2 - cellWidth(left)))
  const bar: Span[] = [{ text: '  ' }, ...lensBar(lens, length), ...(left ? [{ text: left, isDim: true }] : [])]
  const parts = [...PARTS].reverse().filter(({ id }) => lens.parts[id] > 0)
  const nameCells = Math.max(0, ...parts.map(({ id }) => cellWidth(t.lens[id])))
  const figureCells = Math.max(0, ...parts.map(({ id }) => cellWidth(shortTokens(lens.parts[id], t)) + 1))
  const body = parts.map(({ id, glyph, color }): Span[] => {
    const name = t.lens[id] + ' '.repeat(nameCells - cellWidth(t.lens[id]))
    const row: Span[] = [{ text: '  ' }, { text: glyph, color }, { text: ` ${name}  ${`~${shortTokens(lens.parts[id], t)}`.padStart(figureCells)}` }]
    const names = id === 'tools' || id === 'fixed' ? lens.tops[id].map(one => `${one.name} ~${shortTokens(one.tokens, t)}`) : []
    while (names.length > 0 && spanWidth(row) + 2 + cellWidth(names.join(' · ')) > columns) names.pop()
    return names.length > 0 ? [...row, { text: `  ${names.join(' · ')}`, isDim: true }] : row
  })
  return [bar, ...body].slice(0, Math.max(0, rows)).map(row => fit(row, columns))
}
