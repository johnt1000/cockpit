import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { ContextUsage, Morph, Reading, UsageWindow } from '../types'
import { MESSAGES, resolveLocale } from './i18n'
import type { Locale, Messages } from './i18n'

const reading = atom({ plugin: 'cockpit', key: 'reading' } as const, null)
// animation frame; it only advances while the model is responding, so the band stays still (and cheap) otherwise
const frame = atom({ plugin: 'cockpit', key: 'frame' } as const, 0)
const responding = atom({ plugin: 'cockpit', key: 'responding' } as const, false)
const morph = atom({ plugin: 'cockpit', key: 'morph' } as const, null)

const SPINNER = ['◐', '◓', '◑', '◒']
const CELLS = 5
const RISE_VISIBLE_MS = 60_000
const MORPH_STEPS = 10
const MORPH_TICK_MS = 100
const PARTICLES = ['·', '✦', '⋆', '✧', ' ']

// "claude-opus-5-5" becomes "Opus 5.5"; an alias ("opus") becomes "Opus"; anything else stays as is.
export function modelName(id: string | null, t: Messages): string {
  if (!id) return t.defaultModel
  const clean = id.replace(/\[.*\]$/, '')
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2})(?!\d))?/.exec(clean)
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
  if (m) return `${cap(m[1] ?? '')} ${m[2]}${m[3] ? `.${m[3]}` : ''}`
  if (/^[a-z]+$/.test(clean)) return cap(clean)
  return clean
}

// five_hour is "5h"; seven_day is "7d"; seven_day_<model> is "7d <Model>"; anything else stays as is.
export function windowName(kind: string, t: Messages): string {
  if (kind === 'five_hour') return '5h'
  if (kind === 'seven_day') return '7d'
  const m = /^seven_day_(.+)$/.exec(kind)
  if (m) return `7d ${modelName(m[1] ?? '', t)}`
  return kind.replace(/_/g, ' ')
}

// When it resets: the time (HH:MM) if today, otherwise weekday and time.
export function resetLabel(iso: string | undefined, now: number, t: Messages): string {
  if (!iso) return ''
  const at = Date.parse(iso)
  if (Number.isNaN(at)) return ''
  const d = new Date(at)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  const today = new Date(now)
  const sameDay = d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth() && d.getDate() === today.getDate()
  return sameDay ? `${hh}:${mm}` : `${t.days[d.getDay()]} ${hh}:${mm}`
}

// A 5-cell bar (20% each), rounded to the nearest cell, with at least one filled once there is any usage. While the model is responding, the cell after the filled part blinks: that is where quota is being spent.
export function bar(percent: number, animate: boolean, f: number): { filled: string; tip: string; empty: string } {
  const filledCells = percent > 0 ? Math.max(1, Math.min(CELLS, Math.round(percent / (100 / CELLS)))) : 0
  const hasTip = filledCells < CELLS
  const tip = hasTip ? (animate ? (f % 2 === 0 ? '▰' : '▱') : '▱') : ''
  const emptyCells = Math.max(0, CELLS - filledCells - (hasTip ? 1 : 0))
  return { filled: '▰'.repeat(filledCells), tip, empty: '▱'.repeat(emptyCells) }
}

// "Opus" (an alias) and "Opus 5.5" (what it resolves to) are the same model: no animation between them.
export function isSameModel(a: string, b: string): boolean {
  return a.startsWith(b) || b.startsWith(a)
}

// "opusplan" is a rule (Opus in plan mode, Sonnet otherwise), not a model: the next request says which one it is.
function isPlanRule(id: string | null): boolean {
  return id === 'opusplan'
}

// One animation frame: letters of the old name break into particles, then the new name forms out of them.
// Every frame is as wide as the longer name, so the rest of the band holds still.
export function morphFrame(m: Morph): { text: string; isParticle: boolean }[] {
  const from = [...m.from]
  const to = [...m.to]
  const half = MORPH_STEPS / 2
  const isForming = m.step >= half
  const progress = isForming ? (m.step - half) / half : m.step / half
  const parts: { text: string; isParticle: boolean }[] = []
  for (let i = 0; i < Math.max(from.length, to.length); i++) {
    const threshold = ((i * 5 + 2) % 7) / 7
    const isParticle = isForming ? progress <= threshold : progress > threshold
    const letter = (isForming ? to[i] : from[i]) ?? ' '
    const text = (isParticle ? (PARTICLES[(i * 3 + m.step) % PARTICLES.length] ?? ' ') : letter).replace(' ', '\u00a0')
    const last = parts[parts.length - 1]
    if (last && last.isParticle === isParticle) last.text += text
    else parts.push({ text, isParticle })
  }
  return parts
}

