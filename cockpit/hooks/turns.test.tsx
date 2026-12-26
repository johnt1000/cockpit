import { expect, test } from 'claude-code/testing'

import type { Turns } from '../types'
import { cellWidth } from './band'
import { LOCALES, MESSAGES } from './i18n'
import { messageLine, NO_TURNS, restarted, splitUsage, totalOf, unheld, withLoop, withStopped } from './spend'
import { agent, bandAt, MIN, NOW, plain, ROOM, screenOf, SLOW_MS, working } from './testing'
import { NONE, workRows } from './work'

const kept = [{ role: 'user', text: 'summary', toolUses: [], toolResults: [] }]
const usage = (input: number, written: number, read: number, output: number) => ({ input_tokens: input, cache_creation_input_tokens: written, cache_read_input_tokens: read, output_tokens: output })

test('what a request took is told apart: new, sent again as the cache was lost, and found in it', () => {
  // the first one: all of it is new
  const first = splitUsage(usage(10, 20_000, 0, 500), undefined)
  expect(first).toEqual({ fresh: 20_510, again: 0, reread: 0, held: 20_010 })
  // the next finds that and adds to it
  expect(splitUsage(usage(0, 3_000, 20_010, 100), first.held)).toEqual({ fresh: 3_100, again: 0, reread: 20_010, held: 23_010 })
  // with the cache lost, only what goes beyond the request before it is new
  expect(splitUsage(usage(0, 23_000, 0, 100), first.held)).toEqual({ fresh: 3_090, again: 20_010, reread: 0, held: 23_000 })
  // lost in part: the fixed part is found, and the rest is written once more
  expect(splitUsage(usage(0, 13_000, 10_000, 0), first.held)).toEqual({ fresh: 2_990, again: 10_010, reread: 10_000, held: 23_000 })
  // a conversation that was cut is mostly found, and never more is sent again than was sent
  expect(splitUsage(usage(0, 2_000, 5_000, 0), 90_000).again).toBe(2_000)
  // against a size that is only estimated, a little short is not a cache that was lost
  expect(splitUsage(usage(0, 9_000, 80_000, 0), 85_000, true)).toMatchObject({ fresh: 9_000, again: 0 })
  expect(splitUsage(usage(0, 90_000, 0, 0), 85_000, true)).toMatchObject({ fresh: 5_000, again: 85_000 })
  // one that failed says nothing of what the cache holds
  expect(splitUsage(usage(0, 0, 0, 0), 85_000)).toEqual({ fresh: 0, again: 0, reread: 0, held: 85_000 })
  // a server that keeps no cache lost none
  expect(splitUsage(usage(90_000, 0, 0, 100), 85_000)).toEqual({ fresh: 5_100, again: 0, reread: 85_000, held: 90_000 })
})

test('a message with hundreds of agents keeps the total, and the next one starts from nothing', () => {
  let all: Turns = NO_TURNS
  // the first of them are still at work when the last begin
  for (let i = 0; i < 300; i += 1) all = withLoop(all, `a${i}`, splitUsage(usage(0, 100, 10, 0), undefined), id => Number(id.slice(1)) < 20)
  expect(Object.keys(all.loops).length).toBe(200)
  expect([all.loops.a0?.all, all.loops.a19?.held, all.loops.a20, all.loops.other?.fresh]).toEqual([100, 110, undefined, 10_100])
  expect(totalOf(all)).toEqual({ fresh: 30_000, again: 0, reread: 3_000 })
  expect(totalOf(restarted(all))).toEqual({ fresh: 0, again: 0, reread: 0 })
  expect(restarted(all).loops.a299?.held).toBe(110)
})

