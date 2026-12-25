import { expect, test } from 'claude-code/testing'

import { five, limits, MIN, NOW, open, reading, ROOM, screenOf, SLOW_MS, storing, usageOf, week, working } from './testing'

// What the band says of itself through a screen reader.

const lineOf = async (ui: any): Promise<string> => ((await screenOf(ui)).at(-1) ?? '').replace(/\u00a0/g, ' ')
const say = ($: any, turnId = 't1') => $.turn.start({ turnId, text: 'hi' })

// Read aloud there is no light, no sign and no arrow: each of them has its words, and what is over leaves.
test('a screen reader hears that a window has reset, what one rose by, and that the quota is still to come', { timeoutMs: SLOW_MS }, async ($, on) => {
  storing(on)
  on('session.info', () => ({ value: { transcriptPath: '', isScreenReader: true } }) as never)
  const { ui, clock } = await working($, on, { context: ROOM })
  expect(await lineOf(ui)).toMatch(/high\. Quota: shows up after the first response\. Ctx/)
  await reading($, [five(75, 0.5), week(61)])
  expect(await lineOf(ui)).not.toMatch(/shows up|reset,|has just reset/)
  await clock.advance(2 * MIN)
  await reading($, [five(82, 0.5), week(61)])
  expect(await lineOf(ui)).toMatch(/5h 82%, up by 7,/)
  await clock.advance(MIN + 1_000)
  expect(await lineOf(ui)).not.toMatch(/up by/)
  await clock.advance(27 * MIN)
  expect(await lineOf(ui)).toMatch(/5h ~?0%, has just reset/)
  expect(await lineOf(ui)).not.toMatch(/7d 61%, has just reset/)
  await clock.advance(MIN + 1_000)
  expect(await lineOf(ui)).not.toMatch(/has just reset/)
})

test('a screen reader hears that the room left is less than the last response took', { timeoutMs: SLOW_MS }, async ($, on) => {
  on('session.info', () => ({ value: { transcriptPath: '', isScreenReader: true } }) as never)
  const full = { window: 400_000, breakdown: limits(400_000, 340_000) }
  let total = 280_000
  on('turn.step', async function* () {
    yield { kind: 'stop', stopReason: 'end_turn', usage: usageOf(total, 0) } as never
    return { turnId: 't1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as never
  })
  const { ui, step, complete } = await open($, on, { context: { ...full, tokens: 280_000, percent: 70 } })
  for (const next of [280_000, 325_000]) {
    total = next
    await say($)
    await step()
    await complete('answer')
  }
  expect(await lineOf(ui)).toMatch(/15k left before compaction, less than the last response took/)
})

test('a screen reader hears by how much a wake-up is late', { timeoutMs: SLOW_MS }, async ($, on) => {
  on('session.info', () => ({ value: { transcriptPath: '', isScreenReader: true } }) as never)
  const { ui, clock } = await working($, on, { context: ROOM })
  const when = new Date(NOW + 5 * MIN)
  await $.classic.Stop({ background_tasks: [], session_crons: [{ id: 'c', schedule: `${when.getMinutes()} ${when.getHours()} * * *`, recurring: true, prompt: '' }] } as never)
  expect(await lineOf(ui)).toMatch(/wakes by itself: \d\d:10\./)
  expect(await lineOf(ui)).not.toMatch(/late by/)
  await clock.advance(8 * MIN + 1_000)
  expect(await lineOf(ui)).toMatch(/:10, late by 3m/)
})

test('a screen reader hears that nothing has come for a while, and that a wake-up will find the cache expired', { timeoutMs: SLOW_MS }, async ($, on) => {
  on('session.info', () => ({ value: { transcriptPath: '', isScreenReader: true } }) as never)
  let release = () => {}
  let speak = () => {}
  const [first, last] = [new Promise<void>(resolve => (speak = resolve)), new Promise<void>(resolve => (release = resolve))]
  on('turn.step', async function* () {
    yield { kind: 'text', index: 0, text: 'made up ' } as never
    await first
    yield { kind: 'text', index: 0, text: 'made up ' } as never
    await last
    return { turnId: 't1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as never
  })
  const { ui, clock, step, complete } = await working($, on, { context: ROOM, promptCache: { isWarm: true, expiresAt: NOW + 10 * MIN, ttl: '1h', recacheTokens: 100_000 } } as never)
  await say($)
  const done = step()
  await clock.advance(MIN + 1_000)
  speak()
  await clock.advance(MIN)
  expect(await lineOf(ui)).toMatch(/responding\./)
  await clock.advance(2 * MIN)
  // counted from the look at which it was last heard: less than it was, and never more
  expect(await lineOf(ui)).toMatch(/responding, nothing for 2m\./)
  expect(await lineOf(ui)).not.toMatch(/…/)
  release()
  await done
  await complete('answer')
  const when = new Date(NOW + 40 * MIN)
  await $.classic.Stop({ background_tasks: [], session_crons: [{ id: 'c', schedule: `${when.getMinutes()} ${when.getHours()} * * *`, recurring: false, prompt: '' }] } as never)
  expect(await lineOf(ui)).toMatch(/wakes by itself: \d\d:\d\d, the cache will have expired/)
})
