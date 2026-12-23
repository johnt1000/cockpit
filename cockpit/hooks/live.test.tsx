import { expect, test } from 'claude-code/testing'

import { cellWidth } from './band'
import { LOCALES, MESSAGES } from './i18n'
import { agent, at, BAND, bandAt, breathing, five, MIN, open, reading, ROOM, screenOf, SLOW_MS, storing, usageOf, week, working } from './testing'
import { shownActivity } from './work'

// What is alive on the band, and how it says that it is: the icon, its one place beside the model, and how often it is drawn.

const lineOf = async (ui: any): Promise<string> => ((await screenOf(ui)).at(-1) ?? '').replace(/\u00a0/g, ' ')
const iconOf = async (ui: any): Promise<{ sign: string; color?: string; isDim?: boolean }> => {
  const [one] = await ui.findAll({ type: 'Text', text: /^[·✢✶✻✽✓✗]$/, ...((await breathing(ui)) ? { in: 'icon' } : {}) })
  return { sign: one?.text, color: one?.props.color, isDim: one?.props.dimColor === true }
}
const say = ($: any, turnId = 't1') => $.turn.start({ turnId, text: 'hi' })
// a request that ends asking for these tools
const calling = (on: any, tools: () => string[]) =>
  on('turn.step', async function* () {
    return { turnId: 't1', index: 0, answer: '', toolUses: tools().map(name => ({ name, input: {} })), stopReason: 'tool_use', usage: null } as never
  })
const shell = ($: any) => $.tool.run({ tool: 'Bash', command: 'make', description: 'Build it', run_in_background: true })

for (const animations of [true, false]) {
  test(`a response that ended well has its sign until the next message or for ten minutes, with the animations ${animations ? 'on' : 'off'}`, { options: { animations }, timeoutMs: SLOW_MS }, async ($, on) => {
    const { ui, clock, complete } = await open($, on, { context: ROOM })
    expect(await iconOf(ui)).toEqual({ sign: '✻', color: undefined, isDim: true })
    await say($)
    const atWork = await iconOf(ui)
    expect([atWork.color, atWork.isDim, atWork.sign === '✻']).toEqual(['suggestion', false, false])
    await complete('answer')
    expect(await iconOf(ui)).toEqual({ sign: '✓', color: 'text', isDim: false })
    await clock.advance(9 * MIN)
    expect((await iconOf(ui)).sign).toBe('✓')
    await say($, 't2')
    expect((await iconOf(ui)).sign).not.toBe('✓')
    await complete('answer')
    await clock.advance(10 * MIN + 1_000)
    expect(await iconOf(ui)).toEqual({ sign: '✻', color: undefined, isDim: true })
    // the person knows of what they stopped
    await say($, 't3')
    await complete('aborted')
    expect((await iconOf(ui)).sign).toBe('✻')
  })
}

test('nothing is said to be over while its agents or a workflow go on, and a command left running holds nothing back', () => {
  const [now, over] = [MIN, { phase: 'done', since: 0 } as const]
  const job = (kind: 'shell' | 'monitor' | 'workflow') => ({ id: kind, kind, label: kind, startedAt: 0 })
  const shown = (jobs: any[]) => shownActivity(over, { jobs, failed: [], from: null, since: 0 }, now).phase
  expect([shown([]), shown([job('monitor')]), shown([job('shell')]), shown([job('workflow')]), shown([agent('a')])]).toEqual(['done', 'done', 'done', 'idle', 'working'])
})

test('a response that leaves a command running has ended all the same, as the other sessions are told', { timeoutMs: SLOW_MS }, async ($, on) => {
  const { ui, complete } = await working($, on, { context: ROOM })
  await say($)
  await shell($)
  await complete('answer')
  expect((await iconOf(ui)).sign).toBe('✓')
  expect(await lineOf(ui)).toMatch(/▪1/)
})

test('how the last response ended is still there after a reload, and one cut by it is not said to go on', { timeoutMs: SLOW_MS }, async ($, on) => {
  let status = 'idle'
  on('session.info', () => ({ value: { transcriptPath: '', state: { status } } }) as never)
  on('session.state', (_: unknown, e: { status: string }) => ({ status: e.status }) as never)
  const { ui, clock, complete } = await open($, on, { context: ROOM })
  const reload = async () => {
    await $.session.end({ reason: 'unload' } as never)
    await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  }
  for (const [reason, sign] of [['answer', '✓'], ['error', '✗']] as const) {
    await say($)
    await complete(reason)
    await reload()
    expect((await iconOf(ui)).sign).toBe(sign)
  }
  await say($)
  await complete('answer')
  await reload()
  await clock.advance(10 * MIN + 1_000)
  expect((await iconOf(ui)).sign).toBe('✻')
  // in the middle of one: at work for as long as Claude Code says so
  await say($)
  status = 'busy'
  await reload()
  expect(await breathing(ui)).toBe(true)
  await $.session.state({ status: 'idle' } as never)
  expect((await iconOf(ui)).sign).toBe('✻')
  await say($)
  status = 'idle'
  await reload()
  expect((await iconOf(ui)).sign).toBe('✻')
})

