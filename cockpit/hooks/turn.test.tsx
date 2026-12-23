import { expect, test } from 'claude-code/testing'

import { bar, contextCount, plain } from './band'
import { LOCALES, MESSAGES } from './i18n'
import { grownSince, lensRows } from './lens'
import { neighborsOf, placeOf } from './peers'
import { at, BAND, bandAt, FULL, HOUR, limits, linesOf, MIN, NOW, open, peer, reading, ROOM, screenOf, SLOW_MS, storing, working } from './testing'
import { turnSign } from './work'

const line = (...all: Parameters<typeof bar>) => bar(...all).map(one => one.text).join('')
const TURN = { isOpen: true, doing: null, startedAt: NOW, heardAt: NOW, isStreaming: true, toolAt: null }

test('the line of the context ends where it is compacted', () => {
  expect([line(60, { stop: 85 }), line(97, { stop: 85 }), line(60)]).toEqual(['━━━╾─┤', '━━━━━┥', '━━━╾──'])
  expect(plain('┤┥⇄→')).toBe('||=>')
})

test('a turn says that it has gone quiet, then the tool it waits for, then how long it takes', () => {
  const sign = (more: object, after: number) => turnSign({ ...TURN, ...more }, NOW + after)?.text
  expect(sign({}, 20_000)).toBe(undefined)
  expect(sign({}, 45_000)).toBe('… 45s')
  expect(turnSign(TURN, NOW + 45_000)?.isLong).toBe(false)
  expect(turnSign(TURN, NOW + 70_000)?.isLong).toBe(false)
  expect(turnSign(TURN, NOW + 3 * MIN)?.isLong).toBe(true)
  expect(sign({ heardAt: NOW + 2 * MIN }, 2 * MIN)).toBe('2m')
  const bash = { isStreaming: false, doing: { tool: 'Bash', target: '' }, toolAt: NOW + MIN }
  expect(sign(bash, 1.5 * MIN)).toBe('1m')
  expect(sign(bash, 4 * MIN)).toBe('Bash 3m')
  // agents are counted, and a question waits for the person
  for (const tool of ['Agent', 'AskUserQuestion']) expect(sign({ ...bash, doing: { tool, target: '' } }, 9 * MIN)).toBe(undefined)
  expect(sign({ isOpen: false }, 9 * MIN)).toBe(undefined)
})

test('the room left says how many more turns fit, once three of them have told', () => {
  const said = (growths: number[], tokens = 320_000) => contextCount({ tokens, window: 400_000, percent: 80 }, { context: { tokens, window: 400_000, percent: 80 }, compactAt: 340_000, growths }, MESSAGES.en).text
  expect(said([8_000, 8_000, 8_000])).toBe('↓20k · ~2 turns')
  expect(said([15_000, 15_000, 15_000])).toBe('↓20k · ~1 turn')
  expect(said([8_000, 8_000])).toBe('↓20k')
  expect(said([0, 0, 0])).toBe('↓20k')
  for (const locale of LOCALES) expect(MESSAGES[locale].turns[1].includes('{n}')).toBe(true)
})

test('the rows of the context tell what each part gained since they were last looked at', () => {
  const lens = (tools: number, messages: number) => ({ parts: { fixed: 30_000, attachments: 0, messages, tools }, tops: { tools: [], fixed: [] }, window: 400_000, compactAt: 340_000 })
  const now = lens(50_000, 20_400)
  const rows = linesOf(lensRows({ ...now, grew: grownSince(now, lens(38_000, 20_000)) }, MESSAGES.en, 100, 7))
  expect(rows.filter(one => one.includes('↑'))).toEqual(['  █ tools     ~50k  ↑12k'])
  expect(linesOf(lensRows(now, MESSAGES.en, 100, 7)).some(one => one.includes('↑'))).toBe(false)
})

