import { expect, test } from 'claude-code/testing'

import { cellWidth, contextCount, freedLast, liveContext, modelName, timeLabel, topLevel, resetLabel } from './band'
import { LOCALES, MESSAGES } from './i18n'
import { answering, bandAt, five, HOUR, limits, NOW, open, reading, ROOM, screenOf, week } from './testing'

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
  const [reset = '', end = ''] = [4.9, 30].map(hours => resetLabel(NOW + hours * HOUR, NOW, MESSAGES.en))
  await open($, on, { context: { tokens: 89_000, window: 400_000, percent: 22 }, rateLimits: [five(3, 4.9), week(45, 30)] })
  const seen = async (columns: number) => {
    const ui = await $.ui.mount(bandAt(columns))
    const texts = (await ui.findAll({ type: 'Text' })).map(one => one.text).filter(text => /◌|400k/.test(text) || [reset, end].includes(text))
    const bars = (await ui.findAll({ type: 'Text', text: /─/ })).length
    const width = await widthOf(ui, 5)
    await ui.unmount()
    return { texts, bars, fits: width <= columns }
  }
  expect(await seen(120)).toEqual({ texts: [reset, '◌ ~45% will go unused', end, '89.0k/400k'], bars: 4, fits: true })
  expect(await seen(80)).toEqual({ texts: [reset, '◌ ~45%', end], bars: 4, fits: true })
  expect(await seen(73)).toEqual({ texts: [reset, '◌ ~45%', end], bars: 3, fits: true })
  expect(await seen(50)).toEqual({ texts: ['◌ ~45%'], bars: 0, fits: true })
})

for (const language of LOCALES) {
  test(`on a terminal of 80 columns a ⚠ has its reset beside it, as it lights and after, in ${language}`, { options: { language, animations: false } }, async ($, on) => {
    const { clock } = await open($, on, { context: { tokens: 89_000, window: 400_000, percent: 22 } })
    const seen = async () => {
      const ui = await $.ui.mount(bandAt(75))
      const line = (await screenOf(ui)).at(-1) ?? ''
      await ui.unmount()
      return line
    }
    const context = { tokens: 89_000, window: 400_000, percent: 22 }
    await reading($, [five(34, 4), week(46)], context)
    await reading($, [five(62, 4), week(47)], context)
    // with what the windows rose by, and a minute later without
    for (const isLit of [true, false]) {
      const line = await seen()
      expect(line).toMatch(/⚠ \d\d:\d\d ↺ \d\d:\d\d/)
      expect(line.includes('↑28')).toBe(isLit)
      expect(cellWidth(line) <= 75).toBe(true)
      if (!isLit) break
      await clock.advance(61_000)
    }
  })
}

// where the words are wide, one of the two resets fits and not both
test('with both windows about to run out, the reset of the week gives way before that of the 5 hours', { options: { language: 'ko', animations: false } }, async ($, on) => {
  await open($, on, { context: ROOM, rateLimits: [five(62, 4), week(70)] })
  const ui = await $.ui.mount(bandAt(68))
  const reset = `↺ ${timeLabel(NOW + 4 * HOUR, NOW, MESSAGES.ko)}`
  expect((await ui.findAll({ type: 'Text', text: /↺/ })).map(one => one.text)).toEqual([reset])
  expect(cellWidth((await screenOf(ui)).at(-1) ?? '') <= 75).toBe(true)
})

test('the space between the items goes first, then the bars get shorter, then goes the reset of the week, and the sign of the effort stays', { options: { animations: false } }, async ($, on) => {
  const context = { tokens: 89_000, window: 400_000, percent: 22 }
  const { clock } = await open($, on, { context, rateLimits: [five(10, 4), week(47)] })
  const lineAt = async (columns: number) => {
    const ui = await $.ui.mount(bandAt(columns))
    const line = (await screenOf(ui)).at(-1) ?? ''
    await ui.unmount()
    return line
  }
  const [reset, end] = [4, 90].map(hours => resetLabel(NOW + hours * HOUR, NOW, MESSAGES.en))
  expect(await lineAt(120)).toBe(`✻ Opus 5.5 ◕    5h ╾┼──── 10% ${reset}    7d ━━┿─── 47% ${end}    Ctx ━╾──── 22% 89.0k/400k`)
  expect(await lineAt(80)).toBe(`✻ Opus 5.5 ◕  5h ╾┼──── 10% ${reset}  7d ━━┿─── 47% ${end}  Ctx ━╾──── 22% 89.0k/400k`)
  expect(await lineAt(70)).toBe(`✻ Opus 5.5 ◕  5h ╾┼──── 10% ${reset}  7d ━━┿─── 47% ${end}  Ctx ━╾──── 22%`)
  // that of the 5 hours stays longer
  expect(await lineAt(64)).toBe(`✻ Opus 5.5 ◕  5h ┽─── 10% ${reset}  7d ━┿── 47% ${end}  Ctx ━─── 22%`)
  expect(await lineAt(59)).toBe(`✻ Opus 5.5 ◕  5h ┽─── 10% ${reset}  7d ━┿── 47%  Ctx ━─── 22%`)
  expect(await lineAt(54)).toBe('✻ Opus 5.5 ◕  5h ┽─── 10%  7d ━┿── 47%  Ctx ━─── 22%')

  await reading($, [five(62, 4), week(47)], context)
  await clock.advance(61_000)
  // with room it says "⚠ out 22:43"
  const out = `⚠ ${/\d\d:\d\d/.exec((await lineAt(120)).split('⚠')[1] ?? '')?.[0]}`
  expect(await lineAt(75)).toBe(`✻ Opus 5.5 ◕  5h ┿━╾─ 62% ${out} ↺ ${reset}  7d ━┿── 47% ${end}  Ctx ━─── 22%`)
  expect(await lineAt(62)).toBe(`✻ Opus 5.5 ◕  5h 62% ${out} ↺ ${reset}  7d 47%  Ctx 22%`)
  expect(await lineAt(40)).toBe(`✻ Opus 5.5 ◕  5h 62% ${out}  7d 47%  Ctx 22%`)
})

