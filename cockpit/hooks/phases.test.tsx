import { expect, test } from 'claude-code/testing'

import type { Job, Work } from '../types'
import { MESSAGES } from './i18n'
import { phaseAt, planOf } from './phases'
import { MIN, NOW, open, ROOM, screenOf, SLOW_MS, storing } from './testing'
import { clean, ended, NONE, started, workRows } from './work'

// The phases of a workflow: read off its script, counted as its agents come and go, and drawn under it.

const META = `export const meta = { name: 'review-loop', description: 'x', phases: [{ title: 'Look' }, { title: 'Sum up', detail: 'one' }] }\n`
const plan = (body: string, meta = META) => planOf(meta + body, clean)
const phaseOf = (body: string, name: string) => {
  const one = plan(body)
  return one && (one.titles[phaseAt(one, name)] ?? null)
}

test('an agent is of the phase its script says, by a name written whole, with values in it, or put together', () => {
  const body = `
// agent('x', { label: 'no', phase: 'No' }) in a comment, and an apostrophe that isn't a string
const slash = /['"\`]/.test('a') ? 4 / 2 : 1
const look = d => agent(\`Look at \${d.key}, { label: 'in the prompt' } \${[1].map(n => \`\${n}\`)}\`, { label: \`look:\${d.key}\`, phase: 'Look', schema: { type: 'object' } })
await pipeline(ITEMS, look, (r, d) => agent('check', { label: 'check:' + d.key, phase: "Look" }))
return await agent('sum', { phase: 'Sum up', label: 'sum' })`
  expect(['look:api', 'check:api', 'sum', 'other'].map(name => phaseOf(body, name))).toEqual(['Look', 'Look', 'Sum up', null])
})

test('one with no phase of its own is of the one set before it, where the order of the script says which', () => {
  const sum = `\nphase('Sum up')\nawait agent('b', { label: 'sum' })`
  const by = (body: string) => phaseOf(body + sum, 'look:a')
  const call = `agent('a', { label: \`look:\${x}\` })`
  expect(by(`phase('Look')\nawait parallel(LIST.map(x => () => ${call}))`)).toBe('Look')
  expect(by(`phase('Look')\nfor (const x of LIST) {\n  const r = await ${call}\n}`)).toBe('Look')
  // a function is of the phase it is called in; what nobody waits for, one set on a condition, and a loop that goes back are in doubt
  expect(by(`phase('Look')\nconst look = x => ${call}\nawait look(1)`)).toBe(null)
  expect(by(`phase('Look')\nconst all = LIST.map(x => () => ${call})`)).toBe(null)
  expect(by(`if (x) phase('Look')\nawait ${call}`)).toBe(null)
  expect(by(`phase('Look')\nwhile (x) {\n  await ${call}\n  phase('Sum up')\n}`)).toBe(null)
  expect(by(`await ${call}`)).toBe(null)
})

test('a script that leaves a doubt has no plan', () => {
  const sum = `\nawait agent('b', { label: 'sum', phase: 'Sum up' })`
  const look = `await agent('a', { label: 'look', phase: 'Look' })`
  expect(plan(look + sum)?.titles).toEqual(['Look', 'Sum up'])
  const doubts = {
    'a name that could be any': `await agent('a', { label: d.key, phase: 'Look' })`,
    'no name': `await agent('a', { phase: 'Look' })`,
    'one name in two phases': `await agent('a', { label: \`su\${x}\`, phase: 'Look' })`,
    'a phase worked out': `await agent('a', { label: 'look', phase: x ? 'Look' : 'Sum up' })`,
    'options from elsewhere': `await agent('a', options)`,
    'options taken in': `await agent('a', { label: 'look', phase: 'Look', ...more })`,
    'the function by another name': `const run = agent\n${look}`,
    'a workflow inside it': `await workflow('other')\n${look}`,
    'a string with no end': `${look}\nconst a = 'x`,
  }
  for (const [what, body] of Object.entries(doubts)) expect([what, plan(body + sum)]).toEqual([what, null])
  for (const script of [undefined, 4, '', 'x', '((']) expect(planOf(script, clean)).toBe(null)
  // a single phase says no more than the workflow does
  expect(plan(look, `export const meta = { name: 'a', phases: [{ title: 'Look' }] }\n`)).toBe(null)
})

// ---------- the rows ----------

const PLAN = { titles: ['Look', 'Check', 'Sum up'], names: [{ pieces: ['look:', ''], phase: 0 }, { pieces: ['check:', ''], phase: 1 }, { pieces: ['sum'], phase: 2 }] }
const FLOW: Job = { id: 'w', kind: 'workflow', label: 'review-loop', startedAt: NOW, runId: 'wf', plan: PLAN }
const begin = (w: Work, label: string, at: number) => started(w, { id: label, kind: 'agent', label, startedAt: NOW + at, runId: 'wf', model: 'claude-haiku-5-5' }, NOW + at, [])
const finish = (w: Work, label: string, at: number, tokens = 10_000) => ended(w, label, 'done', NOW + at, tokens)
const rows = (w: Work, at: number, most = 14, columns = 110) =>
  workRows({ ...w, done: [] }, new Map(), [], MESSAGES.en, NOW + at, columns, most).rows.map(row => row.map(span => span.text).join('').trimEnd().replace(/(\S) {2,}/g, '$1 | ')).slice(1)