test('what the message took loses whole parts on a narrow band, and is never cut', { timeoutMs: SLOW_MS }, () => {
  const all = { fresh: 272_000, again: 150_000, reread: 2_300_000 }
  const line = (columns: number, isOver = false, one = all) => messageLine(one, isOver, MESSAGES.en, columns)
  expect([line(80), line(50), line(30), line(20), line(80, true)]).toEqual([
    'this message · 272k new · +150k cached again',
    'this message · 272k new · +150k cached again',
    'this message · 272k new',
    '',
    'last message · 272k new · +150k cached again',
  ])
  // a little of the cache is lost at every turn
  expect(line(80, false, { ...all, again: 9_000 })).toBe('this message · 272k new')
  expect(line(80, false, { fresh: 0, again: 0, reread: 0 })).toBe('')
  const wrong: string[] = []
  for (const locale of LOCALES)
    for (let columns = 0; columns <= 160; columns += 1) {
      const w = { ...NONE, jobs: [agent('a', NOW), agent('b', NOW)] }
      const message = { turns: { loops: { main: all } }, isOver: false }
      const title = plain(workRows(w, new Map(), [], MESSAGES[locale], NOW, columns, 10, '✶', [], null, message).rows)[0] ?? ''
      const said = title.includes(MESSAGES[locale].message.now)
      if (cellWidth(title) > columns || (said && title.includes('…')) || (columns >= 60 && !said)) wrong.push(`${locale} ${columns} ${title}`)
    }
  expect(wrong).toEqual([])
})

test('the rows of what is at work tell what the message took, of the conversation and of each agent, until the next one', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  let next = usage(0, 0, 0, 0)
  on('turn.step', async function* (_: unknown, e: { turnId: string; index: number }) {
    yield { kind: 'stop', stopReason: 'end_turn', usage: next } as never
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: next } as never
  })
  const { clock, start, end, complete } = await working($, on, { context: { window: 400_000 } })
  const ui = await $.ui.mount(bandAt(120))
  const request = async (took: typeof next, agentId?: string) => {
    next = took
    for await (const _ of $.turn.step({ turnId: agentId ?? 't1', agentId, index: 0, model: 'claude-opus-5-5', messageCount: 1 } as never)) {
      // just drain the stream
    }
    await clock.advance(1_000)
  }
  const ask = async (turnId?: string) => {
    await $.prompt.submit({ text: 'go on', wait: false, origin: { kind: 'composer' }, turnId } as never)
    if (turnId === undefined) await $.turn.start({ turnId: 't1', text: 'go on' } as never)
  }
  const title = async () => (await screenOf(ui)).find(line => /message/.test(line))?.trim()
  const row = async () => (await screenOf(ui)).find(line => line.includes('Work a1'))?.replace(/ +/g, ' ').trim()

  await ask()
  await request(usage(0, 100_000, 0, 1_000))
  await start('a1')
  await ui.press({ key: 'work' })
  await request(usage(0, 4_000, 100_000, 1_000))
  expect(await title()).toBe('this message · 106k new')
  // an agent with a long prompt read from the cache is not one that spent much
  await request(usage(0, 9_000, 150_000, 1_000), 'a1')
  expect(await title()).toBe('this message · 116k new')
  expect(await row()).toMatch(/ 10k$/)
  // the engine's own loop is in the total, and has no row
  await request(usage(0, 2_000, 0, 0), 'fork')
  expect(await title()).toBe('this message · 118k new')
  expect((await screenOf(ui)).some(line => line.includes('fork'))).toBe(false)
  // typed over the turn, it goes into it
  await ask('t1')
  await request(usage(0, 110_000, 0, 0))
  expect(await title()).toBe('this message · 124k new · +104k cached again')
  // a turn that nobody asked for goes on with the same count, right after as well
  await complete('answer')
  await $.turn.start({ turnId: 't1b', text: '<task-notification>' } as never)
  expect(await title()).toBe('this message · 124k new · +104k cached again')
  await complete('answer')
  await end('a1')
  expect(await title()).toBe('last message · 124k new · +104k cached again')
  await clock.advance(2 * MIN)
  // long after all was over the rows are open still, with what the agent took
  expect((await screenOf(ui)).some(line => line.includes('1 agent finished'))).toBe(true)
  await $.turn.start({ turnId: 't2', text: '' } as never)
  await start('a1')
  await clock.advance(1_000)
  expect(await row()).toMatch(/ 10k$/)
  await ask()
  expect(await title()).toBe(undefined)
  // only the title starts over: the agent has what it took since it began
  expect(await row()).toMatch(/ 10k$/)
  await request(usage(0, 1_000, 110_000, 0))
  expect(await title()).toBe('this message · 1k new')
  // one short word is in the words of any other turn
  await $.prompt.submit({ text: 'a', wait: true, origin: { kind: 'composer' }, turnId: 't1' } as never)
  await complete('answer')
  await $.turn.start({ turnId: 't2b', text: 'An agent is done' } as never)
  expect(await title()).toMatch(/1k new$/)
  // typed over the turn and left waiting, it opens the next one
  await $.prompt.submit({ text: 'and then this', wait: true, origin: { kind: 'composer' }, turnId: 't1' } as never)
  await complete('answer')
  await $.turn.start({ turnId: 't3', text: 'an earlier one\nand then this' } as never)
  expect(await title()).toBe(undefined)
  await ui.unmount()
})

