import type { Activity, ContextUsage, Effect, Reading, SharedQuota, Told, UsageWindow } from '../types'
import type { Messages } from './i18n'

// Pure logic of the band: names, figures and animation frames. Nothing here touches the session.

export const CELLS = 5
export const TICK_MS = 120
export const RISE_VISIBLE_MS = 60_000
export const CACHE_COUNTDOWN_MS = 60_000
const HOUR_MS = 3_600_000
const MORPH_STEPS = 10
const PARTICLES = ['·', '✦', '⋆', '✧', ' ']
// When a pace is worth a warning: how much of the window must have passed, and how long before the reset it must run out,
// both as a share of the window. Nobody works around the clock, so a week needs a whole day first and a wider margin.
// The margin is never more than a third of the time left: near the reset, running out is worth a word at any distance from it.
const PACE = { hours: { minElapsed: 0.1, margin: 0.05 }, week: { minElapsed: 1 / 7, margin: 0.2 } }
const MARGIN_OF_REST = 1 / 3

// ---------- names and labels ----------

// "claude-opus-5-5" becomes "Opus 5.5"; an alias ("opus") becomes "Opus"; anything else stays as is.
export const modelName = (id: string | null, t: Messages): string => (id ? modelTitle(id) : t.defaultModel)

// One color for each family of models, the same in every version and wherever a model is named: on the band, in what is at work,
// in the tokens by model and for the other sessions. Theme colors only, and none of the alert levels: green, yellow and red stay for those.
// Chosen by what the dark and light themes draw them in: orange, blue, teal and pink, apart from each other and from the effort's lilac.
export type ModelColor = 'claude' | 'ide' | 'planMode' | 'bashBorder' | 'inactive'
const FAMILIES: readonly [RegExp, ModelColor][] = [
  [/opus/i, 'claude'],
  [/sonnet/i, 'ide'],
  [/haiku/i, 'planMode'],
  [/fable|mythos/i, 'bashBorder'],
]
// takes a model's id or the name the band gives it; with none, the plan's default, in the color the band has always had
export function modelColor(model: string | null | undefined): ModelColor {
  if (!model) return 'claude'
  return FAMILIES.find(([family]) => family.test(model))?.[1] ?? 'inactive'
}

function modelTitle(id: string): string {
  const clean = id.replace(/\[.*\]$/, '')
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2})(?!\d))?/.exec(clean)
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
  if (m) return `${cap(m[1] ?? '')} ${m[2]}${m[3] ? `.${m[3]}` : ''}`
  if (/^[a-z]+$/.test(clean)) return cap(clean)
  return clean
}

// "Opus" (an alias) and "Opus 5.5" (what it resolves to) are the same model: no animation between them.
export function isSameModel(a: string, b: string): boolean {
  return a.startsWith(b) || b.startsWith(a)
}

// The settings may hold an alias ("opus") of the model a request already named in full: the fuller of the two stays.
export function fullerModel(configured: string | null, known: string | null): string | null {
  if (!configured || !known) return configured ?? known
  const [a, b] = [modelTitle(configured), modelTitle(known)]
  return b.startsWith(a) ? known : configured
}

// "opusplan" is a rule (Opus in plan mode, Sonnet otherwise), not a model: the next request says which one it is.
export function isPlanRule(id: string | null): boolean {
  return id === 'opusplan'
}

