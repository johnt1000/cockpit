import type { Activity, ContextUsage, Effect, Reading, SharedQuota, Told, UsageWindow } from '../types'
import type { Messages } from './i18n'
import { canBurst, isOnCourse, isSpent, resetTime, WEEK_MS, withReading } from './pace'
import type { Forecast } from './pace'

// Pure logic of the band: names, figures and animation frames. Nothing here touches the session.

export const CELLS = 6
export const TICK_MS = 120
export const RISE_VISIBLE_MS = 60_000
export const CACHE_COUNTDOWN_MS = 60_000
// of a cache that lasts an hour, with this many tokens in it, the end is told sooner: there is more to lose, and time to use it
export const LONG_COUNTDOWN_MS = 5 * 60_000
export const LARGE_TOKENS = 100_000
// with the quota used up, the last minutes before it is back
export const SPENT_COUNTDOWN_MS = 5 * 60_000
// a response that takes this many points of the 5-hour window is worth a look
export const HEAVY_RISE = 5
const HOUR_MS = 3_600_000
const MORPH_STEPS = 10
const PARTICLES = ['·', '✦', '⋆', '✧', ' ']
// ---------- names and labels ----------

// "claude-opus-5-5" becomes "Opus 5.5", with what a cloud or a gateway writes around it as well ("us.anthropic.claude-opus-5-5-v1:0"), and
// "claude-3-5-sonnet", as models were named once, "Sonnet 3.5"; an alias ("opus") becomes "Opus"; of any other id its last part stands, as far
// as the band has room for it.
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

const TITLE_MAX = 24
function modelTitle(id: string): string {
  const clean = id.replace(/\[.*\]$/, '')
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
  const now = /(?:^|[./:_-])claude-([a-z]+)-(\d+)(?:[-.](\d{1,2})(?!\d))?/.exec(clean)
  const once = /(?:^|[./:_-])claude-(\d+)(?:[-.](\d{1,2})(?!\d))?-([a-z]+)/.exec(clean)
  const [family, major, minor] = now ? now.slice(1) : once ? [once[3], once[1], once[2]] : []
  if (family) return `${cap(family)} ${major}${minor ? `.${minor}` : ''}`
  if (/^[a-z]+$/.test(clean)) return cap(clean)
  const last = [...(clean.split('/').findLast(Boolean) ?? clean)]
  // cut in the middle: the version stands at the end, and two models of one kind are two
  return last.length > TITLE_MAX ? `${last.slice(0, TITLE_MAX / 2).join('')}…${last.slice(1 - TITLE_MAX / 2).join('')}` : last.join('')
}

// five_hour is "5h"; seven_day is "7d"; seven_day_<model> is "<Model>"; a gateway's spend_limit has a name in each language.
export function windowName(kind: string, t: Messages): string {
  if (kind === 'five_hour') return '5h'
  if (kind === 'seven_day') return '7d'
  if (kind === 'spend_limit') return t.spendLimit
  const m = /^seven_day_(.+)$/.exec(kind)
  if (m) return modelName(m[1] ?? '', t)
  return kind.replace(/_/g, ' ')
}

// A one-character pie that fills with the effort level. Unknown: ○.
const PIE: Record<string, string> = { low: '◔', medium: '◑', high: '◕', xhigh: '●', max: '◉' }
export function effortIcon(effort: string | null): string {
  return (effort && PIE[effort]) || '○'
}

// A moment as the band writes it: the time (HH:MM) if today or within twelve hours of now, where it comes once, otherwise weekday and time.
export function timeLabel(at: number, now: number, t: Messages): string {
  if (Number.isNaN(at)) return ''
  const d = new Date(at)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  const today = new Date(now)
  const sameDay = d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth() && d.getDate() === today.getDate()
  return sameDay || Math.abs(at - now) < 12 * HOUR_MS ? `${hh}:${mm}` : `${t.days[d.getDay()]} ${hh}:${mm}`
}

// What is left until a moment close by, in minutes and in minutes and seconds.
export const minutesLeft = (at: number, now: number, t: Messages): string => t.minutes.replace('{n}', String(Math.max(1, Math.ceil((at - now) / 60_000))))
export const clockLeft = (at: number, now: number): string => {
  const left = Math.max(0, at - now)
  return `${Math.floor(left / 60_000)}:${String(Math.floor((left % 60_000) / 1_000)).padStart(2, '0')}`
}

