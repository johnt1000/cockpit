import { expect, test } from 'claude-code/testing'

import type { Job, Peer, Work } from '../types'
import { MESSAGES } from './i18n'
import { spanWidth } from './lens'
import { neighborsOf, readPeer, sessionName, shortName } from './peers'
import { agent, doing, focusing, MIN, NOW, peer, plain, ROOM, screenOf, SLOW_MS, storing, working } from './testing'
import { countsSaid, isOfPrompt, NONE, publishedWork, runningSince, settled, tasksIn, workRows } from './work'
import type { Here } from './work'

// What a session has at work beside its conversation: how its own rows stand, and what the other sessions are told and shown of it.

const SONNET = 'claude-sonnet-5-5'
const S = 1_000
const flow = (id: string, run: string, ago: number, begun: number, more: Partial<Job> = {}): Job => ({ id, kind: 'workflow', label: 'review-loop', startedAt: NOW - ago * S, runId: run, run: { begun, over: 0 }, ...more })
const of = (run: string, name: string, ago: number): Job => agent(name, NOW - ago * S, { runId: run, model: SONNET })
const task = (id: string, kind: Job['kind'], label: string, ago: number): Job => ({ id, kind, label, startedAt: NOW - ago * S })

// two workflows with seven agents between them, and a command
const TWO: Work = {
  ...NONE,
  jobs: [
    flow('w1', 'wf_1', 35, 4),
    of('wf_1', 'backup', 35),
    of('wf_1', 'alerts', 34),
    of('wf_1', 'queue', 34),
    of('wf_1', 'paths', 34),
    flow('w2', 'wf_2', 28, 3),
    of('wf_2', 'scripts', 28),
    of('wf_2', 'docs', 27),
    of('wf_2', 'tests', 26),
    task('s', 'shell', 'Watch the pipeline', 14 * 60),
  ],
}
const HERE: Here = { model: SONNET, startedAt: NOW - 4 * MIN, pulse: { ...doing('Bash Run the tests', NOW - 22 * S), tokens: 0 } }
const other = (more: Partial<Peer> = {}): Peer => peer('storefront', { model: SONNET, isInTurn: false, agents: 7, since: NOW - MIN, work: publishedWork(TWO, NOW), ...more })

// a row by its indent, its sign and its first two columns
const short = (line: string) => line.replace(/(?<=\S) {2,}/g, ' | ')
const linesOf = (w: Work, peers: Peer[], columns: number, rows: number, here: Here | null = null) => plain(workRows(w, new Map(), peers, MESSAGES.en, NOW, columns, rows, '✶', [], here).rows).map(short)
const named = (lines: string[]) => lines.map(line => line.split(' | ')[0])

test('the agents of a workflow stand under it, and all of it fits in fourteen rows', () => {
  expect(named(linesOf(TWO, [], 100, 14))).toEqual([
    '  ▪ Review-loop',
    '    ✶ Backup',
    '    ✶ Alerts',
    '    ✶ Queue',
    '    ✶ Paths',
    '  ▪ Review-loop',
    '    ✶ Scripts',
    '    ✶ Docs',
    '    ✶ Tests',
    '  ▪ Watch the pipeline',
  ])
})

test('with less room the agents of the workflows give way first, of each as much, and each says how many', () => {
  const lines = linesOf(TWO, [peer('tools')], 100, 10)
  expect(lines.length).toBe(10)
  // with rows left out, the title counts what there is
  expect(lines[0]).toBe('  7 agents · 2 workflows · 1 shell · 1 other session at work')
  expect(named(lines.slice(1))).toEqual(['  ▪ Review-loop', '    ✶ Backup', '    ✶ Alerts', '    ✶ Queue', '  ▪ Review-loop', '    ✶ Scripts', '    ✶ Docs', '  ▪ Watch the pipeline', '  ▸ tools'])
  expect(lines.filter(line => line.includes('Review-loop'))).toEqual([expect.stringMatching(/workflow 0\/4 · \+1 /), expect.stringMatching(/workflow 0\/3 · \+1 /)])
  // nothing is left to count at the foot
  expect(lines.some(line => /^ {2}\+\d/.test(line))).toBe(false)
})

test('an agent of a workflow that has gone quiet leaves its place under it for the top', () => {
  const pulse = new Map([['docs', doing('Bash Build', NOW - 8 * MIN)]])
  const lines = plain(workRows(TWO, pulse, [], MESSAGES.en, NOW, 100, 14).rows).map(short)
  expect(named(lines).slice(0, 3)).toEqual(['  ⚠ Docs', '  ▪ Review-loop', '    ✶ Backup'])
})

