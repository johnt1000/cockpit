import type { Rhythm, Seen, UsageWindow } from '../types'

// Pure logic of the forecasts: when a window of the quota runs out, and how much of the week goes unused.

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
export const WEEK_MS = 168 * HOUR_MS
// the slots the requests are written down in: see spend.ts
export const SLOT_MS = 10 * MINUTE_MS
const WEEK_SLOTS = WEEK_MS / SLOT_MS

// `out`: when the window runs out, or null when it is not worth a warning. `end`: the percentage it is on course to reach by its reset,
// null where its length is not known. `staleAt`: with no more use a warning moves away by itself, and this is when it stops being true.
// `isDayOnly`: by the hours worked nothing is left to work from `out` to the reset, so it is named by its day alone.
export type Forecast = { out: number | null; end: number | null; staleAt: number | null; isDayOnly?: boolean }

export function windowDuration(kind: string): number | null {
  if (kind === 'five_hour') return 5 * HOUR_MS
  if (/^seven_day/.test(kind)) return WEEK_MS
  return null
}

export const resetTime = (w: { resetsAt?: string }): number => (w.resetsAt ? Date.parse(w.resetsAt) : Number.NaN)

// What the band writes as 100% is used up: there is nothing left to run out.
export const isSpent = (w: UsageWindow): boolean => Math.round(w.percentUsed) >= 100

// ---------- at a steady pace since the window opened ----------

// When a pace is worth a warning: how much of the window must have passed, and how long before the reset it must run out,
// both as a share of the window. Nobody works around the clock, so a week needs a whole day first and a wider margin.
// The margin is never more than a third of the time left: near the reset, running out is worth a word at any distance from it.
const PACE = { hours: { minElapsed: 0.1, margin: 0.05 }, week: { minElapsed: 1 / 7, margin: 0.2 } }
const MARGIN_OF_REST = 1 / 3
const paceRule = (kind: string) => (kind === 'five_hour' ? PACE.hours : PACE.week)

// When the window runs out if usage keeps its pace, or null when it lasts until the reset.
export function paceEta(w: UsageWindow, now: number): number | null {
  const duration = windowDuration(w.kind)
  const reset = resetTime(w)
  if (duration === null || Number.isNaN(reset) || w.percentUsed <= 0 || isSpent(w) || now >= reset) return null
  const { minElapsed, margin } = paceRule(w.kind)
  const startedAt = reset - duration
  const elapsed = now - startedAt
  if (elapsed < duration * minElapsed) return null
  const eta = startedAt + (elapsed * 100) / w.percentUsed
  return eta < reset - Math.min(duration * margin, (reset - now) * MARGIN_OF_REST) ? eta : null
}

// The moment the warning names has come, or the window now lasts until the reset.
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

// The share of the window that has passed, and the percentage a steady pace reaches at its reset.
function steadyEnd(w: UsageWindow, now: number): { passed: number; end: number } | null {
  const duration = windowDuration(w.kind)
  if (duration === null) return null
  const passed = 1 - (resetTime(w) - now) / duration
  return passed > 0 && passed < 1 ? { passed, end: w.percentUsed / passed } : null
}

// ---------- by the hours the person works ----------

// A week is not used around the clock, and the plain average takes a weekend for work or a working day for rest. The ten-minute slots
// with any use in the last seven days tell better: up to when this window opened they are last week's version of what is still to come,
// and from there on what this window has had so far.
//
// Neither is right by itself. Tried on weeks of real use, the hours alone keep quiet in the very weeks that run out, which are heavier than
// the ones before them. So the plain average lights the warning, the hours silence it only where they leave plenty, and the two averaged
// light it as well, which is sooner for whoever keeps regular hours.
const HOURS = {
  // with less than this the hours say little: slots in the last seven days, and in this window
  minWeek: 30,
  minWindow: 12,
  // up to here, by the hours, the week lasts with plenty to spare
  plenty: 90,
  // days away: under an hour of use in three days, which are more than a weekend, and none of it in the first half hour
  away: { span: 3 * 24 * 6, least: 6, soon: 3 },
}

type Week = { slots: { soFar: number; toCome: number[] }; endAt: (at: number, toCome: number) => { clock: number; hours: number; mean: number }; isLit: (at: number, toCome: number) => boolean }