test('the sentence that stands for the quota gives way where it does not fit', async ($, on) => {
  await open($, on, { context: ROOM })
  // and takes no room then from what stays
  for (const [columns, line] of [
    [90, '✻ Opus 5.5 ◕    Quota: shows up after the first response    Ctx ━╾──── 25% 100.0k/400k'],
    [50, '✻ Opus 5.5 ◕  Ctx ━╾──── 25%'],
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
  expect(await lineAt(100)).toMatch(/ {2}Ctx ━───── 14% ~56\.0k\/400k$/)
  expect(await lineAt(50)).toMatch(/ {2}Ctx ━───── ~14%$/)
  // measured again, it is one no more
  session.context = { tokens: 60_000, window: 400_000, percent: 15 }
  await reading($, [five(10, 4)], session.context)
  expect(await lineAt(50)).toMatch(/ {2}Ctx ━───── 15%$/)
})

test('the narrowest band gives up what each window rose by, then the reset beside a ⚠, and no warning', { options: { animations: false } }, async ($, on) => {
  await open($, on, { context: ROOM })
  await reading($, [five(30, 4), week(40)])
  await reading($, [five(48, 4), week(41)])
  const lineAt = async (columns: number) => {
    const ui = await $.ui.mount(bandAt(columns))
    const line = (await screenOf(ui)).at(-1) ?? ''
    await ui.unmount()
    return line
  }
  expect(await lineAt(62)).toMatch(/◕ {2}5h 48% ↑18 ⚠ \d\d:\d\d ↺ \d\d:\d\d {2}7d 41% ↑1 {2}Ctx 25%$/)
  // what a window rose by goes before the reset beside its ⚠
  expect(await lineAt(55)).toMatch(/5h 48% ⚠ \d\d:\d\d ↺ \d\d:\d\d {2}7d 41% {2}Ctx 25%$/)
  expect(await lineAt(50)).toMatch(/5h 48% ⚠ \d\d:\d\d {2}7d 41% {2}Ctx 25%$/)
})

test('little room before a compaction is told on the narrowest band, in the color of its level', { options: { animations: false } }, async ($, on) => {
  let total = 0
  on('turn.step', answering(() => total))
  const { step, complete } = await open($, on, { context: { tokens: 250_000, window: 400_000, percent: 63, breakdown: limits(400_000, 340_000) } })
  // the second turn adds more than the ten thousand it leaves
  for (total of [280_000, 330_000]) {
    await $.turn.start({ turnId: 't1', text: 'hi' } as never)
    await step()
    await complete('answer')
  }
  for (const columns of [120, 30]) {
    const ui = await $.ui.mount(bandAt(columns))
    expect((await ui.findAll({ type: 'Text', text: /↓/ })).map(one => [one.text, one.props.color])).toEqual([['⚠ ↓10k', 'error']])
    await ui.unmount()
  }
})

// ---------- a context past the window it is said to be compacted at ----------

test('a window the conversation is well past is not in force: the count is against that of the model, with no room to tell of', () => {
  const past = { windows: [], model: null, effort: null, contextLimit: 400_000, compactAt: 367_000, context: { tokens: 788_000, window: 1_000_000, percent: 79 } }
  const shown = liveContext(past, null) ?? past.context
  expect(shown).toEqual(past.context)
  expect(contextCount(shown, past, MESSAGES.en)).toEqual({ text: '788.0k/1M', isWarning: false })
  expect(topLevel(past)).toBe(90)
  // what the last response added can take it a little past, before the compaction it brings: the window stands, and is full
  const over = { ...past, context: { tokens: 410_000, window: 1_000_000, percent: 41 } }
  expect(liveContext(over, null)).toEqual({ tokens: 410_000, window: 400_000, percent: 100 })
  expect(contextCount(liveContext(over, null) ?? over.context, over, MESSAGES.en).text).toBe('↓0')
  // nor does the count going past, in the middle of a response, change the window on screen
  const near = { ...past, context: { tokens: 399_000, window: 1_000_000, percent: 40 } }
  expect(liveContext(near, 460_000)).toMatchObject({ window: 400_000, percent: 100 })
  // and nothing is more than full
  expect(liveContext({ ...past, contextLimit: null, compactAt: null, context: { tokens: 210_000, window: 200_000, percent: 105 } }, null)?.percent).toBe(100)
})

// ---------- the model by the id a cloud or a gateway gives it ----------

const PROFILE = 'arn:aws:bedrock:us-east-1:123456789012:application-inference-profile/abcdef123456'

test('a model goes by its name, whatever a cloud writes around it, and no id takes more than its share of the band', () => {
  const named = (id: string) => modelName(id, MESSAGES.en)
  for (const id of ['claude-opus-4-8', 'us.anthropic.claude-opus-4-8', 'us.anthropic.claude-opus-4-8-20260929-v1:0', 'claude-opus-4-8@20260929', 'anthropic/claude-opus-4-8[1m]', 'anthropic/claude-opus-4.8', 'databricks-claude-opus-4-8', `arn:aws:bedrock:us-east-1:123456789012:inference-profile/us.anthropic.claude-opus-4-8`]) expect(`${id} ${named(id)}`).toBe(`${id} Opus 4.8`)
  expect(named('claude-opus-4-20250514')).toBe('Opus 4')
  expect(['opus', 'gpt-x', 'team-prod', PROFILE].map(named)).toEqual(['Opus', 'gpt-x', 'team-prod', 'abcdef123456'])
  // as models were named once
  expect(['claude-3-5-sonnet-20241022', 'us.anthropic.claude-3-5-haiku-20241022-v1:0', 'claude-3-opus-20240229'].map(named)).toEqual(['Sonnet 3.5', 'Haiku 3.5', 'Opus 3'])
  // two that differ at the end alone are two names, and two rows in the tokens by model
  expect(['a-name-of-its-own-longer-than-any-v1', 'a-name-of-its-own-longer-than-any-v2'].map(named)).toEqual(['a-name-of-it…than-any-v1', 'a-name-of-it…than-any-v2'])
})

test('the address of an inference profile leaves the band in one line', { options: { animations: false } }, async ($, on) => {
  on('turn.step', answering(() => 100_000))
  const { step } = await open($, on, { context: ROOM })
  await step(PROFILE, 'high')
  const ui = await $.ui.mount(bandAt(40))
  expect((await screenOf(ui)).at(-1)).toBe('✻ abcdef123456 ◕  Ctx ━╾──── 25%')
})

test('what a window rose by takes the color of a warning only beside one', { options: { animations: false } }, async ($, on) => {
  await open($, on, { context: ROOM })
  await reading($, [five(20, 4), week(40)])
  await reading($, [five(60, 4), week(41)])
  const ui = await $.ui.mount(bandAt(200))
  const rises = (await ui.findAll({ type: 'Text', text: /^↑/ })).map(one => [one.text, one.props.color, one.props.dimColor === true])
  expect(rises).toEqual([['↑40', 'warning', false], ['↑1', undefined, true]])
  await ui.unmount()
})

test('where not even the least fits, no item is broken: whole ones go to a second row', { options: { animations: false } }, async ($, on) => {
  await open($, on, { context: ROOM, rateLimits: [five(100, 1.5), week(100)] })
  // the test kit draws no terminal: what Claude Code does with it was looked at in one
  const ui = await $.ui.mount(bandAt(40))
  const [band] = ((await ui.drawn()) as { children: { props: object }[] }).children
  expect(band?.props).toMatchObject({ flexWrap: 'wrap', columnGap: 2 })
  await ui.unmount()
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
    expect(resets.map(one => [one.text, one.props.color])).toEqual(columns === 120 ? [[reset, 'error'], [`↺ ${resetLabel(NOW + 90 * HOUR, NOW, MESSAGES.en)}`, undefined]] : [[reset, 'error']])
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

// at rest, on a wide terminal: what the band took before 0.18.0 in each language
for (const [language, most] of [['en', 92], ['pt-BR', 92], ['es', 92], ['fr', 93], ['de', 91], ['ja', 100], ['zh-CN', 94], ['ko', 98]] as const) {
  test(`at rest the band is no wider than it used to be, in ${language}, and on 80 columns a warning leaves the bars`, { options: { language, animations: false } }, async ($, on) => {
    await open($, on, { context: { tokens: 120_000, window: 400_000, percent: 30 }, rateLimits: [five(8, 4), week(45, 60)] })
    const lineAt = async (columns: number) => {
      const ui = await $.ui.mount(bandAt(columns))
      const line = (await screenOf(ui)).at(-1) ?? ''
      await ui.unmount()
      return line
    }
    expect(cellWidth(await lineAt(200)) <= most).toBe(true)
    await reading($, [five(62, 2.5), week(45, 60)], { tokens: 120_000, window: 400_000, percent: 30 })
    const narrow = await lineAt(75)
    expect(cellWidth(narrow) <= 75).toBe(true)
    // the name of the context alone takes twelve cells in Japanese
    if (language !== 'ja') expect(narrow).toMatch(/5h [━╾─┿┽┼]{4} 62% ⚠ /)
  })
}