test('a reload in the middle of a compaction leaves no compaction on the band', { timeoutMs: SLOW_MS }, async ($, on) => {
  on('session.info', () => ({ value: { transcriptPath: '', state: { status: 'busy' } } }) as never)
  on('session.state', (_: unknown, e: { status: string }) => ({ status: e.status }) as never)
  let finish = () => {}
  const gate = new Promise<void>(resolve => {
    finish = resolve
  })
  on('session.compact', async () => {
    await gate
    return { messages: [{ role: 'user', text: 'hi', toolUses: [], toolResults: [] }] } as never
  })
  const { ui, clock } = await open($, on, { context: ROOM })
  const compaction = $.session.compact({ trigger: 'manual', messages: [{ role: 'user', text: 'hi', toolUses: [], toolResults: [] }] } as never)
  await clock.advance(1_000)
  expect(await lineOf(ui)).toMatch(/compacting/)
  await $.session.end({ reason: 'unload' } as never)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(await breathing(ui)).toBe(true)
  expect(await lineOf(ui)).not.toMatch(/compacting/)
  await $.session.state({ status: 'idle' } as never)
  expect((await iconOf(ui)).sign).toBe('✻')
  finish()
  await compaction
})

test('the icon gives its color up to whatever calls for the person', { timeoutMs: SLOW_MS }, async ($, on) => {
  const { ui, complete } = await open($, on, { context: ROOM, rateLimits: [five(20, 2.5), week(40, 84)] })
  await say($)
  expect((await iconOf(ui)).color).toBe('suggestion')
  await reading($, [five(95, 2.5), week(40, 84)])
  expect((await iconOf(ui)).color).toBe('text')
  // one color at a time: with this very response failed that is what comes first, but for the quota that stopped it
  await complete('error')
  expect(await iconOf(ui)).toEqual({ sign: '✗', color: 'error', isDim: false })
  expect((await ui.find({ type: 'Text', text: /^95%$/ }))?.props.color).toBe('text')
  await reading($, [five(100, 2.5), week(40, 84)])
  expect((await iconOf(ui)).color).toBe('text')
})

test('the icon goes through its signs by a clock of its own', async ($, on) => {
  const { ui } = await open($, on, { context: ROOM })
  await say($)
  const seen: string[] = []
  for (let i = 0; i < 10; i++) {
    seen.push((await iconOf(ui)).sign)
    await (ui as any).advance(120, { in: 'icon' })
  }
  expect(new Set(seen).size > 3).toBe(true)
})

// The kit does not tell a mod that such an icon failed: real-engine/walk.py has that.
test('a week a point ahead of the clock, with no end in sight before its reset, leaves the color to what is alive', { timeoutMs: SLOW_MS }, async ($, on) => {
  const { ui } = await open($, on, { context: ROOM })
  await say($)
  const tone = async () => [(await ui.find({ type: 'Text', text: /^7d$/ }))?.props.color, (await iconOf(ui)).color]
  // 80% used with 79% of it gone by
  await reading($, [five(0, 5), week(80, 35)])
  expect(await tone()).toEqual([undefined, 'suggestion'])
  // on its way to run out early it has something to say, and the color with it
  await reading($, [five(0, 5), week(80, 84)])
  expect(await tone()).toEqual(['warning', 'text'])
})

// The fainter gray of a theme is as good as the background on many a terminal.
test('no part of a bar is fainter than the labels, on the band and in the rows', { timeoutMs: SLOW_MS }, async ($, on) => {
  const { ui, clock } = await open($, on, { context: ROOM })
  await reading($, [five(1, 4.8), week(40, 84)])
  const bars = async () => (await ui.findAll({ type: 'Text', text: /^[─╾━┼┽┿┤┥]+$/ })).map((one: any) => [one.text, one.props.color, Boolean(one.props.dimColor)] as const)
  const seen = [...(await bars())]
  await ui.press({ key: 'five_hour' })
  await clock.advance(1)
  seen.push(...(await bars()))
  expect(seen.length > 8).toBe(true)
  expect(seen.filter(([, color]) => color === 'subtle')).toEqual([])
  // the line is gray, and what is used and the stroke are lit
  for (const [text, color, isDim] of seen) expect([text, /^─+$/.test(text) ? isDim : color === 'text']).toEqual([text, true])
})

