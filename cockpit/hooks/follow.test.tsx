import { expect, test } from 'claude-code/testing'

import type { Peer, Rhythm, UsageWindow } from '../types'
import { fit, lensRows } from './lens'
import { MESSAGES } from './i18n'
import { forecast } from './pace'
import { answering, breakdown, five, HOUR, limits, MIN, NOW, open, peer, reading, ROOM, screenOf, slotsOf, SLOW_MS, storing, week, working } from './testing'

// What the band goes on telling while nothing happens but the time, and what a turn leaves for the next one. Each of these was broken on purpose
// with every other test green.

const STILL = { options: { animations: false }, timeoutMs: SLOW_MS }
const lineOf = async (ui: any): Promise<string> => ((await screenOf(ui)).at(-1) ?? '').replace(/\u00a0/g, ' ')
const others = (on: any) => {
  on('session.id', () => ({ value: 'mine' }))
  on('session.root', () => ({ value: '/home/me/cockpit' }))
  on('session.info', () => ({ value: { transcriptPath: '', state: { status: 'idle' } } }) as never)
}

test('two workflows at once have each its own agents, and one that ends takes along no agent of the other', STILL, async ($, on) => {
  storing(on)
  let n = 0
  on('agent.list', () => ({ value: [] }) as never)
  on('tool.run', { tool: 'Workflow' }, () => ({ result: { taskId: `w${++n}`, runId: `wf_${n}`, workflowName: `flow ${n}` } }) as never)
  const { clock, ui, text } = await working($, on, { context: ROOM })
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  for (const run of [1, 2]) {
    await $.tool.run({ tool: 'Workflow', script: '' } as never)
    for (const id of [`a${run}`, `b${run}`]) {
      await $.agent.spawn({ prompt: id, description: `look ${id}`, subagentType: 'workflow-subagent', workflow: { runId: `wf_${run}`, agentIndex: 1 } } as never)
      await $.turn.start({ turnId: id, agentId: id, text: '' } as never)
    }
  }
  await ui.press({ key: 'work' })
  await clock.advance(1)
  const rows = (await screenOf(ui)).map(row => /(Flow \d +workflow \d\/\d|Look [ab]\d)/.exec(row)?.[1]?.replace(/ +/g, ' ')).filter(Boolean)
  expect(rows).toEqual(['Flow 1 workflow 0/2', 'Look a1', 'Look b1', 'Flow 2 workflow 0/2', 'Look a2', 'Look b2'])
  await $.session.append({ door: 'queue', message: { role: 'user', content: [{ type: 'text', text: '<task-notification>\n<task-id>w1</task-id>\n<status>killed</status>\n</task-notification>' }] } } as never)
  expect(await text(/^×/)).toBe('×2')
})

test('an agent that went on with another model has that one when it is woken again', STILL, async ($, on) => {
  storing(on)
  on('turn.step', async function* (_: unknown, e: { turnId: string; index: number }) {
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as never
  })
  const { clock, ui, start, end } = await working($, on, { context: ROOM })
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await start('a1')
  for await (const _ of $.turn.step({ turnId: 'a1', agentId: 'a1', index: 0, model: 'claude-sonnet-5-6', messageCount: 1 } as never)) {
    // just drain the stream
  }
  await end('a1')
  await $.turn.start({ turnId: 'a1b', agentId: 'a1', text: '' } as never)
  await ui.press({ key: 'work' })
  await clock.advance(1)
  expect((await screenOf(ui)).find(row => /✶ Work a1/.test(row))).toMatch(/Sonnet 5\.6/)
})

test('the turns left before a compaction are told once three of them have said what they add', STILL, async ($, on) => {
  storing(on)
  let total = 280_000
  on('turn.step', answering(() => total))
  const { ui, step, complete, session } = await open($, on, { context: { tokens: total, window: 400_000, percent: 70, breakdown: limits(400_000, 340_000) } })
  for (let i = 0; i < 4; i += 1) {
    total += 10_000
    session.context = { tokens: total, window: 400_000, percent: Math.round(total / 4_000), breakdown: limits(400_000, 340_000) }
    await $.turn.start({ turnId: 't1', text: 'hi' } as never)
    await step()
    await complete('answer')
  }
  expect(await lineOf(ui)).toMatch(/↓20k · ~2 turns/)
})

for (const isAnimated of [true, false])
  test(`how long another session has waited goes up with this one at rest, with the animations ${isAnimated ? 'on' : 'off'}`, { ...STILL, options: { animations: isAnimated } }, async ($, on) => {
    const held = storing(on, { 'live:x': peer('api', { status: 'waiting', since: NOW - 4 * MIN }) })
    others(on)
    const { clock, ui } = await open($, on, { context: ROOM })
    const keep = async (ms: number) => {
      for (let gone = 0; gone < ms; gone += 20_000) {
        ;(held['live:x'] as Peer).at = await clock.now()
        await clock.advance(20_000)
      }
    }
    await keep(20_000)
    expect(await lineOf(ui)).toMatch(/◆ api 4m/)
    await keep(3 * MIN)
    expect(await lineOf(ui)).toMatch(/◆ api 7m/)
  })

