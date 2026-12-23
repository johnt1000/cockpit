import { expect, test } from 'claude-code/testing'

import { five, reading, ROOM, SLOW_MS, storing, usageOf, week, working, breathing } from './testing'

// What moves on the band, how often, and when nothing does.

// How many times the mod writes each value it draws from, since the last look.
const writing = (on: any) => {
  const seen: Record<string, number> = {}
  on('state.set', (_: unknown, e: { key: string }, next: any) => {
    seen[e.key] = (seen[e.key] ?? 0) + 1
    return next(e)
  })
  return () => {
    const { live = 0, tick = 0 } = seen
    for (const name of Object.keys(seen)) delete seen[name]
    return { live, tick }
  }
}

test('a minute of a response is drawn at most once a second, and the count goes up with it', { timeoutMs: SLOW_MS }, async ($, on) => {
  const writes = writing(on)
  const held: { clock?: { sleep: (ms: number) => Promise<void> } } = {}
  on('turn.step', async function* (_: unknown, e: { turnId: string; index: number }) {
    // some sixty tokens a second
    for (let i = 0; i < 280; i++) {
      yield { kind: 'text', text: 'some fifteen tokens come in with each one of these small pieces', index: 0 } as never
      await held.clock?.sleep(250)
    }
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as never
  } as never)
  const { ui, clock, text } = await working($, on, { context: ROOM })
  held.clock = clock as never
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  const over = (async () => {
    for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-opus-5-5', effort: 'high', messageCount: 1 } as never)) {
      // just drain the stream
    }
  })()
  await clock.advance(1_200)
  const before = await text(/\/400k$/)
  writes()
  await clock.advance(60_000)
  const { live, tick } = writes()
  // once a second, and once more for either edge of the minute
  expect(live + tick <= 62).toBe(true)
  // a tenth of a thousand comes in every couple of seconds
  expect(live > 25).toBe(true)
  // the icon asks nothing of the mod
  expect(await breathing(ui)).toBe(true)
  expect((await text(/\/400k$/)) !== before).toBe(true)
  await clock.advance(15_000)
  await over
})

test('a count that has less to climb than it writes gets there, and the clock stops with it', { timeoutMs: SLOW_MS }, async ($, on) => {
  const writes = writing(on)
  on('turn.step', async function* (_: unknown, e: { turnId: string; index: number }) {
    yield { kind: 'stop', stopReason: 'end_turn', usage: usageOf(170_000, 0) } as never
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as never
  } as never)
  const { clock, text, step, complete } = await working($, on, { context: ROOM })
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await step()
  await clock.advance(240)
  await complete('answer')
  await clock.advance(6_000)
  expect(await text(/\/400k$/)).toBe('170.0k/400k')
  // but for the cell the bar has just gained
  await clock.advance(1_080)
  writes()
  await clock.advance(5_000)
  expect(writes()).toEqual({ live: 0, tick: 0 })
})

test('a count that is taken back in the middle of a step, as by a /clear, is not written again', { timeoutMs: SLOW_MS }, async ($, on) => {
  let isClearing = false
  let more = () => {}
  const gate = new Promise<void>(resolve => {
    more = resolve
  })
  on('state.get', async (_: unknown, e: { key: string }, next: any) => {
    // what a step reads last, before it writes
    const held = await next(e)
    if (isClearing && e.key === 'live') {
      isClearing = false
      await $.session.end({ reason: 'clear' } as never)
    }
    return held
  })
  on('turn.step', async function* (_: unknown, e: { turnId: string; index: number }) {
    // too little for the percentage to move
    yield { kind: 'text', text: 'x'.repeat(1_200), index: 0 } as never
    await gate
    yield { kind: 'text', text: 'x'.repeat(1_200), index: 0 } as never
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as never
  } as never)
  const { clock, text, step } = await working($, on, { context: ROOM })
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  const over = step()
  await clock.advance(1_100)
  expect(await text(/\/400k$/)).toBe('~100.3k/400k')
  more()
  await over
  isClearing = true
  await clock.advance(6_000)
  expect(isClearing).toBe(false)
  const small = { tokens: 20_000, window: 400_000, percent: 5 }
  await $.session.measure({ changed: ['context'], context: small, rateLimits: [] } as never)
  expect(await text(/\/400k$/)).toBe('20.0k/400k')
})

test('with the band off the clock stops, whatever goes on', async ($, on) => {
  const writes = writing(on)
  storing(on)
  const { clock, start } = await working($, on, { context: ROOM })
  await start('a1')
  await clock.advance(1_200)
  await $.command.run({ command: 'cockpit', args: 'off' } as never)
  await clock.advance(1_200)
  writes()
  await clock.advance(5_000)
  expect(writes()).toEqual({ live: 0, tick: 0 })
})

test('less motion asked of Claude Code in the middle of a response stills the band there and then, and is asked for again at the next turn', { timeoutMs: SLOW_MS }, async ($, on) => {
  on('config.set', (_: unknown, e: { value: unknown }) => ({ value: e.value }) as never)
  const { ui, clock, text, session, start, complete } = await working($, on, { context: ROOM })
  // as Claude Code does: the list of settings has the new answer only once the change is over
  const ask = async (value: boolean) => {
    await $.config.set({ key: 'reduceMotion', value } as never)
    session.rows = [{ key: 'reduceMotion', label: 'Reduce motion', kind: 'boolean', value }]
  }
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await start('a1')
  expect(await breathing(ui)).toBe(true)
  await ask(true)
  await clock.advance(1_200)
  expect(await breathing(ui)).toBe(false)
  expect(await text(/^[·✢✶✻✽]$/)).toBe('✶')
  await complete('answer')
  await ask(false)
  await $.turn.start({ turnId: 't2', text: 'hi' } as never)
  expect(await breathing(ui)).toBe(true)
})

for (const { whom, surfaces, rows } of [
  { whom: 'whoever asked Claude Code for less motion', surfaces: ['terminal'], rows: [{ key: 'reduceMotion', label: 'Reduce motion', kind: 'boolean', value: true }] },
  { whom: 'an app, where each frame would be a message', surfaces: ['desktop'], rows: [] },
  { whom: 'no one, as in a run of `claude -p`', surfaces: [], rows: [] },
]) {
  test(`nothing moves for ${whom}, and the figures still come`, { timeoutMs: SLOW_MS }, async ($, on) => {
    const writes = writing(on)
    storing(on)
    on('session.surfaces', () => ({ value: surfaces }) as never)
    const { clock, text, session, complete } = await working($, on, { context: ROOM })
    // as with the session open: it is asked for again as each turn starts
    session.rows = rows
    await reading($, [five(10, 4), week(35)])
    await $.turn.start({ turnId: 't1', text: 'hi' } as never)
    writes()
    await clock.advance(5_000)
    expect(writes()).toEqual({ live: 0, tick: 0 })
    expect(await text(/^[·✢✶✻✽]$/)).toBe('✶')
    await reading($, [five(12, 4), week(35)])
    expect(await text(/^12%$/)).toBe('12%')
    await complete('answer')
  })
}
