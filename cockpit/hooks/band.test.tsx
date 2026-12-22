import { expect, test } from 'claude-code/testing'

import { cellWidth, freedLast, timeLabel } from './band'
import { LOCALES, MESSAGES } from './i18n'
import { bandAt, five, HOUR, NOW, open, reading, ROOM, screenOf, week } from './testing'

// ---------- what a narrow band keeps ----------

// How many cells the band takes: its texts, one after the icon, and two between the groups.
const widthOf = async (ui: any, groups: number) => {
  const texts: { text: string }[] = await ui.findAll({ type: 'Text' })
  return texts.reduce((n, one) => n + cellWidth(one.text), 1 + 2 * (groups - 1))
}

for (const language of LOCALES) {
  test(`a terminal of 80 columns tells what is about to go to waste, in ${language}`, { options: { language, animations: false } }, async ($, on) => {
    const cold = { isWarm: false, expiresAt: NOW - 1_000, recacheTokens: 152_000, ttl: '5m' }
    await open($, on, { context: { tokens: 89_000, window: 400_000, percent: 22 }, rateLimits: [five(3, 4.9), week(45, 30)], promptCache: cold })
    // Claude Code keeps five columns for itself
    const ui = await $.ui.mount(bandAt(75))
    const has = async (text: RegExp) => Boolean(await ui.find({ type: 'Text', text }))
    expect([await has(/^◌ ~45%$/), await has(/^❄ 152k$/), await has(/^45%$/), await has(/^22%$/)]).toEqual([true, true, true, true])
    expect((await widthOf(ui, 6)) <= 75).toBe(true)
    await ui.unmount()
  })
}

test('one warning alone leaves the bars where they are, and the words come back with the room', { options: { animations: false } }, async ($, on) => {
  await open($, on, { context: { tokens: 89_000, window: 400_000, percent: 22 }, rateLimits: [five(3, 4.9), week(45, 30)] })
  const seen = async (columns: number) => {
    const ui = await $.ui.mount(bandAt(columns))
    const texts = (await ui.findAll({ type: 'Text' })).map(one => one.text).filter(text => /◌|↺|400k/.test(text))
    const bars = (await ui.findAll({ type: 'Text', text: /▱/ })).length
    const width = await widthOf(ui, 5)
    await ui.unmount()
    return { texts, bars, fits: width <= columns }
  }
  const [reset, end] = [4.9, 30].map(hours => `↺ ${timeLabel(NOW + hours * HOUR, NOW, MESSAGES.en)}`)
  expect(await seen(120)).toEqual({ texts: [reset, '◌ ~45% will go unused', end, '89.0k/400k'], bars: 3, fits: true })
  expect(await seen(100)).toEqual({ texts: [reset, '◌ ~45%', end], bars: 3, fits: true })
  expect(await seen(75)).toEqual({ texts: ['◌ ~45%'], bars: 3, fits: true })
  expect(await seen(55)).toEqual({ texts: ['◌ ~45%'], bars: 0, fits: true })
})

test('the sentence that stands for the quota gives way where it does not fit', async ($, on) => {
  await open($, on, { context: ROOM })
  // and takes no room then from what stays
  for (const [columns, line] of [
    [90, '✻ Opus 5.5  ◕ High  Quota: shows up after the first response  Ctx ▰▱▱▱▱ 25% 100.0k/400k'],
    [50, '✻ Opus 5.5  ◕ High  Ctx ▰▱▱▱▱ 25%'],
  ] as const) {
    const ui = await $.ui.mount(bandAt(columns))
    expect((await screenOf(ui)).at(-1)).toBe(line)
    await ui.unmount()
  }
})

