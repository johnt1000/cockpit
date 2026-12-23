import { expect, test } from 'claude-code/testing'

import type { Rhythm, UsageWindow } from '../types'
import { answeredAt, bar, emptied, isCarriedOn, isOldReading, isOutdated, isSameAccount, lastRead, laterOf, PACED, quotaLevel, runsOutLabel, stillKnown, timeLabel, toShared, toWindows, windowName, resetLabel } from './band'
import { MESSAGES } from './i18n'
import { burstEta, dueShare, forecast as forecastOf, isOnCourse, paceEta, paceStaleAt, staleAt as staleOf, unusedShare, withReading, withStep } from './pace'
import { answering, at, BAND, bandAt, five, HOUR, MIN, NOW, open, reading, ROOM, screenOf, slotsOf, SLOW_MS, storing, usageOf, wallOf, week } from './testing'

// what the band says and, beside it, until when that holds, which only the timer asks for
const forecast = (w: UsageWindow, now: number, rhythm: Rhythm | null = null) => ({ ...forecastOf(w, now, rhythm), staleAt: staleOf(w, now, rhythm) })

const windowOf = (kind: string, percentUsed: number, hoursLeft: number): UsageWindow => ({ kind, percentUsed, resetsAt: new Date(NOW + hoursLeft * HOUR).toISOString() })

// ---------- the pace of a window ----------

test('the pace warning speaks up to the last hours of a window, when running out is certain', () => {
  const isLit = (percent: number, hoursLeft: number) => paceEta(windowOf('seven_day', percent, hoursLeft), NOW) !== null
  // at 97% the average pace empties the week in four hours, whatever is left of it
  expect([40, 34, 30, 24, 12].map(left => isLit(97, left))).toEqual([true, true, true, true, true])
  expect(isLit(92, 30)).toBe(true)
  // on course: it would run out in the last hours, or not at all
  expect(isLit(85, 30)).toBe(false)
  expect(isLit(97, 5)).toBe(false)
  // far from the reset it stands as it always did
  expect(isLit(50, 118)).toBe(true)
  expect(isLit(36, 118)).toBe(false)
  expect(paceEta(windowOf('five_hour', 97, 0.33), NOW)).toBe(NOW + (4.67 * HOUR * 3) / 97)
})

test('the moment a warning stops being true is the one at which it leaves the band', () => {
  const wrong: string[] = []
  for (const [kind, length, minute] of [['five_hour', 5, 1], ['seven_day', 168, 20]] as const)
    for (let percent = 3; percent < 100; percent += 4)
      for (let share = 0.02; share < 1; share += 0.07) {
        const w = windowOf(kind, percent, length * share)
        const eta = paceEta(w, NOW)
        const staleAt = paceStaleAt(w, NOW)
        if (eta === null || staleAt === null) {
          if (eta !== staleAt) wrong.push(`${kind} ${percent}% ${share}`)
          continue
        }
        // with no more use, the first moment at which the warning is off, or names a time already past
        let at = NOW
        while (at < eta && paceEta(w, at) !== null) at += minute * MIN
        if (Math.abs(at - staleAt) > minute * MIN) wrong.push(`${kind} ${percent}% ${share}: ${(at - staleAt) / MIN} min`)
      }
  expect(wrong).toEqual([])
})

// ---------- the week, by the hours worked ----------

// weekdays from 9 to 18, with noon off
const isWorked = (day: number, hour: number) => day >= 1 && day <= 5 && hour >= 9 && hour < 18 && hour !== 12
// in the time zone of whoever runs the test, for dates made in it
const isOffice = (at: Date) => isWorked(at.getDay(), at.getHours())
// where NOW is a Saturday night, three hours behind UTC, whatever the zone of the machine
const isOfficeAtNow = (at: Date) => {
  const there = new Date(at.getTime() - 3 * HOUR)
  return isWorked(there.getUTCDay(), there.getUTCHours())
}
const local = (day: number, hour: number) => new Date(2026, 11, day, hour).getTime()
const rhythmAt = (now: number, isAt = isOffice): Rhythm => ({ since: 0, slots: slotsOf(now - 168 * HOUR, now, isAt) })
const weekUntil = (reset: number, percentUsed: number): UsageWindow => ({ kind: 'seven_day', percentUsed, resetsAt: new Date(reset).toISOString() })

test('a weekend ahead is not taken for time in which the quota goes on being used', () => {
  // the week resets on Monday the 21st at 9: on Friday at 17 it is all but over for whoever rests on the weekend
  const now = local(18, 17)
  const w = weekUntil(local(21, 9), 82)
  expect(paceEta(w, now) === null).toBe(false)
  const ahead = forecast(w, now, rhythmAt(now))
  expect(ahead.out).toBe(null)
  expect(isOnCourse(ahead)).toBe(false)
  // the plain average is what is left with no hours to go by, or too few of them
  expect(forecast(w, now).out).toBe(paceEta(w, now))
  expect(forecast(w, now, { since: now - 100 * HOUR, slots: rhythmAt(now).slots }).out).toBe(paceEta(w, now))
  expect(forecast(w, now, rhythmAt(now, one => one.getDay() === 5 && one.getHours() === 9)).out).toBe(paceEta(w, now))
  // someone who works the weekend through is warned
  expect(forecast(w, now, rhythmAt(now, one => one.getHours() >= 9)).out === null).toBe(false)
})

test('a weekend behind is not taken for a slow start, and the hour named is one of work', () => {
  // the week opened on Thursday the 17th at 21; by Tuesday at noon a good part of it was a weekend
  const now = local(22, 12)
  const w = weekUntil(local(24, 21), 73)
  expect(paceEta(w, now)).toBe(null)
  const { out, staleAt } = forecast(w, now, rhythmAt(now))
  expect(out === null).toBe(false)
  expect(isOffice(new Date((out ?? 0) - 1)) && (out ?? 0) < local(24, 21)).toBe(true)
  // with no more use the hours of last week go by unused, and the warning with them
  expect((staleAt ?? 0) > now && (staleAt ?? 0) <= (out ?? 0)).toBe(true)
  expect(forecast(w, (staleAt ?? 0) + 11 * MIN, rhythmAt(now)).out === null || (staleAt ?? 0) === out).toBe(true)
})

test('after days away the week before says nothing of this one, and the plain average stands in', () => {
  // back on Monday the 4th, after twelve days off, in a week that resets on Saturday the 9th at 21
  const january = (day: number, hour: number) => new Date(2027, 0, day, hour).getTime()
  const isBack = (one: Date) => isOffice(one) && (one.getTime() < local(23, 0) || one.getTime() >= january(4, 0))
  const now = january(5, 14)
  const w = weekUntil(january(9, 21), 65)
  expect(forecast(w, now).out === null).toBe(false)
  expect(forecast(w, now, rhythmAt(now, isBack))).toEqual(forecast(w, now))
  // half an hour of it on the last day of the year makes no difference
  const isLookingIn = (one: Date) => one.getMonth() === 11 && one.getDate() === 31 && one.getHours() === 20 && one.getMinutes() < 30
  expect(forecast(w, now, rhythmAt(now, one => isBack(one) || isLookingIn(one)))).toEqual(forecast(w, now))
  // nor are the days off of every week an absence, be they three: on Thursday at 17:30 the last half hour of last week's was worked as well
  const isFourDays = (one: Date) => isOffice(one) && one.getDay() < 5
  const thursday = local(17, 17) + 30 * MIN
  expect(forecast(weekUntil(local(21, 9), 80), thursday).out === null).toBe(false)
  expect(forecast(weekUntil(local(21, 9), 80), thursday, rhythmAt(thursday, isFourDays)).out).toBe(null)
})

