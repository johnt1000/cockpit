import { expect, test } from 'claude-code/testing'

import { MESSAGES } from './i18n'
import { agent, BAND, doing, five, MIN, NOW, plain, reading, ROOM, SLOW_MS, week, working } from './testing'
import { doingOf, isQuiet, limitOf, NONE, settled, stuckFor, workRows } from './work'

// ---------- what is at work, and what only seems to be stuck ----------

test('silence is what tells a stuck agent: not a long step, nor a command within its time', () => {
  const step = (minutes: number, more = {}) => ({ ...doing('Bash Run unit tests', NOW - minutes * MIN), ...more })
  expect(isQuiet(step(5), NOW)).toBe(true)
  expect(isQuiet(step(4), NOW)).toBe(false)
  // six minutes into the answer, and it wrote something a minute ago
  expect(isQuiet(step(6, { heardAt: NOW - MIN }), NOW)).toBe(false)
  expect(isQuiet(step(12, { heardAt: NOW - 6 * MIN }), NOW)).toBe(true)
  // a command given ten minutes has eleven to say something
  expect(isQuiet(step(10, { limit: 10 * MIN }), NOW)).toBe(false)
  expect(isQuiet(step(11, { limit: 10 * MIN }), NOW)).toBe(true)
  // a short limit does not make the wait shorter
  expect(isQuiet(step(4, { limit: 30_000 }), NOW)).toBe(false)
  expect(isQuiet(undefined, NOW)).toBe(false)
})

test('the time a call was given is the longest of those asked for at once, in the units of Claude Code alone', () => {
  expect(limitOf([{ name: 'Bash', input: { command: 'npm test', timeout: 600_000 } }, { name: 'Bash', input: { command: 'ls', timeout: 5_000 } }])).toBe(600_000)
  expect(limitOf([{ name: 'Bash', input: { command: 'ls' } }, { name: 'Read' }])).toBe(undefined)
  expect(limitOf([{ name: 'mcp__server__wait', input: { timeout: 900 } }, { name: 'Bash', input: { timeout: 'soon' } }, { name: 'X', input: null }])).toBe(undefined)
  expect(limitOf([])).toBe(undefined)
})