// The slots of a week ago as they come again before the window resets, from the one under way. Null where that week says nothing of this one.
function hoursAhead(reset: number, now: number, rhythm: Rhythm | null): number[] | null {
  // it must have been counting for all of the week it looks back on
  if (!rhythm || !(reset > now) || rhythm.since > now - WEEK_MS + SLOT_MS) return null
  const current = Math.floor(now / SLOT_MS)
  const opened = Math.floor((reset - WEEK_MS) / SLOT_MS)
  // with next to nothing in the three days after this moment of last week, the person was away, or out of quota: it says nothing of this one.
  // Unless it was at work right then: that is the end of a day, before the days off of every week. Whoever has three of them in a row is told by
  // the clock that night: longer than three days, the rule would miss half of the absences it is for.
  const before = current - WEEK_SLOTS
  const after = rhythm.slots.filter(slot => slot > before && slot <= before + HOURS.away.span)
  if (after.length < HOURS.away.least && !after.some(slot => slot <= before + HOURS.away.soon)) return null
  // a week later: the slots still to come
  return rhythm.slots.filter(slot => slot < opened && slot >= before).map(slot => slot + WEEK_SLOTS)
}

function weekOf(w: UsageWindow, now: number, rhythm: Rhythm | null): Week | null {
  const reset = resetTime(w)
  const ahead = hoursAhead(reset, now, rhythm)
  if (!rhythm || !ahead || w.kind !== 'seven_day' || w.percentUsed <= 0) return null
  const current = Math.floor(now / SLOT_MS)
  const opened = Math.floor((reset - WEEK_MS) / SLOT_MS)
  const soFar = rhythm.slots.filter(slot => slot >= opened && slot <= current).length
  // the one under way is counted in the slots so far
  const toCome = ahead.filter(slot => slot > current)
  if (soFar < HOURS.minWindow || soFar + toCome.length < HOURS.minWeek) return null
  const { percentUsed } = w
  const passedAt = (at: number): number => 1 - (reset - at) / WEEK_MS
  const endAt = (at: number, left: number) => {
    const [byClock, byHours] = [passedAt(at), soFar / (soFar + left)]
    return { clock: percentUsed / byClock, hours: percentUsed / byHours, mean: percentUsed / ((byClock + byHours) / 2) }
  }
  const isLit = (at: number, left: number): boolean => {
    const passed = passedAt(at)
    if (passed < PACE.week.minElapsed || isSpent(w)) return false
    const over = 100 / (1 - Math.min(PACE.week.margin, (1 - passed) * MARGIN_OF_REST))
    const end = endAt(at, left)
    return (end.clock > over && end.hours >= HOURS.plenty) || end.mean > over
  }
  return { slots: { soFar, toCome }, endAt, isLit }
}

function weekForecast(w: UsageWindow, now: number, week: Week): Forecast {
  const { soFar, toCome } = week.slots
  const end = week.endAt(now, toCome.length).mean
  if (!week.isLit(now, toCome.length)) return { out: null, end, staleAt: null }
  const reset = resetTime(w)
  // the earlier of the two: at the pace so far by the clock, and along the hours worked last week
  const steady = reset - WEEK_MS + ((now - (reset - WEEK_MS)) * 100) / w.percentUsed
  const last = toCome[Math.ceil(((100 - w.percentUsed) * soFar) / w.percentUsed) - 1]
  const out = Math.min(steady, last === undefined ? reset : (last + 1) * SLOT_MS)
  // with no more use, each slot that goes by is one less to come
  let at = now
  let gone = 0
  while (at < out) {
    while (gone < toCome.length && (toCome[gone] ?? 0) <= Math.floor(at / SLOT_MS)) gone += 1
    if (!week.isLit(at, toCome.length - gone)) break
    at += SLOT_MS
  }
  return { out, end, staleAt: Math.min(at, out) }
}

// ---------- in a burst ----------

// Work that starts late in a window is hidden by the quiet hours before it. What the window rose by in the last minutes tells it in time
// to stop cleanly. Only a window about to run out counts: a burst further from it ends by itself more often than not.
const BURST = { span: 20 * MINUTE_MS, least: 5 * MINUTE_MS, readings: 3, rise: 8, within: 45 * MINUTE_MS, margin: 15 * MINUTE_MS }

// the week has a rule of its own, below
export const canBurst = (kind: string): boolean => kind === 'five_hour' || kind === 'spend_limit'