// A whole week as it goes by, for someone who works office hours in it: what the band stands at after each slot of ten minutes, up to the
// end of the week or of the quota. The week opens in January at 21, and `isBefore` says which hours of the one before it were worked.
function playWeek(day: number, perHour: number, isBefore: (at: Date) => boolean): { percent: number; isLit: boolean }[] {
  const opened = new Date(2027, 0, day, 21).getTime()
  const slots = slotsOf(opened - 168 * HOUR, opened, isBefore)
  const seen: { percent: number; isLit: boolean }[] = []
  for (const slot of slotsOf(opened, opened + 168 * HOUR, isOffice)) {
    slots.push(slot)
    const percentUsed = Math.floor(((seen.length + 1) * perHour) / 6)
    if (percentUsed >= 100) break
    seen.push({ percent: percentUsed, isLit: forecast(weekUntil(opened + 168 * HOUR, percentUsed), (slot + 1) * 10 * MIN - 1, { since: 0, slots }).out !== null })
  }
  return seen
}

test('a week that runs out is warned of in time, whatever day it opens on and with the week before worked or not', () => {
  const days = [2, 3, 4, 5, 6, 7, 8]
  const firstLit = (day: number, isBefore: (at: Date) => boolean) => playWeek(day, 5, isBefore).find(one => one.isLit)?.percent ?? 100
  // twenty hours of work use it up
  expect(days.map(day => firstLit(day, isOffice)).filter(percent => percent > 60)).toEqual([])
  expect(days.map(day => firstLit(day, () => false)).filter(percent => percent > 65)).toEqual([])
  // and one that ends at 83% is not, on any day
  expect(days.filter(day => playWeek(day, 2.1, isOffice).some(one => one.isLit))).toEqual([])
})

test('what will go unused is told only when the clock and the hours both say so', () => {
  // the reset is on Friday at 21, a day and a half away on Thursday at 10, with most of two days of work still to come
  const now = local(17, 10)
  const w = weekUntil(local(18, 21), 55)
  expect(unusedShare(w, now)).toBe(30)
  expect(unusedShare(w, now, rhythmAt(now))).toBe(null)
  // the clock leaves 74 of it, and the hours 68: the lesser is told
  expect(unusedShare(weekUntil(local(18, 21), 20), now)).toBe(70)
  expect(unusedShare(weekUntil(local(18, 21), 20), now, rhythmAt(now))).toBe(65)
  // a week that ends on Monday morning, for whoever rests on the weekend: on Friday at 17 there is an hour of work left to use it in, though
  // the clock counts on all of the weekend. Not on Friday at 12, with half a day of work to come, nor for someone at work on Saturdays.
  const friday = (hour: number, isAt = isOffice) => unusedShare(weekUntil(local(21, 9), 40), local(18, hour), rhythmAt(local(18, hour), isAt))
  expect([friday(17), friday(12), friday(17, one => one.getDay() > 0 && one.getHours() >= 9)]).toEqual([55, null, null])
  // back from days away the hours say nothing, and it waits for the last day and a half
  expect(friday(17, one => one.getTime() >= local(16, 9) && isOffice(one))).toBe(null)
})

// to the ten minutes the work is counted in, which not every time zone lines up with its hours
const isAround = (at: number | null, expected: number) => Math.abs((at ?? 0) - expected) <= 10 * MIN

test('the week is not named by an hour nobody works', () => {
  // 88% on Wednesday at 17: at the pace of the clock it is used up in the night, and the next hour of work is Thursday at 9
  const w = weekUntil(local(21, 9), 88)
  expect(isAround(forecast(w, local(16, 17), rhythmAt(local(16, 17))).out, local(17, 9))).toBe(true)
  // a weekly window of one model goes by the same hours
  expect(isAround(forecast({ ...w, kind: 'seven_day_opus' }, local(16, 17), rhythmAt(local(16, 17))).out, local(17, 9))).toBe(true)
  // somebody at work at 23, outside their hours, is told of what is an hour away as it is; with no work tonight it moves to the morning
  const late = local(16, 23)
  const near = weekUntil(local(21, 9), 98.5)
  const out = (isAt = isOffice) => forecast(near, late, rhythmAt(late, isAt)).out!
  expect(out(one => isOffice(one) || one.getTime() >= late - HOUR) - late < HOUR).toBe(true)
  expect(isAround(out(), local(17, 9))).toBe(true)
  // with no hour of work left before the reset it is not moved back, to where the quota still lasts: the day alone is named
  const friday = local(18, 15)
  const gone = forecast(weekUntil(local(21, 9), 70), friday, { ...rhythmAt(friday), trail: [{ at: friday - 24 * HOUR, percent: 38 }, { at: friday, percent: 70 }] })
  expect([gone.out, gone.isDayOnly]).toEqual([friday + 22.5 * HOUR, true])
  expect(runsOutLabel(gone.out ?? 0, friday, MESSAGES.en, gone.isDayOnly)).toBe('Sat')
})

test('whatever the hour, a week names no moment already past, and is looked at again by the time it names', { timeoutMs: SLOW_MS }, () => {
  const wrong: string[] = []
  const reset = local(21, 9)
  for (let at = local(14, 9); at < reset; at += 130 * MIN)
    for (let percent = 20; percent < 100; percent += 3) {
      const { out, staleAt } = forecast(weekUntil(reset, percent), at, rhythmAt(at))
      if (out !== null && (out < at || staleAt === null || staleAt < at || staleAt > out)) wrong.push(`${new Date(at).toString().slice(0, 21)} ${percent}%`)
    }
  expect(wrong).toEqual([])
})

test('an hour is named up to six hours ahead, and the weekday alone further than that', () => {
  const label = (hours: number) => runsOutLabel(NOW + hours * HOUR, NOW, MESSAGES.en)
  expect(label(5)).toBe(timeLabel(NOW + 5 * HOUR, NOW, MESSAGES.en))
  expect(label(7)).toBe(MESSAGES.en.days[new Date(NOW + 7 * HOUR).getDay()] ?? '')
  expect(runsOutLabel(NOW + HOUR, NOW, MESSAGES.en, true)).toBe(MESSAGES.en.days[new Date(NOW + HOUR).getDay()] ?? '')
})

test('the band goes by the hours of work once there is a week of them, over every session of the machine', { options: { animations: false } }, async ($, on) => {
  // NOW is a Saturday night, and the week resets on Monday morning
  const reset = 34.9
  const hours = slotsOf(NOW - 168 * HOUR, NOW, isOfficeAtNow).map(slot => ({ at: slot * 600_000, model: 'claude-opus-5-5', fresh: 1_000 }))
  const half = Math.floor(hours.length / 2)
  storing(on, { 'spend:a': hours.slice(0, half), 'spend:b': hours.slice(half), spendSince: NOW - 200 * HOUR })
  on('session.id', () => ({ value: 'mine' }))
  const { text } = await open($, on, { context: ROOM })
  await reading($, [five(10), week(88, reset)])
  // the plain average has it run out on Sunday, when nobody works
  expect(paceEta(windowOf('seven_day', 88, reset), NOW) === null).toBe(false)
  expect(await text(/⚠/)).toBe(undefined)
})

test('back from days away, the band warns by the plain average', { options: { animations: false } }, async ($, on) => {
  // NOW is a Saturday night: at work since Friday morning, and with nothing in the days before
  const hours = slotsOf(NOW - 38 * HOUR, NOW, one => new Date(one.getTime() - 3 * HOUR).getUTCHours() >= 9).map(slot => ({ at: slot * 600_000, model: 'claude-opus-5-5', fresh: 1_000 }))
  storing(on, { 'spend:a': hours, spendSince: NOW - 400 * HOUR })
  on('session.id', () => ({ value: 'mine' }))
  const { text } = await open($, on, { context: ROOM })
  await reading($, [five(10), week(65, 118.9)])
  expect(await text(/⚠/)).toMatch(/^⚠ (out |\d+ min$)/)
})

