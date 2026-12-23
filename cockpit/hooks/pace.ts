import type { Rhythm, Seen, UsageWindow } from '../types'

// Pure logic of the forecasts: when a window of the quota runs out, and how much of the week goes unused.

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
export const WEEK_MS = 168 * HOUR_MS
// the slots the requests are written down in: see spend.ts
export const SLOT_MS = 10 * MINUTE_MS
const WEEK_SLOTS = WEEK_MS / SLOT_MS

// `out`: when the window runs out, or null when it is not worth a warning. `end`: the percentage it is on course to reach by its reset,
// null where its length is not known. `isDayOnly`: by the hours worked nothing is left to work from `out` to the reset, so it is named by its
// day alone.
export type Forecast = { out: number | null; end: number | null; isDayOnly?: boolean }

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

// The slots of a week ago that come again before the window resets, by their place in the list of all: `next` is that of the first after the one
// under way, and `end` the one past the last.
type Ahead = { slots: readonly number[]; next: number; end: number }
// `soFar`: the slots worked in this window. `toCome`: those still to come after the one under way at that moment.
type Week = { ahead: Ahead; soFar: number; toCome: (at: number) => number; endAt: (at: number, toCome: number) => { clock: number; hours: number; mean: number }; isLit: (at: number, toCome: number) => boolean }

// The place of the first slot that is no longer before. They stand in the order they come, so the list is halved at each step: the band asks at
// every redraw, eight times a second while the model responds, and going through the thousand slots of a full week was most of what one cost.
function placeOf(slots: readonly number[], isBefore: (slot: number) => boolean): number {
  let [low, high] = [0, slots.length]
  while (low < high) {
    const middle = (low + high) >> 1
    if (isBefore(slots[middle] ?? 0)) low = middle + 1
    else high = middle
  }
  return low
}

// Null where the week before says nothing of this one.
function hoursAhead(reset: number, now: number, rhythm: Rhythm | null): Ahead | null {
  // it must have been counting for all of the week it looks back on
  if (!rhythm || !(reset > now) || rhythm.since > now - WEEK_MS + SLOT_MS) return null
  const { slots } = rhythm
  const before = Math.floor(now / SLOT_MS) - WEEK_SLOTS
  const opened = Math.floor((reset - WEEK_MS) / SLOT_MS)
  // with next to nothing in the three days after this moment of last week, the person was away, or out of quota: it says nothing of this one.
  // Unless it was at work right then: that is the end of a day, before the days off of every week. Whoever has three of them in a row is told by
  // the clock that night: longer than three days, the rule would miss half of the absences it is for.
  const next = placeOf(slots, slot => slot <= before)
  const inSpan = placeOf(slots, slot => slot <= before + HOURS.away.span) - next
  if (inSpan < HOURS.away.least && !((slots[next] ?? Infinity) <= before + HOURS.away.soon)) return null
  return { slots, next, end: placeOf(slots, slot => slot < opened) }
}

function weekOf(w: UsageWindow, now: number, ahead: Ahead | null): Week | null {
  if (!ahead || w.kind !== 'seven_day' || w.percentUsed <= 0) return null
  const { slots, end } = ahead
  const reset = resetTime(w)
  const current = Math.floor(now / SLOT_MS)
  // the one under way is counted in the slots so far
  const soFar = placeOf(slots, slot => slot <= current) - end
  const toCome = (at: number): number => {
    const gone = Math.floor(at / SLOT_MS) - WEEK_SLOTS
    return Math.max(0, end - placeOf(slots, slot => slot <= gone))
  }
  if (soFar < HOURS.minWindow || soFar + toCome(now) < HOURS.minWeek) return null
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
  return { ahead, soFar, toCome, endAt, isLit }
}

function weekForecast(w: UsageWindow, now: number, week: Week): Forecast {
  const { ahead, soFar } = week
  const toCome = week.toCome(now)
  const end = week.endAt(now, toCome).mean
  if (!week.isLit(now, toCome)) return { out: null, end }
  const reset = resetTime(w)
  // the earlier of the two: at the pace so far by the clock, and along the hours worked last week
  const steady = reset - WEEK_MS + ((now - (reset - WEEK_MS)) * 100) / w.percentUsed
  const last = Math.ceil(((100 - w.percentUsed) * soFar) / w.percentUsed) - 1
  const lastSlot = last < toCome ? ahead.slots[ahead.next + last] : undefined
  return { out: Math.min(steady, lastSlot === undefined ? reset : (lastSlot + WEEK_SLOTS + 1) * SLOT_MS), end }
}

