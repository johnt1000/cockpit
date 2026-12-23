import { expect, test } from 'claude-code/testing'

import type { UsageWindow } from '../types'
import { cellWidth, clockLeft, resetLabel } from './band'
import { LOCALES, MESSAGES } from './i18n'
import { at, BAND, bandAt, five, HOUR, MIN, NOW, open, reading, ROOM, screenOf, SLOW_MS, spent, storing, week, working } from './testing'

const cacheFor = (ms: number) => ({ isWarm: true, expiresAt: NOW + ms })
const windowOf = (kind: string, percentUsed: number, hours?: number): UsageWindow => ({ kind, percentUsed, ...(hours === undefined ? {} : { resetsAt: at(hours * HOUR) }) })

test('the quota used up is followed by the time until it is back, down to the seconds', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const { clock } = await open($, on, { context: ROOM, rateLimits: [five(100, 2.5), week(40)] })
  const ui = await $.ui.mount(bandAt(120))
  const line = async () => (await screenOf(ui)).at(-1) ?? ''
  expect(await line()).toMatch(/5h ━{6} 100% ↺ \d\d:\d\d/)
  const narrow = await $.ui.mount(bandAt(36))
  expect((await screenOf(narrow)).at(-1)).toMatch(/5h 100% ↺ /)
  await narrow.unmount()
  await clock.advance(2.5 * HOUR - 4 * MIN)
  expect(await line()).toMatch(/5h ━{6} 100% ↺ [34]:\d\d/)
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
    const { spoken, unstarted, minutes } = MESSAGES[locale]
    expect([spoken.resets.includes('{time}'), minutes.includes('{n}'), cellWidth(unstarted) <= 36]).toEqual([true, true, true])
  }
})

test('the click on the quota shows what each model used, and nothing the band has right above', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  storing(on, { 'spend:other': [spent('claude-opus-5-5', NOW - HOUR, 300_000), spent('claude-haiku-5-5', NOW - HOUR, 100_000)] })
  const { clock } = await open($, on, { context: ROOM, rateLimits: [five(62, 2.5), week(40)] })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await ui.press({ key: 'five_hour' })
  await clock.advance(1)
  const rows = (await screenOf(ui)).filter(line => line.trim() !== '' && !line.includes('◕'))
  expect(rows.map(line => /tokens by model since|5h +7d|Opus 5\.5|Haiku 5\.5/.exec(line)?.[0].replace(/ +/g, ' '))).toEqual(['tokens by model since', '5h 7d', 'Opus 5.5', 'Haiku 5.5'])
  expect(rows.join(' ')).not.toMatch(/62%|resets|ends at|out \d/)
  await ui.unmount()
})

test('the names of the folders two versions kept beside what was spent are taken away', async ($, on) => {
  const held = storing(on, { 'spend:other': [spent('claude-opus-5-5', NOW, 5)], 'folder:other': { name: 'api' }, 'folder:gone': { name: 'cms' } })
  on('session.id', () => ({ value: 'mine' }))
  on('session.root', () => ({ value: '/home/me/storefront' }))
  const { clock } = await open($, on, { context: ROOM })
  await clock.settle()
  expect(Object.keys(held).filter(one => /^(folder|spend):/.test(one))).toEqual(['spend:other'])
  expect(JSON.stringify(held)).not.toMatch(/api|cms|storefront/)
})