// When a window resets, in as few cells as it takes: the minutes left in its last hour, the time within twelve hours, and the day alone beyond.
// `isWhole`: with nothing left to use until then, the hour counts as well.
export function resetLabel(at: number, now: number, t: Messages, isWhole = false): string {
  if (Number.isNaN(at)) return ''
  if (isWhole && at > now && at - now <= SPENT_COUNTDOWN_MS) return clockLeft(at, now)
  if (at > now && at - now <= HOUR_MS) return minutesLeft(at, now, t)
  const label = timeLabel(at, now, t)
  return isWhole || at - now < 12 * HOUR_MS ? label : (label.split(' ').at(-2) ?? label)
}

// When the session wakes. A weekday alone would be taken for one of this week.
export function wakeLabel(at: number, now: number, t: Messages): string {
  const label = timeLabel(at, now, t)
  const d = new Date(at)
  return at - now < 6 * 24 * HOUR_MS ? label : label.replace(' ', ` ${d.getDate()} `)
}

// When a window runs out. More than six hours ahead, which the 5-hour window never is, the weekday alone: a projection that long is
// not good to the hour.
export function runsOutLabel(at: number, now: number, t: Messages, isDayOnly = false): string {
  return !isDayOnly && at - now <= 6 * HOUR_MS ? timeLabel(at, now, t) : (t.days[new Date(at).getDay()] ?? '')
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

// Terminal cells a text takes: CJK characters take two, and a sign written over another letter, as in Thai or Hindi, takes none.
const WIDE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\uff00-\uff60]/
const OVER = /[\p{Mn}\p{Me}]/u
// Fitting the band tries one level after another, with mostly the same texts in each: every one is measured once. They are few, but the figures
// in them change for as long as the session runs, so the list starts over when it grows.
const measured = new Map<string, number>()
export function cellWidth(text: string): number {
  let cells = measured.get(text)
  if (cells !== undefined) return cells
  cells = 0
  for (const c of text) cells += OVER.test(c) ? 0 : WIDE.test(c) ? 2 : 1
  if (measured.size >= 500) measured.clear()
  measured.set(text, cells)
  return cells
}

// ---------- quota windows ----------

// A weekly window of one model: drawn only once that model has used some of it.
// Claude Code 2.1.353 sends mods five_hour, seven_day and a gateway's spend_limit, and no window of one model: this is ready for when it does.
export function isModelWindow(kind: string): boolean {
  return /^seven_day_.+$/.test(kind)
}

export function isExpired(w: UsageWindow, now: number): boolean {
  return resetTime(w) <= now
}

// What stands after a reset nobody read: nothing used, as far as the clock can tell.
export const emptied = (w: Pick<UsageWindow, 'kind' | 'resetsAt' | 'resetWas'>): UsageWindow => ({ kind: w.kind, percentUsed: 0, isAssumed: true, resetWas: w.resetsAt ?? w.resetWas })

// The quota is the whole account's: with no reading for this long, it may have been spent elsewhere meanwhile.
export const READING_OLD_MS = HOUR_MS
export const isOldReading = (data: Pick<Reading, 'readAt'>, now: number): boolean => data.readAt !== undefined && now - data.readAt >= READING_OLD_MS

// Of what another session read last, the figures still worth showing to one that has none: within their window, and not long ago.
// A figure only rises within its window, so one of the week says something for a day.
export const KNOWN_FOR_MS = { week: 24 * HOUR_MS, other: HOUR_MS }
export const knownFor = (kind: string): number => (kind === 'seven_day' ? KNOWN_FOR_MS.week : KNOWN_FOR_MS.other)
export function stillKnown(shared: SharedQuota | null | undefined, now: number): SharedQuota['windows'] {
  return (shared?.windows ?? []).filter(w => !w.isAssumed && !isModelWindow(w.kind) && resetTime(w) > now && now - (shared?.at ?? 0) < knownFor(w.kind))
}

// Two readings of one window, as opposed to the window before a reset and the one after it.
export function isSameWindow(a: { resetsAt?: string }, b: { resetsAt?: string }): boolean {
  if (!a.resetsAt || !b.resetsAt) return !a.resetsAt && !b.resetsAt
  return Math.abs(resetTime(a) - resetTime(b)) < HOUR_MS
}