// With no more use, each slot that goes by is one less to come.
function weekStaleAt(now: number, week: Week, out: number): number {
  let at = now
  while (at < out && week.isLit(at, week.toCome(at))) at += SLOT_MS
  return Math.min(at, out)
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
  const left = week.toCome(at)
  const inDay = left - week.toCome(at + DAY.span)
  return inDay < WORKDAY_SLOTS && week.endAt(at, left).mean < HOURS.plenty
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
function namedByHours(told: Forecast, now: number, ahead: Ahead | null): Forecast {
  const { out } = told
  if (out === null || !ahead) return told
  const { slots, end } = ahead
  const current = Math.floor(now / SLOT_MS)
  const isAtWork = placeOf(slots, slot => slot <= current - NEAR.since) < placeOf(slots, slot => slot <= current)
  if (out - now <= NEAR.ahead && isAtWork) return told
  // the slot the estimate falls in, or the one that ends at it
  const first = Math.ceil(out / SLOT_MS) - 1 - WEEK_SLOTS
  const place = placeOf(slots, slot => slot < first)
  const slot = place < end ? slots[place] : undefined
  return slot === undefined ? { ...told, isDayOnly: true } : { ...told, out: Math.max(out, (slot + WEEK_SLOTS) * SLOT_MS) }
}

// ---------- what the band says ----------

// How much of a window would be used by now at an even pace, or null where its length is not known. The week goes by the hours worked, once they
// say something: a weekend ahead leaves nothing to spare.
export function dueShare(w: UsageWindow, now: number, rhythm: Rhythm | null = null): number | null {
  const duration = windowDuration(w.kind)
  const reset = resetTime(w)
  if (duration === null || !(reset > now) || reset - now > duration) return null
  const week = weekOf(w, now, w.kind === 'seven_day' ? hoursAhead(reset, now, rhythm) : null)
  return 100 * (week ? week.soFar / (week.soFar + week.toCome(now)) : 1 - (reset - now) / duration)
}

// What a forecast stands on: the pace of the window, and `late`, what it rose by lately, where that runs out sooner. In the last day for the
// week, in the last minutes for what can run out in a burst.
function groundsOf(w: UsageWindow, now: number, rhythm: Rhythm | null) {
  const ahead = /^seven_day/.test(w.kind) ? hoursAhead(resetTime(w), now, rhythm) : null
  const week = weekOf(w, now, ahead)
  const steady: Forecast = week ? weekForecast(w, now, week) : { out: paceEta(w, now), end: steadyEnd(w, now)?.end ?? null }
  const trail = w.kind === 'seven_day' ? rhythm?.trail : undefined
  const recent = trail ? (isDayOff(week, now) ? null : dayEta(w, now, trail)) : burstEta(w, now)
  const late = recent === null || (steady.out !== null && steady.out <= recent) ? null : recent
  return { ahead, week, steady, trail, late }
}

export function forecast(w: UsageWindow, now: number, rhythm: Rhythm | null = null): Forecast {
  const { ahead, steady, late } = groundsOf(w, now, rhythm)
  return namedByHours(late === null ? steady : { ...steady, out: late }, now, ahead)
}

// With no more use a warning moves away by itself, and this is when it stops being true. Apart from the forecast, since only the timer that
// waits for it asks: it is found by going through the hours until then.
export function staleAt(w: UsageWindow, now: number, rhythm: Rhythm | null = null): number | null {
  const { week, steady, trail, late } = groundsOf(w, now, rhythm)
  if (late !== null) return trail ? dayStaleAt(w, now, trail, week, late) : burstStaleAt(w, now, late)
  if (!week) return paceStaleAt(w, now)
  return steady.out === null ? null : weekStaleAt(now, week, steady.out)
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
  const week = weekOf(w, now, hoursAhead(resetTime(w), now, rhythm))
  const toCome = week?.toCome(now) ?? 0
  const isResting = left > UNUSED.ahead
  if (isResting && !(week && toCome <= UNUSED.rest.slots)) return null
  const hours = week?.endAt(now, toCome).hours ?? 0
  const end = isResting ? hours : Math.max(steady.end, hours)
  const share = 100 - end
  return share >= UNUSED.min ? Math.floor(share / 5) * 5 : null
}