// The readings a burst is told by: those of the span, and the one that stood as it began. A figure read again is the same reading.
export function withReading(past: readonly Seen[] | undefined, one: Seen): Seen[] {
  const known = (past ?? []).filter(it => it.at < one.at)
  const list = known.at(-1)?.percent === one.percent ? known : [...known, one]
  const inSpan = list.filter(it => it.at > one.at - BURST.span)
  const before = list[list.length - inSpan.length - 1]
  return before && before.at > one.at - 1.5 * BURST.span ? [before, ...inSpan] : inSpan
}

export function burstEta(w: UsageWindow, now: number): number | null {
  const all = w.recent ?? []
  const inSpan = all.filter(it => it.at > now - BURST.span)
  if (inSpan.length < BURST.readings || isSpent(w)) return null
  // a figure stands until the next one: that of twenty minutes ago is the last one read before then, unless nobody was reading
  const first = all.findLast(it => it.at <= now - BURST.span && it.at > now - 1.5 * BURST.span) ?? inSpan[0]
  if (!first) return null
  const time = Math.min(BURST.span, now - first.at)
  const rise = w.percentUsed - first.percent
  if (rise < BURST.rise || time < BURST.least) return null
  const eta = now + ((100 - w.percentUsed) * time) / rise
  const reset = resetTime(w)
  const isBeforeReset = Number.isNaN(reset) || eta < reset - Math.min(BURST.margin, (reset - now) * MARGIN_OF_REST)
  return eta - now <= BURST.within && isBeforeReset ? eta : null
}

// With no more readings a burst is over within its span.
function burstStaleAt(w: UsageWindow, now: number, eta: number): number {
  let at = now
  while (at < now + BURST.span && burstEta(w, at) !== null) at += MINUTE_MS
  return Math.min(at, eta)
}

// ---------- as in the last day ----------

// A day of many agents is lost in the average of a week, and so is all that comes after a limit reset, which takes the figure back to zero.
// Another day like the last one tells both in time. A figure read more than a day and a half ago does not stand for that of a day ago: what
// was used elsewhere since then would pass for the use of today.
const DAY = { span: 24 * HOUR_MS, oldest: 36 * HOUR_MS, step: HOUR_MS, margin: 6 * HOUR_MS }
// a figure put right by a point or two is the same quota
const SAME_QUOTA = 5

// What the week stood at, oldest first, back to the last one read a day ago or more, with no three of them within an hour. The one that
// stood before a stretch with no reading stays. Returns what it was given when there is nothing to add.
export function withStep(past: Seen[], one: Seen): Seen[] {
  const last = past.at(-1)
  // one read no later than the latest adds nothing, and must not take its place
  if (last && one.at <= last.at) return past
  // further down than that, it fell: a limit reset, or another plan
  if (last && one.percent < last.percent) return one.percent < last.percent - SAME_QUOTA ? [one] : past
  const before = past.at(-2)
  const list = [...(before && one.at - before.at < DAY.step ? past.slice(0, -1) : past), one]
  return list.slice(Math.max(0, list.findLastIndex(it => it.at <= one.at - DAY.span)))
}

// When the week runs out if the day to come is like the last one, or null when it lasts until the reset.
export function dayEta(w: UsageWindow, now: number, trail: readonly Seen[]): number | null {
  const ago = now - DAY.span
  const first = trail.findLast(it => it.at <= ago && it.at > now - DAY.oldest) ?? trail.find(it => it.at > ago)
  const rise = first ? w.percentUsed - first.percent : 0
  if (isSpent(w) || rise <= 0 || w.percentUsed + rise < 100) return null
  const eta = now + ((100 - w.percentUsed) * DAY.span) / rise
  const reset = resetTime(w)
  return eta < reset - Math.min(DAY.margin, (reset - now) * MARGIN_OF_REST) ? eta : null
}

// A heavy Friday does not come again on Saturday: no word of another such day where, by the week before, the one to come holds less than
// an hour of work and the week ends with plenty to spare. A week on course to end near full keeps the warning, day off or not: silenced there
// too, it would too often be told late.
const WORKDAY_SLOTS = 6
function isDayOff(week: Week | null, at: number): boolean {
  if (!week) return false
  const left = week.slots.toCome.filter(slot => slot > Math.floor(at / SLOT_MS))
  const inDay = left.filter(slot => slot <= Math.floor((at + DAY.span) / SLOT_MS)).length
  return inDay < WORKDAY_SLOTS && week.endAt(at, left.length).mean < HOURS.plenty
}

