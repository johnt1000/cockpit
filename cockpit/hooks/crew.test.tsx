import { expect, test } from 'claude-code/testing'

import { MESSAGES } from './i18n'
import { BAND, five, linesOf, MIN, NOW, reading, ROOM, screenOf, SLOW_MS, storing, week, working } from './testing'
import { ended, rejoined, settled, tasksOf, workRows } from './work'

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

// ---------- a workflow and its agents ----------

// Claude Code never lists the agents of a workflow: `agent.list` is empty all along.
async function flowing($: any, on: any) {
  storing(on)
  on('agent.list', () => ({ value: [] }) as never)
  let launches = 0
  on('tool.run', { tool: 'Workflow' }, () => ({ result: { status: 'async_launched', taskId: `w${++launches}`, runId: 'wf_1', workflowName: 'review-loop' } }) as never)
  const base = await working($, on, { context: ROOM })
  await $.turn.start({ turnId: 't1', text: 'hi' })
  await $.tool.run({ tool: 'Workflow', script: '' })
  const begin = async (id: string) => {
    await $.agent.spawn({ prompt: id, description: `look ${id}`, subagentType: 'workflow-subagent', workflow: { runId: 'wf_1', agentIndex: 1 } })
    await $.turn.start({ turnId: id, agentId: id, text: '' })
  }
  for (const id of ['a1', 'a2', 'a3']) await begin(id)
  const notice = (status: string) => $.session.append({ door: 'queue', message: { role: 'user', content: [{ type: 'text', text: `<task-notification>\n<task-id>w1</task-id>\n<status>${status}</status>\n</task-notification>` }] } })
  const open = async () => {
    const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
    await ui.press({ key: 'work' })
    await base.clock.advance(1)
    const rows = (await screenOf(ui)).map(line => line.trim().replace(/ {2,}/g, ' | ')).filter(Boolean).slice(1)
    await ui.press({ key: 'work' })
    await ui.unmount()
    return rows
  }
  return { ...base, begin, notice, open }
}

test('the agents of a workflow stay for as long as they work, with the session at rest and the rows opened', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const { text, clock, open, complete } = await flowing($, on)
  expect(await text(/×/)).toBe('×3')
  await clock.advance(95_000)
  expect(await text(/×/)).toBe('×3')
  const rows = await open()
  expect(rows[0]).toBe('3 agents · 1 workflow')
  // the conversation, whose turn is open, goes before what it started
  expect(rows[1]).toMatch(/^✶ This session \| /)
  expect(rows[2]).toMatch(/^▪ Review-loop \| workflow 0\/3 \| 1m$/)
  expect(rows.slice(3, 6).map(one => /Look a\d/.exec(one)?.[0])).toEqual(['Look a1', 'Look a2', 'Look a3'])
  await $.classic.Stop({ background_tasks: [{ id: 'w1', type: 'workflow', description: 'Review things', name: 'review-loop' }], session_crons: [] } as never)
  await complete('answer')
  await $.session.state({ status: 'idle' } as never)
  await clock.advance(MIN)
  expect(await text(/×/)).toBe('×3')
  // the same work is not told twice
  expect(await text(/▪/)).toBe(undefined)
})

test('a workflow counts its agents that are over, goes by itself between two of them, and takes all along as it stops', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const { text, clock, open, end, begin, notice } = await flowing($, on)
  await clock.advance(2 * MIN)
  await end('a1')
  expect(await text(/×/)).toBe('×2')
  expect((await open())[2]).toMatch(/workflow 1\/3 \| 2m$/)
  await end('a2')
  await end('a3')
  expect([await text(/×/), await text(/▪/)]).toEqual([undefined, '▪1 2m'])
  await begin('a4')
  expect([await text(/×/), await text(/▪/)]).toEqual(['×1', undefined])
  expect((await open())[2]).toMatch(/workflow 3\/4 \| 2m$/)
  await notice('killed')
  expect([await text(/×/), await text(/▪/)]).toEqual([undefined, undefined])
})

test('a workflow taken up again is one row, and not two', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const { open, end, clock } = await flowing($, on)
  for (const id of ['a1', 'a2', 'a3']) await end(id, 'aborted')
  await clock.advance(31_000)
  // Claude is asked to run it again: the same run, under another task
  await ($ as any).tool.run({ tool: 'Workflow', script: '' })
  const rows = (await open()).filter(row => row.includes('Review-loop'))
  expect(rows.length).toBe(1)
  expect(rows[0]).not.toMatch(/paused/)
})