test('a conversation brought back has none of it as new, a summary starts it again, and a /clear leaves nothing', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  let next = usage(0, 120_000, 0, 0)
  on('turn.step', async function* (_: unknown, e: { turnId: string; index: number }) {
    yield { kind: 'stop', stopReason: 'end_turn', usage: next } as never
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: next } as never
  })
  on('session.compact', () => ({ messages: kept, tokensAfter: 10_000, usage: usage(0, 1_000, 120_000, 3_000) }) as never)
  const { clock, step } = await working($, on, { context: ROOM })
  const ui = await $.ui.mount(bandAt(120))
  const title = async () => (await screenOf(ui)).find(line => /message/.test(line))?.trim()
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await ui.press({ key: 'work' })
  await step()
  await clock.advance(1)
  // 100k of it was there before
  expect(await title()).toBe('this message · 20k new · +100k cached again')
  await $.session.compact({ trigger: 'manual', messages: kept } as never)
  await clock.advance(1)
  // the summary: 1k of instructions and 3k written
  expect(await title()).toBe('this message · 24k new · +100k cached again')
  next = usage(0, 11_000, 15_000, 0)
  await step()
  await clock.advance(1)
  expect(await title()).toBe('this message · 35k new · +100k cached again')
  await $.session.end({ reason: 'clear' } as never)
  await ui.press({ key: 'work' })
  await clock.advance(1)
  expect(await title()).toBe(undefined)
  await ui.unmount()
})

// Requests of the conversation and of agents, each with what it took.
async function counting($: any, on: any, options: object = {}) {
  let next = usage(0, 0, 0, 0)
  on('turn.step', async function* (_: unknown, e: { turnId: string; index: number }) {
    yield { kind: 'stop', stopReason: 'end_turn', usage: next } as never
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: next } as never
  })
  const base = await working($, on, options)
  const ui = await $.ui.mount(bandAt(120))
  const request = async (took: typeof next, agentId?: string) => {
    next = took
    for await (const _ of $.turn.step({ turnId: agentId ?? 't1', agentId, index: 0, model: 'claude-opus-5-5', messageCount: 1 } as never)) {
      // just drain the stream
    }
    await base.clock.advance(1_000)
  }
  const line = async (word: RegExp) => (await screenOf(ui)).find(one => word.test(one))?.replace(/ +/g, ' ').trim()
  return { ...base, ui, request, line }
}

test('a command that opens no turn leaves the count alone, and so does a turn of its own a minute later', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const { clock, ui, request, line } = await counting($, on, { context: { window: 400_000 } })
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await request(usage(0, 30_000, 0, 0))
  await ui.press({ key: 'work' })
  await clock.advance(1)
  await $.prompt.submit({ text: '/cost', wait: false, origin: { kind: 'composer' } } as never)
  await clock.advance(MIN)
  await $.turn.start({ turnId: 't2', text: '' } as never)
  expect(await line(/message/)).toMatch(/30k new/)
  await $.prompt.submit({ text: 'go on', wait: false, origin: { kind: 'composer' } } as never)
  await clock.advance(MIN - 1_000)
  await $.turn.start({ turnId: 't3', text: 'go on' } as never)
  expect(await line(/message/)).toBe(undefined)
  await ui.unmount()
})