// Of the windows that are used up, the one that resets last: the others free nothing before it does. That of a model holds back that model alone.
export function freedLast(windows: readonly UsageWindow[]): UsageWindow | null {
  const full = windows.filter(w => isSpent(w) && !isModelWindow(w.kind) && !Number.isNaN(resetTime(w)))
  return full.sort((a, b) => resetTime(b) - resetTime(a))[0] ?? null
}

// 5-hour first, then weekly, then the per-model weekly ones in alphabetical order.
function sortKey(w: UsageWindow): string {
  if (w.kind === 'five_hour') return '0'
  if (w.kind === 'seven_day') return '1'
  return `2${w.kind}`
}

// `at`: when these figures were read, by this session or by another one.
export function toWindows(limits: SharedQuota['windows'], previous: UsageWindow[], now: number, at = now): UsageWindow[] {
  return limits
    .map(({ kind, percentUsed, resetsAt, isAssumed, resetWas }) => {
      const read: UsageWindow = { kind, percentUsed, resetsAt, ...(isAssumed ? { isAssumed, resetWas } : {}) }
      // the last response can predate the reset: its figure belongs to a window that is over
      const base = isExpired(read, now) ? emptied(read) : read
      const found = previous.find(w => w.kind === kind)
      const old = found && isSameWindow(found, base) ? found : undefined
      // what was read before it fell, by a limit reset or another plan, is of a quota that is gone
      if (canBurst(kind) && !base.isAssumed) base.recent = withReading(isCarriedOn(old, base) ? old?.recent : undefined, { at, percent: base.percentUsed })
      if (!old) return base
      const delta = Math.round((base.percentUsed - old.percentUsed) * 10) / 10
      return delta > 0 ? { ...base, rise: delta, roseAt: now } : { ...base, rise: old.rise, roseAt: old.roseAt }
    })
    .sort((a, b) => sortKey(a).localeCompare(sortKey(b)))
}

// The figures Claude Code holds came with the last response, and it does not say when that was. Each response moves the moment its prompt
// cache expires, which tells.
export const TTL_MS = { '5m': 5 * 60_000, '1h': HOUR_MS }
export const answeredAt = (cache: { expiresAt?: number; ttl?: keyof typeof TTL_MS } | undefined, now: number): number | undefined =>
  cache?.expiresAt === undefined || cache.ttl === undefined ? undefined : Math.min(now, cache.expiresAt - TTL_MS[cache.ttl])

// Whether a later reading stands already. What is dated ahead of the clock was read before the clock was set back.
export const isOutdated = (at: number, standing: number | undefined, now: number): boolean => standing !== undefined && standing <= now && at < standing

// As the mod is loaded into an open session: what Claude Code holds or what the mod had followed until then, whichever was read last. It
// goes by the date, since a quota can go down as well, with another plan.
type Read = { windows: UsageWindow[]; readAt?: number }
export function lastRead(held: Read, known: Read): Read {
  const isKnownLater = known.windows.length > 0 && (known.readAt ?? 0) >= (held.readAt ?? 0)
  return held.windows.length === 0 || isKnownLater ? { windows: known.windows, readAt: known.readAt } : held
}

// With no date to go by, of two readings of one window the higher is the later, since usage hardly ever goes down, and of two windows the
// one that resets last.
type Figure = Pick<UsageWindow, 'percentUsed' | 'resetsAt'>
const isLater = (a: Figure, b: Figure): boolean => (isSameWindow(a, b) ? a.percentUsed > b.percentUsed : (resetTime(a) || 0) > (resetTime(b) || 0))

// Each window as it was read last, by one or the other.
export const laterOf = (held: readonly UsageWindow[], known: readonly UsageWindow[]): UsageWindow[] =>
  held.map(w => {
    const other = known.find(one => one.kind === w.kind)
    return other && !isLater(w, other) ? other : w
  })

// Whether some window still open was read later than it is known here.
export const hasLater = (read: readonly UsageWindow[], known: readonly UsageWindow[], now: number): boolean =>
  read.some(w => !isExpired(w, now) && known.some(one => one.kind === w.kind && isLater(w, one)))

// ---------- quota shared between sessions ----------