test('the hours of work counted for less than a week say nothing yet', { options: { animations: false } }, async ($, on) => {
  const hours = slotsOf(NOW - 168 * HOUR, NOW, isOfficeAtNow).map(slot => ({ at: slot * 600_000, model: 'claude-opus-5-5', fresh: 1_000 }))
  storing(on, { 'spend:a': hours, spendSince: NOW - 100 * HOUR })
  on('session.id', () => ({ value: 'mine' }))
  const { text } = await open($, on, { context: ROOM })
  await reading($, [five(10), week(88, 34.9)])
  expect(await text(/⚠/)).toMatch(/^⚠ (out |\d+ min$)/)
})

// ---------- the week, as in the last day ----------

const steps = (...list: [hoursAgo: number, percent: number][]) => list.map(([ago, percent]) => ({ at: NOW - ago * HOUR, percent }))
// the week at `percent` now, with `hoursLeft` of it to go and what it stood at before
const daily = (percent: number, hoursLeft: number, ...past: [hoursAgo: number, percent: number][]) =>
  forecast(windowOf('seven_day', percent, hoursLeft), NOW, { since: NOW, slots: [], trail: steps(...past, [0, percent]) })

test('a day that would use the week up if it came again is warned of, however quiet the week was before it', () => {
  // five days to 30%, and 35 points in the last one: the 35 that are left go in one more
  expect(paceEta(windowOf('seven_day', 65, 48), NOW)).toBe(null)
  const { out, staleAt } = daily(65, 48, [30, 29], [24, 30], [12, 45])
  expect(out).toBe(NOW + 24 * HOUR)
  expect((staleAt ?? 0) > NOW && (staleAt ?? 0) <= (out ?? 0)).toBe(true)
  // a lighter day would not, nor one that the reset cuts short
  expect(daily(60, 48, [30, 29], [24, 30], [12, 45]).out).toBe(null)
  expect(daily(65, 26, [30, 29], [24, 30], [12, 45]).out).toBe(null)
  // the earlier of the two forecasts is told
  expect(daily(85, 80, [24, 60]).out).toBe(Math.min(paceEta(windowOf('seven_day', 85, 80), NOW) ?? 0, NOW + (15 / 25) * 24 * HOUR))
  // and no share is said to go unused beside it
  const rhythm = { since: NOW, slots: [], trail: steps([20, 5], [0, 55]) }
  const late = windowOf('seven_day', 55, 30)
  expect(unusedShare(late, NOW)).toBe(30)
  expect(forecast(late, NOW, rhythm).out === null).toBe(false)
  expect(unusedShare(late, NOW, rhythm)).toBe(null)
})

test('near its reset, the week is warned of by the last day only where that is well before it', () => {
  // nine hours to go: a third of them is the margin, and not the six hours of a week with days ahead
  expect(paceEta(windowOf('seven_day', 90, 9), NOW)).toBe(null)
  expect(daily(90, 9, [24, 42]).out).toBe(NOW + 5 * HOUR)
  expect(daily(86, 9, [24, 38]).out).toBe(null)
})

test('a heavy Friday is not expected to come again on a day off', () => {
  // 70% on the Friday, 32 points of it in the last day, in a week that resets on Monday the 21st at 9
  const w = weekUntil(local(21, 9), 70)
  const at = (now: number, isAt = isOffice) => forecast(w, now, { ...rhythmAt(now, isAt), trail: [{ at: now - 24 * HOUR, percent: 38 }, { at: now, percent: 70 }] })
  expect([local(18, 18), local(18, 22), local(19, 6)].map(now => at(now).out)).toEqual([null, null, null])
  // someone who works on Saturdays is warned, and so is anyone while a good part of the Friday is still to be worked
  expect(at(local(18, 18), one => one.getHours() >= 9).out).toBe(local(18, 18) + 22.5 * HOUR)
  const { out, staleAt } = at(local(18, 15))
  // by another such day it would run out on Saturday, when nobody works: the day is named, and no hour of it
  expect([out, at(local(18, 15)).isDayOnly]).toEqual([local(18, 15) + 22.5 * HOUR, true])
  // with no more use the warning leaves once less than an hour of work is left of it
  expect(isAround(staleAt, local(18, 17))).toBe(true)
  // on course to end near full, the week keeps its warning, day off or not
  const full = forecast(weekUntil(local(21, 9), 75), local(18, 18), { ...rhythmAt(local(18, 18)), trail: [{ at: local(17, 18), percent: 43 }, { at: local(18, 18), percent: 75 }] })
  expect(full.out).toBe(local(18, 18) + 18.75 * HOUR)
})

test('a figure read more than a day and a half ago is not taken for that of a day ago', () => {
  // 40% on Friday, and 70% by the first reading three days later: used elsewhere, at some time in between
  expect(paceEta(windowOf('seven_day', 70, 40), NOW)).toBe(null)
  expect(daily(70, 40, [64, 40], [0.5, 70]).out).toBe(null)
  // one of a day and a half ago at most still stands for it, over a night with no reading
  expect(daily(70, 40, [34, 40]).out).toBe(NOW + 24 * HOUR)
})

test('what the week stood at is kept about an hour apart, a day back, and what stood before a quiet stretch with it', () => {
  const at = (hours: number, percent: number) => ({ at: hours * HOUR, percent })
  let trail: { at: number; percent: number }[] = []
  for (let minute = 0; minute <= 30 * 60; minute += 5) trail = withStep(trail, at(minute / 60, 10 + Math.floor(minute / 100)))
  expect(trail.length <= 50 && trail[0]!.at <= 6 * HOUR && trail[1]!.at > 6 * HOUR).toBe(true)
  // ten minutes of work, and then two quiet days: where it stood at the end of them is what stays
  trail = [at(0, 30), at(0.8, 50)]
  expect(withStep(trail, at(50, 51))).toEqual([at(0.8, 50), at(50, 51)])
  // one read no later than the latest changes nothing, and neither does a point or two down
  trail = [at(1, 30), at(5, 40)]
  expect(withStep(trail, at(3, 12))).toBe(trail)
  expect(withStep(trail, at(5, 41))).toBe(trail)
  expect(withStep(trail, at(6, 38))).toBe(trail)
  // further down, it is a limit reset or another plan: what came before is of a quota that is gone
  expect(withStep(trail, at(6, 2))).toEqual([at(6, 2)])
})

test('what the week stood at goes from one session to the next, each account with its own', { options: { animations: false } }, async ($, on) => {
  const one = (hoursAgo: number, percent: number, resetsIn = 60) => ({ at: NOW - hoursAgo * HOUR, percent, resetsAt: at(resetsIn * HOUR) })
  const held = storing(on, { trail: [one(26, 20), one(20, 24), one(10, 45), one(9, 80, 30), one(9, 3, -1), 'broken', one(-2, 90)] })
  const { text } = await open($, on, { context: ROOM })
  await reading($, [five(10), week(62, 60)])
  // 42 points in a day, with 38 left
  expect(await text(/⚠/)).toMatch(/^⚠ (out |\d+ min$)/)
  // what is over, cannot be read or is dated ahead leaves, and that of the other account stays
  expect((held.trail as { percent: number }[]).map(it => it.percent)).toEqual([80, 20, 24, 45, 62])
})

test('a reading with no date of its own, or older than the latest, takes nothing from what was kept', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const kept = [{ at: NOW - 24 * HOUR, percent: 20, resetsAt: at(60 * HOUR) }, { at: NOW - MIN, percent: 50, resetsAt: at(60 * HOUR) }]
  const held = storing(on, { trail: kept })
  // the mod loaded into a session whose last response is of who knows when, and then into one that answered an hour ago
  const { session } = await open($, on, { context: ROOM, rateLimits: [five(20), week(25, 60)] })
  expect(held.trail).toEqual(kept)
  Object.assign(session, { promptCache: { isWarm: false, expiresAt: NOW, ttl: '1h' } })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(held.trail).toEqual(kept)
})

// ---------- a burst ----------

