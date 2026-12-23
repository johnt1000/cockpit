import type { Wake } from '../types'

// Pure logic of the wake-ups a session has scheduled for itself: when each one comes. The prompt it brings is never looked at.

const MINUTE_MS = 60_000
// one that repeats may start this much after its time
const LATE_MS = 31 * MINUTE_MS
// far enough for a 29th of February
const DAYS_AHEAD = 366 * 8
// one that comes once names its day: found this far ahead, its moment has just passed, and it starts as soon as it can
const PASSED_MS = 360 * 24 * 60 * MINUTE_MS

// minute, hour, day of the month, month, day of the week, with Sunday as 0 or 7
const FIELDS = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]] as const

// One field of a cron expression: *, a value or a range, with a step or not, or a list of them. Null when it is anything else.
function readField(text: string, low: number, high: number): number[] | null {
  const values = new Set<number>()
  for (const part of text.split(',')) {
    const m = /^(?:\*|(\d+)(?:-(\d+))?)(?:\/(\d+))?$/.exec(part)
    if (!m) return null
    const [, first, last, step] = m
    const from = first === undefined ? low : Number(first)
    // a value with a step goes on to the end, as * does
    const to = last !== undefined ? Number(last) : first === undefined || step !== undefined ? high : from
    const by = step === undefined ? 1 : Number(step)
    if (from < low || to > high || from > to || by < 1) return null
    for (let n = from; n <= to; n += by) values.add(n)
  }
  return [...values].sort((a, b) => a - b)
}

// The next moment a cron expression names, in local time as Claude Code reads it, or null when it cannot be read.
export function nextMatch(schedule: string, after: number): number | null {
  const parts = schedule.trim().split(/\s+/)
  if (parts.length !== FIELDS.length) return null
  const [minutes, hours, days, months, weekdays] = FIELDS.map(([low, high], i) => readField(parts[i] ?? '', low, high))
  if (!minutes || !hours || !days || !months || !weekdays) return null
  // with a day of the month and one of the week both given, either will do
  const isEither = !parts[2]?.startsWith('*') && !parts[4]?.startsWith('*')
  const isDay = (one: Date): boolean => {
    const inMonth = days.includes(one.getDate())
    const inWeek = weekdays.includes(one.getDay()) || (one.getDay() === 0 && weekdays.includes(7))
    return isEither ? inMonth || inWeek : inMonth && inWeek
  }
  const start = new Date(after)
  for (let i = 0; i < DAYS_AHEAD; i += 1) {
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
    if (!months.includes(day.getMonth() + 1) || !isDay(day)) continue
    for (const hour of hours)
      for (const minute of minutes) {
        const one = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute)
        // an hour the clock skips on that day has no such moment
        if (one.getTime() > after && one.getHours() === hour && one.getMinutes() === minute) return one.getTime()
      }
  }
  return null
}

// A task set for one moment names its day; the next turn of a loop that paces itself has the hour alone.
const HOUR_ALONE = /^\d+ \d+ \* \* \*$/

// The wake-ups Claude Code lists as a turn ends, the next one first.
export function wakesOf(crons: readonly { schedule: string; recurring: boolean }[], now: number): Wake[] {
  return crons
    .flatMap(({ schedule, recurring }): Wake[] => {
      const at = nextMatch(schedule, now)
      if (at === null || (!recurring && at - now > PASSED_MS)) return []
      return [recurring ? { at, isRecurring: true, schedule } : HOUR_ALONE.test(schedule.trim()) ? { at, isLoop: true } : { at }]
    })
    .sort((a, b) => a.at - b.at)
}

// A turn that failed or was stopped brings no list. What it was woken by has passed, and comes again if it repeats; stopping it ends a loop
// that paces itself.
export const leftAfter = (wakes: readonly Wake[], now: number, isStopped: boolean): Wake[] =>
  wakes
    .flatMap((one): Wake[] => {
      if (one.at > now) return isStopped && one.isLoop ? [] : [one]
      const at = one.schedule === undefined ? null : nextMatch(one.schedule, now)
      return at === null ? [] : [{ ...one, at }]
    })
    .sort((a, b) => a.at - b.at)

// When one leaves the band if no turn came of it: nothing tells a mod that a wake-up was cancelled.
export const goneAt = (one: Wake): number => one.at + (one.isRecurring ? LATE_MS : MINUTE_MS)

// How long past its time one that repeats is, from a minute on; it may start up to half an hour late.
export const lateBy = (one: Wake, now: number): number => (one.isRecurring && now - one.at >= MINUTE_MS ? now - one.at : 0)

// When what the band says of one changes by the clock alone: each minute it is late, and as it leaves.
export const nextStep = (one: Wake, now: number): number => (one.isRecurring ? Math.min(goneAt(one), one.at + Math.max(1, Math.floor((now - one.at) / MINUTE_MS) + 1) * MINUTE_MS) : goneAt(one))

export const comingWakes = (wakes: readonly Wake[] | undefined, now: number): Wake[] => (wakes ?? []).filter(one => goneAt(one) > now)