// Claude Code tells of no pause: it stops the agents, and the workflow is left with none.
test('a workflow that was paused is not told as at work, and is again as it goes on', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const { text, clock, open, end, begin } = await flowing($, on)
  await end('a1')
  for (const id of ['a2', 'a3']) await end(id, 'aborted')
  // for a moment it may only be between two agents
  expect(await text(/▪/)).toBe('▪1')
  await clock.advance(31_000)
  expect([await text(/×/), await text(/▪/)]).toEqual([undefined, undefined])
  expect((await open()).find(row => row.includes('Review-loop'))).toMatch(/^▪ Review-loop \| workflow · paused \|/)
  await begin('a4')
  expect(await text(/×/)).toBe('×1')
  expect((await open()).find(row => row.includes('Review-loop'))).toMatch(/workflow 1\/2 \|/)
  // one whose agents ended by themselves is between two of them, however long
  await end('a4')
  await clock.advance(MIN)
  expect(await text(/▪/)).toMatch(/^▪1/)
})

test('a workflow nobody saw start has its agents too, and says for how long it has been known', () => {
  const later = NOW + 5 * MIN
  const known = settled(workOf([{ id: 'a1', kind: 'agent', label: 'look', startedAt: NOW, runId: 'wf_1' }]), [{ id: 'm', type: 'monitor', description: 'Watch' }, { id: 'w1', type: 'workflow', description: 'Review', name: 'review-loop' }], NOW)
  // the monitor alone: the workflow has its agents to follow
  expect(tasksOf(known, NOW).count).toBe(1)
  const rows = workRows(known, new Map(), [], MESSAGES.en, later, 100, 10).rows.map(row => row.map(one => one.text).join('').trim().replace(/ {2,}/g, ' | '))
  expect(rows.slice(1).map(one => one.split(' | ')[0])).toEqual(['▪ Review-loop', '✶ Look', '▪ Watch'])
  expect(rows[1]).toMatch(/workflow \| ~5m$/)
  // its end takes them along, though it never told its run
  expect(ended(known, 'w1', 'stopped', later).jobs.map(one => one.id)).toEqual(['m'])
})

test('an agent whose workflow is told to be over before it is has finished with it', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const { open, end, notice } = await flowing($, on)
  await end('a1')
  await end('a2')
  await notice('completed')
  await end('a3')
  const rows = await open()
  expect(rows[0]).toBe('✓ 3 agents · ✓ 1 workflow')
  expect(rows.filter(row => /^✓ Look a\d/.test(row)).length).toBe(3)
})

test('a workflow the list no longer has leaves, with another one at work', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($: any, on: any) => {
  storing(on)
  let n = 0
  on('agent.list', () => ({ value: [] }) as never)
  on('tool.run', { tool: 'Workflow' }, () => ({ result: { status: 'async_launched', taskId: `w${++n}`, runId: `wf_${n}`, workflowName: `flow-${n}` } }) as never)
  const { clock } = await working($, on, { context: ROOM })
  await $.turn.start({ turnId: 't1', text: 'hi' })
  await $.tool.run({ tool: 'Workflow', script: '' })
  await $.tool.run({ tool: 'Workflow', script: '' })
  const w = (i: number) => ({ id: `w${i}`, type: 'workflow', description: 'x', name: `flow-${i}` })
  await clock.advance(MIN)
  await $.classic.Stop({ background_tasks: [w(1), w(2)], session_crons: [] } as never)
  await clock.advance(MIN)
  await $.classic.Stop({ background_tasks: [w(2)], session_crons: [] } as never)
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await ui.press({ key: 'work' })
  await clock.advance(1)
  const s = (await screenOf(ui)).join('\n')
  expect(/low-2/.test(s)).toBe(true)
  expect(/low-1/.test(s)).toBe(false)
})

test('an agent whose turn is over does not come back while a shell of its own runs', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($: any, on: any) => {
  storing(on)
  let list = [agent('a1', 'running', { kind: 'local_agent' })]
  on('agent.list', () => ({ value: list }) as never)
  const { text, start, end, clock } = await working($, on, { context: ROOM })
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await start('a1')
  list = [agent('a1', 'waiting', { kind: 'local_agent', taskStatus: 'completed' })]
  await end('a1')
  await clock.advance(MIN)
  expect(await text(/×/)).toBe(undefined)
})