test('the icon stands still for whoever asks for less motion, as a Mac can with nothing set here', { timeoutMs: SLOW_MS }, async ($, on) => {
  const { ui } = await open($, on, { context: ROOM })
  await say($)
  const seen = async () => {
    const signs = new Set<string>()
    for (let i = 0; i < 12; i += 1) {
      await ui.advance(120)
      signs.add((await iconOf(ui)).sign)
    }
    return signs
  }
  expect((await seen()).size > 2).toBe(true)
  await ui.setMotionReduced(true)
  expect([...(await seen())]).toEqual(['✶'])
})

test('an app, which has no such icon, gets one that stands still beside the terminal that moves', async ($, on) => {
  on('session.surfaces', () => ({ value: ['terminal', 'desktop'] }) as never)
  const { ui, complete } = await open($, on, { context: ROOM })
  const app = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await say($)
  expect([await breathing(ui), await breathing(app)]).toEqual([true, false])
  expect(await iconOf(app)).toMatchObject({ sign: '✶', color: 'suggestion' })
  await complete('answer')
  expect((await iconOf(app)).sign).toBe('✓')
  await app.unmount()
})

test('agents have the time of the first of them from a minute on, and a command beside them only its count', { timeoutMs: SLOW_MS }, async ($, on) => {
  const { ui, clock, start, end } = await working($, on, { context: ROOM })
  await shell($)
  await clock.advance(61_000)
  expect(await lineOf(ui)).toMatch(/Opus 5\.5 ▪1 1m ◕/)
  await start('a1')
  await clock.advance(70_000)
  await start('a2')
  expect(await lineOf(ui)).toMatch(/Opus 5\.5 ×2 1m ▪1 ◕/)
  await clock.advance(MIN)
  expect(await lineOf(ui)).toMatch(/Opus 5\.5 ×2 2m ▪1 ◕/)
  // lit, as all that is alive
  for (const text of [/^×2$/, /^ 2m$/, /^▪1$/]) expect((await ui.find({ type: 'Text', text }))?.props).toMatchObject({ color: 'text' })
  await end('a1')
  await end('a2')
  expect(await lineOf(ui)).toMatch(/Opus 5\.5 ▪1 3m ◕/)
})

test('the tool in use has its time from the fifth second, and is off the band as the model goes on', { timeoutMs: SLOW_MS }, async ($, on) => {
  let tools = ['Read']
  calling(on, () => tools)
  const { ui, clock, step } = await working($, on, { context: ROOM })
  await say($)
  await step(undefined, 'high')
  await clock.advance(3_000)
  expect(await lineOf(ui)).not.toMatch(/Read/)
  await clock.advance(9_100)
  expect(await lineOf(ui)).toMatch(/Opus 5\.5 Read 1[12]s ◕/)
  expect((await ui.find({ type: 'Text', text: /^Read/ }))?.props).toMatchObject({ color: 'text' })
  // no step of the clock in between
  tools = ['Bash']
  await step(undefined, 'high')
  expect(await lineOf(ui)).not.toMatch(/Read|Bash/)
  await clock.advance(3 * MIN)
  expect(await lineOf(ui)).toMatch(/Bash (2|3)m/)
})

// Two times side by side are one too many: the row of this session has the tool.
test('beside agents the band has their time alone, and the tool of the conversation is in the rows', { timeoutMs: SLOW_MS }, async ($, on) => {
  calling(on, () => ['Bash'])
  const { clock, step, start } = await working($, on, { context: ROOM })
  await reading($, [five(23, 2.5), week(40, 84)])
  await clock.advance(2 * MIN)
  const at = async (columns: number) => {
    const ui = await $.ui.mount(bandAt(columns))
    const line = await lineOf(ui)
    await ui.unmount()
    return line
  }
  await say($)
  await start('a1')
  await start('a2')
  await step(undefined, 'high')
  await clock.advance(40_000)
  expect(await at(100)).toMatch(/Opus 5\.5 ×2 ◕/)
  await clock.advance(3 * MIN)
  expect(await at(100)).toMatch(/Opus 5\.5 ×2 3m ◕.*100\.0k\/400k/)
  await shell($)
  await clock.advance(2 * MIN)
  expect(await at(100)).toMatch(/Opus 5\.5 ×2 5m ▪1 ◕.*100\.0k\/400k/)
  expect(await at(80)).toMatch(/Opus 5\.5 ×2 5m ▪1 ◕ .*23% .*40% .*25%/)
  const ui = await $.ui.mount(bandAt(120))
  await ui.press({ key: 'work' })
  await clock.advance(1)
  expect((await screenOf(ui)).join('\n')).toMatch(/This session .*Bash/)
  await ui.unmount()
})