const seen = (...list: [minutesAgo: number, percent: number][]) => list.map(([ago, percent]) => ({ at: NOW - ago * MIN, percent }))
const bursting = (recent: { at: number; percent: number }[], hoursLeft = 2, kind = 'five_hour'): UsageWindow => ({ ...windowOf(kind, recent.at(-1)?.percent ?? 0, hoursLeft), recent })

test('work that starts late in a quiet window is warned of while there is time to stop cleanly', () => {
  // three quiet hours to 20%, then a point a minute
  const w = bursting(seen([25, 20], [18, 22], [12, 28], [6, 34], [0, 60]))
  expect(paceEta({ ...w, recent: undefined }, NOW) === null || (paceEta(w, NOW) ?? 0) > NOW + HOUR).toBe(true)
  // 40 points in twenty minutes: the other 40 in twenty more
  expect(burstEta(w, NOW)).toBe(NOW + 20 * MIN)
  expect(forecast(w, NOW).out).toBe(NOW + 20 * MIN)
  // it leaves by itself once the burst is over
  const { staleAt } = forecast(w, NOW)
  expect((staleAt ?? 0) > NOW && (staleAt ?? 0) <= NOW + 20 * MIN).toBe(true)
  expect(burstEta(w, NOW + 21 * MIN)).toBe(null)
})

test('a burst takes three readings, eight points and a window about to run out', () => {
  // two jumps are not enough, nor a rise of seven, nor one that ends an hour away
  expect(burstEta(bursting(seen([10, 40], [0, 80])), NOW)).toBe(null)
  expect(burstEta(bursting(seen([19, 80], [10, 83], [0, 87])), NOW)).toBe(null)
  expect(burstEta(bursting(seen([19, 20], [10, 28], [0, 36])), NOW)).toBe(null)
  expect(burstEta(bursting(seen([19, 60], [10, 70], [0, 80])), NOW) === null).toBe(false)
  // a rise read all at once, after an hour with no reading, says nothing of the last minutes
  expect(burstEta(bursting(seen([70, 20], [3, 70], [2, 71], [0, 72])), NOW)).toBe(null)
  // it runs out after the reset, or so close to it that it makes no difference
  expect(burstEta(bursting(seen([19, 60], [10, 70], [0, 80]), 0.3), NOW)).toBe(null)
  expect(burstEta(bursting(seen([19, 80], [10, 90], [0, 100])), NOW)).toBe(null)
  expect(burstEta({ kind: 'five_hour', percentUsed: 80 }, NOW)).toBe(null)
})

test('what is written as 100% is used up in every sign: a full bar, and nothing left to run out', () => {
  const almost = { ...windowOf('five_hour', 99.6, 1.5), recent: seen([19, 60], [10, 80], [0, 99.6]) }
  expect(bar(99.6)).toEqual([{ text: '━━━━━━', tone: 'filled' }])
  expect(forecast(almost, NOW).out).toBe(null)
  expect(paceEta({ ...almost, percentUsed: 99.4 }, NOW) === null).toBe(false)
  expect(bar(99.4)).toEqual([{ text: '━━━━━╾', tone: 'filled' }])
})

test('each window keeps the sign of its rise for a minute of its own', { options: { animations: false } }, async ($, on) => {
  const { clock } = await open($, on, { context: ROOM })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const rises = async () => (await ui.findAll({ type: 'Text', text: /↑/ })).map(one => one.text)
  await reading($, [five(10, 4), week(40)])
  await reading($, [five(12, 4), week(40)])
  await clock.advance(40_000)
  await reading($, [five(12, 4), week(41)])
  expect(await rises()).toEqual(['↑2', '↑1'])
  // nobody touches the band
  await clock.advance(21_500)
  expect(await rises()).toEqual(['↑1'])
  await clock.advance(40_000)
  expect(await rises()).toEqual([])
  await ui.unmount()
})

test('the readings of a burst are kept for its span, and one figure counts once', () => {
  let list = withReading(undefined, { at: 0, percent: 10 })
  for (let minute = 1; minute <= 60; minute++) list = withReading(list, { at: minute * MIN, percent: 10 + Math.floor(minute / 10) })
  expect(list).toEqual([{ at: 40 * MIN, percent: 14 }, { at: 50 * MIN, percent: 15 }, { at: 60 * MIN, percent: 16 }])
  // what another session read counts from when it read it
  expect(toWindows([five(30)], [], NOW, NOW - 4 * MIN)[0]?.recent).toEqual([{ at: NOW - 4 * MIN, percent: 30 }])
  // one that comes late from another session is not put out of order
  expect(withReading(list, { at: 55 * MIN, percent: 15 }).map(one => one.at / MIN)).toEqual([40, 50])
})

test('a burst after a limit reset is not hidden by what was read before it', () => {
  // the window stood at 95%, and the reset took it back to zero twelve minutes ago; it goes on at more than three points a minute
  let windows: UsageWindow[] = []
  for (const [ago, percent] of [[15, 95], [12, 0], [8, 14], [4, 28], [0, 40]] as const) windows = toWindows([five(percent, 2)], windows, NOW - ago * MIN)
  expect(windows[0]?.recent?.map(one => one.percent)).toEqual([0, 14, 28, 40])
  expect(windows.map(w => forecast(w, NOW).out)).toEqual([NOW + 18 * MIN])
  // a figure put right by a point or two is the same quota
  expect(toWindows([five(39, 2)], windows, NOW + MIN)[0]?.recent?.length).toBe(5)
})

test('the band warns of a burst by its own readings and by those of the others', { timeoutMs: SLOW_MS }, async ($, on) => {
  const held = storing(on, { told: [] })
  const { text, clock, toasts } = await open($, on, { context: ROOM })
  await reading($, [five(20, 2), week(40)])
  await clock.advance(25 * MIN)
  for (const [percent, how] of [[26, 'own'], [34, 'shared'], [44, 'own'], [56, 'shared']] as const) {
    const now = await clock.now()
    if (how === 'own') await reading($, [five(percent, 2), week(40)])
    else held.quota = { at: now + 1, windows: [five(percent, 2), week(40)] }
    await clock.advance(5 * MIN)
  }
  expect(await text(/⚠/)).toMatch(/^⚠ (out |\d+ min$)/)
  expect(toasts.length).toBe(1)
  expect(toasts[0]).toMatch(/^5h runs out .* at this pace, before it resets /)
  // what is shared with the others is the figure alone
  expect(Object.keys((held.quota as { windows: object[] }).windows[0] ?? {}).sort()).toEqual(['kind', 'percentUsed', 'resetsAt'])
  // the work stops, and nobody touches the band
  await clock.advance(25 * MIN)
  expect(await text(/⚠/)).toBe(undefined)
})

test('what another session read counts from when it was read, and not from when it came here', { timeoutMs: SLOW_MS }, async ($, on) => {
  const held = storing(on, { told: [] })
  const { text, clock } = await open($, on, { context: ROOM })
  await reading($, [five(20, 1), week(40)])
  await clock.advance(4.5 * MIN)
  held.quota = { at: NOW + MIN, windows: [five(22, 1), week(40)] }
  await clock.advance(31_000)
  expect(await text(/22%$/)).toBe('22%')
  await clock.advance(16.5 * MIN)
  await reading($, [five(40, 1), week(40)])
  await clock.advance(30_000)
  await reading($, [five(60, 1), week(40)])
  // two readings in the last twenty minutes, and not three
  expect(await text(/⚠/)).toBe(undefined)
})

// ---------- levels, by the pace ----------