test('agents of a workflow that were stopped are not told as over', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($: any, on: any) => {
  storing(on); on('agent.list', () => ({ value: [] }) as never)
  on('tool.run', { tool: 'Workflow' }, () => ({ result: { taskId: 'w1', runId: 'wf_1', workflowName: 'review-loop' } }) as never)
  const { clock, end, ui } = await working($, on, { context: ROOM })
  await $.turn.start({ turnId: 't1', text: 'hi' }); await $.tool.run({ tool: 'Workflow', script: '' })
  for (const id of ['a1', 'a2', 'a3']) { await $.agent.spawn({ prompt: id, description: `look ${id}`, subagentType: 'workflow-subagent', workflow: { runId: 'wf_1', agentIndex: 1 } }); await $.turn.start({ turnId: id, agentId: id, text: '' }) }
  for (const id of ['a1', 'a2', 'a3']) await end(id, 'aborted')
  await clock.advance(20 * MIN)
  await ui.press({ key: 'work' }); await clock.advance(1); expect((await screenOf(ui)).join('\n')).not.toMatch(/3\/3/)
})

test('what the agents added leaves once the last one is over, with the session at rest', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($: any, on: any) => {
  storing(on)
  let list: object[] = []
  on('agent.list', () => ({ value: list }) as never)
  const { ui, start, end, complete, clock } = await working($, on, { context: ROOM })
  await reading($, [five(20), week(30)])
  await clock.advance(2 * MIN)
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  list = [agent('a1', 'running')]; await start('a1')
  await complete('answer')
  await $.session.state({ status: 'idle' } as never)
  await clock.advance(MIN)
  await reading($, [five(26), week(30)])
  await clock.advance(2 * MIN)
  list = [agent('a1', 'idle')]
  await end('a1')
  await clock.advance(10 * MIN)
  expect((await screenOf(ui)).join(' ')).not.toMatch(/↑/)
})

// ---------- what runs beside it ----------

test('a monitor is counted with what runs in the background', () => {
  expect(tasksOf(workOf([task('s', 'shell', 'Build', MIN), task('w', 'workflow', 'Flow', 3 * MIN), task('m', 'monitor', 'Watch', 9 * MIN)]), NOW)).toEqual({ count: 3, since: NOW - 9 * MIN, isAbout: false })
  expect(tasksOf(workOf([task('s', 'shell', 'Build', null)]), NOW)).toEqual({ count: 1, since: null, isAbout: false })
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

test('a watch Claude Code keeps on an artifact is no work of the session: no count, and one row for all that would wake it', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  storing(on)
  const { text, complete, clock } = await working($, on, { context: ROOM })
  const watch = (id: string, why: string) => ({ id, type: 'monitor', description: `Live updates for artifact https://claude.ai/artifact/${id} (${why})` })
  const listed = (tasks: object[]) => $.classic.Stop({ background_tasks: tasks, session_crons: [] } as never)
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await listed([watch('a', 'auto-armed on publish'), watch('b', 'armed when this session edited the page through an MCP tool')])
  await complete('answer')
  await $.session.state({ status: 'idle' } as never)
  expect(await text(/▪/)).toBe(undefined)
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await ui.press({ key: 'work' })
  // there is something to read in the rows, and they do not close by themselves
  await clock.advance(20_000)
  const rows = async () => (await screenOf(ui)).map(line => line.trim().replace(/ {2,}/g, ' | ')).filter(line => /^[▪☾]/.test(line))
  expect(await rows()).toEqual(['☾ 2 artifacts | a comment wakes it'])
  await listed([watch('a', 'auto-armed on publish'), { id: 'm', type: 'monitor', description: 'Watch the log' }])
  await clock.advance(1_000)
  expect(await rows()).toEqual(['▪ Watch the log | monitor', '☾ 1 artifact | a comment wakes it'])
  await listed([])
  await clock.advance(1_000)
  expect(await rows()).toEqual([])
  await ui.unmount()
})

test('a watch counted as a monitor, as before an update, leaves at the next list', () => {
  const description = 'Live updates for artifact https://claude.ai/artifact/a (auto-armed on publish)'
  const before = workOf([task('a', 'monitor', description, null)])
  const after = settled(before, [{ id: 'a', type: 'monitor', description }, { id: 'm', type: 'monitor', description: 'Watch the log' }], NOW)
  expect([after.jobs.map(one => one.id), after.watches]).toEqual([['m'], 1])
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
