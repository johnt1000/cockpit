import type { SessionContextBreakdown } from 'claude-code'

import type { Lens, LensPart } from '../types'
import { cellWidth, fixedTokens, shortTokens } from './band'
import type { Messages } from './i18n'

// Pure logic of the band's second face: what fills the context, laid out in one row.

export const LENS_MS = 12_000
const BAR = { min: 12, max: 40 }
const NAME_CELLS = 16
const FREE = '·'
const LIMIT = '┆'

export type Span = { text: string; color?: 'claude' | 'suggestion' | 'success' | 'inactive' | 'warning'; isDim?: boolean }

// In the order they stand on the bar. The shading tells them apart without the color.
const PARTS: readonly { id: LensPart; glyph: string; color: NonNullable<Span['color']> }[] = [
  { id: 'fixed', glyph: '░', color: 'inactive' },
  { id: 'attachments', glyph: '▒', color: 'success' },
  { id: 'messages', glyph: '▓', color: 'suggestion' },
  { id: 'tools', glyph: '█', color: 'claude' },
]

// An MCP tool is told by its own name: "mcp__server__search" would be cut before it says anything.
export function toolName(name: string): string {
  const short = name.replace(/^mcp__.+?__/, '')
  if (cellWidth(short) <= NAME_CELLS) return short
  let cut = ''
  for (const c of short) {
    if (cellWidth(cut + c) > NAME_CELLS - 1) break
    cut += c
  }
  return `${cut}…`
}

// Claude Code also counts as attachments what the fixed part already holds (the system prompt, the list of skills).
// So tools and messages are taken as they come, and attachments are what is left of the conversation.
export function lensOf(b: SessionContextBreakdown | undefined, openedAt: number): Lens | null {
  const fixed = fixedTokens(b)
  if (!b || fixed === null || b.rawMaxTokens <= 0) return null
  const conversation = b.totalTokens - fixed
  const base = { openedAt, window: b.rawMaxTokens, compactAt: b.autoCompactThreshold ?? null }
  const inside = b.messageBreakdown
  if (!inside) return { ...base, parts: { fixed, attachments: 0, messages: conversation, tools: 0 }, top: null }
  const counted = {
    tools: inside.toolCallTokens + inside.toolResultTokens,
    messages: inside.userMessageTokens + inside.assistantMessageTokens,
  }
  const sum = counted.tools + counted.messages
  const scale = (n: number) => Math.round(sum > conversation ? (n * conversation) / sum : n)
  const tools = scale(counted.tools)
  const messages = Math.min(conversation - tools, scale(counted.messages))
  const top = inside.toolCallsByType[0]
  const topTokens = top ? scale(top.callTokens + top.resultTokens) : 0
  return {
    ...base,
    parts: { fixed, attachments: conversation - tools - messages, messages, tools },
    top: top && topTokens > 0 ? { name: toolName(top.name), tokens: topTokens } : null,
  }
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

export const spanWidth = (spans: readonly Span[]) => spans.reduce((n, one) => n + cellWidth(one.text), 0)

// At most `columns` wide. It gives up the heaviest tool, then the figures, then the bar, then the words.
export function lensRow(lens: Lens, t: Messages, columns: number): Span[] {
  const legend = (hasTop: boolean, hasFigures: boolean): Span[] =>
    [...PARTS].reverse().flatMap(({ id, glyph, color }) => {
      if (lens.parts[id] <= 0) return []
      const figure = hasFigures ? ` ~${shortTokens(lens.parts[id], t)}` : ''
      const top = hasTop && id === 'tools' && lens.top ? ` (${lens.top.name} ~${shortTokens(lens.top.tokens, t)})` : ''
      return [{ text: `  ${glyph}`, color }, { text: ` ${t.lens[id]}${figure}${top}`, isDim: true }]
    })
  for (const words of [legend(true, true), legend(false, true), legend(false, false)]) {
    const room = columns - spanWidth(words) - 2
    if (room >= BAR.min) return [{ text: '  ', isDim: true }, ...lensBar(lens, Math.min(BAR.max, room)), ...words]
  }
  const words = legend(false, false)
  return spanWidth(words) <= columns ? words : []
}