const LOOKING = ['look:a', 'look:b'].reduce((w, name) => begin(w, name, 0), started(NONE, FLOW, NOW, []))
const LOOKED = finish(finish(LOOKING, 'look:a', MIN), 'look:b', 4 * MIN)
const CHECKING = begin(begin(LOOKED, 'check:a', 4 * MIN), 'check:b', 4 * MIN)

test('a phase that is over is one row with all it took, the one at work has its agents, and one to come has its name', () => {
  expect(rows(CHECKING, 5 * MIN)).toEqual([
    '  ▪ Review-loop | workflow 2/4 | 5m',
    '    ✓ Look | 2/2 | 4m | 20k',
    '      Check | 0/2',
    '      ✶ Check:a | Haiku 5.5 | 1m',
    '      ✶ Check:b | Haiku 5.5 | 1m',
    '      Sum up',
  ])
})

test('a phase is not said to be over before one after it begins, nor while the two run side by side', () => {
  expect(rows(LOOKED, 4 * MIN)[1]).toBe('      Look | 2/2')
  const beside = finish(finish(begin(LOOKING, 'check:a', 0), 'look:a', MIN), 'look:b', MIN)
  expect(rows(beside, 2 * MIN)[1]).toBe('      Look | 2/2')
  // one that has more to do is at work again
  expect(rows(begin(CHECKING, 'look:c', 5 * MIN), 5 * MIN)[1]).toBe('      Look | 2/3')
})

test('with little room the phases that are not at work go first, and the workflow says which one it is at', () => {
  expect(rows(CHECKING, 5 * MIN, 5)).toEqual(['  ▪ Review-loop | workflow 2/4 | 5m', '      Check | 0/2', '      ✶ Check:a | Haiku 5.5 | 1m', '      ✶ Check:b | Haiku 5.5 | 1m'])
  expect(rows(CHECKING, 5 * MIN, 4)).toEqual(['  ▪ Review-loop | workflow 2/4 · Check 0/2 | 5m', '    ✶ Check:a | Haiku 5.5 | 1m', '    ✶ Check:b | Haiku 5.5 | 1m'])
})

test('an agent the plan has no place for takes the phases away, and leaves the rows as they are without them', () => {
  expect(rows(begin(CHECKING, 'surprise', 5 * MIN), 5 * MIN)).toEqual([
    '  ▪ Review-loop | workflow 2/5 | 5m', '    ✶ Check:a | Haiku 5.5 | 1m', '    ✶ Check:b | Haiku 5.5 | 1m', '    ✶ Surprise | Haiku 5.5 | 0s',
  ])
})

test('agents that begin before their workflow is told of have their phase, and one that is stopped leaves the count', () => {
  const early = started(begin(NONE, 'look:a', 0), FLOW, NOW, [])
  expect(early.jobs.at(-1)?.run?.phases?.map(one => one.begun)).toEqual([1, 0, 0])
  expect(ended(early, 'look:a', 'stopped', NOW).jobs[0]?.run?.phases?.map(one => one.begun)).toEqual([0, 0, 0])
})

test('the phases come from the script of the call, and not from one taken up again', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  storing(on)
  let n = 0
  on('agent.list', () => ({ value: [] }) as never)
  on('tool.run', { tool: 'Workflow' }, () => ({ result: { taskId: `w${++n}`, runId: `wf_${n}`, workflowName: `flow ${n}` } }) as never)
  on('agent.spawn', (_: unknown, e: { description: string }) => ({ model: 'claude-haiku-5-5', agentId: e.description }) as never)
  const { clock, ui } = await open($, on, { context: ROOM })
  const script = `${META}phase('Look')\nawait agent('a', { label: \`look:\${1}\` })\nphase('Sum up')\nawait agent('b', { label: 'sum' })`
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  for (const more of [{}, { resumeFromRunId: 'wf_2' }]) {
    await $.tool.run({ tool: 'Workflow', script, ...more } as never)
    await $.agent.spawn({ prompt: 'x', description: `look:${n}`, subagentType: 'workflow-subagent', workflow: { runId: `wf_${n}`, agentIndex: 1 } } as never)
    await $.turn.start({ turnId: `look:${n}`, agentId: `look:${n}`, text: '' } as never)
  }
  await ui.press({ key: 'work' })
  await clock.advance(1)
  const seen = (await screenOf(ui)).flatMap(row => /(Flow \d|Look:\d|Look +0\/1|Sum up)/.exec(row)?.[1]?.replace(/ +/, ' ') ?? [])
  expect(seen).toEqual(['Flow 1', 'Look 0/1', 'Look:1', 'Sum up', 'Flow 2', 'Look:2'])
})