// The quota belongs to the account, and a mod is not told which one a session uses. Two sessions on one account
// see the same reset: the weekly one tells accounts apart best, the 5-hour one stands in for it. A week follows another at the same
// hour, so its reset is known again after it has passed: a session left idle over it goes on following the others.
const SAME_RESET_MS = 5 * 60_000
export function isSameAccount(a: SharedQuota['windows'], b: SharedQuota['windows']): boolean {
  const weekly = [a, b].map(list => {
    const w = list.find(one => one.kind === 'seven_day')
    return resetTime({ resetsAt: w?.resetsAt ?? w?.resetWas })
  })
  const apart = Math.abs((weekly[0] ?? Number.NaN) - (weekly[1] ?? Number.NaN))
  if (!Number.isNaN(apart)) return Math.min(apart % WEEK_MS, WEEK_MS - (apart % WEEK_MS)) < SAME_RESET_MS
  // behind a gateway an account has neither, and a limit of its own
  const [x, y] = [a, b].map(list => resetTime(list.find(one => one.kind === 'five_hour') ?? list.find(one => one.kind === 'spend_limit') ?? {}))
  return Math.abs((x ?? Number.NaN) - (y ?? Number.NaN)) < SAME_RESET_MS
}

export function toShared(windows: readonly UsageWindow[], at: number): SharedQuota {
  return { at, isDated: true, windows: windows.map(({ kind, percentUsed, resetsAt, isAssumed, resetWas }) => ({ kind, percentUsed, resetsAt, ...(isAssumed ? { isAssumed, resetWas } : {}) })) }
}

// Whether the date of a value can be gone by. A session still on 0.14 writes the figures of an older response with the date of now, and nothing
// in them says so: one with no word of its date is not taken for later where it would take a figure back.
export const isTrusted = (shared: SharedQuota, known: readonly UsageWindow[], now: number): boolean => shared.isDated === true || !hasLater(known, shared.windows, now)

export function isSameQuota(a: SharedQuota | null, b: SharedQuota): boolean {
  return a !== null && JSON.stringify(a.windows) === JSON.stringify(b.windows)
}

// Dated by a clock that was set back since: until its hour came again, it would pass for the news of the moment.
export const isAhead = (at: number, now: number): boolean => at > now + 60_000

