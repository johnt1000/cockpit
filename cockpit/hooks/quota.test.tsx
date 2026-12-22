import { expect, test } from 'claude-code/testing'

import type { UsageWindow } from '../types'
import { paceEta, paceStaleAt } from './band'
import { HOUR, MIN, NOW } from './testing'

// ---------- the pace of a window ----------

const windowOf = (kind: string, percentUsed: number, hoursLeft: number): UsageWindow => ({ kind, percentUsed, resetsAt: new Date(NOW + hoursLeft * HOUR).toISOString() })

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
