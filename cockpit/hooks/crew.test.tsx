import { expect, test } from 'claude-code/testing'

import { BAND, MIN, NOW, ROOM, screenOf, SLOW_MS, storing, working } from './testing'

// An agent as Claude Code lists it. One with a name goes on once the turn that started it is over.
const agent = (id: string, status: string, more: object = {}) => ({ id, status, type: 'general-purpose', kind: 'in_process_teammate', taskStatus: 'running', label: 'a summary', name: id, startTime: NOW, cwd: '/', tokenCount: 0, ...more })

test('an agent with a name stays on the band while it works, with the session at rest', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  storing(on)
  let list = [agent('a1', 'running')]
  on('agent.list', () => ({ value: list }) as never)
  const { text, start, complete, clock } = await working($, on, { context: ROOM })
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await start('a1')
  // the list drawn up as the turn ends has it under another id
  await $.classic.Stop({ background_tasks: [{ id: 'tother', type: 'teammate', description: 'work a1' }], session_crons: [] } as never)
  await complete('answer')
  await $.session.state({ status: 'idle' } as never)
  expect(await text(/×/)).toBe('×1')
  await clock.advance(3 * MIN)
  expect(await text(/×/)).toBe('×1')
  // between two messages it waits, and is at work no more
  list = [agent('a1', 'idle')]
  await clock.advance(31_000)
  expect(await text(/×/)).toBe(undefined)
})

test('an agent nobody here saw start is counted, as after a reload, and one that was stopped leaves', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  storing(on)
  let list = [agent('a1', 'running'), agent('b1', 'waiting'), agent('c1', 'completed')]
  on('agent.list', () => ({ value: list }) as never)
  const { text, clock, start } = await working($, on, { context: ROOM })
  await start('a1')
  await clock.advance(31_000)
  expect(await text(/×/)).toBe('×2')
  list = [agent('b1', 'running'), agent('a1', 'killed')]
  await clock.advance(31_000)
  expect(await text(/×/)).toBe('×1')
})

test('where Claude Code does not list them, a session at rest has no agents, as before', { options: { animations: false } }, async ($, on) => {
  const { text, start } = await working($, on, { context: ROOM })
  await start('a1')
  expect(await text(/×/)).toBe('×1')
  await $.session.state({ status: 'idle' } as never)
  expect(await text(/×/)).toBe(undefined)
})

test('whoever opens the rows finds every agent at work in them, by its name', { options: { animations: false } }, async ($, on) => {
  storing(on)
  let list: object[] = []
  on('agent.list', () => ({ value: list }) as never)
  const { text, clock } = await working($, on, { context: ROOM })
  expect(await text(/×/)).toBe(undefined)
  // it began with nothing here to tell of it
  list = [agent('review-code', 'running')]
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await ui.press({ key: 'work' })
  await clock.advance(1)
  expect((await screenOf(ui)).some(line => /Review-code/.test(line))).toBe(true)
  expect(await text(/×/)).toBe('×1')
  await ui.unmount()
})