// What the store holds was written by some version of this mod, not necessarily this one.
export function readShared(value: unknown, now: number): SharedQuota | null {
  const one = value as Partial<SharedQuota> | null | undefined
  if (typeof one !== 'object' || one === null || typeof one.at !== 'number' || !Array.isArray(one.windows)) return null
  if (isAhead(one.at, now)) return null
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

// A quota can go down in the middle of a window, with another plan: what was told of a figure well above the one that stands is no longer
// told. The slack is that of the levels.
export const isTold = (told: readonly Told[], w: UsageWindow, level: number): boolean =>
  told.some(one => isOf(one, w) && one.level >= level && (one.level === PACED || Math.round(w.percentUsed) >= one.level - SLACK))

export function withTold(told: readonly Told[], news: readonly UsageWindow[], levelOf: (w: UsageWindow) => number): Told[] {
  const more = news.flatMap(w => (w.resetsAt ? [{ kind: w.kind, resetsAt: w.resetsAt, level: levelOf(w) }] : []))
  return [...told.filter(one => !news.some(w => isOf(one, w))), ...more]
}

// ---------- prompt cache ----------

export const COLD_MIN_TOKENS = 50_000
type PromptCache = { isWarm: boolean; expiresAt?: number; recacheTokens?: number }

// What the next request caches again. Each model has a cache of its own: with another one chosen, `isOther`, that is all of it, warm as the
// cache may be. With no expiry at all, the account never caches: that is not a cold cache.
export function coldCache(cache: PromptCache | undefined, wasWarm: boolean, isOther = false): number | null {
  if (!cache || (cache.isWarm && !isOther) || (cache.expiresAt === undefined && !wasWarm)) return null
  return (cache.recacheTokens ?? 0) >= COLD_MIN_TOKENS ? (cache.recacheTokens ?? null) : null
}

// ---------- context ----------

export function toContextUsage(c: { tokens?: number; window: number; percent?: number } | undefined): ContextUsage | null {
  if (!c || c.tokens === undefined || !c.window) return null
  return { tokens: c.tokens, window: c.window, percent: c.percent ?? Math.round((c.tokens / c.window) * 100) }
}

// Measures against the window Claude Code compacts at when it is smaller than the model's, as /context does. Nothing is more than full.
export function withLimit(c: ContextUsage, limit: number | null | undefined): ContextUsage {
  if (!limit || limit >= c.window) return c.percent > 100 ? { ...c, percent: 100 } : c
  return { ...c, window: limit, percent: Math.min(100, Math.round((c.tokens / limit) * 100)) }
}

// The window Claude Code compacts at, and where it does, as long as they hold. A conversation more than a tenth past that window shows that
// it is not the one in force: Claude Code can tell a narrower one than it goes by, as after a change of model. A smaller excess is what the
// last response added, before the compaction it brings.
const PAST_WINDOW = 1.1
export function limitsOf(data: Pick<Reading, 'context' | 'contextLimit' | 'compactAt'>): Pick<Reading, 'contextLimit' | 'compactAt'> {
  const { context, contextLimit, compactAt } = data
  return context && contextLimit && context.tokens > contextLimit * PAST_WINDOW ? { contextLimit: null, compactAt: null } : { contextLimit, compactAt }
}

// The context on screen: the last measurement, or the live figure once it is ahead of it.
export function liveContext(data: Reading, live: number | null, isExact = false): ContextUsage | null {
  if (!data.context) return null
  // by what was measured: the live count going past would change the window in the middle of a response
  const { contextLimit } = limitsOf(data)
  if (live === null || live <= data.context.tokens) return withLimit(data.context, contextLimit)
  // counted from the text coming in, so an estimate until the request is measured
  const ahead = { ...data.context, isEstimate: !isExact || data.context.isEstimate, tokens: live, percent: Math.min(100, Math.round((live / data.context.window) * 100)) }
  return withLimit(ahead, contextLimit)
}

// Which row of the breakdown is the conversation. Claude Code 2.1.333 gives a mod no id, only the name.
export const isConversation = (one: { id?: string; name?: string }): boolean => (one.id === undefined ? one.name === 'Messages' : one.id === 'messages')

// What the window holds besides the conversation: system prompt, tools, memory files. A compaction leaves it as it is.
export function fixedTokens(breakdown: { totalTokens: number; categories: readonly { id?: string; name?: string; tokens: number }[] } | undefined): number | null {
  const messages = breakdown?.categories.find(isConversation)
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
// How many more turns fit in that room, by what the last ones added. Two of them say nothing yet of a third.
const TURNS_MIN = 3
export const GROWTHS_KEPT = 5
function turnsLeft(room: number, growths: readonly number[] | undefined, t: Messages): string {
  if (!growths || growths.length < TURNS_MIN) return ''
  const mean = growths.reduce((n, one) => n + one, 0) / growths.length
  const n = mean > 0 ? Math.floor(room / mean) : 0
  return n < 1 || n > 20 ? '' : ` · ${(t.turns[n === 1 ? 0 : 1] ?? '').replace('{n}', String(n))}`
}

export function contextCount(c: ContextUsage, data: Pick<Reading, 'context' | 'contextLimit' | 'compactAt' | 'endedAt' | 'growth' | 'growths'>, t: Messages): { text: string; isWarning: boolean } {
  const mark = c.isEstimate ? '~' : ''
  const { compactAt } = limitsOf(data)
  if (compactAt) {
    const room = Math.max(0, compactAt - c.tokens)
    const isWarning = data.endedAt != null && (data.growth ?? 0) > compactAt - data.endedAt
    if (isWarning || room <= c.window * ROOM_SHARE) return { text: `${isWarning ? '⚠ ' : ''}↓${mark}${shortTokens(room, t)}${isWarning ? '' : turnsLeft(room, data.growths, t)}`, isWarning }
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
  const context = data.context ? withLimit(data.context, limitsOf(data).contextLimit) : null
  if (context) list.push({ id: 'context', percent: context.percent })
  return list
}

// The alert level an item stands at. A few points of slack keep a figure hovering around 70 from alerting twice.
const SLACK = 5
// `top` is the percentage the second level stands at. It goes by the figure as the band writes it.
export function alertLevel(exact: number, before = 0, top = 90): number {
  const percent = Math.round(exact)
  const reached = percent >= top ? 90 : percent >= 70 ? 70 : 0
  return before > reached && percent >= (before === 90 ? top : before) - SLACK ? before : reached
}

// A window of the quota is news at 70% only when it is used faster than it passes; whoever uses most of a week spends its last days up there.
// One on course to run out stands above that at any percentage, but for the week, of which Claude Code itself warns. Near the end it always is.
// That of the 5-hour window waits until half of it is used, or it is to run out within half an hour: below that, many of them calm down by
// themselves. The band says so all along.
export const PACED = 80
const PACED_FROM = { percent: 50, left: 30 * 60_000 }
export function quotaLevel(w: UsageWindow, ahead: Forecast, now: number): number {
  const reached = alertLevel(w.percentUsed)
  if (reached === 90) return 90
  if (canBurst(w.kind) && ahead.out !== null) {
    if (w.kind !== 'five_hour' || Math.round(w.percentUsed) >= PACED_FROM.percent || ahead.out - now <= PACED_FROM.left) return PACED
  }
  return reached === 70 && !isOnCourse(ahead) ? 70 : 0
}

// Inside one window usage only rises, and what was reached stays reached: at an even pace a figure goes back and forth over the same level at
// each point. Unless it went down, with another plan.
export const isCarriedOn = (before: UsageWindow | undefined, w: UsageWindow): boolean =>
  before !== undefined && isSameWindow(before, w) && w.percentUsed > before.percentUsed - SLACK

// The context is compacted before it is full, on a small window well before 90%: its second level comes ahead of that.
export function topLevel(data: Reading): number {
  const { contextLimit, compactAt } = limitsOf(data)
  if (!data.context || !compactAt) return 90
  const { window } = withLimit(data.context, contextLimit)
  return Math.min(90, Math.floor((compactAt / window) * 100) - 5)
}

// ---------- drawing ----------

// on a narrow terminal, before anything it stands beside has to go
export const SHORT_CELLS = 4

// How much of a bar is filled, in halves of a cell: one line, thick as far as the level and thin from there on.
export function halvesOf(percent: number, cells = CELLS): number {
  if (Math.round(percent) >= 100) return cells * 2
  // the last half is for a window that is used up, and for nothing less
  return percent > 0 ? Math.max(1, Math.min(cells * 2 - 1, Math.round((percent / 100) * cells * 2))) : 0
}

// The bar in runs of one tone. `from` is the level it is climbing from: the cells gained since are told apart, to be drawn lit. `due` is where
// the level would be at an even pace, a stroke across the line.
export type Tone = 'filled' | 'gained' | 'empty' | 'due'
export type BarPart = { text: string; tone: Tone }
// `stop`: where the line ends in practice, as for the context, which is compacted there
export type BarOptions = { from?: number; due?: number | null; stop?: number | null; cells?: number }
export function bar(percent: number, { from = percent, due = null, stop = null, cells = CELLS }: BarOptions = {}): BarPart[] {
  const all = halvesOf(percent, cells)
  const kept = Math.min(all, halvesOf(from, cells))
  const place = (share: number | null): number => (share === null || all === cells * 2 ? -1 : Math.max(0, Math.min(cells - 1, Math.floor((share / 100) * cells))))
  const at = place(due)
  const end = place(stop)
  const parts: BarPart[] = []
  for (let i = 0; i < cells; i += 1) {
    const halves = Math.max(0, Math.min(2, all - i * 2))
    const text = (i === at ? '┼┽┿' : i === end ? '┤┥┥' : '─╾━').charAt(halves)
    const tone: Tone = halves > 0 ? (all > kept && (i + 1) * 2 > kept ? 'gained' : 'filled') : i === at || i === end ? 'due' : 'empty'
    const last = parts.at(-1)
    if (last?.tone === tone) last.text += text
    else parts.push({ text, tone })
  }
  return parts
}

// ---------- a font without the signs ----------

// Every sign of the band with one of any keyboard in its place, as wide as it.
const PLAIN: Record<string, string> = {
  '─': '-', '╾': '=', '━': '=', '┼': '|', '┽': '|', '┿': '|', '┤': '|', '┥': '|', '┆': '|', '⇄': '=', '→': '>', '░': '.', '▒': ':', '▓': '%', '█': '#',
  '✢': '+', '✶': '*', '✻': '*', '✽': '*', '⋆': '*', '✧': '*', '✦': '+', '○': '0', '◔': '1', '◑': '2', '◕': '3', '●': '4', '◉': '5',
  '⚠': '!', '↺': '@', '◌': 'o', '❄': '#', '◷': '&', '☾': 'z', '◆': '?', '✗': 'X', '✓': 'v', '▸': '>', '▪': '-', '▶': '>', '↑': '^', '↓': 'v', '×': 'x', '·': '.', '…': '~',
}
export const plain = (text: string): string => [...text].map(c => PLAIN[c] ?? c).join('')

// The icon breathes while the model responds or compacts, blooms once when it is done, and rests.
const BREATH = ['·', '✢', '✶', '✻', '✽', '✽', '✻', '✶', '✢', '·']
export const REST_ICON = '✻'
// of a response that failed: the red alone would not tell it in every theme
export const FAILED_ICON = '✗'
// The same breath, for one agent at work.
export const breath = (now: number): string => BREATH[Math.floor(now / TICK_MS) % BREATH.length] ?? REST_ICON
// Whether the icon is on the move: in a response, a compaction, and the bloom that ends them.
export const isBreathing = (activity: Activity, now: number): boolean => activity.phase === 'working' || activity.phase === 'compacting' || (activity.phase === 'done' && now - activity.since < TICK_MS * 3)

// The cell of a Raster one column wide, in the colors of the terminal: what `$.ui.blit` paints over without the band being drawn again. A
// Raster takes no color of the theme, so the default is the one that reads in a light terminal and in a dark one.
const DEFAULT_COLOR = 0x01000000
export function cellOf(text: string): string {
  const words = Uint32Array.of(text.codePointAt(0) ?? 32, DEFAULT_COLOR, DEFAULT_COLOR)
  return (new Uint8Array(words.buffer) as Uint8Array & { toBase64(): string }).toBase64()
}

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
export const GLINT_MS = 1_200
export const EFFECT_MS: Record<Effect['kind'], number> = { model: MORPH_STEPS * 100, level: COUNT_MS + 360, glint: GLINT_MS, fresh: 4_000 }
export function isRunning(effect: Effect, now: number): boolean {
  return now - effect.startedAt < EFFECT_MS[effect.kind]
}

// A level on its way from one figure to another: quick at first, easing in.
export function levelAt(effect: { from: number; to: number; startedAt: number }, now: number): number {
  const p = Math.min(1, Math.max(0, (now - effect.startedAt) / COUNT_MS))
  return effect.from + (effect.to - effect.from) * (1 - (1 - p) ** 3)
}

// The light that crosses an item once: the first cell it lies on and the one past the last, of an item that wide.
const GLINT_CELLS = 5
export function glintAt(effect: { startedAt: number }, now: number, width: number): [number, number] {
  const p = Math.min(1, Math.max(0, (now - effect.startedAt) / GLINT_MS))
  const from = Math.round(p * (width + GLINT_CELLS)) - GLINT_CELLS
  return [from, from + GLINT_CELLS]
}

// One frame of a model change: letters of the old name break into particles, then the new name forms out of them.
// Every frame is as wide as the longer name, so the rest of the band holds still.
export function morphFrame(m: { from: string; to: string; step: number }): { text: string; isParticle: boolean }[] {
  // one entry for each cell: a letter that takes two is followed by an empty one, and both break and form as one
  const cells = (name: string): string[] => [...name].flatMap(c => (WIDE.test(c) ? [c, ''] : [c]))
  const from = cells(m.from)
  const to = cells(m.to)
  const half = MORPH_STEPS / 2
  const isForming = m.step >= half
  const progress = isForming ? (m.step - half) / half : m.step / half
  const parts: { text: string; isParticle: boolean }[] = []
  for (let i = 0; i < Math.max(from.length, to.length); i++) {
    const letter = (isForming ? to[i] : from[i]) ?? ' '
    const k = letter === '' ? i - 1 : i
    const threshold = ((k * 5 + 2) % 7) / 7
    const isParticle = isForming ? progress <= threshold : progress > threshold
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

// What a narrow band gives up, one after the other: the next wake-up, token counts and wording, the word of the effort, whose sign stays,
// the reset time of the week, then the others, the name of a session that waits, bars, what each window rose by, and at last the reset beside a ⚠: that of the week first, then
// that of a window that comes back sooner. What warns stays, in fewer words.
const GIVEN_UP = ['air', 'wake', 'words', 'longBars', 'weekResets', 'resets', 'names', 'bars', 'rises', 'weekOutReset', 'outReset'] as const
export type Fit = Record<(typeof GIVEN_UP)[number], boolean>
const without = (n: number): Fit => Object.fromEntries(GIVEN_UP.map((name, i) => [name, i >= n])) as Fit
const LEAST = without(GIVEN_UP.length)
const FITS: readonly Fit[] = GIVEN_UP.map((_, n) => without(n))

export function pickFit(columns: number | undefined, width: (d: Fit) => number): Fit {
  if (columns === undefined) return without(0)
  return FITS.find(d => width(d) <= columns) ?? LEAST
}