// five_hour is "5h"; seven_day is "7d"; seven_day_<model> is "<Model>"; anything else stays as is.
export function windowName(kind: string, t: Messages): string {
  if (kind === 'five_hour') return '5h'
  if (kind === 'seven_day') return '7d'
  const m = /^seven_day_(.+)$/.exec(kind)
  if (m) return modelName(m[1] ?? '', t)
  return kind.replace(/_/g, ' ')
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

// A moment as the band writes it: the time (HH:MM) if today, otherwise weekday and time.
export function timeLabel(at: number, now: number, t: Messages): string {
  if (Number.isNaN(at)) return ''
  const d = new Date(at)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  const today = new Date(now)
  const sameDay = d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth() && d.getDate() === today.getDate()
  return sameDay ? `${hh}:${mm}` : `${t.days[d.getDay()]} ${hh}:${mm}`
}

// When a window runs out. More than a day ahead, the weekday alone: a projection that long is not good to the minute.
export function runsOutLabel(at: number, now: number, t: Messages): string {
  return at - now < 24 * HOUR_MS ? timeLabel(at, now, t) : (t.days[new Date(at).getDay()] ?? '')
}

export function localNumber(n: number | string, t: Messages): string {
  return String(n).replace('.', t.decimal)
}

// 400000 becomes "400k"; 1000000 becomes "1M".
export function shortTokens(n: number, t: Messages): string {
  // from where a thousand of thousands would be written
  if (n >= 999_500) return `${localNumber(Math.round(n / 100_000) / 10, t)}M`
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`
  return String(n)
}

// The used count keeps one decimal, so it is seen moving: 269400 becomes "269.4k"; 1020000 becomes "1.02M".
export function liveTokens(n: number, t: Messages): string {
  if (n >= 999_950) return `${localNumber((n / 1_000_000).toFixed(2), t)}M`
  if (n >= 1_000) return `${localNumber((n / 1_000).toFixed(1), t)}k`
  return String(Math.round(n))
}

// Terminal cells a text takes: CJK characters take two.
const WIDE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\uff00-\uff60]/
export function cellWidth(text: string): number {
  return [...text].reduce((n, c) => n + (WIDE.test(c) ? 2 : 1), 0)
}

// ---------- quota windows ----------

// A weekly window of one model: drawn only once that model has used some of it.
// Claude Code 2.1.353 sends mods only five_hour and seven_day; this is ready for when it sends the others.
export function isModelWindow(kind: string): boolean {
  return /^seven_day_.+$/.test(kind)
}

export function windowDuration(kind: string): number | null {
  if (kind === 'five_hour') return 5 * HOUR_MS
  if (/^seven_day/.test(kind)) return 168 * HOUR_MS
  return null
}

const resetTime = (w: { resetsAt?: string }) => (w.resetsAt ? Date.parse(w.resetsAt) : Number.NaN)

export function isExpired(w: UsageWindow, now: number): boolean {
  return resetTime(w) <= now
}

// Two readings of one window, as opposed to the window before a reset and the one after it.
export function isSameWindow(a: { resetsAt?: string }, b: { resetsAt?: string }): boolean {
  if (!a.resetsAt || !b.resetsAt) return !a.resetsAt && !b.resetsAt
  return Math.abs(resetTime(a) - resetTime(b)) < HOUR_MS
}

// Of the windows that are used up, the one that resets last: the others free nothing before it does. That of a model holds back that model alone.
export function freedLast(windows: readonly UsageWindow[]): UsageWindow | null {
  const full = windows.filter(w => Math.round(w.percentUsed) >= 100 && !isModelWindow(w.kind) && !Number.isNaN(resetTime(w)))
  return full.sort((a, b) => resetTime(b) - resetTime(a))[0] ?? null
}

const paceRule = (kind: string) => (kind === 'five_hour' ? PACE.hours : PACE.week)

// When the window runs out if usage keeps its pace, or null when it lasts until the reset.
export function paceEta(w: UsageWindow, now: number): number | null {
  const duration = windowDuration(w.kind)
  const reset = resetTime(w)
  if (duration === null || Number.isNaN(reset) || w.percentUsed <= 0 || w.percentUsed >= 100 || now >= reset) return null
  const { minElapsed, margin } = paceRule(w.kind)
  const startedAt = reset - duration
  const elapsed = now - startedAt
  if (elapsed < duration * minElapsed) return null
  const eta = startedAt + (elapsed * 100) / w.percentUsed
  return eta < reset - Math.min(duration * margin, (reset - now) * MARGIN_OF_REST) ? eta : null
}

// Near its reset, the share of the week that will go unused at this pace, when it is worth a word. To the nearest 5 below:
// it is a projection. The 5-hour window always leaves some, so it says nothing.
const UNUSED = { ahead: 36 * HOUR_MS, min: 25 }
export function unusedShare(w: UsageWindow, now: number): number | null {
  const left = resetTime(w) - now
  if (w.kind !== 'seven_day' || !(left > 0 && left <= UNUSED.ahead)) return null
  const duration = 168 * HOUR_MS
  const share = 100 - (w.percentUsed * duration) / (duration - left)
  return share >= UNUSED.min ? Math.floor(share / 5) * 5 : null
}

// With no more usage the projection moves away by itself. This is when the warning on screen stops being true:
// the moment it names has come, or the window now lasts until the reset.
export function paceStaleAt(w: UsageWindow, now: number): number | null {
  const eta = paceEta(w, now)
  const duration = windowDuration(w.kind)
  if (eta === null || duration === null) return null
  const startedAt = resetTime(w) - duration
  const margin = duration * paceRule(w.kind).margin
  // the time that must have passed for the projection to meet the margin, while it is a share of the window, and then of the time left
  const whole = ((duration - margin) * w.percentUsed) / 100
  const near = (duration * (1 - MARGIN_OF_REST) * w.percentUsed) / (100 - MARGIN_OF_REST * w.percentUsed)
  return Math.min(eta, startedAt + (margin <= (duration - whole) * MARGIN_OF_REST ? whole : near))
}

// 5-hour first, then weekly, then the per-model weekly ones in alphabetical order.
function sortKey(w: UsageWindow): string {
  if (w.kind === 'five_hour') return '0'
  if (w.kind === 'seven_day') return '1'
  return `2${w.kind}`
}

export function toWindows(
  limits: readonly { kind: string; percentUsed: number; resetsAt?: string }[],
  previous: UsageWindow[],
  now: number,
): UsageWindow[] {
  return limits
    .map(l => {
      const read: UsageWindow = { kind: l.kind, percentUsed: l.percentUsed, resetsAt: l.resetsAt }
      // the last response can predate the reset: its figure belongs to a window that is over
      const base: UsageWindow = isExpired(read, now) ? { kind: l.kind, percentUsed: 0 } : read
      const old = previous.find(w => w.kind === l.kind)
      if (!old || !isSameWindow(old, base)) return base
      const delta = Math.round((base.percentUsed - old.percentUsed) * 10) / 10
      return delta > 0 ? { ...base, rise: delta, roseAt: now } : { ...base, rise: old.rise, roseAt: old.roseAt }
    })
    .sort((a, b) => sortKey(a).localeCompare(sortKey(b)))
}

// ---------- quota shared between sessions ----------

// The quota belongs to the account, and a mod is not told which one a session uses. Two sessions on one account
// see the same reset: the weekly one tells accounts apart best, the 5-hour one stands in for it.
const SAME_RESET_MS = 5 * 60_000
export function isSameAccount(a: SharedQuota['windows'], b: SharedQuota['windows']): boolean {
  for (const kind of ['seven_day', 'five_hour']) {
    const [x, y] = [a, b].map(list => resetTime(list.find(w => w.kind === kind) ?? {}))
    if (x !== undefined && y !== undefined && !Number.isNaN(x) && !Number.isNaN(y)) return Math.abs(x - y) < SAME_RESET_MS
  }
  return false
}

export function toShared(windows: readonly UsageWindow[], at: number): SharedQuota {
  return { at, windows: windows.map(({ kind, percentUsed, resetsAt }) => ({ kind, percentUsed, resetsAt })) }
}

export function isSameQuota(a: SharedQuota | null, b: SharedQuota): boolean {
  return a !== null && JSON.stringify(a.windows) === JSON.stringify(b.windows)
}

// What the store holds was written by some version of this mod, not necessarily this one.
export function readShared(value: unknown): SharedQuota | null {
  const one = value as Partial<SharedQuota> | null | undefined
  if (typeof one !== 'object' || one === null || typeof one.at !== 'number' || !Array.isArray(one.windows)) return null
  return one.windows.every(w => typeof w?.kind === 'string' && typeof w.percentUsed === 'number') ? (one as SharedQuota) : null
}

// What the sessions already told of each window, until it resets.
export function readTold(value: unknown, now: number): Told[] {
  if (!Array.isArray(value)) return []
  return (value as (Partial<Told> | null)[]).flatMap(one =>
    typeof one?.kind === 'string' && typeof one.resetsAt === 'string' && typeof one.level === 'number' && Date.parse(one.resetsAt) > now ? [{ kind: one.kind, resetsAt: one.resetsAt, level: one.level }] : [],
  )
}

// Two accounts on one machine reset at different times, and each has its own notices.
const isOf = (one: Told, w: UsageWindow): boolean => one.kind === w.kind && Math.abs(Date.parse(one.resetsAt) - resetTime(w)) < SAME_RESET_MS

export const isTold = (told: readonly Told[], w: UsageWindow, level: number): boolean => told.some(one => isOf(one, w) && one.level >= level)

export function withTold(told: readonly Told[], news: readonly UsageWindow[], levelOf: (w: UsageWindow) => number): Told[] {
  const more = news.flatMap(w => (w.resetsAt ? [{ kind: w.kind, resetsAt: w.resetsAt, level: levelOf(w) }] : []))
  return [...told.filter(one => !news.some(w => isOf(one, w))), ...more]
}

// ---------- prompt cache ----------

export const COLD_MIN_TOKENS = 50_000
type PromptCache = { isWarm: boolean; expiresAt?: number; recacheTokens?: number }

// What the next request caches again. With no expiry at all, the account never caches: that is not a cold cache.
export function coldCache(cache: PromptCache | undefined, wasWarm: boolean): number | null {
  if (!cache || cache.isWarm || (cache.expiresAt === undefined && !wasWarm)) return null
  return (cache.recacheTokens ?? 0) >= COLD_MIN_TOKENS ? (cache.recacheTokens ?? null) : null
}

// ---------- context ----------

export function toContextUsage(c: { tokens?: number; window: number; percent?: number } | undefined): ContextUsage | null {
  if (!c || c.tokens === undefined || !c.window) return null
  return { tokens: c.tokens, window: c.window, percent: c.percent ?? Math.round((c.tokens / c.window) * 100) }
}

// Measures against the window Claude Code compacts at when it is smaller than the model's, as /context does.
export function withLimit(c: ContextUsage, limit: number | null | undefined): ContextUsage {
  if (!limit || limit >= c.window) return c
  return { ...c, window: limit, percent: Math.round((c.tokens / limit) * 100) }
}

// The context on screen: the last measurement, or the live figure once it is ahead of it.
export function liveContext(data: Reading, live: number | null, isExact = false): ContextUsage | null {
  if (!data.context) return null
  if (live === null || live <= data.context.tokens) return withLimit(data.context, data.contextLimit)
  // counted from the text coming in, so an estimate until the request is measured
  const ahead = { ...data.context, isEstimate: !isExact || data.context.isEstimate, tokens: live, percent: Math.min(100, Math.round((live / data.context.window) * 100)) }
  return withLimit(ahead, data.contextLimit)
}

// What the window holds besides the conversation: system prompt, tools, memory files. A compaction leaves it as it is.
export function fixedTokens(breakdown: { totalTokens: number; categories: readonly { id?: string; tokens: number }[] } | undefined): number | null {
  const messages = breakdown?.categories.find(one => one.id === 'messages')
  return breakdown && messages ? Math.max(0, breakdown.totalTokens - messages.tokens) : null
}

// The context after a compaction, which reports the size of the conversation alone.
export function compactedContext(before: ContextUsage, fixed: number | null, conversation: number | undefined): ContextUsage | null {
  if (fixed === null || conversation === undefined) return null
  const tokens = Math.min(before.tokens, fixed + conversation)
  return { tokens, window: before.window, percent: Math.round((tokens / before.window) * 100), isEstimate: true }
}

// The context of a conversation just swapped in (a rewind, a resume), from the local estimate of what it holds.
export function loadedContext(usage: { window: number; breakdown?: { totalTokens: number } }): ContextUsage | null {
  const tokens = usage.breakdown?.totalTokens
  if (tokens === undefined || !usage.window) return null
  return { tokens, window: usage.window, percent: Math.round((tokens / usage.window) * 100), isEstimate: true }
}

// An exact figure this far below the one before means the conversation was cut, not that an estimate ran high.
export function isCut(exact: number, before: number | null): boolean {
  return before !== null && exact < before * 0.9
}

// What stands after the context percentage: the count, or the room left once automatic compaction is near.
// It is a warning, with the sign that every warning has, when the last turn added more than was left at its end: two measured figures, not a forecast.
const ROOM_SHARE = 0.1
export function contextCount(c: ContextUsage, data: Pick<Reading, 'compactAt' | 'endedAt' | 'growth'>, t: Messages): { text: string; isWarning: boolean } {
  const mark = c.isEstimate ? '~' : ''
  if (data.compactAt) {
    const room = Math.max(0, data.compactAt - c.tokens)
    const isWarning = data.endedAt != null && (data.growth ?? 0) > data.compactAt - data.endedAt
    if (isWarning || room <= c.window * ROOM_SHARE) return { text: `${isWarning ? '⚠ ' : ''}↓${mark}${shortTokens(room, t)}`, isWarning }
  }
  return { text: `${mark}${liveTokens(c.tokens, t)}/${shortTokens(c.window, t)}`, isWarning: false }
}

// A rough count for text still streaming: about four characters to a token, one for a CJK character.
export function estimateTokens(text: string): number {
  let wide = 0
  for (const c of text) if (WIDE.test(c)) wide += 1
  return wide + (text.length - wide) / 4
}

// ---------- levels and alerts ----------

export type Level = { id: string; percent: number; window?: UsageWindow }

// What the band draws a level for: the quota windows on show, then the context.
export function levels(data: Reading | null): Level[] {
  if (!data) return []
  const list: Level[] = data.windows
    .filter(w => !isModelWindow(w.kind) || w.percentUsed > 0)
    .map(w => ({ id: w.kind, percent: w.percentUsed, window: w }))
  const context = data.context ? withLimit(data.context, data.contextLimit) : null
  if (context) list.push({ id: 'context', percent: context.percent })
  return list
}

// The alert level an item stands at. Five points of slack keep a figure hovering around 70 from alerting twice.
// `top` is the percentage the second level stands at.
export function alertLevel(percent: number, before = 0, top = 90): number {
  const reached = percent >= top ? 90 : percent >= 70 ? 70 : 0
  return before > reached && percent >= (before === 90 ? top : before) - 5 ? before : reached
}

// The context is compacted before it is full, on a small window well before 90%: its second level comes ahead of that.
export function topLevel(data: Reading): number {
  if (!data.context || !data.compactAt) return 90
  const { window } = withLimit(data.context, data.contextLimit)
  return Math.min(90, Math.floor((data.compactAt / window) * 100) - 5)
}

// ---------- drawing ----------

export function cellsOf(percent: number): number {
  if (percent >= 100) return CELLS
  // the last cell is for a window that is used up, and for nothing less
  return percent > 0 ? Math.max(1, Math.min(CELLS - 1, Math.round(percent / (100 / CELLS)))) : 0
}

// A 5-cell bar (20% each), rounded to the nearest cell, with at least one filled once there is any usage.
// `from` is the level it is climbing from: the cells gained since are told apart, to be drawn lit.
export function bar(percent: number, from = percent): { filled: string; gained: string; empty: string } {
  const all = cellsOf(percent)
  const kept = Math.min(all, cellsOf(from))
  return { filled: '▰'.repeat(kept), gained: '▰'.repeat(all - kept), empty: '▱'.repeat(CELLS - all) }
}

// While the model responds, the next empty cell of each bar blinks.
const TIP_MS = TICK_MS * 3
export function isTipOn(activity: Activity, now: number): boolean {
  return activity.phase === 'working' && Math.floor(Math.max(0, now - activity.since) / TIP_MS) % 2 === 0
}

// The bar in runs of one tone. The blinking tip is told apart, so the level stays readable.
export type Tone = 'filled' | 'gained' | 'tip' | 'empty'
export function barParts(b: { filled: string; gained: string; empty: string }, hasTip: boolean): { text: string; tone: Tone }[] {
  const tip = hasTip && b.empty !== '' ? 1 : 0
  const parts: { text: string; tone: Tone }[] = [
    { text: b.filled, tone: 'filled' },
    { text: b.gained, tone: 'gained' },
    { text: '▰'.repeat(tip), tone: 'tip' },
    { text: b.empty.slice(tip), tone: 'empty' },
  ]
  return parts.filter(part => part.text !== '')
}

// While the conversation is compacted, the bar empties cell by cell from its level, over and over.
export function squeezedBar(percent: number, activity: Activity, now: number): { filled: string; gained: string; empty: string } {
  const all = cellsOf(percent)
  const left = all - (Math.floor(Math.max(0, now - activity.since) / TIP_MS) % (all + 1))
  return { filled: '', gained: '▰'.repeat(left), empty: '▱'.repeat(CELLS - left) }
}

// The icon breathes while the model responds or compacts, blooms once when it is done, and rests.
const BREATH = ['·', '✢', '✶', '✻', '✽', '✽', '✻', '✶', '✢', '·']
export const REST_ICON = '✻'
// The same breath, for one agent at work.
export const breath = (now: number): string => BREATH[Math.floor(now / TICK_MS) % BREATH.length] ?? REST_ICON
export function icon(activity: Activity, now: number): string {
  const elapsed = Math.max(0, now - activity.since)
  if (activity.phase === 'working' || activity.phase === 'compacting') return BREATH[Math.floor(elapsed / TICK_MS) % BREATH.length] ?? REST_ICON
  if (activity.phase === 'done' && elapsed < TICK_MS * 3) return '✽'
  return REST_ICON
}

const PHASE_MS: Record<Activity['phase'], number> = {
  idle: 0,
  working: Number.POSITIVE_INFINITY,
  compacting: Number.POSITIVE_INFINITY,
  done: 500,
  failed: 3_000,
}
export function isActive(activity: Activity, now: number): boolean {
  return now - activity.since < PHASE_MS[activity.phase]
}

const COUNT_MS = 720
export const EFFECT_MS: Record<Effect['kind'], number> = { model: MORPH_STEPS * 100, level: COUNT_MS + 360, blink: 2_100, fresh: 4_000 }
export function isRunning(effect: Effect, now: number): boolean {
  return now - effect.startedAt < EFFECT_MS[effect.kind]
}

// A level on its way from one figure to another: quick at first, easing in.
export function levelAt(effect: { from: number; to: number; startedAt: number }, now: number): number {
  const p = Math.min(1, Math.max(0, (now - effect.startedAt) / COUNT_MS))
  return effect.from + (effect.to - effect.from) * (1 - (1 - p) ** 3)
}

// Three pulses.
export function isBlinkOn(effect: { startedAt: number }, now: number): boolean {
  return Math.floor((now - effect.startedAt) / 350) % 2 === 0
}

// One frame of a model change: letters of the old name break into particles, then the new name forms out of them.
// Every frame is as wide as the longer name, so the rest of the band holds still.
export function morphFrame(m: { from: string; to: string; step: number }): { text: string; isParticle: boolean }[] {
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

export function morphStep(effect: { startedAt: number }, now: number): number {
  return Math.min(MORPH_STEPS - 1, Math.max(0, Math.floor((now - effect.startedAt) / 100)))
}

// What a narrow band gives up, in order: token counts and wording, reset times, bars. What warns stays, in fewer words.
export type Fit = { words: boolean; resets: boolean; bars: boolean }
const LEAST: Fit = { words: false, resets: false, bars: false }
const FITS: readonly Fit[] = [
  { words: true, resets: true, bars: true },
  { words: false, resets: true, bars: true },
  { words: false, resets: false, bars: true },
  LEAST,
]

export function pickFit(columns: number | undefined, width: (d: Fit) => number): Fit {
  if (columns === undefined) return FITS[0] ?? LEAST
  return FITS.find(d => width(d) <= columns) ?? LEAST
}