// With no more use, what was used a day ago leaves the count, and a day off comes closer.
function dayStaleAt(w: UsageWindow, now: number, trail: readonly Seen[], week: Week | null, eta: number): number {
  let at = now
  while (at < eta && !isDayOff(week, at) && dayEta(w, at, trail) !== null) at += SLOT_MS
  return Math.min(at, eta)
}

// ---------- an hour the person works at ----------

// A warning of the week names no hour the person does not work. An estimate by the clock or by the last day can fall in the night or on a day
// off: it moves on to the first ten minutes at or after it that were worked a week before. It is never moved back, which would name a time the
// quota still lasts through: with no work left after it, the day alone is named. Somebody at work right now, outside their hours, is told of
// what is near as it is.
const NEAR = { ahead: 2 * HOUR_MS, since: 6 }
function namedByHours(told: Forecast, reset: number, now: number, rhythm: Rhythm | null): Forecast {
  const { out } = told
  if (out === null || !rhythm) return told
  const slots = hoursAhead(reset, now, rhythm)
  if (!slots) return told
  const current = Math.floor(now / SLOT_MS)
  if (out - now <= NEAR.ahead && rhythm.slots.some(slot => slot > current - NEAR.since && slot <= current)) return told
  // the slot the estimate falls in, or the one that ends at it
  const slot = slots.find(one => one >= Math.ceil(out / SLOT_MS) - 1)
  return slot === undefined ? { ...told, isDayOnly: true } : { ...told, out: Math.max(out, slot * SLOT_MS) }
}

// ---------- what the band says ----------

export function forecast(w: UsageWindow, now: number, rhythm: Rhythm | null = null): Forecast {
  const week = weekOf(w, now, rhythm)
  const steady: Forecast = week ? weekForecast(w, now, week) : { out: paceEta(w, now), end: steadyEnd(w, now)?.end ?? null, staleAt: paceStaleAt(w, now) }
  // what it rose by lately: in the last day for the week, in the last minutes for what can run out in a burst
  const trail = w.kind === 'seven_day' ? rhythm?.trail : undefined
  const late = trail ? (isDayOff(week, now) ? null : dayEta(w, now, trail)) : burstEta(w, now)
  const told: Forecast =
    late === null || (steady.out !== null && steady.out <= late) ? steady : { ...steady, out: late, staleAt: trail ? dayStaleAt(w, now, trail, week, late) : burstStaleAt(w, now, late) }
  return /^seven_day/.test(w.kind) ? namedByHours(told, resetTime(w), now, rhythm) : told
}

// Used no faster than it passes: a high figure alone is no news then.
export const isOnCourse = ({ out, end }: Forecast): boolean => out === null && end !== null && end <= 100

// The share of the week that will go unused at this pace, in its last day and a half, when it is worth a word. The clock and the hours
// must both say so, and the one that leaves less is told: it asks the person to spend. To the nearest 5 below, since it is a projection.
// The 5-hour window always leaves some, so it says nothing.
//
// A rest that lasts until the reset, such as a weekend, leaves no day to see it on: it speaks before one as well, once last week had three
// hours of work or less from then on. The clock still counts on that rest, so there the hours tell it alone.
const UNUSED = { ahead: 36 * HOUR_MS, min: 25, rest: { ahead: 84 * HOUR_MS, slots: 18 } }
export function unusedShare(w: UsageWindow, now: number, rhythm: Rhythm | null = null): number | null {
  const left = resetTime(w) - now
  if (w.kind !== 'seven_day' || !(left > 0 && left <= UNUSED.rest.ahead)) return null
  const steady = steadyEnd(w, now)
  // nor beside a warning that another day like the last one uses it all
  if (!steady || dayEta(w, now, rhythm?.trail ?? []) !== null) return null
  const week = weekOf(w, now, rhythm)
  const isResting = left > UNUSED.ahead
  if (isResting && !(week && week.slots.toCome.length <= UNUSED.rest.slots)) return null
  const hours = week?.endAt(now, week.slots.toCome.length).hours ?? 0
  const end = isResting ? hours : Math.max(steady.end, hours)
  const share = 100 - end
  return share >= UNUSED.min ? Math.floor(share / 5) * 5 : null
}