test('a window stands at a level by what it is on course for, and near its end by what it has', () => {
  const level = (w: UsageWindow) => quotaLevel(w, forecast(w, NOW), NOW)
  expect(level(windowOf('five_hour', 78, 0.75))).toBe(0)
  expect(level(windowOf('five_hour', 71, 1.55))).toBe(70)
  expect(level(windowOf('five_hour', 55, 3))).toBe(PACED)
  // on course to run out with less than half of it used: the band says so, and no notice yet
  expect([forecast(windowOf('five_hour', 40, 3.5), NOW).out === null, level(windowOf('five_hour', 40, 3.5))]).toEqual([false, 0])
  // unless it runs out within half an hour: 45% after a burst of 40 points in twenty minutes leaves 28 of them
  expect(level(bursting(seen([19, 5], [10, 20], [0, 45])))).toBe(PACED)
  expect(level(bursting(seen([19, 2], [10, 20], [0, 36])))).toBe(0)
  // a spend limit is not the 5-hour window
  expect(level(bursting(seen([19, 2], [10, 20], [0, 36]), 2, 'spend_limit'))).toBe(PACED)
  expect(level(windowOf('five_hour', 92, 0.1))).toBe(90)
  // Claude Code itself warns of a week on course to run out
  expect(level(windowOf('seven_day', 60, 118))).toBe(0)
  expect(level(windowOf('seven_day', 71, 118))).toBe(70)
  // with no length to measure the pace by, the figure alone
  expect(level({ kind: 'spend_limit', percentUsed: 72 })).toBe(70)
  // by the figure as the band writes it
  expect([level(windowOf('five_hour', 89.6, 0.1)), level(windowOf('five_hour', 89.4, 0.1))]).toEqual([90, 0])
})

test('what a window has reached holds until it resets, or goes down with another plan', () => {
  const isOn = (before: UsageWindow | undefined, w: UsageWindow) => isCarriedOn(before, w)
  expect(isOn(five(70), five(71))).toBe(true)
  // a figure put right by a point or two
  expect([68, 65, 9].map(percent => isOn(five(70), five(percent)))).toEqual([true, false, false])
  expect([isOn(undefined, five(70)), isOn(five(70, -1), five(70, 4))]).toEqual([false, false])
  // one that does not say when it resets
  expect(isOn({ kind: 'spend_limit', percentUsed: 70 }, { kind: 'spend_limit', percentUsed: 80 })).toBe(true)
})

// ---------- a figure nobody has just read ----------

test('a reading that has grown old says so by itself, and no longer invites to spend', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const { text, clock } = await open($, on, { context: ROOM })
  await reading($, [five(37, 4), week(45, 30)])
  expect([await text(/37%$/), await text(/45%$/), await text(/◌/)]).toEqual(['37%', '45%', '◌ ~45% will go unused'])
  await clock.advance(59 * MIN)
  expect(await text(/37%$/)).toBe('37%')
  // nobody touches the band
  await clock.advance(2 * MIN)
  expect([await text(/37%$/), await text(/45%$/), await text(/◌/)]).toEqual(['~37%', '~45%', undefined])
  await reading($, [five(50, 4), week(46, 30)])
  expect([await text(/50%$/), await text(/46%$/)]).toEqual(['50%', '46%'])
  expect(isOldReading({}, NOW)).toBe(false)
})

test('a session left idle over both resets follows the others again', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const held = storing(on)
  const { text, clock } = await open($, on, { context: ROOM })
  await reading($, [five(80, 1), week(70, 2)])
  await clock.advance(2.5 * HOUR)
  expect([await text(/^5h$/), await text(/%$/), await text(/↺/)]).toEqual(['5h', '~0%', undefined])
  // the next week resets at the same hour, seven days later
  held.quota = { at: await clock.now(), windows: [five(62, 7), week(9, 170)] }
  await clock.advance(31_000)
  expect([await text(/62%$/), await text(/^\s9%$/)]).toEqual(['62%', '\u00a09%'])
  // that of another account does not come in
  held.quota = { at: (await clock.now()) + 1, windows: [five(5, 7.5), week(3, 190)] }
  await clock.advance(31_000)
  expect(await text(/^\s9%$/)).toBe('\u00a09%')
})

test('one account is known by its weekly reset, before and after it passes', () => {
  const over = emptied(week(70, -2))
  expect(over).toEqual({ kind: 'seven_day', percentUsed: 0, isAssumed: true, resetWas: at(-2 * HOUR) })
  expect(isSameAccount([over], [week(9, 166)])).toBe(true)
  expect(isSameAccount([week(9, 166)], [over])).toBe(true)
  expect(isSameAccount([over], [week(9, 334)])).toBe(true)
  expect(isSameAccount([over], [week(9, 160)])).toBe(false)
  expect(isSameAccount([emptied(five(70, -1))], [five(3, 4)])).toBe(false)
  // behind a gateway there is a limit alone
  const limit = (hours?: number) => ({ kind: 'spend_limit', percentUsed: 9, resetsAt: hours === undefined ? undefined : at(hours * HOUR) })
  expect([isSameAccount([limit(20)], [limit(20)]), isSameAccount([limit(20)], [limit(21)]), isSameAccount([limit()], [limit()])]).toEqual([true, false, false])
  // what the clock assumed is shared as such, and what is read later is taken for a reading
  const shared = toShared([over, five(3, 4)], NOW)
  expect(shared.windows[0]).toEqual({ kind: 'seven_day', percentUsed: 0, resetsAt: undefined, isAssumed: true, resetWas: at(-2 * HOUR) })
  expect(toWindows(shared.windows, [], NOW).map(w => w.isAssumed)).toEqual([undefined, true])
})

test('a reload of the mod keeps what was read last, by whichever session', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const held = storing(on)
  // what Claude Code holds is the last response of this session, however old
  const { text, clock } = await open($, on, { context: ROOM, rateLimits: [five(20, 2), week(40)] })
  const figures = async () => [await text(/^~?\d+%$/), (await text(/⚠/)) !== undefined]
  await reading($, [five(20, 2), week(40)])
  held.quota = { at: NOW + 1_000, windows: [five(75, 2), week(44)] }
  await clock.advance(31_000)
  expect(await figures()).toEqual(['75%', true])
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(await figures()).toEqual(['75%', true])
  // the warning cools down with no more use; the figure stands
  await clock.advance(35 * MIN)
  expect(await figures()).toEqual(['75%', false])
  // with the age of the reading kept, and not that of the reload
  await clock.advance(26 * MIN)
  expect(await figures()).toEqual(['~75%', false])
})

test('the mod loaded into an open session takes the later figure of another one, and not that of its own last response', { options: { animations: false } }, async ($, on) => {
  storing(on, { quota: { at: NOW - 5 * MIN, windows: [five(50, 2), week(39)] } })
  const { text } = await open($, on, { context: ROOM, rateLimits: [five(20, 2), week(40)] })
  expect(await text(/^5\d%$/)).toBe('50%')
  // each window by itself
  expect(await text(/^4\d%$/)).toBe('40%')
})

// The figures of a response say when they came by the prompt cache it left behind.
const answeredBefore = (minutes: number) => ({ isWarm: true, expiresAt: NOW - minutes * MIN + HOUR, ttl: '1h' })

test('the mod loaded into an open session goes by the date of its last response, whichever way the quota moved', { options: { animations: false } }, async ($, on) => {
  const held = storing(on, { quota: { at: NOW - 10 * MIN, isDated: true, windows: [five(6, 2), week(7)] } })
  const { text, session } = await open($, on, { context: ROOM, rateLimits: [five(60, 2), week(70)], promptCache: answeredBefore(30) })
  const figures = async () => [(await text(/^\d$|^\s?~?\d?\d%$/))?.trim(), (await text(/^\s?(7|70|71)%$/))?.trim()]
  // another session has read it since, with more room than there was
  expect(await figures()).toEqual(['6%', '7%'])
  // and a reload keeps it so
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(await figures()).toEqual(['6%', '7%'])
  // off for a while, with a response meanwhile
  await $.session.end({ reason: 'unload', sessionId: 's1' } as never)
  held.quota = { at: NOW - 10 * MIN, windows: [five(60, 2), week(70)] }
  Object.assign(session, { rateLimits: [five(4, 2), week(7)], promptCache: answeredBefore(1) })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(await figures()).toEqual(['4%', '7%'])
})