test('two sessions in one folder are told by a number that says nothing else of it', () => {
  const here = placeOf('/home/me/cockpit')
  expect(placeOf('/home/me/cockpit/')).toBe(here)
  expect(placeOf('/home/you/cockpit')).not.toBe(here)
  expect(/^[0-9a-z]{1,7}$/.test(here)).toBe(true)
  const others = [peer('cockpit', { place: here }), peer('cockpit', { place: placeOf('/tmp/cockpit') }), peer('cockpit', { place: here, status: 'waiting' }), peer('cockpit')]
  expect(neighborsOf(others, here)).toBe(1)
  expect(neighborsOf(others, null)).toBe(0)
})

test('another session at work in this very folder shows, and leaves with it', async ($, on) => {
  const held = storing(on, { 'live:a': peer('cockpit', { place: placeOf('/home/me/cockpit') }) })
  on('session.id', () => ({ value: 'mine' }))
  on('session.root', () => ({ value: '/home/me/cockpit' }))
  on('session.info', () => ({ value: { transcriptPath: '', state: { status: 'idle' } } }) as never)
  const { text, clock } = await working($, on, { context: ROOM })
  await clock.advance(5_100)
  expect(await text(/⇄/)).toBe('⇄')
  delete held['live:a']
  await clock.advance(5_100)
  expect(await text(/⇄/)).toBe(undefined)
})

test('a window of another size is told for a minute', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const { text, clock } = await open($, on, { context: { tokens: 100_000, window: 1_000_000, percent: 10 }, rateLimits: [{ kind: 'five_hour', percentUsed: 10, resetsAt: at(4 * HOUR) }] })
  await reading($, [{ kind: 'five_hour', percentUsed: 10, resetsAt: at(4 * HOUR) }], { tokens: 100_000, window: 200_000, percent: 50 })
  expect(await text(/→/)).toBe('1M → 200k')
  await clock.advance(62_000)
  expect(await text(/→/)).toBe(undefined)
  expect(await text(/200k$/)).toBe('100.0k/200k')
})

test('a compaction says how long it has been at it', { timeoutMs: SLOW_MS }, async ($, on) => {
  let finish: () => void = () => {}
  const gate = new Promise<void>(resolve => {
    finish = resolve
  })
  on('session.compact', async () => {
    await gate
    return { skip: 'blocked' } as never
  })
  const { text, clock } = await open($, on, { context: { tokens: 320_000, window: 400_000, percent: 80, breakdown: limits(400_000, 340_000) } } as never)
  const compaction = $.session.compact({ trigger: 'manual', messages: [{ role: 'user', text: 'summary', toolUses: [], toolResults: [] }] } as never).catch(() => null)
  await clock.advance(1_000)
  expect(await text(/^compacting/)).toBe('compacting')
  await clock.advance(24_000)
  expect(await text(/^compacting/)).toMatch(/^compacting [12]\ds$/)
  finish()
  await compaction
})

test('a long turn says so with the animations off as well, and is still at rest', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const { clock, complete } = await working($, on, { context: ROOM })
  const ui = await $.ui.mount(bandAt(140))
  const band = async () => (await screenOf(ui)).at(-1) ?? ''
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await clock.advance(2 * MIN + 1_000)
  expect(await band()).toMatch(/Opus 5\.5 2m/)
  await complete('answer')
  await clock.advance(1_000)
  expect(await band()).not.toMatch(/Opus 5\.5 2m/)
  await ui.unmount()
})

