import { expect, test } from 'claude-code/testing'

import type { UsageWindow } from '../types'
import { cellWidth, clockLeft, resetLabel } from './band'
import { LOCALES, MESSAGES } from './i18n'
import { spanWidth } from './lens'
import { paceOf, quotaRows } from './quota'
import { shareOf } from './spend'
import { at, BAND, bandAt, five, HOUR, linesOf, MIN, NOW, open, reading, ROOM, screenOf, SLOW_MS, spent, storing, week, working } from './testing'

const cacheFor = (ms: number) => ({ isWarm: true, expiresAt: NOW + ms })
const windowOf = (kind: string, percentUsed: number, hours?: number): UsageWindow => ({ kind, percentUsed, ...(hours === undefined ? {} : { resetsAt: at(hours * HOUR) }) })

test('the rows of the quota say how fast each window goes, where it is heading and when it resets', () => {
  const rows = linesOf(quotaRows([windowOf('five_hour', 62, 2.5), windowOf('seven_day', 40, 84)], null, MESSAGES.en, NOW, 100, 38))
  expect(rows[0]).toMatch(/^ {2}5h {2}62% {2}1\.2× {2}⚠ out \d\d:\d\d {2,}resets \d\d:\d\d · 2h30/)
  expect(rows[1]).toMatch(/^ {2}7d {2}40% {2}0\.8× {2}ends at ~80% {2,}resets \S+ \d\d:\d\d · /)
  expect(rows[2]).toBe('  this session: ~38% of what this machine used in the 5 hours')
  // with nothing written down there is no part to tell
  expect(quotaRows([windowOf('five_hour', 62, 2.5)], null, MESSAGES.en, NOW, 100, null).length).toBe(1)
})

test('a pace is told only once enough of the window has gone by, and of nothing that is used up', () => {
  expect(paceOf(windowOf('five_hour', 8, 4.9), NOW, null)).toBe(null)
  expect(paceOf(windowOf('five_hour', 100, 2), NOW, null)).toBe(null)
  expect(paceOf(windowOf('five_hour', 50, 2.5), NOW, null)).toBe(1)
  expect(paceOf(windowOf('five_hour', 50), NOW, null)).toBe(null)
})

test('the rows of the quota never ask for more room than there is, in any language', { timeoutMs: SLOW_MS }, () => {
  const wrong: string[] = []
  for (const locale of LOCALES)
    for (let columns = 0; columns <= 130; columns += 1)
      for (const row of quotaRows([windowOf('five_hour', 62, 2.5), windowOf('seven_day', 100, 84), windowOf('spend_limit', 12)], null, MESSAGES[locale], NOW, columns, 38, true))
        if (spanWidth(row) > columns) wrong.push(`${locale} ${columns}`)
  expect(wrong).toEqual([])
})

test('the part of a session goes by weight, and by the tokens where something has none', () => {
  const mine = [{ at: NOW, model: 'claude-opus-5-5', fresh: 100, load: 1_000 }]
  const all = [...mine, { at: NOW, model: 'claude-haiku-4-5', fresh: 300, load: 5_000 }]
  // Opus weighs five times as much as Haiku
  expect(shareOf(mine, all, NOW - HOUR)).toBe(50)
  expect(shareOf(mine, [...mine, { at: NOW, model: 'claude-haiku-4-5', fresh: 300 }], NOW - HOUR)).toBe(25)
  expect(shareOf([], [], NOW - HOUR)).toBe(null)
  expect(shareOf(mine, all, NOW + HOUR)).toBe(null)
})

test('the quota used up is followed by the time until it is back, down to the seconds', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const { clock } = await open($, on, { context: ROOM, rateLimits: [five(100, 2.5), week(40)] })
  const ui = await $.ui.mount(bandAt(120))
  const line = async () => (await screenOf(ui)).at(-1) ?? ''
  // half of the window has gone by
  expect(await line()).toMatch(/5h ━━━─── ↺ \d\d:\d\d/)
  expect(await line()).not.toMatch(/100%/)
  const narrow = await $.ui.mount(bandAt(36))
  expect((await screenOf(narrow)).at(-1)).toMatch(/5h 100% ↺ /)
  await narrow.unmount()
  await clock.advance(2.5 * HOUR - 4 * MIN)
  expect(await line()).toMatch(/5h ━━━━━[━╾] ↺ [34]:\d\d/)
  await ui.unmount()
})