test('a reading dated by a clock that was set back since does not hold the later ones', { options: { animations: false } }, async ($, on) => {
  const held = storing(on, { told: [], quota: { at: NOW + 9 * HOUR, windows: [five(30), week(40)] } })
  const { text, clock } = await open($, on, { context: ROOM })
  await reading($, [five(50), week(44)])
  await clock.advance(31_000)
  expect(await text(/^[35]0%$/)).toBe('50%')
  expect(held.quota).toEqual(toShared(toWindows([five(50), week(44)], [], NOW), NOW))
  // set back by less than a minute, it is taken, and the next one of this session all the same
  held.quota = { at: (await clock.now()) + 50_000, windows: [five(55), week(45)] }
  await clock.advance(31_000)
  expect(await text(/^5\d%$/)).toBe('55%')
  await reading($, [five(57), week(45)])
  expect(await text(/^5\d%$/)).toBe('57%')
  expect([undefined, 4, 5, 6, 12].map(standing => isOutdated(5, standing, 9))).toEqual([false, false, false, true, false])
})

test('what an older version of the mod writes, with the date of another moment, takes no figure back', { options: { animations: false } }, async ($, on) => {
  const held = storing(on, { told: [] }) as { quota?: { at: number; isDated?: boolean; windows: { percentUsed: number }[] } }
  const { text, clock } = await open($, on, { context: ROOM })
  const figure = () => text(/^\d\d%$/)
  await reading($, [five(92), week(43)])
  // a turn is stopped in a window still on 0.14: the figures of its last response, as if of now
  held.quota = { at: clock.now() + 1_000, windows: [five(60), week(40)] }
  await clock.advance(31_000)
  expect(await figure()).toBe('92%')
  // what it has read later is taken
  held.quota = { at: clock.now(), windows: [five(94), week(43)] }
  await clock.advance(31_000)
  expect(await figure()).toBe('94%')
  // a figure that only looks later does not hold back the next reading of this one
  held.quota = { at: clock.now() + 5_000, windows: [five(60), week(40)] }
  await reading($, [five(95), week(43)])
  expect(held.quota?.windows.map(w => w.percentUsed)).toEqual([95, 43])
  // one that says when it read them can bring a lower one, of another plan
  held.quota = { at: clock.now() + 1, isDated: true, windows: [five(20), week(9)] }
  await clock.advance(31_000)
  expect(await figure()).toBe('20%')
})

test('a machine that slept with its timers stopped has the figures of the moment as it wakes', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const { wall, on: beneath } = wallOf(on)
  storing(on, { told: [] })
  const promptCache = { isWarm: true, expiresAt: NOW + HOUR, ttl: '1h', recacheTokens: 152_000 }
  const { text, clock, session } = await open($, beneath, { context: ROOM, promptCache })
  await reading($, [five(92, 2), week(40)])
  await clock.advance(MIN)
  expect([await text(/^92%$/), await text(/⚠/), await text(/❄/)]).toEqual(['92%', expect.stringMatching(/^⚠ (out |\d+ min$)/), undefined])
  // eight hours with the lid closed
  wall.ahead = 8 * HOUR
  session.promptCache = { ...promptCache, isWarm: false }
  await clock.advance(6_000)
  expect([await text(/^~0%$/), await text(/^~40%$/), await text(/⚠/), await text(/❄/)]).toEqual(['~0%', '~40%', undefined, '❄ cache 152k'])
})

test('what was read last is told by the date, and with none it is what the mod had followed', () => {
  const read = (percent: number, readAt?: number) => ({ windows: [five(percent)], readAt })
  const last = (held: ReturnType<typeof read>, known: ReturnType<typeof read>) => lastRead(held, known).windows.map(w => w.percentUsed).join()
  expect([last(read(60, 1), read(6, 2)), last(read(6, 2), read(60, 1)), last(read(60), read(6, 2)), last(read(60, 1), read(6))]).toEqual(['6', '6', '6', '60'])
  expect(lastRead({ windows: [] }, { windows: [] })).toEqual({ windows: [], readAt: undefined })
  expect([last({ windows: [], readAt: 9 }, read(6, 2)), last(read(6), { windows: [], readAt: undefined })]).toEqual(['6', '6'])
  // the date itself
  expect(answeredAt({ expiresAt: NOW + 50 * MIN, ttl: '1h' }, NOW)).toBe(NOW - 10 * MIN)
  expect(answeredAt({ expiresAt: NOW - 5 * MIN, ttl: '5m' }, NOW)).toBe(NOW - 10 * MIN)
  expect([answeredAt(undefined, NOW), answeredAt({ ttl: '1h' }, NOW)]).toEqual([undefined, undefined])
})

test('a turn that dies with no response does not bring back the figures of an older one', { options: { animations: false } }, async ($, on) => {
  const held = storing(on, { told: [] })
  let stopReason: string | null = 'end_turn'
  on('turn.step', async function* (_: unknown, e: { turnId: string; index: number }) {
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason, usage: null } as never
  })
  const { text, clock, step, complete } = await open($, on, { context: ROOM })
  const figures = async () => [await text(/^5\d%$/), await text(/^4\d%$/), (held.quota as { windows: { percentUsed: number }[] }).windows.map(w => w.percentUsed).join()]
  await reading($, [five(20, 4), week(40)])
  // an agent answers, and moves no window by a whole point: nobody says so
  for await (const _ of $.turn.step({ turnId: 'a1', agentId: 'a1', index: 0, model: 'claude-haiku-5-5', messageCount: 1 } as never)) {
    // just drain the stream
  }
  const old = [five(20.4, 4), week(40.1)]
  await clock.advance(30 * MIN)
  held.quota = { at: await clock.now(), windows: [five(50, 4), week(44)] }
  await clock.advance(31_000)
  expect(await figures()).toEqual(['50%', '44%', '50,44'])
  stopReason = null
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await step()
  await $.session.measure({ changed: ['cost'], context: ROOM, rateLimits: old } as never)
  await complete('error')
  expect(await figures()).toEqual(['50%', '44%', '50,44'])
  // a window that has left the list says nothing of the other
  await $.session.measure({ changed: ['rateLimits', 'cost'], context: ROOM, rateLimits: old.slice(1) } as never)
  expect(await figures()).toEqual(['50%', '44%', '50,44'])
  // a response that no turn told of moves a figure, and is read
  await $.session.measure({ changed: ['rateLimits'], context: ROOM, rateLimits: [five(52, 4), week(45)] } as never)
  expect(await figures()).toEqual(['52%', '45%', '52,45'])
})

// Responses that begin when they are asked for, and end when the test says so. What moved a whole point is told in between the last piece and
// the end, as Claude Code does.
const responding = ($: any, on: any) => {
  const ends = new Map<string, Promise<void>>()
  on('turn.step', async function* (_: unknown, e: { turnId: string; index: number }) {
    yield { kind: 'thinking', index: 0, text: 'hm' } as never
    await ends.get(e.turnId)
    yield { kind: 'stop', stopReason: 'tool_use', usage: usageOf(1_000, 0) } as never
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'tool_use', usage: null } as never
  })
  return async (id: string, agentId?: string) => {
    let end = () => {}
    ends.set(id, new Promise(over => (end = over)))
    await $.turn.start({ turnId: id, agentId, text: '' })
    const pieces = $.turn.step({ turnId: id, agentId, index: 0, model: 'claude-opus-5-5', messageCount: 1 })[Symbol.asyncIterator]()
    await pieces.next()
    return async (told?: object[]) => {
      end()
      await pieces.next()
      if (told) await reading($, told)
      await pieces.next()
    }
  }
}

