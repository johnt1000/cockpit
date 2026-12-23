import { expect, test } from 'claude-code/testing'

import type { Reading } from '../types'
import { bar, cellWidth, contextCount, plain } from './band'
import { LOCALES, MESSAGES } from './i18n'
import { grownSince, lensNotes, lensOf, lensRows } from './lens'
import { neighborsOf, placeOf } from './peers'
import { at, BAND, bandAt, FULL, HOUR, limits, linesOf, MIN, NOW, open, peer, reading, ROOM, screenOf, SLOW_MS, storing, working } from './testing'
import { isPlanLong } from './session/waits'
import { turnSign } from './work'

const line = (...all: Parameters<typeof bar>) => bar(...all).map(one => one.text).join('')
const TURN = { isOpen: true, doing: null, startedAt: NOW, heardAt: NOW, isStreaming: true, toolAt: null }

test('the line of the context ends where it is compacted', () => {
  expect([line(60, { stop: 85 }), line(97, { stop: 85 }), line(60)]).toEqual(['━━━╾─┤', '━━━━━┥', '━━━╾──'])
  expect(plain('┤┥⇄→')).toBe('||=>')
})

test('a turn says that it has gone quiet, and the tool it waits for from its first seconds', () => {
  const sign = (more: object, after: number, isStill = false) => turnSign({ ...TURN, ...more }, NOW + after, MESSAGES.en, isStill)?.text
  expect(sign({}, 20_000)).toBe(undefined)
  expect(sign({}, 45_000)).toBe('… 45s')
  expect(turnSign(TURN, NOW + 45_000, MESSAGES.en)?.isLong).toBe(false)
  expect(turnSign(TURN, NOW + 70_000, MESSAGES.en)?.isLong).toBe(false)
  expect(turnSign(TURN, NOW + 3 * MIN, MESSAGES.en)?.isLong).toBe(true)
  // how long the response takes Claude Code says by itself
  expect(sign({ heardAt: NOW + 2 * MIN }, 2 * MIN)).toBe(undefined)
  const bash = { isStreaming: false, doing: { tool: 'Bash', target: '' }, toolAt: NOW + MIN }
  expect(sign(bash, MIN + 4_000)).toBe(undefined)
  expect(sign(bash, MIN + 12_000)).toBe('Bash 12s')
  // seconds that nothing moves would be wrong a moment later
  expect([sign(bash, MIN + 12_000, true), sign(bash, 4 * MIN, true), sign({}, 45_000, true)]).toEqual(['Bash', 'Bash 3m', undefined])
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

test('the rows of the context tell what each part gained since the response began', () => {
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

test('a window of another size is the one the count goes by, at once', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const { text } = await open($, on, { context: { tokens: 100_000, window: 1_000_000, percent: 10 }, rateLimits: [{ kind: 'five_hour', percentUsed: 10, resetsAt: at(4 * HOUR) }] })
  await reading($, [{ kind: 'five_hour', percentUsed: 10, resetsAt: at(4 * HOUR) }], { tokens: 100_000, window: 200_000, percent: 50 })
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

test('with the animations off a response is told from rest as well, from its first second, and so is its end', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const { clock, complete } = await working($, on, { context: ROOM })
  const ui = await $.ui.mount(bandAt(140))
  const band = async () => (await screenOf(ui)).at(-1) ?? ''
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  expect(await band()).toMatch(/^✶ Opus 5\.5 ◕/)
  await clock.advance(2 * MIN + 1_000)
  expect(await band()).toMatch(/^✶ Opus 5\.5 ◕/)
  await complete('answer')
  expect(await band()).toMatch(/^✓ Opus 5\.5 ◕/)
  await clock.advance(10 * MIN + 1_000)
  expect(await band()).toMatch(/^✻ Opus 5\.5 ◕/)
  await ui.unmount()
})

test('the bar of the context is of one tone, whatever the prompt cache holds', { options: { animations: false } }, async ($, on) => {
  on('turn.step', async function* () {
    yield { kind: 'stop', stopReason: 'end_turn', usage: { input_tokens: 100_000, output_tokens: 0, cache_read_input_tokens: 100_000, cache_creation_input_tokens: 0 } } as never
    return { turnId: 't1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as never
  })
  const { step } = await open($, on, { context: { tokens: 100_000, window: 400_000, percent: 25 } })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await step()
  const parts = (await ui.findAll({ type: 'Text', text: /^[━╾]+$/ })).map(one => [one.text, one.props.color === 'text'])
  expect(parts).toEqual([['━━━', true]])
  await ui.unmount()
})

for (const [setting, tokens, isLong] of [['opusplan', 210_000, true], ['opusplan', 190_000, false], ['haiku', 210_000, false]] as const) {
  test(`plan mode under ${setting} with ${tokens / 1000}k tokens ${isLong ? 'is known to go to Sonnet' : 'is not taken to go to another model'}, until it is off, and the band leaves it to the rows`, { options: { animations: false } }, async ($, on) => {
    let held: Reading | null = null as Reading | null
    on('state.set', { plugin: 'cockpit', key: 'reading' }, (_: unknown, e: { value: unknown }, next: any) => {
      held = e.value as Reading
      return next(e)
    })
    on('classic.PostModelSwitch', () => ({}) as never)
    const resting = setting === 'haiku' ? 'claude-haiku-5-5' : 'claude-sonnet-5-5'
    const planning = setting === 'haiku' ? 'claude-sonnet-5-5' : 'claude-opus-5-5'
    const { text, session } = await open($, on, { context: { tokens, window: 400_000, percent: 50 } })
    session.rows = [{ key: 'model', label: 'Model', kind: 'choice', value: setting }]
    const toggled = (from: string, to: string) => $.classic.PostModelSwitch({ source: 'auto', from_model: from, to_model: to, requested_model: null, context_tokens: tokens } as never)
    await toggled(resting, planning)
    expect([held && isPlanLong(held), await text(/>200k/)]).toEqual([isLong, undefined])
    await toggled(planning, resting)
    expect(held && isPlanLong(held)).toBe(false)
  })
}

test('of several tools at once none is named but one asked for many times over, and with an agent among them nothing is said', () => {
  const both = (tools: string[]) => turnSign({ ...TURN, isStreaming: false, doing: { tool: tools[0] ?? '', target: '' }, toolAt: NOW + MIN, tools }, NOW + 4 * MIN, MESSAGES.en)?.text
  expect([both(['Bash']), both(['Read', 'Read']), both(['Read', 'Bash']), both(['Grep', 'Agent'])]).toEqual(['Bash 3m', 'Read 3m', 'tools 3m', undefined])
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
  expect(await band()).toMatch(/Opus 5\.5 Bash {2,}/)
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

test('what the context gained is counted from the start of the response, whenever its rows are opened, with the tool that brought most of it first', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  storing(on)
  const { clock, session, complete } = await working($, on, { context: { ...ROOM, breakdown: FULL } })
  const ui = await $.ui.mount(bandAt(120))
  const press = async (key: string) => {
    await ui.press({ key })
    await clock.advance(1)
  }
  const grown = async () => (await screenOf(ui)).filter(line => line.includes('↑')).map(line => line.replace(/ +/g, ' ').trim())
  type Inside = { toolResultTokens: number; toolCallsByType: { name: string; resultTokens: number }[] }
  const full = FULL as unknown as { totalTokens: number; categories: { id: string; tokens: number }[]; messageBreakdown: Inside }
  // that much more read by each of the two tools
  const after = (mail: number, bash: number) => {
    const inside = full.messageBreakdown
    const more = [mail, bash]
    session.context = {
      ...ROOM,
      breakdown: { ...full, totalTokens: full.totalTokens + mail + bash, categories: full.categories.map(one => (one.id === 'messages' ? { ...one, tokens: one.tokens + mail + bash } : one)), messageBreakdown: { ...inside, toolResultTokens: inside.toolResultTokens + mail + bash, toolCallsByType: inside.toolCallsByType.map((one, k) => ({ ...one, resultTokens: one.resultTokens + (more[k] ?? 0) })) } },
    }
  }
  // looked at before the response, and between it and the next: neither moves the start
  await press('context')
  expect(await grown()).toEqual([])
  await press('context')
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await clock.settle()
  after(4_000, 36_000)
  await press('context')
  expect(await grown()).toEqual(['█ tools ~190k ↑40k Bash ~96k ↑36k · search_threads ~94k'])
  await press('work')
  after(24_000, 40_000)
  await press('context')
  expect(await grown()).toEqual(['█ tools ~214k ↑64k Bash ~100k ↑40k · search_threads ~114k'])
  await complete('answer')
  await press('context')
  await press('context')
  expect((await grown()).length).toBe(1)
  // the next response starts from there
  await $.turn.start({ turnId: 't2', text: 'hi' } as never)
  await clock.settle()
  await press('context')
  await press('context')
  expect(await grown()).toEqual([])
  after(34_000, 50_000)
  await press('context')
  await press('context')
  expect(await grown()).toEqual([expect.stringMatching(/↑20k search_threads ~\d+k ↑10k · Bash/)])
  await ui.unmount()
})

test('the cache of the conversation written again is told with what brought it, until the next message', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  let read = 0
  on('turn.step', async function* () {
    const usage = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: read, cache_creation_input_tokens: 130_000 - read }
    yield { kind: 'stop', stopReason: 'end_turn', usage } as never
    return { turnId: 't1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage } as never
  })
  const promptCache = { isWarm: true, expiresAt: NOW + HOUR, ttl: '1h', recacheTokens: 130_000, lastMissCauses: ['effort_changed', 'betas_changed'] }
  const { clock, step } = await working($, on, { context: { tokens: 130_000, window: 400_000, percent: 33, breakdown: FULL }, promptCache } as never)
  const ui = await $.ui.mount(bandAt(120))
  const note = async () => (await screenOf(ui)).find(line => line.includes('written again'))
  await $.prompt.submit({ text: 'hi', wait: false, origin: { kind: 'composer' } } as never)
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await step()
  await ui.press({ key: 'context' })
  await clock.advance(2 * MIN)
  expect(await note()).toBe('  ❄ cache written again 2m ago: 130k · effort changed')
  // a minute later the time has moved, with nothing but the clock to draw it
  await clock.advance(MIN)
  expect((await ui.find({ type: 'Text', text: /written again/ }))?.text).toMatch(/3m ago/)
  // found the next time, which takes nothing back; the next message does
  read = 130_000
  await step()
  await clock.advance(1)
  expect(await note()).toMatch(/3m ago: 130k/)
  await $.prompt.submit({ text: 'hi', wait: false, origin: { kind: 'composer' } } as never)
  await $.turn.start({ turnId: 't2', text: 'hi' } as never)
  await step()
  await clock.advance(1)
  expect(await note()).toBe(undefined)
  await ui.unmount()
})

test('what the rows of the context say of the cache and of plan mode takes at most the seven rows, and is never cut in a reason', { timeoutMs: SLOW_MS }, () => {
  const lens = lensOf(FULL)
  if (!lens) throw new Error('no lens')
  const miss = { at: NOW, tokens: 238_000, causes: ['ttl_expired_1h', 'tools_changed', 'model_changed'] }
  const rows = (count: number) => linesOf(lensRows(lens, MESSAGES.en, 100, count, lensNotes(miss, '2m', true, MESSAGES.en, 100))).map(line => line.trim().split(' ')[0])
  expect(rows(7).slice(1)).toEqual(['█', '▓', '▒', '░', '❄', '>200k'])
  // the parts that do not grow go first, then the last note
  expect([rows(6).slice(1), rows(5).slice(1), rows(4).slice(1), rows(3).slice(1)]).toEqual([['█', '▓', '▒', '❄', '>200k'], ['█', '▓', '❄', '>200k'], ['█', '▓', '❄'], ['█', '▓']])
  expect(linesOf(lensNotes({ ...miss, causes: ['ttl_expired_1h'] }, '2m', false, MESSAGES.en, 100))).toEqual(['  ❄ cache written again 2m ago: 238k'])
  expect(lensNotes(null, '', false, MESSAGES.en, 100)).toEqual([])
  const wrong: string[] = []
  for (const locale of LOCALES)
    for (let columns = 0; columns <= 160; columns += 1)
      for (const line of linesOf(lensNotes(miss, '12m', true, MESSAGES[locale], columns))) if (cellWidth(line) > columns || (columns >= 60 && line.includes('…'))) wrong.push(`${locale} ${columns} ${line}`)
  expect(wrong).toEqual([])
})

test('a cache written again is news for an hour once the message is over, for as long as the message goes on, and from 50k tokens', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  let sent = 130_000
  on('turn.step', async function* () {
    const usage = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: sent }
    yield { kind: 'stop', stopReason: 'end_turn', usage } as never
    return { turnId: 't1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage } as never
  })
  // Claude Code gives no reason, or one the person has no part in
  const { clock, step, complete } = await working($, on, { context: { tokens: 130_000, window: 400_000, percent: 33, breakdown: FULL } } as never)
  const ui = await $.ui.mount(bandAt(120))
  const note = async () => (await screenOf(ui)).find(line => line.includes('written again'))
  const ask = async () => {
    await $.prompt.submit({ text: 'hi', wait: false, origin: { kind: 'composer' } } as never)
    await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  }
  await ask()
  await step()
  await ui.press({ key: 'context' })
  await clock.advance(70 * MIN)
  expect(await note()).toBe('  ❄ cache written again 1h10 ago: 130k')
  await complete('answer')
  expect(await note()).toBe(undefined)
  await ask()
  await step()
  await complete('answer')
  await clock.advance(59 * MIN)
  expect(await note()).toMatch(/59m ago/)
  await clock.advance(2 * MIN)
  expect(await note()).toBe(undefined)
  // a small one goes without a word: 49k of what was there is sent again
  sent = 49_000
  await ask()
  await step()
  await clock.advance(1)
  expect(await note()).toBe(undefined)
  await ui.unmount()
})

// The context with that much more brought by the second of the two tools, and a session whose requests the test tells.
const fuller = (more: number) => {
  type Inside = { toolResultTokens: number; toolCallsByType: { name: string; resultTokens: number }[] }
  const full = FULL as unknown as { totalTokens: number; categories: { id: string; tokens: number }[]; messageBreakdown: Inside }
  const inside = full.messageBreakdown
  return {
    ...full,
    totalTokens: full.totalTokens + more,
    categories: full.categories.map(one => (one.id === 'messages' ? { ...one, tokens: one.tokens + more } : one)),
    messageBreakdown: { ...inside, toolResultTokens: inside.toolResultTokens + more, toolCallsByType: inside.toolCallsByType.map((one, k) => (k === 1 ? { ...one, resultTokens: one.resultTokens + more } : one)) },
  }
}
const grownIn = async (ui: any) => (await screenOf(ui)).filter(line => line.includes('↑')).map(line => line.replace(/ +/g, ' ').trim().split(' ').slice(1, 4).join(' '))

test('what comes in with the rows open is told at once as grown, and a conversation that got shorter has grown by nothing', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  on('turn.step', async function* () {
    const usage = { input_tokens: 288_000, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
    yield { kind: 'stop', stopReason: 'end_turn', usage } as never
    return { turnId: 't1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage } as never
  })
  const { clock, session, step } = await working($, on, { context: { tokens: 248_000, window: 400_000, percent: 62, breakdown: FULL } } as never)
  const ui = await $.ui.mount(bandAt(120))
  const press = async () => {
    await ui.press({ key: 'context' })
    await clock.advance(1)
  }
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await clock.settle()
  await press()
  // the request says how much there is, and Claude Code has not taken it apart yet
  await step()
  await clock.advance(1)
  expect(await grownIn(ui)).toEqual(['messages ~86k ↑40k'])
  await press()
  session.context = { tokens: 100_000, window: 400_000, percent: 25, breakdown: { ...fuller(-148_000) } }
  await $.session.measure({ changed: ['context'], context: session.context, rateLimits: [] } as never)
  await press()
  // it is not told once it grows again either, short of a new response
  session.context = { tokens: 248_000, window: 400_000, percent: 62, breakdown: fuller(20_000) }
  await press()
  await press()
  expect(await grownIn(ui)).toEqual([])
  await ui.unmount()
})

test('the first response of a conversation is told by what it brought, without the part that is there from the start', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const { clock, session } = await working($, on, { context: { window: 400_000 } } as never)
  const ui = await $.ui.mount(bandAt(120))
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await clock.settle()
  session.context = { tokens: 248_000, window: 400_000, percent: 62, breakdown: FULL }
  await $.session.measure({ changed: ['context'], context: session.context, rateLimits: [] } as never)
  await ui.press({ key: 'context' })
  await clock.advance(1)
  expect(await grownIn(ui)).toEqual(['tools ~150k ↑150k', 'messages ~46k ↑46k', 'attachments ~20k ↑20k'])
  await ui.unmount()
})

for (const [who, isInteractive, isOff] of [['somebody at the keyboard', true, false], ['nobody at the keyboard', false, false], ['the band off', true, true]] as const) {
  test(`with ${who} the conversation is ${isInteractive && !isOff ? '' : 'not '}measured as a response begins`, { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
    storing(on, isOff ? { isOff: true } : {})
    let read = 0
    on('session.messages', () => {
      read += 1
      return { value: [] } as never
    })
    const { clock } = await open($, on, { context: { ...ROOM, breakdown: FULL } } as never, isInteractive)
    await $.turn.start({ turnId: 't1', text: 'hi' } as never)
    await clock.settle()
    expect(read).toBe(isInteractive && !isOff ? 1 : 0)
  })
}