test('the exact count stands on the band the moment a request is over, while the turn goes on', async ($, on) => {
  on('turn.step', async function* () {
    yield { kind: 'text', index: 0, text: 'x'.repeat(4_000) } as never
    yield { kind: 'stop', stopReason: 'tool_use', usage: usageOf(120_000, 1_000) } as never
    return { turnId: 't1', index: 0, answer: '', toolUses: [], stopReason: 'tool_use', usage: null } as never
  })
  const { text, step } = await open($, on, { context: ROOM })
  await say($)
  await step()
  expect(await text(/\/400k$/)).toBe('121.0k/400k')
})

test('agents at work with nothing new to say of them are drawn about once a minute, and a session at rest is not', { timeoutMs: SLOW_MS }, async ($, on) => {
  let drawings = 0
  on('state.set', { plugin: 'cockpit' }, (_: unknown, _e: unknown, next: any) => {
    drawings += 1
    return next(_e)
  })
  const { clock, start, end } = await working($, on, { context: ROOM })
  await start('a1')
  await clock.advance(2_000)
  drawings = 0
  await clock.advance(3 * MIN)
  // its minute goes by, and so does that of the clock
  expect(drawings <= 7).toBe(true)
  await end('a1')
  await clock.advance(2_000)
  drawings = 0
  await clock.advance(3 * MIN)
  expect(drawings).toBe(0)
})

for (const language of ['pt-BR', 'de'] as const) {
  test(`nothing leaves the band for what is alive, and all of it fits, in ${language}`, { options: { language }, timeoutMs: SLOW_MS }, async ($, on) => {
    calling(on, () => ['mcp__claude_ai_Gmail__search_threads'])
    const { clock, step, start, complete } = await working($, on, { context: { tokens: 160_000, window: 400_000, percent: 40 } })
    await reading($, [five(23, 2.5), week(40, 84)], { tokens: 160_000, window: 400_000, percent: 40 })
    await clock.advance(2 * MIN)
    const seen = async () =>
      Promise.all([60, 75, 80, 100, 160].map(async columns => {
        const ui = await $.ui.mount(bandAt(columns))
        const line = await lineOf(ui)
        await ui.unmount()
        return { columns, line, words: line.split(/\s+/).slice(1).filter(word => !/^(×|▪|[12]?\d[sm]$|search|Gmail|✓)/.test(word)) }
      }))
    const resting = await seen()
    await say($)
    await step(undefined, 'high')
    await clock.advance(12_000)
    const busy = await seen()
    await complete('answer')
    const done = await seen()
    await start('a1')
    await clock.advance(2 * MIN)
    const crew = await seen()
    for (const [i, { columns, words }] of resting.entries()) {
      for (const state of [busy, done, crew]) {
        expect(`${columns}: ${cellWidth(state[i]?.line ?? '') <= columns}`).toBe(`${columns}: true`)
        for (const word of words) expect(`${columns} ${state[i]?.words.includes(word) || state === crew ? word : `no ${word} in ${state[i]?.line}`}`).toBe(`${columns} ${word}`)
      }
      // over, it is as wide as at rest
      expect(cellWidth(done[i]?.line ?? '')).toBe(cellWidth(resting[i]?.line ?? ''))
    }
    expect(busy.filter(one => /search|Gmail/.test(one.line)).map(one => one.columns)).toEqual([100, 160])
  })
}

test('a screen reader hears that a response comes in, with what tool, and that it is over', { timeoutMs: SLOW_MS }, async ($, on) => {
  on('session.info', () => ({ value: { transcriptPath: '', isScreenReader: true } }) as never)
  calling(on, () => ['Read'])
  const { ui, clock, step, complete } = await working($, on, { context: ROOM })
  await say($)
  expect(await lineOf(ui)).toMatch(/responding/)
  await step()
  await clock.advance(5_100)
  expect(await lineOf(ui)).toMatch(/responding, Read/)
  await complete('answer')
  expect(await lineOf(ui)).toMatch(/finished/)
  expect(await lineOf(ui)).not.toMatch(/responding/)
  for (const locale of LOCALES) expect(MESSAGES[locale].spoken.responding.length > 0).toBe(true)
})

test('the light that crosses an item with its reset leaves the name of the model alone', { timeoutMs: SLOW_MS }, async ($, on) => {
  storing(on)
  const { ui, clock } = await open($, on, { context: ROOM, rateLimits: [{ kind: 'five_hour', percentUsed: 80, resetsAt: at(MIN) }, week(40, 84)] })
  await clock.advance(61_300)
  const names: unknown[] = []
  for (let i = 0; i < 10; i++) {
    names.push((await ui.find({ type: 'Text', text: /^Opus 5\.5$/ }))?.props.color)
    await clock.advance(120)
  }
  expect(new Set(names)).toEqual(new Set(['text']))
})