test('another session has under its row each workflow with its agents, and what runs with none', () => {
  const lines = linesOf(NONE, [other()], 100, 14, HERE)
  expect(named(lines)).toEqual([
    '  ✶ This session',
    '  ▸ storefront',
    '    ▪ Review-loop',
    '      ✶ Backup',
    '      ✶ Alerts',
    '      ✶ Queue',
    '      ✶ Paths',
    '    ▪ Review-loop',
    '      ✶ Scripts',
    '      ✶ Docs',
    '      ✶ Tests',
    '    ▪ Watch the pipeline',
  ])
  // all of it has rows, which its own row does not count again
  expect(lines[1]).toMatch(/storefront \| Sonnet 5\.5 \| 1m$/)
  expect(lines.at(-1)).toMatch(/Watch the pipeline \| shell \| 14m$/)
})

test('of another session the agents are the first to go, and this session keeps its row', () => {
  const lines = linesOf(NONE, [other()], 100, 10, HERE)
  expect(named(lines)).toEqual(['  ✶ This session', '  ▸ storefront', '    ▪ Review-loop', '      ✶ Backup', '      ✶ Alerts', '      ✶ Queue', '    ▪ Review-loop', '      ✶ Scripts', '      ✶ Docs', '    ▪ Watch the pipeline'])
  // not all of them have a row, and its own row counts them
  expect(lines[1]).toMatch(/storefront \| Sonnet 5\.5 \| 7 agents · 2 workflows · 1 shell /)
  expect(lines[2]).toMatch(/0\/4 · \+1 /)
  // with less room still there is no title, and what is left of the other is its own row, which has the figures
  const least = linesOf(NONE, [other()], 100, 3, HERE)
  expect(least.map(line => line.split(' | ')[0])).toEqual(['  ✶ This session', '  ▸ storefront', '    ▪ Review-loop'])
  expect(least[2]).toMatch(/0\/4 · \+4 /)
})

test('on a narrow terminal another session counts with the signs of the band, and nothing is wider than its room', () => {
  expect(linesOf(NONE, [other()], 75, 10, HERE)[1]).toMatch(/storefront \| Sonnet 5\.5 \| ×7 ▪1 /)
  const wrong: string[] = []
  const paused = other({ work: publishedWork({ ...NONE, jobs: [flow('w', 'wf_3', 60, 1, { label: '', run: { begun: 1, over: 0, haltedAt: NOW - MIN } })] }, NOW) })
  for (const [locale, t] of Object.entries(MESSAGES))
    for (const columns of [46, 60, 75, 100, 155])
      for (const rows of [1, 3, 7, 14])
        for (const row of workRows(TWO, new Map(), [other({ isInTurn: true, doing: { tool: 'Edit', target: 'search.ts' } }), paused], t, NOW, columns, rows, '✶', [], HERE).rows)
          if (spanWidth(row) > columns) wrong.push(`${locale} ${columns} ${rows} ${row.map(one => one.text).join('')}`)
  expect(wrong).toEqual([])
})

test('a line of a version that told no work is shown as ever', () => {
  const lines = linesOf(NONE, [peer('storefront', { isInTurn: false, agents: 7 })], 100, 14)
  expect(lines).toEqual([expect.stringMatching(/^ {2}▸ storefront \| Opus 5\.5 \| 7 agents \| 4m$/)])
})

test('the others are told the names, never what anyone is doing, and a workflow goes by its name only where that is one word of code', () => {
  const work: Work = {
    ...NONE,
    jobs: [
      flow('w1', 'wf_1', 35, 1),
      flow('w2', 'wf_2', 30, 0, { label: 'ask the bank for the key' }),
      of('wf_1', 'backup', 35),
      task('s', 'shell', 'x'.repeat(90), 5),
      { id: 'm', kind: 'monitor', label: 'Log', startedAt: null, seenAt: NOW - MIN },
    ],
  }
  expect(publishedWork(work, NOW)).toEqual([
    { kind: 'workflow', label: 'review-loop', since: NOW - 35 * S, over: 0, begun: 1 },
    { kind: 'workflow', label: '', since: NOW - 30 * S },
    { kind: 'shell', label: 'x'.repeat(60), since: NOW - 5 * S },
    { kind: 'monitor', label: 'Log', since: NOW - MIN, isAbout: true },
    { kind: 'agent', label: 'backup', since: NOW - 35 * S, model: SONNET, flow: 0 },
  ])
  // as many as the rows could show, and what gives the figures of its row comes first
  const many: Work = { ...NONE, jobs: [...Array.from({ length: 40 }, (_, i) => agent(`a${i}`, NOW)), task('s', 'shell', 'Build', 5)] }
  const told = publishedWork(many, NOW)
  expect([told.length, told[0]?.kind]).toEqual([30, 'shell'])
})