test('a response tells the quota of when it began, whenever Claude Code passes it on and whoever has read it since', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const held = storing(on, { told: [] }) as { quota?: { at: number; windows: object[] } }
  const respond = responding($, on)
  const { text, clock, complete } = await open($, on, { context: ROOM })
  const figures = async () => [await text(/^[6-8]\d%$/), ...(held.quota?.windows as { percentUsed: number }[]).map(w => w.percentUsed)]
  await reading($, [five(60, 4), week(40)])
  // it asks for a command and moves no window: Claude Code tells nothing of it until the turn is stopped, before this session looks at the store
  await (await respond('t1'))()
  await clock.advance(20 * MIN)
  held.quota = { at: clock.now(), windows: [five(74, 4), week(43)] }
  await clock.advance(2_000)
  await $.session.measure({ changed: ['cost'], context: ROOM, rateLimits: [five(60.4, 4), week(40)] } as never)
  await complete('aborted')
  expect(await figures()).toEqual(['60%', 74, 43])
  await clock.advance(31_000)
  expect(await figures()).toEqual(['74%', 74, 43])
  // one that takes minutes: another session reads more before it is over
  const end = await respond('t1')
  await clock.advance(MIN)
  held.quota = { at: clock.now(), windows: [five(78, 4), week(44)] }
  await clock.advance(MIN)
  await end([five(76, 4), week(44)])
  expect(await figures()).toEqual(['78%', 78, 44])
  // and the next one is later than both
  await (await respond('t1'))([five(79, 4), week(44)])
  expect(await figures()).toEqual(['79%', 79, 44])
  // a request of its own that Claude Code shows to no one is of now, and not of that response
  await clock.advance(5 * MIN)
  await reading($, [five(80, 4), week(44)])
  expect([...(await figures()), held.quota?.at]).toEqual(['80%', 80, 44, clock.now()])
  // unless it moves less than a point: of that one nobody knows when it was
  await clock.advance(MIN)
  held.quota = { at: clock.now(), windows: [five(85, 4), week(45)] }
  await clock.advance(31_000)
  await $.session.measure({ changed: ['cost'], context: ROOM, rateLimits: [five(80.4, 4), week(44)] } as never)
  expect([await text(/^8\d%$/), (held.quota.windows[0] as { percentUsed: number }).percentUsed]).toEqual(['85%', 85])
})

test('a burst goes by when each response began, and not by when it was over', { options: { animations: false } }, async ($, on) => {
  const respond = responding($, on)
  const { text, clock } = await open($, on, { context: ROOM })
  const isLit = async () => (await text(/^⚠/)) !== undefined
  // ten minutes to its end, and two more readings close after it: sixteen points in twelve minutes, and not in two
  const end = await respond('t1')
  await clock.advance(10 * MIN)
  await end([five(40, 1.5)])
  await clock.advance(MIN)
  await reading($, [five(47, 1.5)])
  expect(await isLit()).toBe(false)
  await clock.advance(MIN)
  await reading($, [five(56, 1.5)])
  expect(await isLit()).toBe(true)
})

test('of the responses of an agent and of the conversation at once, the one that began last tells the quota', { options: { animations: false } }, async ($, on) => {
  const respond = responding($, on)
  const { text, clock } = await open($, on, { context: ROOM })
  await reading($, [five(60, 4)])
  await clock.advance(MIN)
  const endOfAgent = await respond('a1', 'a1')
  await clock.advance(MIN)
  await (await respond('t1'))([five(64, 4)])
  await clock.advance(MIN)
  await endOfAgent([five(62, 4)])
  expect([await text(/^6\d%$/), await text(/^↑/)]).toEqual(['64%', undefined])
  await (await respond('t1'))([five(65, 4)])
  expect(await text(/^6\d%$/)).toBe('65%')
})

test('a response that moves no window still says that the figures are of now', { options: { animations: false } }, async ($, on) => {
  on('turn.step', answering(() => 1_000))
  const { text, clock, step, complete } = await open($, on, { context: ROOM })
  await reading($, [five(37, 4)])
  await clock.advance(61 * MIN)
  expect(await text(/37%$/)).toBe('~37%')
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await step()
  await $.session.measure({ changed: ['context'], context: ROOM, rateLimits: [five(37, 4)] } as never)
  await complete('answer')
  expect(await text(/37%$/)).toBe('37%')
})

test('of two readings the later is told by the figure or, for two windows, by the reset', () => {
  const kinds = (held: UsageWindow[], known: UsageWindow[]) => laterOf(held, known).map(w => w.percentUsed)
  expect(kinds([five(20), week(40)], [five(50), week(39)])).toEqual([50, 40])
  // one that has reset since, on either side
  expect(kinds([emptied(five(90, -1))], [five(4, 4)])).toEqual([4])
  expect(kinds([five(4, 4)], [emptied(five(90, -1))])).toEqual([4])
  expect(kinds([five(80, 1)], [five(4, 5.5)])).toEqual([4])
  expect(kinds([five(20)], [])).toEqual([20])
})

test('figures of no known age, as the mod is loaded, are not taken for a burst', async ($, on) => {
  const held = storing(on, { told: [] })
  const { text, clock, toasts } = await open($, on, { context: ROOM, rateLimits: [five(20, 2), week(40)] })
  await clock.advance(20_000)
  for (const percent of [50, 50.5, 51, 51.5]) {
    await reading($, [five(percent, 2), week(40)])
    await clock.advance(2 * MIN)
  }
  expect(await text(/⚠/)).toBe(undefined)
  expect(toasts).toEqual([])
  expect(held.told).toEqual([])
})

// ---------- a session that has no figure of its own yet ----------

test('what a session on another account read is not taken for the quota of this one', { options: { animations: false } }, async ($, on) => {
  const held = storing(on)
  const { text, clock } = await open($, on, { context: ROOM })
  await reading($, [five(20), week(40, 90)])
  // read later, with a week that resets on another day: a quota is told from another by that alone
  held.quota = { at: NOW + 20_000, isDated: true, windows: [five(77, 2), week(66, 50)] }
  await clock.advance(31_000)
  expect([await text(/^\d+%$/), await text(/^(40|66)%$/)]).toEqual(['20%', '40%'])
  // and one of the same account is
  held.quota = { at: NOW + 40_000, isDated: true, windows: [five(33), week(41, 90)] }
  await clock.advance(30_000)
  expect([await text(/^\d+%$/), await text(/^(40|41)%$/)]).toEqual(['33%', '41%'])
})

test('a new session shows the last quota read, as an estimate, until its first response', { timeoutMs: SLOW_MS }, async ($, on) => {
  const held = storing(on, { quota: { at: NOW - 20 * MIN, windows: [five(92, 2), week(42)] } })
  const { text, clock, toasts } = await open($, on, { context: ROOM })
  const ui = await $.ui.mount(bandAt(75))
  const screen = async () => (await screenOf(ui)).at(-1)
  // with the reset it was read with, which says whether to wait for it
  const [reset = '', end = ''] = [2, 90].map(hours => resetLabel(NOW + hours * HOUR, NOW, MESSAGES.en))
  expect(await screen()).toBe(`✻ Opus 5.5 ◕    5h ~92% ${reset}    7d ~42% ${end}    Ctx ━╾──── 25% 100.0k/400k`)
  // no level, no warning and no notice: it may be of another account
  const figure = await ui.find({ type: 'Text', text: /92%/ })
  expect([figure?.props.dimColor, figure?.props.color]).toEqual([true, undefined])
  const time = await ui.find({ type: 'Text', text: new RegExp(`^${reset}$`) })
  expect([time?.props.dimColor, time?.props.color]).toEqual([true, undefined])
  expect(await text(/⚠/)).toBe(undefined)
  expect(await ui.find({ type: 'Button', key: 'five_hour' })).toBeFalsy()
  // it follows what the others read
  held.quota = { at: NOW + 1_000, windows: [five(93, 2), week(42)] }
  await clock.advance(31_000)
  expect(await screen()).toMatch(/5h ~93% \d\d:\d\d +7d ~42%/)
  // an hour later that of the 5-hour window says nothing any more, by itself
  await clock.advance(61 * MIN)
  expect(await screen()).toMatch(/◕ +7d ~42% [^ ]+ +Ctx/)
  expect(toasts).toEqual([])
  expect(held.quota).toEqual({ at: NOW + 1_000, windows: [five(93, 2), week(42)] })

  await reading($, [five(5, 3), week(43)])
  await clock.advance(2_000)
  // figures of its own, with their bars
  expect(await screen()).toMatch(/◕ {2}5h [━╾─┼┽┿]{6} \s5% \d\d:\d\d {2}7d [━╾─┼┽┿]{6} 43% \S+ {2}Ctx/)
  await ui.unmount()
})