// Terminal cells a text takes: CJK characters take two.
export function cellWidth(text: string): number {
  return [...text].reduce((n, c) => n + (/[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\uff00-\uff60]/.test(c) ? 2 : 1), 0)
}

// What a narrow band gives up, in order: token counts, reset times, bars.
export type Detail = { tokens: boolean; resets: boolean; bars: boolean }
const DETAILS: readonly Detail[] = [
  { tokens: true, resets: true, bars: true },
  { tokens: false, resets: true, bars: true },
  { tokens: false, resets: false, bars: true },
  { tokens: false, resets: false, bars: false },
]

export function pickDetail(columns: number | undefined, width: (d: Detail) => number): Detail {
  const least: Detail = { tokens: false, resets: false, bars: false }
  if (columns === undefined) return DETAILS[0] ?? least
  return DETAILS.find(d => width(d) <= columns) ?? least
}

// A one-character pie that fills with the effort level. Unknown: ○.
const PIE: Record<string, string> = { low: '◔', medium: '◑', high: '◕', xhigh: '●', max: '◉' }
export function effortIcon(effort: string | null): string {
  return (effort && PIE[effort]) || '○'
}

export function effortLabel(effort: string | null, t: Messages): string {
  if (!effort) return ''
  return t.effort[effort as keyof Messages['effort']] ?? effort
}

const usageColor = (p: number) => (p >= 90 ? 'error' : p >= 70 ? 'warning' : 'success')

export function localNumber(n: number, t: Messages): string {
  return String(n).replace('.', t.decimal)
}