test('of an address only the site is shown, whatever a password before it holds', () => {
  const site = (url: string) => doingOf([{ name: 'WebFetch', input: { url } }])?.target
  expect(site('https://docs.example.com/a?b=c@d')).toBe('docs.example.com')
  expect(site('https://user:pass@docs.example.com:443/3/?q=1')).toBe('docs.example.com')
  for (const secret of ['P@ssw0rd', 'c:d@e', '@', 'a%40b', 'x:y:z']) expect(`${secret} ${site(`https://admin:${secret}@docs.example.com:8080/x`)}`).toBe(`${secret} docs.example.com`)
  expect(site('https://token@docs.example.com')).toBe('docs.example.com')
  expect(site('git+ssh://git:to@ken@docs.example.com/x')).toBe('docs.example.com')
  // a / or a ? in the password cuts the address in the middle of it: nothing is shown rather than a part of it
  for (const url of ['https://admin:p/w@docs.example.com', 'https://admin:p?w@docs.example.com/x', 'https://admin:p#w@docs.example.com', 'admin:pw@docs.example.com', 'https://', '']) expect(`${url} ${site(url)}`).toBe(`${url} `)
})

test('an address given where a file is asked for is told by its site too, and a file by its name', () => {
  const told = (path: string, key = 'file_path') => doingOf([{ name: 'mcp__images__view', input: { [key]: path } }])
  for (const path of ['https://cdn.example.com/a/b.png?key=abc123', 'https://name:abc123@cdn.example.com', ' https://cdn.example.com/abc123']) expect(told(path)?.target).toBe(path.startsWith(' ') ? '' : 'cdn.example.com')
  expect(told('s3://pictures/a.png?signature=abc123', 'notebook_path')?.target).toBe('pictures')
  expect(['/Users/me/plan.md', 'C:\\Users\\me\\plan.md', 'C:/Users/me/plan.md', 'file:///Users/me/plan.md', 'plan.md'].map(path => told(path)?.target)).toEqual(Array.from({ length: 5 }, () => 'plan.md'))
})

const WRITTEN = 'x'.repeat(4_000)
for (const piece of [{ kind: 'text', text: WRITTEN }, { kind: 'thinking', text: WRITTEN }, { kind: 'input', json: WRITTEN }]) test(`an agent that goes on writing for minutes (${piece.kind}) is not drawn as stuck, and one that falls silent is`, { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  on('turn.step', async function* () {
    for (let i = 0; i < 6; i++) yield { index: 0, ...piece } as never
    return { turnId: 'a1', index: 0, answer: '', toolUses: [{ name: 'Bash', input: { command: 'npm test', description: 'Run unit tests', timeout: 6 * MIN } }], stopReason: 'tool_use', usage: null } as never
  })
  const { start, clock } = await working($, on)
  await start('a1')
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  // the length of the step, and its color when the agent is taken for stuck; the rows are open for a look alone, since they are drawn once a second
  const step = async () => {
    await ui.press({ key: 'work' })
    await clock.advance(1)
    const one = await ui.find({ type: 'Text', text: / · \d+m/ })
    await ui.press({ key: 'work' })
    await clock.advance(1)
    return [one?.text.trim(), one?.props.color]
  }
  const stream = $.turn.step({ turnId: 'a1', agentId: 'a1', index: 0, model: 'haiku', messageCount: 1 } as never)
  for (let i = 0; i < 6; i++) {
    await stream.next()
    await clock.advance(MIN)
  }
  expect(await step()).toEqual(['thinking · 6m', undefined])
  // the request is still open, and nothing comes
  await clock.advance(5 * MIN)
  expect(await step()).toEqual(['thinking · 11m', 'warning'])

  for (let r = await stream.next(); !r.done; r = await stream.next()) {
    // just drain the stream
  }
  // the tests were given six minutes
  await clock.advance(6 * MIN)
  expect(await step()).toEqual(['Run unit tests · 6m', undefined])
  await clock.advance(MIN)
  expect(await step()).toEqual(['Run unit tests · 7m', 'warning'])
  await ui.unmount()
})

test('the band tells of an agent that has stopped, later than the rows do, and not of one that waits for its own', () => {
  const crew = { ...NONE, jobs: [agent('parent'), agent('inner', 0, { parentId: 'parent' }), agent('other')] }
  const at = (inner: number, other: number, more = {}) =>
    new Map([['parent', doing('Agent inner', NOW - 50 * MIN)], ['inner', doing('Read a.ts', NOW - inner * MIN)], ['other', { ...doing('Bash Run unit tests', NOW - other * MIN), ...more }]])
  expect(stuckFor(crew, at(1, 9), NOW)).toBe(null)
  expect(stuckFor(crew, at(1, 12), NOW)).toBe(12 * MIN)
  // of two, the one that has been there for longest
  expect(stuckFor(crew, at(14, 12), NOW)).toBe(14 * MIN)
  expect(stuckFor(crew, at(1, 12, { limit: 15 * MIN }), NOW)).toBe(null)
  expect(stuckFor(crew, at(1, 12, { heardAt: NOW - 3 * MIN }), NOW)).toBe(null)
  expect(stuckFor(NONE, new Map(), NOW)).toBe(null)
})

test('an agent that has stopped shows on the band by itself, with the animations off, until it moves', { options: { animations: false } }, async ($, on) => {
  on('turn.step', async function* () {
    return { turnId: 'a1', index: 0, answer: '', toolUses: [{ name: 'WebFetch', input: { url: 'https://docs.example.com/x' } }], stopReason: 'tool_use', usage: null } as never
  })
  const { start, clock, end } = await working($, on)
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const step = async () => {
    for await (const _ of $.turn.step({ turnId: 'a1', agentId: 'a1', index: 0, model: 'haiku', messageCount: 1 } as never)) {
      // just drain the stream
    }
  }
  const count = async () => (await ui.findAll({ type: 'Text', text: /^×\d|^ ⚠ \d+m$/ })).map(one => [one.text, one.props.color])
  await start('a1')
  await start('a2')
  await step()
  expect(await count()).toEqual([['×2', 'claude']])
  await clock.advance(9 * MIN)
  expect(await count()).toEqual([['×2', 'claude']])
  // nobody touches the band; the time alone takes the warning color, since it is not that of the crew
  await clock.advance(4 * MIN)
  expect(await count()).toEqual([['×2', 'claude'], [' ⚠ 13m', 'warning']])
  await step()
  await clock.advance(MIN)
  expect(await count()).toEqual([['×2', 'claude']])
  await end('a1')
  await end('a2')
  expect(await count()).toEqual([])
  await ui.unmount()
})

test('an agent whose own agent has just ended is not taken for stuck before it goes on', { options: { animations: false } }, async ($, on) => {
  on('turn.step', async function* (_: unknown, e: { turnId: string; index: number }) {
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [{ name: 'Agent', input: { description: 'inner' } }], stopReason: 'tool_use', usage: null } as never
  })
  const { start, end, clock, text } = await working($, on)
  await start('outer')
  for await (const _ of $.turn.step({ turnId: 'outer', agentId: 'outer', index: 0, model: 'haiku', messageCount: 1 } as never)) {
    // just drain the stream
  }
  await $.agent.spawn({ prompt: 'inner', description: 'inner', subagentType: 'x', parentAgentId: 'outer' } as never)
  await $.turn.start({ turnId: 'inner', agentId: 'inner', text: '' } as never)
  await clock.advance(20 * MIN)
  expect(await text(/^ ⚠ \d+m$/)).toBe(undefined)
  await end('inner')
  expect(await text(/^×/)).toBe('×1')
  expect(await text(/^ ⚠ \d+m$/)).toBe(undefined)
  // it was given what it waited for: from here on its silence counts
  await clock.advance(11 * MIN)
  expect(await text(/^ ⚠ \d+m$/)).toBe(' ⚠ 31m')
})