test('a moment close by is told by what is left, and beside a full stop by the second', () => {
  expect(resetLabel(NOW + 40 * MIN, NOW, MESSAGES.en)).toBe('40 min')
  expect(resetLabel(NOW + 40 * MIN, NOW, MESSAGES.en, true)).toBe('40 min')
  expect(resetLabel(NOW + 4.5 * MIN, NOW, MESSAGES.en, true)).toBe('4:30')
  expect(clockLeft(NOW - 1, NOW)).toBe('0:00')
})

test('a 5-hour window nobody has used says when it begins, where there is room', { options: { animations: false } }, async ($, on) => {
  await open($, on, { context: ROOM, rateLimits: [{ kind: 'five_hour', percentUsed: 0 }, week(40)] })
  for (const [columns, says] of [[140, true], [60, false]] as const) {
    const ui = await $.ui.mount(bandAt(columns))
    expect(((await screenOf(ui)).at(-1) ?? '').includes(MESSAGES.en.unstarted)).toBe(says)
    await ui.unmount()
  }
})

test('a response that takes five points of the 5 hours stands out', { options: { animations: false } }, async ($, on) => {
  await open($, on, { context: ROOM, rateLimits: [five(10, 4), week(40)] })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const bold = async () => (await ui.find({ type: 'Text', text: /^↑/ }))?.props.bold === true
  await reading($, [five(13, 4), week(40)])
  expect(await bold()).toBe(false)
  await reading($, [five(19, 4), week(40)])
  expect(await bold()).toBe(true)
  await ui.unmount()
})

test('the end of a large cache that lasts an hour is told by the minute from five on, and in color in the last one', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  storing(on)
  const { text, clock } = await open($, on, { context: { tokens: 200_000, window: 400_000, percent: 50 }, promptCache: { ...cacheFor(10 * MIN), ttl: '1h', recacheTokens: 200_000 } } as never)
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await text(/◷/)).toBe(undefined)
  await clock.advance(5 * MIN + 2_000)
  expect(await text(/◷/)).toBe('◷ cache 5 min · 200k')
  expect((await ui.find({ type: 'Text', text: /◷/ }))?.props.color).toBe(undefined)
  await clock.advance(2 * MIN)
  expect(await text(/◷/)).toBe('◷ cache 3 min · 200k')
  await clock.advance(2 * MIN + 10_000)
  expect(await text(/◷/)).toMatch(/^◷ cache [01]:\d\d · 200k$/)
  expect((await ui.find({ type: 'Text', text: /◷/ }))?.props.color).toBe('warning')
  await ui.unmount()
})

test('a wake-up that comes late says by how much, and one that will find the cache cold says so', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  storing(on)
  const { text, clock, complete } = await working($, on, { context: ROOM, promptCache: { ...cacheFor(5 * MIN), ttl: '5m', recacheTokens: 100_000 } } as never)
  const when = new Date(NOW + 20 * MIN)
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await $.classic.Stop({ background_tasks: [], session_crons: [{ id: 'c1', schedule: `${when.getMinutes()} ${when.getHours()} * * *`, recurring: true, prompt: 'x' }] } as never)
  await complete('answer')
  expect(await text(/☾/)).toMatch(/^☾ ~\d\d:\d\d ❄$/)
  await clock.advance(24 * MIN)
  expect(await text(/☾/)).toMatch(/^☾ ~\d\d:\d\d \+[34]m/)
})

test('every new word has its translation', () => {
  for (const locale of LOCALES) {
    const { quota, unstarted, minutes } = MESSAGES[locale]
    expect([quota.ends.includes('{n}'), quota.resets.includes('{time}'), quota.mine.includes('{n}'), minutes.includes('{n}'), cellWidth(unstarted) <= 36]).toEqual([true, true, true, true, true])
  }
})

test('the click on the quota shows where it stands before what was used of it', async ($, on) => {
  storing(on, { 'spend:other': [spent('claude-opus-5-5', NOW - HOUR, 300_000)] })
  const { clock } = await open($, on, { context: ROOM, rateLimits: [five(62, 2.5), week(40)] })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await ui.press({ key: 'five_hour' })
  await clock.advance(1)
  const lines = await screenOf(ui)
  const [quota, tokens] = [lines.findIndex(line => /resets/.test(line)), lines.findIndex(line => /tokens by model/.test(line))]
  expect(quota > 0 && tokens > quota).toBe(true)
  await ui.unmount()
})

test('a window that has just opened has no end to foretell', () => {
  const rows = linesOf(quotaRows([windowOf('five_hour', 3, 4.9), windowOf('seven_day', 5, 162)], null, MESSAGES.en, NOW, 100, null))
  expect(rows.some(row => /ends at/.test(row))).toBe(false)
})
