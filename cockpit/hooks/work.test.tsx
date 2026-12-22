import { expect, test } from 'claude-code/testing'

import { MESSAGES } from './i18n'
import { agent, BAND, doing, MIN, NOW, plain, working } from './testing'
import { isQuiet, limitOf, NONE, settled, workRows } from './work'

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

test('an agent that goes on writing for minutes is not drawn as stuck, and one that falls silent is', { options: { animations: false } }, async ($, on) => {
  on('turn.step', async function* () {
    for (let i = 0; i < 6; i++) yield { kind: 'text', index: 0, text: 'x'.repeat(4_000) } as never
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