test('a context that is an estimate says so with its count or, with no room for it, with its percentage', { options: { animations: false } }, async ($, on) => {
  const kept = [{ role: 'user', text: 'summary', toolUses: [], toolResults: [] }]
  on('session.compact', () => ({ messages: kept, tokensAfter: 24_000 }) as never)
  const { session } = await open($, on, { context: { tokens: 332_000, window: 400_000, percent: 83, breakdown: { totalTokens: 332_000, rawMaxTokens: 400_000, categories: [{ id: 'messages', tokens: 300_000 }] } } })
  await $.session.compact({ trigger: 'manual', messages: kept } as never)
  const lineAt = async (columns: number) => {
    const ui = await $.ui.mount(bandAt(columns))
    const line = (await screenOf(ui)).at(-1)
    await ui.unmount()
    return line
  }
  await reading($, [five(10, 4)], { window: 400_000 })
  expect(await lineAt(100)).toMatch(/ {2}Ctx ▰▱▱▱▱ 14% ~56\.0k\/400k$/)
  expect(await lineAt(50)).toMatch(/ {2}Ctx ▰▱▱▱▱ ~14%$/)
  // measured again, it is one no more
  session.context = { tokens: 60_000, window: 400_000, percent: 15 }
  await reading($, [five(10, 4)], session.context)
  expect(await lineAt(50)).toMatch(/ {2}Ctx ▰▱▱▱▱ 15%$/)
})

test('the narrowest band gives up what each window rose by, and no warning', { options: { animations: false } }, async ($, on) => {
  await open($, on, { context: ROOM })
  await reading($, [five(30, 4), week(40)])
  await reading($, [five(48, 4), week(41)])
  const lineAt = async (columns: number) => {
    const ui = await $.ui.mount(bandAt(columns))
    const line = (await screenOf(ui)).at(-1) ?? ''
    await ui.unmount()
    return line
  }
  expect(await lineAt(62)).toMatch(/5h 48% ↑18 ⚠ \d\d:\d\d {2}7d 41% ↑1 {2}Ctx 25%$/)
  expect(await lineAt(50)).toMatch(/5h 48% ⚠ \d\d:\d\d {2}7d 41% {2}Ctx 25%$/)
})

test('a terminal with room for one row gets one', async ($, on) => {
  await open($, on, { context: ROOM })
  for (const [maxRows, lines] of [[1, 1], [2, 2]] as const) {
    const ui = await $.ui.mount({ ...bandAt(120), props: { hasSurvey: false, bodyColumns: 120, maxRows } as never })
    expect((await screenOf(ui)).length).toBe(lines)
    await ui.unmount()
  }
})

// ---------- a quota that is used up ----------

test('a quota that is used up tells until when, on the narrowest band', async ($, on) => {
  await open($, on, { context: ROOM, rateLimits: [five(100, 1.5), week(61)] })
  const reset = `↺ ${timeLabel(NOW + 1.5 * HOUR, NOW, MESSAGES.en)}`
  for (const columns of [120, 40]) {
    const ui = await $.ui.mount(bandAt(columns))
    const resets = await ui.findAll({ type: 'Text', text: /↺/ })
    expect(resets.map(one => [one.text, one.props.color])).toEqual(columns === 120 ? [[reset, 'error'], [`↺ ${timeLabel(NOW + 90 * HOUR, NOW, MESSAGES.en)}`, undefined]] : [[reset, 'error']])
    await ui.unmount()
  }
  // with both used up, the one that comes back first frees nothing
  await reading($, [five(100, 1.5), week(100)])
  const ui = await $.ui.mount(bandAt(40))
  expect((await ui.findAll({ type: 'Text', text: /↺/ })).map(one => one.text)).toEqual([`↺ ${timeLabel(NOW + 90 * HOUR, NOW, MESSAGES.en)}`])
  await ui.unmount()
})

test('of the windows used up, the last to come back is the one that counts', () => {
  expect(freedLast([five(100), week(61)])?.kind).toBe('five_hour')
  expect(freedLast([five(100), week(100)])?.kind).toBe('seven_day')
  // the band writes 99.6 as 100
  expect(freedLast([five(99.6), week(99.4)])?.kind).toBe('five_hour')
  expect(freedLast([five(99), week(99)])).toBe(null)
  // that of a model stops that model alone, and one with no reset has nothing to tell
  expect(freedLast([five(100), { ...week(100), kind: 'seven_day_fable' }])?.kind).toBe('five_hour')
  expect(freedLast([{ kind: 'five_hour', percentUsed: 100 }])).toBe(null)
})