test('what is not in the prompt cache is lit on the bar of the context', { options: { animations: false } }, async ($, on) => {
  on('turn.step', async function* () {
    yield { kind: 'stop', stopReason: 'end_turn', usage: { input_tokens: 100_000, output_tokens: 0, cache_read_input_tokens: 100_000, cache_creation_input_tokens: 0 } } as never
    return { turnId: 't1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as never
  })
  const { step } = await open($, on, { context: { tokens: 100_000, window: 400_000, percent: 25 } })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await step()
  const parts = (await ui.findAll({ type: 'Text', text: /^[━╾]+$/ })).map(one => [one.text, one.props.color === 'text'])
  expect(parts).toEqual([['━', false], ['━━', true]])
  await ui.unmount()
})

for (const [setting, tokens, says] of [['opusplan', 210_000, '>200k'], ['opusplan', 190_000, undefined], ['haiku', 210_000, undefined]] as const) {
  test(`plan mode under ${setting} with ${tokens / 1000}k tokens ${says ? 'says that it goes to Sonnet' : 'says nothing of it'}, until it is off`, { options: { animations: false } }, async ($, on) => {
    on('classic.PostModelSwitch', () => ({}) as never)
    const resting = setting === 'haiku' ? 'claude-haiku-5-5' : 'claude-sonnet-5-5'
    const planning = setting === 'haiku' ? 'claude-sonnet-5-5' : 'claude-opus-5-5'
    const { text, session } = await open($, on, { context: { tokens, window: 400_000, percent: 50 } })
    session.rows = [{ key: 'model', label: 'Model', kind: 'choice', value: setting }]
    const toggled = (from: string, to: string) => $.classic.PostModelSwitch({ source: 'auto', from_model: from, to_model: to, requested_model: null, context_tokens: tokens } as never)
    expect(await text(/^>200k$/)).toBe(undefined)
    await toggled(resting, planning)
    expect(await text(/^>200k$/)).toBe(says)
    await toggled(planning, resting)
    expect(await text(/^>200k$/)).toBe(undefined)
  })
}

test('of several tools at once none is named, and with an agent among them nothing is said', () => {
  const both = (tools: string[]) => turnSign({ ...TURN, isStreaming: false, doing: { tool: tools[0] ?? '', target: '' }, toolAt: NOW + MIN, tools }, NOW + 4 * MIN)?.text
  expect([both(['Bash']), both(['Read', 'Bash']), both(['Grep', 'Agent'])]).toEqual(['Bash 3m', '4m', undefined])
})

test('the time a permission took is no time of the tool', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  on('turn.step', async function* () {
    return { turnId: 't1', index: 0, answer: '', toolUses: [{ name: 'Bash', input: {} }], stopReason: 'tool_use', usage: null } as never
  })
  const { clock, step } = await working($, on, { context: ROOM })
  const ui = await $.ui.mount(bandAt(140))
  const band = async () => (await screenOf(ui)).at(-1) ?? ''
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await step()
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' } as never)
  await clock.advance(12 * MIN)
  await $.session.state({ status: 'busy' } as never)
  await clock.advance(MIN / 2)
  expect(await band()).not.toMatch(/Bash/)
  await clock.advance(1.6 * MIN)
  expect(await band()).toMatch(/Bash [12]m/)
  await ui.unmount()
})

test('a window that shrinks onto its limit tells the room left at once', { options: { animations: false } }, async ($, on) => {
  const { text, session } = await open($, on, { context: { tokens: 165_000, window: 1_000_000, percent: 17 } })
  const context = { tokens: 165_000, window: 200_000, percent: 83, breakdown: limits(200_000, 167_000) }
  session.context = context
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await $.turn.complete({ turnId: 't1', reason: 'answer', answer: '', durationMs: 1 } as never)
  await reading($, [{ kind: 'five_hour', percentUsed: 10, resetsAt: at(4 * HOUR) }], context)
  expect(await text(/↓/)).toMatch(/↓2/)
  expect(await text(/→/)).toBe(undefined)
})

test('what the context gained is told after other rows took its place', { options: { animations: false } }, async ($, on) => {
  storing(on)
  const { clock, session } = await working($, on, { context: { ...ROOM, breakdown: FULL } })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const press = async (key: string) => {
    await ui.press({ key })
    await clock.advance(1)
  }
  await press('context')
  await press('work')
  const full = FULL as unknown as { totalTokens: number; messageBreakdown: { toolResultTokens: number } }
  const inside = full.messageBreakdown
  session.context = { ...ROOM, breakdown: { ...full, totalTokens: full.totalTokens + 40_000, messageBreakdown: { ...inside, toolResultTokens: inside.toolResultTokens + 40_000 } } }
  await press('context')
  expect((await screenOf(ui)).some(line => /↑\d/.test(line))).toBe(true)
  await ui.unmount()
})