test('the animations coming back with agents at work leave the band breathing when these are done', { timeoutMs: SLOW_MS }, async ($, on) => {
  let isScreenReader = true
  on('session.info', () => ({ value: { transcriptPath: '', isScreenReader } }) as never)
  const { start, end, clock, text } = await working($, on)
  const icons = async () => {
    const seen = new Set<string | undefined>()
    for (let i = 0; i < 8; i++) {
      seen.add(await text(/^[·✢✶✻✽]$/))
      await clock.advance(120)
    }
    return seen.size
  }
  await $.turn.start({ turnId: 't0', text: 'hi' } as never)
  await start('a1')
  expect(await icons()).toBe(1)
  await $.turn.complete({ turnId: 't0', reason: 'answer', answer: '', durationMs: 1 } as never)
  isScreenReader = false
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await end('a1')
  // past the minute at which the band would have been drawn for the agent
  await clock.advance(61_000)
  expect((await icons()) > 1).toBe(true)
})

test('while agents work the bars of the quota blink, and not that of the context, which they do not fill', async ($, on) => {
  const { start, clock } = await working($, on, { context: ROOM })
  await reading($, [five(20), week(40)])
  await clock.advance(2_000)
  await start('a1')
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const seen = new Set<number>()
  for (let i = 0; i < 12; i++) {
    // the cell that blinks is filled, and dim
    seen.add((await ui.findAll({ type: 'Text', text: /^▰$/ })).filter(one => one.props.dimColor).length)
    await clock.advance(120)
  }
  expect([...seen].sort()).toEqual([0, 2])
  await ui.unmount()
})

test('a workflow has a row of its own, so that nothing is never said to run while one goes on', () => {
  const tasks = [
    { id: 'run', type: 'workflow', description: 'Review the changes', name: 'review-loop' },
    { id: 'sh', type: 'shell', description: 'Dev server', command: 'npm run dev' },
  ]
  const between = settled(NONE, tasks, NOW)
  expect(plain(workRows(between, new Map(), [], MESSAGES.en, NOW, 100, 10).rows)).toEqual(['  1 workflow · 1 shell', '  ▪ Review-loop  workflow', '  ▪ Dev server   shell'])
  // its agents come and go beside it, and are not counted twice
  const busy = settled({ ...between, jobs: [...between.jobs, agent('review:types', NOW - MIN, { runId: 'wf_1' })] }, tasks, NOW)
  expect(plain(workRows(busy, new Map(), [], MESSAGES.en, NOW, 100, 10).rows)[0]).toBe('  1 agent · 1 workflow · 1 shell')
  expect(settled(busy, tasks.slice(1), NOW).jobs.map(j => j.id)).toEqual(['sh'])
  expect(settled(NONE, [{ id: 'run', type: 'workflow', description: 'Review the  changes' }], NOW).jobs[0]?.label).toBe('Review the changes')
})