for (const isAnimated of [true, false])
  test(`the notice of a quota ${isAnimated ? 'comes with one pass of light over its item' : 'moves nothing with the animations off'}`, { options: { animations: isAnimated }, timeoutMs: SLOW_MS }, async ($, on) => {
    storing(on, { told: [] })
    const played: string[] = []
    on('state.set', { plugin: 'cockpit', key: 'effects' }, (_: unknown, e: { value: { kind: string; id: string }[] }, next: any) => {
      for (const one of e.value) if (one.kind === 'glint') played.push(one.id)
      return next(e)
    })
    const { toasts, clock } = await open($, on, { context: ROOM })
    await reading($, [five(68), week(40)])
    await reading($, [five(92), week(40)])
    await clock.advance(1_000)
    expect(toasts.length).toBe(1)
    expect([...new Set(played)]).toEqual(isAnimated ? ['five_hour'] : [])
  })

test('the agents that go on over a /clear have their time go up under the new conversation', STILL, async ($, on) => {
  storing(on)
  const { ui, clock, start, session } = await working($, on, { context: ROOM })
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await start('a1')
  await clock.advance(2 * MIN)
  session.leave = () => $.session.end({ reason: 'clear', sessionId: 's1' } as never)
  await $.session.load({} as never).catch(() => null)
  const at = async () => /×1 (\d+)m/.exec(await lineOf(ui))?.[1]
  const before = Number(await at())
  await clock.advance(3 * MIN)
  expect(Number(await at()) - before).toBe(3)
})

test('the open rows of the context have what the turn brought as it ends', STILL, async ($, on) => {
  storing(on)
  const parts = (tools: number) => ({ tokens: 60_000 + tools, window: 400_000, percent: Math.round((60_000 + tools) / 4_000), breakdown: breakdown({ tools, messages: 20_000, attachments: 5_000 }) })
  const { ui, clock, session, complete } = await open($, on, { context: parts(20_000) })
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await ui.press({ key: 'context' })
  await clock.advance(1)
  const tools = async () => /█ tools +~(\d+)k/.exec((await screenOf(ui)).join('\n'))?.[1]
  const before = Number(await tools())
  session.context = parts(90_000)
  await complete('answer')
  await clock.advance(1)
  expect(Number(await tools()) > before).toBe(true)
})

test('a line that is cut keeps all that stands before the cut', () => {
  const line = fit([{ text: 'Opus ' }, { text: 'and ' }, { text: 'Sonnet' }], 12)
  expect(line.map(one => one.text)).toEqual(['Opus ', 'and ', 'So…'])
})

test('the free part of the bar of the context is gray, with automatic compaction and without', () => {
  const lens = { parts: { fixed: 30_000, attachments: 0, messages: 10_000, tools: 20_000 }, tops: { tools: [], fixed: [] }, window: 400_000 }
  for (const compactAt of [null, 340_000]) {
    const [bar = []] = lensRows({ ...lens, compactAt }, MESSAGES.en, 80, 7)
    expect(bar.filter(one => /^·+$/.test(one.text)).every(one => one.isDim === true)).toBe(true)
  }
})

test('a day and a half before its reset a week on course for a tenth too much is warned of, and with days ahead it is not', () => {
  const rhythm: Rhythm = { since: 0, slots: slotsOf(NOW - 168 * HOUR, NOW, () => true) }
  const of = (percentUsed: number, hoursLeft: number): UsageWindow => ({ kind: 'seven_day', percentUsed, resetsAt: new Date(NOW + hoursLeft * HOUR).toISOString() })
  const [close, far] = [forecast(of(90, 34), NOW, rhythm), forecast(of(56, 84), NOW, rhythm)]
  for (const { end } of [close, far]) expect(Math.round(end ?? 0)).toBeGreaterThan(110)
  expect([close.out === null, far.out === null]).toEqual([false, true])
})

test('a wake-up still has its delay told after a /clear', STILL, async ($, on) => {
  storing(on)
  const { ui, clock, session } = await working($, on, { context: ROOM })
  const at = new Date(NOW + 30 * MIN)
  await $.classic.Stop({ background_tasks: [], session_crons: [{ id: 'c1', schedule: `${at.getMinutes()} ${at.getHours()} * * *`, recurring: true, prompt: 'x' }] } as never)
  expect(await lineOf(ui)).toMatch(/☾/)
  session.leave = () => $.session.end({ reason: 'clear', sessionId: 's1' } as never)
  await $.session.load({} as never).catch(() => null)
  await clock.advance(34 * MIN)
  expect(await lineOf(ui)).toMatch(/☾ .*\+\dm/)
})