test('an agent over a /clear keeps what its cache holds and what it took, and none of that is of the new conversation', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const { clock, ui, request, line, start, session } = await counting($, on, { context: { window: 400_000 } })
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await start('a1')
  await start('a2')
  await request(usage(0, 60_000, 0, 0), 'a1')
  await $.turn.complete({ turnId: 'a2', agentId: 'a2', reason: 'answer', answer: '', durationMs: 1 } as never)
  session.leave = async () => undefined
  await $.session.end({ reason: 'clear', sessionId: 's1' } as never)
  await ui.press({ key: 'work' })
  await clock.advance(1)
  expect(await line(/message/)).toBe(undefined)
  expect(await line(/Work a1/)).toMatch(/ 60k$/)
  // its cache is lost: nothing of that is new
  await request(usage(0, 61_000, 0, 0), 'a1')
  expect(await line(/message/)).toMatch(/message · 1k new · \+60k cached again$/)
  expect(await line(/Work a1/)).toMatch(/ 61k$/)
  await ui.unmount()
})

// The kit loads no conversation, so that this is asked for at a rewind is looked at in the real Claude Code, in its part of the walk.
test('after a rewind the size of the shorter conversation is what the cache should hold', () => {
  const before: Turns = { loops: { main: { fresh: 5, again: 0, reread: 0, held: 200_000, all: 5 }, a1: { fresh: 1, again: 0, reread: 0, held: 9_000, all: 1 } } }
  const after = unheld(before)
  expect([after.loops.main?.held, after.loops.main?.fresh, after.loops.a1?.held]).toEqual([undefined, 5, 9_000])
  expect(unheld(NO_TURNS)).toEqual(NO_TURNS)
})

test('an agent lost from sight and found again ends with what it took', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  let alive: object[] = []
  on('agent.list', () => ({ value: alive }) as never)
  const { clock, ui, request, line, start, end } = await counting($, on, { context: { window: 400_000 } })
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  const a1 = { id: 'a1', status: 'running', label: 'Work a1', model: 'claude-haiku-5-5', startTime: NOW }
  alive = [a1]
  await start('a1')
  await request(usage(0, 40_000, 0, 0), 'a1')
  alive = []
  await clock.advance(31_000)
  alive = [a1]
  await ui.press({ key: 'work' })
  await clock.advance(1)
  expect(await line(/Work a1/)).toMatch(/ 40k$/)
  await end('a1')
  expect(await line(/Work a1/)).toMatch(/^✓ .* 40k$/)
  await ui.unmount()
})

// ---------- the agents that are over ----------

const loop = (fresh: number, more: object = {}) => ({ fresh, again: 0, reread: 0, ...more })
// five agents started together, and only one is still at work: the others left their rows long ago
const REVIEW: Turns = {
  loops: {
    main: loop(50_000),
    fork: loop(1_000),
    security: loop(217_000, { agents: 1 }),
    ux: loop(146_000, { agents: 1 }),
    arch: loop(230_000, { agents: 1 }),
    bug: loop(198_000, { agents: 1 }),
    perf: loop(144_000, { agents: 1 }),
  },
}
const PERF = { ...NONE, jobs: [agent('perf', NOW - 6 * MIN)] }
const said = (turns: Turns, w = PERF, here: Parameters<typeof workRows>[9] = null) =>
  plain(workRows(w, new Map(), [], MESSAGES.en, NOW, 100, 14, '✶', [], here, { turns, isOver: false }).rows).map(line => line.replace(/ +/g, ' ').trim())