test('what was left running is what a session at rest goes by, and a paused workflow runs nothing', () => {
  const paused = flow('w', 'wf_1', 600, 0, { run: { begun: 0, over: 0, haltedAt: NOW - MIN } })
  expect(runningSince({ ...NONE, jobs: [paused] }, NOW)).toBe(null)
  expect(runningSince({ ...NONE, jobs: [paused, task('s', 'shell', 'Serve', 90)] }, NOW)).toBe(NOW - 90 * S)
})

test('a call to a tool of a server left in the background is a task, by the names of both and never by what it was described as', () => {
  const listed = settled(NONE, [{ id: 'k1', type: 'MCP task', description: 'made-up words', server: 'files', tool: 'index' }, { id: 'k2', type: 'MCP task', description: 'made-up words' }, { id: 'd', type: 'dream', description: 'made-up words' }], NOW)
  expect(listed.jobs.map(one => [one.kind, one.label])).toEqual([['task', 'files index'], ['task', 'MCP']])
  expect(JSON.stringify(publishedWork(listed, NOW))).not.toMatch(/made-up/)
  expect(plain(workRows(listed, new Map(), [], MESSAGES.en, NOW, 100, 10).rows).map(short)).toEqual(['  ▪ Files index | task', '  ▪ MCP | task'])
})

test('work of a line that is not whole is not read, and a kind of a later version is a task', () => {
  const line = (work: unknown) => readPeer({ ...peer('a'), work })
  expect(line(publishedWork(TWO, NOW))?.work?.length).toBe(10)
  for (const broken of ['x', [null], [{ kind: 'shell' }], [{ kind: 'agent', label: 'a', flow: '0' }]]) expect(line(broken)).toEqual(peer('a'))
  expect(line([{ kind: 'dream', label: 'x' }])?.work).toEqual([{ kind: 'task', label: 'x' }])
})

test('a command left running changes no file, and lights no sign of a neighbor', () => {
  const at = (more: Partial<Peer>) => neighborsOf([peer('a', { place: 'here', ...more })], 'here')
  const work = [{ kind: 'shell' as const, label: 'Serve' }]
  expect([at({}), at({ isInTurn: false, work }), at({ isInTurn: true, work }), at({ isInTurn: false, agents: 1, work }), at({ isInTurn: false, work: [{ kind: 'workflow', label: 'x' }] })]).toEqual([1, 0, 1, 1, 1])
})

test('a screen reader hears each kind of what runs in the background by its own name', () => {
  const work: Work = { ...NONE, jobs: [task('s', 'shell', 'Serve', 5), task('m', 'monitor', 'Log', 5), task('t', 'task', 'server tool', 5)] }
  expect(countsSaid(tasksIn(work, NOW), MESSAGES.en)).toEqual(['1 shell', '1 task', '1 monitor'])
})

test('an agent found at work goes by its description, and never by the summary of what it is doing', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const held = storing(on)
  on('session.id', () => ({ value: 'mine' }))
  on('session.root', () => ({ value: '/home/me/cockpit' }))
  on('session.info', () => ({ value: { transcriptPath: '', state: { status: 'busy' } } }) as never)
  on('agent.list', () => ({ value: [{ id: 'a1', status: 'running', taskStatus: 'running', type: 'general-purpose', kind: 'local_agent', description: 'Review the types', label: 'made-up summary', startTime: NOW }] }) as never)
  const { clock } = await working($, on, { context: ROOM })
  await clock.advance(31_000)
  expect((held['live:mine'] as Peer).work?.map(one => one.label)).toEqual(['Review the types'])
  expect(JSON.stringify(held['live:mine'])).not.toMatch(/made-up/)
})

test('a notice that passes again, as it goes into the turn, does not take away the agent woken meanwhile', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  storing(on)
  on('agent.list', () => ({ value: [] }) as never)
  on('session.info', () => ({ value: { transcriptPath: '', state: { status: 'busy' } } }) as never)
  const { clock, start, end, text } = await working($, on, { context: ROOM })
  const notice = () => $.session.append({ door: 'queue', origin: { kind: 'engine' }, uuid: 'q1', message: { type: 'user', role: 'user', content: [{ type: 'text', text: '<task-notification>\n<task-id>a1</task-id>\n<status>completed</status>' }] } } as never)
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await start('a1')
  await end('a1')
  await notice()
  // its command ends, and it goes on
  await $.turn.start({ turnId: 'a1', agentId: 'a1', text: '' } as never)
  await notice()
  await clock.advance(1_000)
  expect(await text(/×/)).toBe('×1')
})

