import { expect, test } from 'claude-code/testing'

import { MESSAGES } from './i18n'
import { BAND, linesOf, MIN, NOW, ROOM, screenOf, SLOW_MS, storing, working } from './testing'
import { rejoined, tasksOf, workRows } from './work'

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

// ---------- what the rows are opened for ----------

const task = (id: string, kind: string, label: string, ago: number | null) => ({ id, kind, label, startedAt: ago === null ? null : NOW - ago })
const LONG = 'Inject defects one at a time, stopping at the first test that catches each'
const workOf = (jobs: object[]) => ({ jobs, failed: [], done: [], from: null, since: NOW }) as never

test('a command in the background is named in full where there is room, with its time beside it', () => {
  const rows = (columns: number) => linesOf(workRows(workOf([task('s', 'shell', LONG, 7 * MIN)]), new Map(), [], MESSAGES.en, NOW, columns, 10).rows)
  expect(rows(170).at(-1)).toBe(`  ▪ ${LONG}  shell     7m`)
  expect(rows(80).at(-1)?.length).toBe(80)
  expect(rows(80).at(-1)).toMatch(/… {2}shell {5}7m$/)
})

test('a monitor waits, and is not counted with what runs', () => {
  expect(tasksOf(workOf([task('s', 'shell', 'Build', MIN), task('w', 'workflow', 'Flow', 3 * MIN), task('m', 'monitor', 'Watch', 9 * MIN)]))).toEqual({ count: 2, since: NOW - 3 * MIN })
  expect(tasksOf(workOf([task('s', 'shell', 'Build', null)]))).toEqual({ count: 1, since: null })
})

test('with a command left running the band says so by itself, at rest too, and for how long', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  storing(on)
  const { text, clock, complete } = await working($, on, { context: ROOM })
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await $.tool.run({ tool: 'Bash', command: 'make', description: 'Build it', run_in_background: true } as never)
  await complete('answer')
  await $.session.state({ status: 'idle' } as never)
  expect(await text(/▪/)).toBe('▪1')
  await clock.advance(3 * MIN + 31_000)
  expect(await text(/▪/)).toBe('▪1 3m')
})

// ---------- over a /clear ----------

// The kit keeps the state of a session over a /clear, and Claude Code does not: real-engine/walk.py looks at the whole of it.
test('what was at work comes back beside what began meanwhile, but for the agents that are over', () => {
  const job = (id: string, kind = 'agent') => ({ id, kind, label: id, startedAt: NOW })
  const before = { ...(workOf([job('a1'), job('a2'), job('s1', 'shell')]) as object), since: NOW - MIN } as never
  const after = rejoined(workOf([job('s2', 'shell')]), before, one => one.kind !== 'agent' || one.id === 'a1')
  expect(after.jobs.map(one => one.id)).toEqual(['a1', 's1', 's2'])
})

test('the rows stay open while anything is in them', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  storing(on)
  const { start, end, clock } = await working($, on, { context: ROOM })
  await start('a1')
  await start('a2')
  await end('a2', 'error')
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await ui.press({ key: 'work' })
  await clock.advance(20_000)
  // one at work and one that failed
  expect((await screenOf(ui)).filter(line => /Work a[12]/.test(line)).length).toBe(2)
  await ui.unmount()
})

test('a word of the session that is no answer leaves the time of the tool as it was', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  on('turn.step', async function* () {
    return { turnId: 't1', index: 0, answer: '', toolUses: [{ name: 'Bash', input: {} }], stopReason: 'tool_use', usage: null } as never
  })
  const { clock, step, text } = await working($, on, { context: ROOM })
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await step()
  await clock.advance(3 * MIN)
  await $.session.state({ status: 'busy' } as never)
  await clock.advance(MIN)
  expect(await text(/^Bash/)).toMatch(/^Bash [34]m$/)
})