// 230000 becomes "230k"; 1000000 becomes "1M".
export function shortTokens(n: number, t: Messages): string {
  if (n >= 1_000_000) return `${localNumber(Math.round(n / 100_000) / 10, t)}M`
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`
  return String(n)
}

export function toContextUsage(c: { tokens?: number; window: number; percent?: number } | undefined): ContextUsage | null {
  if (!c || c.tokens === undefined || !c.window) return null
  return { tokens: c.tokens, window: c.window, percent: c.percent ?? Math.round((c.tokens / c.window) * 100) }
}

// Measures against the window Claude Code compacts at when it is smaller than the model's, as /context does.
export function withLimit(c: ContextUsage, limit: number | null | undefined): ContextUsage {
  if (!limit || limit >= c.window) return c
  return { tokens: c.tokens, window: limit, percent: Math.round((c.tokens / limit) * 100) }
}

// 5-hour first, then weekly, then the per-model weekly ones in alphabetical order.
function sortKey(w: UsageWindow): string {
  if (w.kind === 'five_hour') return '0'
  if (w.kind === 'seven_day') return '1'
  return `2${w.kind}`
}

function toWindows(
  limits: readonly { kind: string; percentUsed: number; resetsAt?: string }[],
  previous: UsageWindow[],
  now: number,
): UsageWindow[] {
  return limits
    .map(l => {
      const old = previous.find(w => w.kind === l.kind)
      const delta = old ? Math.round((l.percentUsed - old.percentUsed) * 10) / 10 : 0
      const base = { kind: l.kind, percentUsed: l.percentUsed, resetsAt: l.resetsAt }
      return delta > 0 ? { ...base, rise: delta, roseAt: now } : { ...base, rise: old?.rise, roseAt: old?.roseAt }
    })
    .sort((a, b) => sortKey(a).localeCompare(sortKey(b)))
}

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
async function fetchContextLimit($: EngineInterface): Promise<number | null> {
  try {
    return (await $.session.usage({ breakdown: 'summary' })).context.breakdown?.rawMaxTokens ?? null
  } catch {
    return null
  }
}

async function refreshContextLimit($: EngineInterface): Promise<void> {
  const contextLimit = await fetchContextLimit($)
  if (contextLimit !== null) await save($, previous => ({ ...previous, contextLimit }))
}

async function save($: EngineInterface, change: (previous: Reading) => Reading): Promise<void> {
  await update($, reading, previous => change(previous ?? { windows: [], model: null, effort: null }))
}

// The animation timer: one per session; it starts empty on every reload of the mod.
let timer: { cancel: () => void } | null = null

async function stop($: EngineInterface): Promise<void> {
  timer?.cancel()
  timer = null
  await update($, responding, () => false)
}

async function start($: EngineInterface): Promise<void> {
  if (timer !== null) return
  await update($, responding, () => true)
  timer = $.clock.every(350, () => {
    void update($, frame, f => (f + 1) % 1000)
  })
}

let morphTimer: { cancel: () => void } | null = null

async function stopMorph($: EngineInterface): Promise<void> {
  morphTimer?.cancel()
  morphTimer = null
  await update($, morph, () => null)
}

// Records the model and, when it is a different one, plays the change.
async function changeModel($: EngineInterface, model: string | null, isAnimated: boolean): Promise<void> {
  const before = await read($, reading)
  if (isPlanRule(model) && before?.model) return
  await save($, previous => ({ ...previous, model }))
  if (!isAnimated || !before?.model || isPlanRule(before.model)) return
  const t = messagesFor(before)
  const from = modelName(before.model, t)
  const to = modelName(model, t)
  if (isSameModel(from, to)) return
  await stopMorph($)
  await update($, morph, () => ({ from, to, step: 0 }))
  morphTimer = $.clock.every(MORPH_TICK_MS, () => {
    void advanceMorph($)
  })
}

async function advanceMorph($: EngineInterface): Promise<void> {
  const current = await read($, morph)
  if (current === null || current.step + 1 >= MORPH_STEPS) return stopMorph($)
  await update($, morph, m => (m ? { ...m, step: m.step + 1 } : null))
}

function messagesFor(data: Reading): Messages {
  return MESSAGES[(data.locale ?? 'en') as Locale] ?? MESSAGES.en
}

export const register: Register = (on, options) => {
  const isAnimated = options.animations !== false

  on('session.start', async ($, e, next) => {
    const r = await next(e)
    // a reload can cut an animation short
    await stopMorph($)
    const model = await fromConfig($, ['model'])
    const effort = await fromConfig($, ['effortLevel', 'effort'])
    const locale = await detectLocale($, options.language)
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
      model: isPlanRule(model) ? (previous.model ?? model) : (model ?? previous.model),
      effort: effort ?? previous.effort ?? null,
      context: context ?? previous.context ?? null,
      contextLimit: previous.contextLimit ?? null,
      locale,
    }))
    await refreshContextLimit($)
    return r
  })

  // A turn of the main conversation starts: turn the animation on.
  on('turn.start', async ($, e, next) => {
    if (!e.agentId && isAnimated) await start($)
    return next(e)
  })

  // Each model request carries the model and effort actually sent (after any adjustment).
  // turn.step streams the response: the hook is a generator that only observes and passes everything on.
  on('turn.step', async function* ($, e, next) {
    if (!e.agentId) {
      const effort = typeof e.effort === 'string' ? e.effort : typeof e.effort === 'number' ? String(e.effort) : null
      if (e.model) await changeModel($, e.model, isAnimated)
      if (effort !== null) await save($, previous => ({ ...previous, effort }))
    }
    return yield* next(e)
  })

  // Quota windows arrive with each API response and when one of them moves a whole point.
  // Context usage comes in the same event; it is missing right after a compaction, until the next response.
  on('session.measure', async ($, e, next) => {
    const now = await $.clock.now()
    const context = toContextUsage(e.context)
    let rose = false
    await save($, previous => {
      const windows = e.rateLimits.length ? toWindows(e.rateLimits, previous.windows, now) : previous.windows
      rose = windows.some(w => w.roseAt === now)
      return { ...previous, windows, context }
    })
    // Nothing else redraws an idle band, so drop the "↑" from the state once its minute is over.
    if (rose) {
      $.clock.after(RISE_VISIBLE_MS, () => {
        void save($, previous => ({
          ...previous,
          windows: previous.windows.map(w => (w.roseAt === now ? { ...w, rise: undefined, roseAt: undefined } : w)),
        }))
      })
    }
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const r = await next(e)
    if (!e.agentId) {
      await stop($)
      const model = e.usage?.model
      if (model) await changeModel($, model, isAnimated)
      await refreshContextLimit($)
    }
    return r
  })

  on('session.end', async ($, e, next) => {
    await stop($)
    await stopMorph($)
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

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const data = await read($, reading)
    if (e.props.hasSurvey || data === null) return next(e)

    const { Box, Text } = $.ui.resolve(e)
    const now = await $.clock.now()
    const animate = await read($, responding)
    const f = await read($, frame)
    const changing = await read($, morph)
    const t = messagesFor(data)
    const name = modelName(data.model, t)
    const nameParts = changing ? morphFrame(changing) : [{ text: name, isParticle: false }]
    const effort = effortLabel(data.effort, t)
    const items = data.windows.map(w => ({
      key: w.kind,
      label: windowName(w.kind, t),
      percent: w.percentUsed,
      bar: bar(w.percentUsed, animate, f),
      rise: w.rise !== undefined && w.roseAt !== undefined && now - w.roseAt < RISE_VISIBLE_MS ? `↑${localNumber(w.rise, t)}` : '',
      reset: resetLabel(w.resetsAt, now, t),
      tokens: '',
      isLive: animate,
    }))
    const context = data.context ? withLimit(data.context, data.contextLimit) : null
    if (context) {
      items.push({
        key: 'context',
        label: t.context,
        percent: context.percent,
        bar: bar(context.percent, false, 0),
        rise: '',
        reset: '',
        tokens: `${shortTokens(context.tokens, t)}/${shortTokens(context.window, t)}`,
        isLive: false,
      })
    }
    const isPending = data.windows.length === 0

    // 2 cells between groups, 1 inside a group
    const detail = pickDetail(e.props.bodyColumns, d => {
      const head = 2 + cellWidth(nameParts.map(p => p.text).join('')) + (effort ? 4 + cellWidth(effort) : 0)
      const pending = isPending ? 2 + cellWidth(t.quotaPending) : 0
      return items.reduce((n, item) => {
        const percent = `${Math.round(item.percent)}%`
        const parts = [item.label, percent, item.rise, d.resets && item.reset ? `↺ ${item.reset}` : '', d.tokens ? item.tokens : '']
        return n + 1 + (d.bars ? CELLS + 1 : 0) + parts.reduce((m, part) => m + (part ? cellWidth(part) + 1 : 0), 0)
      }, head + pending)
    })

    return (
      <Box flexDirection="column" marginTop={1}>
        <Box gap="md">
          <Box gap="xs">
            <Text color="claude" bold>
              {changing ? '✦' : animate ? SPINNER[f % SPINNER.length] : '◆'}
            </Text>
            <Box>
              {nameParts.map((part, i) => (
                <Text key={`name-${i}`} color={part.isParticle ? 'warning' : 'claude'} bold={!part.isParticle}>
                  {part.text}
                </Text>
              ))}
            </Box>
          </Box>
          {effort ? (
            <Text color="suggestion">
              {effortIcon(data.effort)} {effort}
            </Text>
          ) : null}
          {isPending ? <Text dimColor>{t.quotaPending}</Text> : null}
          {items.map(item => (
            <Box key={item.key} gap="xs">
              <Text color={usageColor(item.percent)}>{item.label}</Text>
              {/* the bar is one block: the outer Box's gap would put a space between the filled and empty parts */}
              {detail.bars ? (
                <Box>
                  <Text color={usageColor(item.percent)}>{item.bar.filled}</Text>
                  {item.bar.tip ? (
                    <Text color={item.isLive ? 'claude' : undefined} dimColor={!item.isLive}>
                      {item.bar.tip}
                    </Text>
                  ) : null}
                  <Text dimColor>{item.bar.empty}</Text>
                </Box>
              ) : null}
              <Text color={usageColor(item.percent)} bold>
                {Math.round(item.percent)}%
              </Text>
              {item.rise ? <Text color="warning">{item.rise}</Text> : null}
              {detail.resets && item.reset ? <Text dimColor>↺ {item.reset}</Text> : null}
              {detail.tokens && item.tokens ? <Text dimColor>{item.tokens}</Text> : null}
            </Box>
          ))}
        </Box>
      </Box>
    )
  })
}