test('the agents that have left their rows stay as one, with what they took, and the figures add up to that of the message', () => {
  const rows = said(REVIEW)
  expect(rows[0]).toBe('this message · 986k new')
  expect(rows.slice(2)).toEqual(['✓ 4 of 5 agents finished 791k', 'This session 51k'])
  // with the conversation at work it has its row at the top, and no second one
  const own = said(REVIEW, PERF, { model: null, startedAt: NOW - 7 * MIN, pulse: { doing: null, since: NOW, tokens: 0, out: 0 } })
  expect(own.filter(line => /this session/i.test(line))).toEqual(['✶ This session thinking 7m 50k'])
  // with all of them over there is nothing to be the rest of
  expect(said(REVIEW, NONE)).toContain('✓ 5 agents finished 935k')
})

test('one that was stopped did not finish, and one that failed has a row of its own', () => {
  expect(said(withStopped(REVIEW, 'arch'))).toContain('✓ 3 of 5 agents finished 791k')
  const failed = { ...PERF, failed: [{ id: 'arch', kind: 'agent' as const, label: 'arch', at: NOW, tokens: 230_000 }] }
  expect(said(REVIEW, failed)).toContain('✓ 3 of 5 agents finished 561k')
})

test('while each agent that is over still has its row, no row puts them together', () => {
  const done = (id: string) => ({ id, kind: 'agent' as const, label: id, at: NOW - 30_000, tokens: 100_000 })
  const two: Turns = { loops: { a: loop(100_000, { agents: 1 }), b: loop(100_000, { agents: 1 }) } }
  expect(said(two, { ...NONE, done: [done('a'), done('b')] }).some(line => /agents? finished/.test(line))).toBe(false)
  // once one of them has left, those still shown stand under the row of all of them
  const view = plain(workRows({ ...NONE, done: [done('b')] }, new Map(), [], MESSAGES.en, NOW, 100, 14, '✶', [], null, { turns: two, isOver: true }).rows)
  expect(view.slice(1).map(line => line.replace(/(?<=\S) +/g, ' '))).toEqual([expect.stringMatching(/^ {2}✓ 2 agents finished 200k$/), expect.stringMatching(/^ {4}✓ B finished /)])
})

test('a loop keeps that it is of an agent from one message to the next, and the agents of long ago are still counted', () => {
  const one = splitUsage(usage(0, 100, 10, 0), undefined)
  const two = withLoop(withLoop(NO_TURNS, 'a', one, () => true, true), 'a', one)
  expect(two.loops.a?.agents).toBe(1)
  expect(restarted(two).loops.a).toMatchObject({ fresh: 0, agents: 1 })
  // one that was stopped and is at work again is not stopped any more
  expect(withLoop(withStopped(two, 'a'), 'a', one).loops.a?.isStopped).toBe(undefined)
  let many: Turns = NO_TURNS
  for (let i = 0; i < 300; i += 1) many = withLoop(many, `a${i}`, one, () => false, true)
  expect(Object.values(many.loops).reduce((n, it) => n + (it.agents ?? 0), 0)).toBe(300)
  expect(Object.keys(restarted(many).loops).length).toBe(199)
})

test('an agent that was stopped is not counted with those that finished', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const took = usage(0, 9_000, 0, 1_000)
  on('turn.step', async function* (_: unknown, e: { turnId: string; index: number }) {
    yield { kind: 'stop', stopReason: 'end_turn', usage: took } as never
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: took } as never
  })
  const { clock, start, end } = await working($, on, { context: { window: 400_000 } })
  const ui = await $.ui.mount(bandAt(120))
  await $.prompt.submit({ text: 'go on', wait: false, origin: { kind: 'composer' } } as never)
  await $.turn.start({ turnId: 't1', text: 'go on' } as never)
  for (const id of ['a1', 'a2', 'a3']) {
    await start(id)
    for await (const _ of $.turn.step({ turnId: id, agentId: id, index: 0, model: 'claude-opus-5-5', messageCount: 1 } as never)) {
      // just drain the stream
    }
  }
  await end('a1')
  await end('a2', 'aborted')
  await clock.advance(2 * MIN)
  await ui.press({ key: 'work' })
  await clock.advance(1)
  expect((await screenOf(ui)).find(line => line.includes('agents finished'))?.replace(/ +/g, ' ').trim()).toBe('✓ 1 of 3 agents finished 20k')
  await ui.unmount()
})