test('only what still says something is shown of the last quota read', () => {
  const shared = (ago: number, ...windows: object[]) => ({ at: NOW - ago * HOUR, windows }) as never
  const kinds = (one: unknown) => stillKnown(one as never, NOW).map(w => w.kind)
  expect(kinds(shared(0.5, five(37), week(42)))).toEqual(['five_hour', 'seven_day'])
  expect(kinds(shared(2, five(37), week(42)))).toEqual(['seven_day'])
  expect(kinds(shared(25, five(37), week(42)))).toEqual([])
  expect(kinds(shared(0.5, five(37, -0.1), week(42)))).toEqual(['seven_day'])
  expect(kinds(shared(0.5, { ...five(0), isAssumed: true }, { ...week(42), kind: 'seven_day_fable' }))).toEqual([])
  expect(kinds(null)).toEqual([])
})

test('an account with no quota is promised none in its next sessions, until one arrives', async ($, on) => {
  const held = storing(on, { hasNoQuota: true })
  const { text } = await open($, on, { context: ROOM })
  expect(await text(/^Quota/)).toBe(undefined)
  await reading($, [five(3)])
  // at once: a session opened now would promise nothing
  expect(held.hasNoQuota).toBe(undefined)
  expect(await text(/^5h$/)).toBe('5h')
})

test('the first session of an account with no quota leaves word of it', async ($, on) => {
  let writes = 0
  const held = storing(on, new Proxy<Record<string, unknown>>({}, { set: (all, name, value) => Reflect.set(all, name, value) && (writes += name === 'hasNoQuota' ? 1 : 0) >= 0 }))
  on('turn.step', answering(() => 1_000))
  const { text, step, complete } = await open($, on, { context: ROOM })
  expect(await text(/^Quota/)).toMatch(/^Quota/)
  await step()
  await complete('answer')
  // the figures come once the turn is over, and until then nobody knows
  expect(held.hasNoQuota).toBe(undefined)
  await $.session.measure({ changed: ['context', 'cost'], context: ROOM, rateLimits: [] } as never)
  expect(held.hasNoQuota).toBe(true)
  expect(await text(/^Quota/)).toBe(undefined)
  // and says it once
  await step()
  await $.session.measure({ changed: ['context', 'cost'], context: ROOM, rateLimits: [] } as never)
  expect(writes).toBe(1)
})

test('on a machine with an account of each kind, a figure read not long ago speaks louder than the word that there is none', { options: { animations: false } }, async ($, on) => {
  const held = storing(on, { hasNoQuota: true, quota: { at: NOW - 5 * MIN, windows: [five(37), week(42)] } })
  const { text, clock } = await open($, on, { context: ROOM })
  await clock.advance(1_000)
  expect(await text(/^~\d+%$/)).toBe('~37%')
  expect(await text(/^Quota/)).toBe(undefined)
  await reading($, [five(38), week(42)])
  expect(held.hasNoQuota).toBe(undefined)
  // another session, with no quota, says so again meanwhile
  held.hasNoQuota = true
  await reading($, [five(39), week(42)])
  expect(held.hasNoQuota).toBe(undefined)
})

test('a figure read again is as new for the others as the last time it was read', { options: { animations: false } }, async ($, on) => {
  const held = storing(on) as { quota?: { at: number } }
  on('turn.step', answering(() => 1_000))
  const { clock, step } = await open($, on, { context: ROOM })
  const seen: number[] = []
  for (const minutes of [0, 5, 6, 1]) {
    await clock.advance(minutes * MIN)
    await step()
    await reading($, [five(37), week(42)])
    seen.push(((held.quota?.at ?? 0) - NOW) / MIN)
  }
  // not at each response: the others look twice a minute, and an hour is what makes a figure old
  expect(seen).toEqual([0, 0, 11, 11])
})

// ---------- the limit of a gateway ----------

test('the spend limit of a gateway has a name in every language, and is warned of as the others are', async ($, on) => {
  const names = Object.values(MESSAGES).map(t => windowName('spend_limit', t))
  expect(names.filter(name => /spend|_/.test(name) || name === '')).toEqual([])
  storing(on, { told: [] })
  const { text, clock, toasts } = await open($, on, { context: ROOM })
  const limit = (percentUsed: number) => ({ kind: 'spend_limit', percentUsed, resetsAt: at(20 * HOUR) })
  await reading($, [limit(40)])
  for (const percent of [48, 56, 66]) {
    await clock.advance(5 * MIN)
    await reading($, [limit(percent)])
  }
  expect(await text(/^Limit$/)).toBe('Limit')
  expect(await text(/⚠/)).toMatch(/^⚠ (out |\d+ min$)/)
  expect(toasts[0]).toMatch(/^Limit runs out /)
  // past the end, which this one can be: until when is all there is to say
  await reading($, [limit(112)])
  await clock.advance(2_000)
  expect(await text(/%$/)).toBe('112%')
  expect(await text(/↺/)).toBe(`↺ ${timeLabel(NOW + 20 * HOUR, NOW, MESSAGES.en)}`)
  expect(await text(/⚠/)).toBe(undefined)
})

test('a limit that does not say when it resets is told by when it runs out', async ($, on) => {
  storing(on, { told: [] })
  const { clock, toasts } = await open($, on, { context: ROOM })
  for (const percentUsed of [40, 48, 56, 66]) {
    await reading($, [{ kind: 'spend_limit', percentUsed }])
    await clock.advance(5 * MIN)
  }
  expect(toasts.length).toBe(1)
  expect(toasts[0]).toMatch(/^Limit runs out \d\d:\d\d at this pace$/)
})

test('the notice of a window on course to run out has its place for each word in every language', () => {
  for (const [locale, t] of Object.entries(MESSAGES)) {
    expect(`${locale} ${['{label}', '{out}', '{time}'].every(word => t.alertPaceReset.includes(word))}`).toBe(`${locale} true`)
    expect(`${locale} ${['{label}', '{out}'].every(word => t.alertPace.includes(word))} ${t.alertPace.includes('{time}')}`).toBe(`${locale} true false`)
  }
})

test('the stroke of the pace goes by the clock in the 5 hours, and by the hours worked in a week that has them', () => {
  expect(Math.round(dueShare(windowOf('five_hour', 10, 4), NOW) ?? 0)).toBe(20)
  expect(Math.round(dueShare(windowOf('seven_day', 10, 84), NOW) ?? 0)).toBe(50)
  // with no length or no reset there is no pace
  expect(dueShare({ kind: 'spend_limit', percentUsed: 10, resetsAt: at(HOUR) } as never, NOW)).toBe(null)
  expect(dueShare({ kind: 'five_hour', percentUsed: 10 }, NOW)).toBe(null)
  // everything worked last week came before this hour of it: the rest of the window is rest
  const from = NOW - 84 * HOUR
  const slots = slotsOf(NOW - 168 * HOUR, NOW, one => one.getTime() < NOW - 160 * HOUR || one.getTime() > NOW - 40 * HOUR)
  const byHours = dueShare(windowOf('seven_day', 10, 84), NOW, { since: from - 200 * HOUR, slots }) ?? 0
  expect(byHours > 80).toBe(true)
})