test('a name made of the start of the prompt stays on this screen, and the others are told of an agent', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const held = storing(on)
  on('session.id', () => ({ value: 'mine' }))
  on('session.root', () => ({ value: '/home/me/cockpit' }))
  on('session.info', () => ({ value: { transcriptPath: '', state: { status: 'busy' } } }) as never)
  const { clock, ui } = await working($, on, { context: ROOM })
  const begin = async (id: string, description: string) => {
    await $.agent.spawn({ prompt: id, description, subagentType: 'workflow-subagent', tool_use_id: 'u1', workflow: { runId: 'wf_1', agentIndex: 1 } } as never)
    await $.turn.start({ turnId: id, agentId: id, text: '' } as never)
  }
  // the kit hands the prompt back as the id: the made name is how it starts
  await begin('madeup words of the person, and more', 'madeup words of the person')
  await begin('back up the database', 'impl:backup')
  await clock.advance(3_000)
  expect((held['live:mine'] as Peer).work?.map(one => one.label)).toEqual(['', 'impl:backup'])
  expect(JSON.stringify(held['live:mine'])).not.toMatch(/words of the person/)
  await ui.press({ key: 'work' })
  await clock.advance(1)
  expect((await screenOf(ui)).join('\n')).toMatch(/Madeup words of the person/)
  const seen = plain(workRows(NONE, new Map(), [readPeer(held['live:mine']) as Peer], MESSAGES.en, await clock.now(), 100, 14).rows).map(short)
  expect(seen.join('\n')).toMatch(/✶ Agent \| Haiku/)
})

test('what is made of a prompt is its first words, or a name as long as the made ones', () => {
  const prompt = '# Title of it\n\nsecond  line of what was asked'
  expect(['# Title of it second line', 'Title of it', 'impl:backup', ''].map(name => isOfPrompt(name, prompt))).toEqual([true, false, false, false])
  expect(isOfPrompt('x'.repeat(50), '')).toBe(true)
})

test('a session at rest with only a command running is told to the others, until it is over', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const held = storing(on)
  on('session.id', () => ({ value: 'mine' }))
  on('session.root', () => ({ value: '/home/me/cockpit' }))
  on('session.info', () => ({ value: { transcriptPath: '', state: { status: 'idle' } } }) as never)
  focusing(on, () => 'focused')
  const { clock, complete } = await working($, on, { context: ROOM })
  const mine = () => held['live:mine'] as Peer | undefined
  await $.session.state({ status: 'busy' } as never)
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await $.tool.run({ tool: 'Bash', command: 'made-up command', description: 'Serve the pages', run_in_background: true } as never)
  await complete('answer')
  await $.session.state({ status: 'idle' } as never)
  await clock.advance(2_100)
  expect(mine()).toMatchObject({ status: 'busy', isInTurn: false, agents: 0, doing: null, work: [{ kind: 'shell', label: 'Serve the pages' }] })
  expect(mine()?.since).toBe(mine()?.work?.[0]?.since)
  expect(JSON.stringify(mine())).not.toMatch(/made-up/)
  // and it goes on saying so: the others drop a line that grows old
  await clock.advance(5 * MIN)
  expect((await clock.now()) - (mine()?.at ?? 0) < 40_000).toBe(true)
  await $.session.append({ door: 'queue', origin: { kind: 'engine' }, uuid: 'q1', message: { type: 'user', role: 'user', content: [{ type: 'text', text: '<task-notification>\n<task-id>sh1</task-id>\n<status>completed</status>' }] } } as never)
  await clock.advance(2_100)
  expect(mine()).toBe(undefined)
})

test('a session in a worktree of Claude Code goes by its project as well, and on a narrow band by the worktree', () => {
  expect(sessionName('/home/me/storefront/.claude/worktrees/checkout')).toBe('storefront/checkout')
  expect(sessionName('C:\\code\\storefront\\.claude\\worktrees\\checkout\\')).toBe('storefront/checkout')
  expect(sessionName('/home/me/storefront/')).toBe('storefront')
  // a folder that only looks like it
  expect(sessionName('/home/me/worktrees/checkout')).toBe('checkout')
  expect([shortName('storefront/checkout'), shortName('storefront')]).toEqual(['checkout', 'storefront'])
})

test('with other sessions in the rows, what the message took says that it is of this one', () => {
  const message = { turns: { loops: { main: { fresh: 20_000, again: 0, reread: 0 } } }, isOver: true }
  const title = (columns: number) => plain(workRows(NONE, new Map(), [peer('api')], MESSAGES.en, NOW, columns, 14, '✶', [], null, message).rows)[0]
  expect(title(100)).toBe('  this session · last message · 20k new')
  // on a band too narrow to say whose it is, it is told all the same
  expect(title(34)).toBe('  last message · 20k new')
})
