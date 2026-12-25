import { expect, test } from 'claude-code/testing'

import type { Peer, Work } from '../types'
import { MESSAGES } from './i18n'
import { spanWidth } from './lens'
import { livePeers, readPeer, waitersOf } from './peers'
import { agent, bandAt, doing, five, focusing, FULL, MIN, NOW, open, peer, plain, reading, ROOM, screenOf, SLOW_MS, storing, week, working } from './testing'
import { NONE, workRows } from './work'
import type { Here } from './work'

// What needs the person: the sessions that wait, failed or finished, and what of it goes first.

// with the animations off, minutes of a turn cost the test little
const STILL = { options: { animations: false }, timeoutMs: SLOW_MS }

const session = (on: any, id: () => string = () => 'mine', isScreenReader = false) => {
  on('session.id', () => ({ value: id() }))
  on('session.root', () => ({ value: '/home/me/cockpit' }))
  on('session.info', () => ({ value: { transcriptPath: '', isScreenReader, state: { status: 'idle' } } }) as never)
}

// A session whose turns the test drives, with the line it writes for the others.
type Focus = 'focused' | 'blurred' | 'unknown'
const driven = async ($: any, on: any, seen: { focus: Focus }, held = storing(on)) => {
  session(on)
  focusing(on, () => seen.focus)
  const base = await working($, on, { context: ROOM })
  const ask = (text = 'go on', kind = 'composer') => $.prompt.submit({ text, wait: false, origin: { kind } } as never)
  const begin = async () => {
    await $.session.state({ status: 'busy' } as never)
    await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  }
  const finish = async (reason = 'answer', status = 'idle') => {
    await base.complete(reason)
    await $.session.state({ status } as never)
    await base.clock.advance(2_100)
  }
  const turn = async (ms: number, reason = 'answer') => {
    await ask()
    await begin()
    await base.clock.advance(ms)
    await finish(reason)
  }
  return { ...base, ask, begin, finish, turn, mine: () => held['live:mine'] as Peer | undefined }
}
const lineOf = (one: Peer | undefined) => one && [one.status, one.isInTurn, one.agents]
const FINISHED = ['finished', false, 0]

// ---------- a session tells that it has finished ----------

test('a session that ends well with the person elsewhere says so, and one the person is at does not', STILL, async ($, on) => {
  const seen: { focus: Focus } = { focus: 'focused' }
  const { turn, mine } = await driven($, on, seen)
  await turn(2 * MIN)
  expect(mine()).toBe(undefined)
  seen.focus = 'blurred'
  await turn(5_000)
  expect(lineOf(mine())).toEqual(FINISHED)
  // stopped by the person, who was there to do it
  await turn(2 * MIN, 'aborted')
  expect(mine()).toBe(undefined)
  await turn(5_000, 'error')
  expect(mine()).toMatchObject({ status: 'waiting', isInTurn: false })
})

test('where the terminal does not say who looks at it, only a turn of a minute or more is told as finished', STILL, async ($, on) => {
  const { turn, mine } = await driven($, on, { focus: 'unknown' })
  await turn(50_000)
  expect(mine()).toBe(undefined)
  await turn(MIN)
  expect(lineOf(mine())).toEqual(FINISHED)
})

test('it stays for half an hour, and leaves once the person is back or writes there', STILL, async ($, on) => {
  const seen: { focus: Focus } = { focus: 'blurred' }
  const { turn, mine, ask, clock } = await driven($, on, seen)
  await turn(5_000)
  const since = mine()?.since ?? 0
  await clock.advance(29 * MIN)
  expect(mine()).toMatchObject({ status: 'finished', since })
  // renewed all the while: the others drop a line that grows old
  expect((await clock.now()) - (mine()?.at ?? 0) < 40_000).toBe(true)
  await clock.advance(MIN + 30_000)
  expect(mine()).toBe(undefined)

  await turn(5_000)
  seen.focus = 'focused'
  await clock.advance(7_200)
  expect(mine()).toBe(undefined)

  seen.focus = 'blurred'
  await turn(5_000)
  // a notice is not the person, and a command of theirs is
  await ask('<task-notification>', 'task-notification')
  await clock.advance(2_100)
  expect(lineOf(mine())).toEqual(FINISHED)
  await ask('/usage')
  await clock.advance(2_100)
  expect(mine()).toBe(undefined)
})

test('with agents or a workflow left at work it has not finished yet, and a command left running holds nothing back', STILL, async ($, on) => {
  on('tool.run', { tool: /^Workflow$/ }, () => ({ result: { taskId: 'w1', runId: 'wf_1', workflowName: 'review-loop' } }) as never)
  const { ask, begin, finish, start, end, mine, clock } = await driven($, on, { focus: 'blurred' })
  await ask()
  await begin()
  await start('a1')
  await $.tool.run({ tool: 'Bash', command: 'make', description: 'Build', run_in_background: true } as never)
  await finish('answer', 'busy')
  expect(lineOf(mine())).toEqual(['busy', false, 1])
  await end('a1')
  await $.session.state({ status: 'idle' } as never)
  await clock.advance(2_100)
  expect(lineOf(mine())).toEqual(FINISHED)

  await ask()
  await begin()
  await $.tool.run({ tool: 'Workflow', script: 'x' } as never)
  await finish()
  // at work, and not finished
  expect(lineOf(mine())).toEqual(['busy', false, 0])
  await $.session.append({ door: 'queue', origin: { kind: 'engine' }, uuid: 'q1', message: { type: 'user', role: 'user', content: [{ type: 'text', text: '<task-notification>\n<task-id>w1</task-id>\n<status>completed</status>' }] } } as never)
  await clock.advance(2_100)
  expect(lineOf(mine())).toEqual(FINISHED)
})

test('one that finished and was woken by itself is still told as finished after a short turn', STILL, async ($, on) => {
  const { turn, begin, finish, mine, clock } = await driven($, on, { focus: 'unknown' })
  await turn(2 * MIN)
  const first = mine()?.since ?? 0
  await begin()
  await clock.advance(3_000)
  expect(mine()?.status).toBe('busy')
  await finish()
  expect(lineOf(mine())).toEqual(FINISHED)
  expect((mine()?.since ?? 0) > first).toBe(true)
})

test('a reload keeps the word that it has finished, and since when', async ($, on) => {
  const since = NOW - 3 * MIN
  const held = storing(on, { 'live:mine': peer('cockpit', { at: NOW - 10_000, status: 'finished', since, isInTurn: false }) })
  session(on)
  focusing(on, () => 'blurred')
  const { clock } = await open($, on, { context: ROOM })
  await clock.advance(2_100)
  expect(held['live:mine']).toMatchObject({ status: 'finished', since, at: NOW + 2_000 })
})

test('a session of an older version takes the line of one that finished for that of a killed one, and it is written again', STILL, async ($, on) => {
  const held = storing(on)
  const { turn, clock } = await driven($, on, { focus: 'blurred' }, held)
  await turn(5_000)
  const line = held['live:mine'] as Peer
  expect(lineOf(line)).toEqual(FINISHED)
  // what 0.16.1 and 0.21.1 do as they open: they delete the lines they cannot read, and the word is new to them
  delete held['live:mine']
  await clock.advance(MIN)
  expect(held['live:mine']).toMatchObject({ status: 'finished', since: line.since })
  expect(readPeer(line)).toEqual(line)
  expect(readPeer({ ...line, status: 'over' })).toBe(null)
})

// ---------- each state with its own sign ----------

const waits = (name: string, minutes: number, more: Partial<Peer> = {}) => peer(name, { status: 'waiting', since: NOW - minutes * MIN, ...more })
const failed = (name: string, minutes: number, more: Partial<Peer> = {}) => waits(name, minutes, { failedAt: NOW - minutes * MIN, isInTurn: false, ...more })
const finished = (name: string, minutes: number, more: Partial<Peer> = {}) => peer(name, { status: 'finished', since: NOW - minutes * MIN, isInTurn: false, ...more })

test('the band has room for one kind, the most pressing: ◆ over ✗ over ✓, each with its color', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const held = storing(on, { 'live:a': waits('api', 4), 'live:b': failed('web', 6), 'live:c': finished('docs', 8), 'live:d': finished('cms', 3) })
  session(on)
  const { clock } = await working($, on, { context: ROOM })
  await reading($, [five(10, 4), week(35)])
  const ui = await $.ui.mount(bandAt(160))
  const shown = async () => {
    await clock.advance(5_100)
    return (await ui.findAll({ type: 'Text', text: /^[◆✗✓]/ })).map((one: any) => [one.text, one.props.color])
  }
  expect(await shown()).toEqual([['◆ api 4m', 'warning']])
  delete held['live:a']
  expect(await shown()).toEqual([['✗ web 6m', 'error']])
  delete held['live:b']
  // lit, and no alert
  expect(await shown()).toEqual([['✓2 8m', 'text']])
  delete held['live:c']
  expect(await shown()).toEqual([['✓ cms 3m', 'text']])
  // half an hour later it is no news, whoever still says so
  held['live:d'] = finished('cms', 31)
  expect(await shown()).toEqual([])
  await ui.unmount()
})

test('with the quota used up a failure stays quiet, and one that finished is told', () => {
  expect(waitersOf([failed('web', 1), finished('docs', 2)], NOW, true).map(one => one.name)).toEqual(['docs'])
  expect(waitersOf([failed('web', 1), finished('docs', 2)], NOW, false).map(one => one.name)).toEqual(['web'])
  const isHeld = failed('web', 1, { freeAt: NOW + MIN })
  expect(waitersOf([isHeld], NOW, false)).toEqual([])
  // it has nothing for the person until then: after those that do, before those at work
  expect(livePeers([peer('busy'), isHeld, finished('docs', 2), failed('cli', 1), waits('api', 1)], NOW).map(one => one.name)).toEqual(['api', 'cli', 'docs', 'web', 'busy'])
})

test('one light crosses the band for each that comes, and none for one that a more pressing one had covered', { timeoutMs: SLOW_MS }, async ($, on) => {
  const held = storing(on, { 'live:d': finished('docs', 1) })
  session(on)
  let glints = 0
  on('state.set', (_: unknown, e: { key: string; value?: unknown }, next: any) => {
    if (e.key === 'effects' && JSON.stringify(e.value ?? '').includes('"waiting"')) glints += 1
    return next(e)
  })
  const { clock } = await working($, on, { context: ROOM })
  const during = async () => {
    glints = 0
    await clock.advance(10_000)
    return glints
  }
  // it was there as this one opened
  expect(glints).toBe(1)
  expect(await during()).toBe(0)
  held['live:a'] = waits('api', 0, { at: await clock.now() })
  expect(await during()).toBe(1)
  delete held['live:a']
  expect(await during()).toBe(0)
  held['live:b'] = finished('cms', 0, { at: await clock.now() })
  expect(await during()).toBe(1)
})

test('on a narrow band the sign and the number are left, at every width and in every state', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const held = storing(on)
  session(on)
  const { clock } = await working($, on, { context: { tokens: 248_000, window: 400_000, percent: 62 } })
  await reading($, [five(62, 2), week(45)])
  for (const [sign, one] of [['◆', waits('storefront', 4)], ['✗', failed('storefront', 4)], ['✓', finished('storefront', 4)]] as const) {
    held['live:a'] = { ...one, at: await clock.now() }
    await clock.advance(31_000)
    for (const columns of [60, 75, 80, 100, 160]) {
      const ui = await $.ui.mount(bandAt(columns))
      const lines = (await screenOf(ui)).filter(line => line.trim() !== '')
      expect(`${columns} ${lines.length} ${lines[0]}`).toMatch(new RegExp(`^${columns} 1 .*${sign}(1| storefront)( \\dm)? `))
      await ui.unmount()
    }
  }
})

test('the row of a session that has finished says when', () => {
  // with nothing at work here nor there, the row says it all and has no title
  const [row] = plain(workRows(NONE, new Map(), [finished('api', 8)], MESSAGES.en, NOW, 100, 10).rows)
  expect(row).toMatch(/✓ api +Opus 5\.5 +finished \d\d:\d\d.* 8m$/)
})

// ---------- what a session waits for ----------

test('what it waits for crosses to the others as one of two words, and never as what is asked', { timeoutMs: SLOW_MS }, async ($, on) => {
  const { mine, clock } = await driven($, on, { focus: 'blurred' })
  const asked = async (waitingFor: string) => {
    await $.session.state({ status: 'waiting', waitingFor, question: 'made-up words' } as never)
    await clock.advance(2_100)
    const { asks, since } = mine() ?? {}
    expect(JSON.stringify(mine())).not.toMatch(/made-up|prompt|proposal|request|input/)
    return [asks, since]
  }
  const [first, since] = await asked('permission prompt')
  expect(first).toBe('permission')
  // of one question after another it says the last, and since when it waits
  expect(await asked('input needed')).toEqual(['answer', since])
  expect(await asked('goal proposal')).toEqual(['answer', since])
  expect(await asked('worker request')).toEqual([undefined, since])
  await $.session.state({ status: 'busy' } as never)
  await clock.advance(2_100)
  expect(mine()).toMatchObject({ status: 'busy' })
  expect(mine()?.asks).toBe(undefined)
})

test('the rows say what is asked for, and with neither known that it waits, in every language', () => {
  for (const t of Object.values(MESSAGES)) {
    const words = (more: Partial<Peer>) => plain(workRows(NONE, new Map(), [waits('api', 4, more)], t, NOW, 75, 10).rows).at(-1) ?? ''
    expect(words({ asks: 'permission' })).toContain(` ${t.needs.permission} `)
    expect(words({ asks: 'answer' })).toContain(` ${t.needs.answer} `)
    expect(words({})).toContain(` ${t.work.waiting} `)
  }
  expect([MESSAGES.en.needs.permission, MESSAGES.en.needs.answer]).toEqual(['asks for permission', 'waits for your answer'])
  // a word of a later version costs the session nothing
  expect(readPeer({ ...waits('api', 4), asks: 'money' })).toEqual(waits('api', 4))
})

// ---------- the order of the rows ----------

const ALL: Work = {
  ...NONE,
  failed: [{ id: 'f', kind: 'agent', label: 'check the api', at: NOW - MIN }],
  jobs: [
    { id: 'm', kind: 'monitor', label: 'Watch the log', startedAt: NOW - 60 * MIN },
    { id: 's', kind: 'shell', label: 'Dev server', startedAt: NOW - 50 * MIN },
    agent('alone', NOW - 40 * MIN),
    agent('of the flow', NOW - 2 * MIN, { runId: 'wf_1' }),
    { id: 'w', kind: 'workflow', label: 'review-loop', startedAt: NOW - 3 * MIN, runId: 'wf_1' },
    agent('stuck', NOW - 30 * MIN),
  ],
  done: [{ id: 'd', kind: 'agent', label: 'over', at: NOW - 5_000 }],
}
const STEPS = new Map([['stuck', doing('Read a.ts', NOW - 20 * MIN)], ['alone', doing(null, NOW, 30_000)], ['of the flow', doing(null, NOW)]])
const HERE: Here = { model: 'claude-opus-5-5', startedAt: NOW - 7 * MIN, pulse: { ...doing('Bash Run the tests', NOW - 2 * MIN), tokens: 0 } }
const SESSIONS = livePeers([peer('busy'), failed('held', 1, { freeAt: NOW + MIN }), finished('docs', 2), failed('cli', 1), waits('api', 1)], NOW)
const rowsOf = (w: Work, peers: Peer[], columns: number, rows: number, here: Here | null = HERE, t = MESSAGES.en) => workRows(w, STEPS, peers, t, NOW, columns, rows, '✶', [{ at: NOW + 60 * MIN }], here)
// an agent of a workflow stands under it, two cells further in
const nameIn = (line: string) => /^ {2}(?: {2})*(\S) (.+?)(?: {2,}|$)/.exec(line)?.slice(1).join(' ')

test('the rows answer what needs the person, what is at work and what is over, in that order', () => {
  const view = rowsOf(ALL, SESSIONS, 120, 20)
  const lines = plain(view.rows)
  expect(lines[0]).toBe('  3 agents · 1 workflow · 1 shell · 1 monitor · 1 other session at work')
  expect(lines.slice(1).map(nameIn).map(one => one?.replace(/\d\d:\d\d/, 'later'))).toEqual([
    '◆ api', '✗ cli', '✗ Check the api', '✓ docs',
    '⚠ Stuck', '✶ This session', '▪ Review-loop', '✶ Of the flow', '✶ Alone', '▪ Dev server', '▪ Watch the log', '☾ later', '▸ busy', '✗ held',
    '✓ Over',
  ])
  // the row of the conversation is that of an agent: its model, the tool and what it is on, and for how long
  expect(lines[6]).toMatch(/This session +Opus 5\.5 +Bash +Run the tests · 2m +7m$/)
  // the first group stands apart
  expect(view.breaks).toEqual([0, 5, 1])
})

test('what failed or finished elsewhere is told from what did here', () => {
  const lines = plain(rowsOf(ALL, SESSIONS, 120, 20).rows)
  const isElsewhere = (name: string) => /another session/.test(lines.find(line => line.includes(name)) ?? '')
  expect(['cli', 'docs', 'Check the api', 'Over'].map(isElsewhere)).toEqual([true, true, false, false])
})

test('what is alive is lit, and what is over or only waits is dim', () => {
  const { rows } = rowsOf(ALL, SESSIONS, 120, 20)
  const isLit = (name: string) => {
    const row = rows.find(one => one.some(span => span.text.trim() === name))
    return [row?.[1], row?.find(span => span.text.trim() === name)].map(span => span?.isDim !== true)
  }
  for (const name of ['This session', 'Review-loop', 'Of the flow', 'Alone', 'Dev server', 'busy', 'api', 'docs']) expect([name, ...isLit(name)]).toEqual([name, true, true])
  // its ✗ keeps the color, and the rest of the row is quiet
  expect(isLit('held')).toEqual([true, false])
  for (const name of ['Watch the log', 'Over']) expect([name, ...isLit(name)]).toEqual([name, false, false])
  // no color but where something is wrong
  expect([...new Set(rows.flat().map(span => span.color))].sort()).toEqual(['error', 'inactive', 'warning', undefined])
})

test('with more than fits, what waits for the person is never cut, and what failed gives way to what is at work past three', () => {
  const crowd = { ...ALL, failed: Array.from({ length: 4 }, (_, i) => ({ id: `f${i}`, kind: 'agent' as const, label: `broken ${i}`, at: NOW })) }
  const lines = plain(rowsOf(crowd, SESSIONS, 100, 10).rows)
  expect(lines.length).toBe(10)
  // three of what failed or finished, and then what is at work. This session gives its row up, and is not in the number
  // the agents of a workflow are the first to go, and its row says how many
  expect(lines.slice(1, 9).map(nameIn)).toEqual(['◆ api', '✗ cli', '✗ Broken 0', '✗ Broken 1', '⚠ Stuck', '▪ Review-loop', '✶ Alone', '▸ busy'])
  expect(lines[6]).toMatch(/ workflow · \+1 /)
  expect(lines[9]).toBe('  +7')
  // on the shortest terminal the first of them is what is left
  expect(plain(rowsOf(crowd, SESSIONS, 100, 1).rows).map(nameIn)).toEqual(['◆ api'])
})

test('the rows keep to their width in every language, and say whole what is asked for, from 60 columns on', { timeoutMs: SLOW_MS }, () => {
  const asking = [waits('storefront', 12, { asks: 'permission' }), waits('api', 1, { asks: 'answer' }), ...SESSIONS]
  const wrong: string[] = []
  for (const [locale, t] of Object.entries(MESSAGES))
    for (const columns of [46, 50, 55, 70, 75, 95, 155]) {
      const { rows } = rowsOf(ALL, asking, columns, 10, HERE, t)
      const lines = plain(rows)
      for (const row of rows) if (spanWidth(row) > columns) wrong.push(`${locale} ${columns} too wide`)
      if (!lines[1]?.includes(t.needs.permission) || !lines[2]?.includes(t.needs.answer)) wrong.push(`${locale} ${columns} ${lines[1]} | ${lines[2]}`)
    }
  expect(wrong).toEqual([])
})

test('nothing is never said to run while a turn is open, and the rows stay until it is over', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  on('turn.step', async function* () {
    return { turnId: 't1', index: 0, answer: '', toolUses: [{ name: 'Read', input: { file_path: '/x/band.ts' } }], stopReason: 'tool_use', usage: null } as never
  })
  const { begin, finish, step, clock, text } = await driven($, on, { focus: 'focused' })
  const ui = await $.ui.mount(bandAt(100))
  await begin()
  await step()
  await ui.press({ key: 'work' })
  await clock.advance(70_000)
  const line = async () => (await screenOf(ui)).find(one => one.includes('This session'))
  expect(await line()).toMatch(/✶ This session +Opus 5\.5 +Read +band\.ts · 1m +1m/)
  expect(await text(/nothing running/)).toBe(undefined)
  await finish()
  expect(await line()).toBe(undefined)
  expect((await screenOf(ui)).join('\n')).toContain('nothing running')
  // and then they close, as ever
  await clock.advance(8_000)
  expect((await screenOf(ui)).join('\n')).not.toContain('nothing running')
  await ui.unmount()
})

// ---------- how often the rows are drawn ----------

for (const isAnimated of [true, false])
  test(`open rows are drawn once a second with the animations ${isAnimated ? 'on' : 'off'}, and follow the others`, { options: { animations: isAnimated }, timeoutMs: SLOW_MS }, async ($, on) => {
    let draws = 0
    on('state.set', (_: unknown, e: { key: string }, next: any) => {
      if (['tick', 'live', 'detail'].includes(e.key)) draws += 1
      return next(e)
    })
    const held = storing(on, { 'live:a': peer('tools') })
    session(on)
    const { clock, start } = await working($, on, { context: ROOM })
    await start('a1')
    const ui = await $.ui.mount(bandAt(100))
    await ui.press({ key: 'work' })
    await clock.advance(2_000)
    draws = 0
    await clock.advance(30_000)
    // and one every six seconds, which the clock takes for a band with no rows open. Drawn by both timers it was twice as many
    expect(draws).toBeGreaterThan(24)
    expect(draws).toBeLessThan(38)
    held['live:a'] = waits('tools', 0, { at: await clock.now(), asks: 'answer' })
    await clock.advance(3_100)
    expect((await screenOf(ui)).join('\n')).toMatch(/◆ tools .*waits for your answer/)
    // as often as before, for how long each has been at it
    const age = async () => /Work a1.* (\d+s)/.exec((await screenOf(ui)).join('\n'))?.[1]
    const before = await age()
    await clock.advance(2_000)
    expect(await age()).not.toBe(before)
    await ui.unmount()
  })

// ---------- what never crosses ----------

test('the line of a session holds only what the others may know, whatever it is at', { timeoutMs: SLOW_MS }, async ($, on) => {
  on('turn.step', async function* () {
    return { turnId: 't1', index: 0, answer: 'made-up answer', toolUses: [{ name: 'Bash', input: { command: 'made-up command', description: 'made-up words' } }], stopReason: 'tool_use', usage: null } as never
  })
  const { ask, begin, finish, step, start, mine, clock } = await driven($, on, { focus: 'blurred' })
  const lines: (Peer | undefined)[] = []
  const look = async () => {
    await clock.advance(2_100)
    lines.push(mine())
  }
  await ask('made-up prompt')
  await begin()
  await step()
  await start('a1')
  await look()
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' } as never)
  await look()
  await $.session.state({ status: 'busy' } as never)
  await $.turn.complete({ turnId: 'a1', agentId: 'a1', reason: 'answer', answer: 'made-up', durationMs: 1 } as never)
  await finish()
  await look()
  expect(lines.map(one => one?.status)).toEqual(['busy', 'waiting', 'finished'])
  // the name of an agent is told, as of 0.25, and nothing else that was written
  expect(lines[0]?.work?.map(one => one.label)).toEqual(['work a1'])
  expect(JSON.stringify(lines)).not.toMatch(/made-up/)
  const known = ['at', 'name', 'place', 'model', 'status', 'since', 'doing', 'isInTurn', 'agents', 'asks', 'work']
  expect(lines.flatMap(one => Object.keys(one ?? {})).filter(key => !known.includes(key))).toEqual([])
})

test('over a /clear the line of what is still at work goes on under the new id, and a word of what is over does not', { timeoutMs: SLOW_MS }, async ($, on) => {
  let id = 'first'
  const held = storing(on)
  session(on, () => id)
  focusing(on, () => 'blurred')
  const { clock, start, complete } = await working($, on, { context: ROOM })
  const lines = () => Object.entries(held).filter(([key]) => key.startsWith('live:')).map(([key, one]) => [key, (one as Peer).status])
  const clear = async (next: string) => {
    await $.session.end({ reason: 'clear', sessionId: id, resume: {} } as never)
    id = next
    await clock.advance(2_100)
  }
  const turn = async (status: string) => {
    await $.session.state({ status: 'busy' } as never)
    await $.turn.start({ turnId: 't1', text: 'hi' } as never)
    if (status === 'busy') await start('a1')
    await complete('answer')
    await $.session.state({ status } as never)
    await clock.advance(2_100)
  }
  await turn('idle')
  expect(lines()).toEqual([['live:first', 'finished']])
  await clear('second')
  expect(lines()).toEqual([])
  await turn('busy')
  expect(lines()).toEqual([['live:second', 'busy']])
  // within seconds, and not at the next time it is renewed
  await clear('third')
  expect(lines()).toEqual([['live:third', 'busy']])
})

test('a screen reader hears what each of them has for the person, in words', { timeoutMs: SLOW_MS }, async ($, on) => {
  const held = storing(on)
  session(on, () => 'mine', true)
  const { clock } = await working($, on, { context: ROOM })
  const ui = await $.ui.mount(bandAt(120))
  for (const [one, words] of [[waits('api', 1), 'api: waiting for you'], [failed('api', 1), 'api: failed'], [finished('api', 1), 'api: finished']] as const) {
    held['live:a'] = { ...one, at: await clock.now() }
    await clock.advance(10_100)
    expect((await screenOf(ui)).join('\n')).toContain(words)
  }
  await ui.unmount()
})

test('from three rows up something at work is always there, and this session is the first to give its row up', () => {
  const crowd = { ...ALL, failed: Array.from({ length: 12 }, (_, i) => ({ id: `f${i}`, kind: 'agent' as const, label: `broken ${i}`, at: NOW })) }
  const waiting = Array.from({ length: 9 }, (_, i) => waits(`asks ${i}`, 20 - i))
  const marks = (w: Work, peers: Peer[], rows: number) => plain(rowsOf(w, peers, 100, rows).rows).map(nameIn).filter(one => one !== undefined)
  for (const [w, peers] of [[crowd, SESSIONS], [ALL, waiting], [crowd, waiting]] as const)
    for (let rows = 4; rows <= 10; rows += 1) expect([rows, marks(w, [...peers], rows).some(one => /^[⚠✶▪▸]/.test(one))]).toEqual([rows, true])
  // with nothing else at work it is what is at work
  expect(marks({ ...NONE, failed: crowd.failed }, [], 6)).toContain('✶ This session')
  // and it stands where all of it fits
  expect(marks(ALL, [], 20)).toContain('✶ This session')
  expect(marks(ALL, [], 8)).not.toContain('✶ This session')
  // where its row was all that did not fit, there is no number for it
  expect(plain(rowsOf(ALL, [], 100, 9).rows).some(line => /^ {2}\+/.test(line))).toBe(false)
})

test('a row of another session is clear by itself at any width: the time goes before the words, and ▸ is only one at work', () => {
  const all = [failed('cli', 6), finished('docs', 8), failed('held', 1, { freeAt: NOW + 60 * MIN }), peer('tools', { doing: { tool: 'Edit', target: 'search.ts' }, agents: 2 })]
  for (const [locale, t] of Object.entries(MESSAGES)) {
    const at = (columns: number, name: string) => plain(rowsOf(ALL, all, columns, 20, HERE, t).rows).find(line => line.includes(` ${name} `)) ?? ''
    for (const columns of [50, 55, 70, 75, 95, 155]) {
      for (const name of ['cli', 'docs']) expect(`${locale} ${columns} ${at(columns, name)}`).toContain(t.needs.elsewhere)
      for (const name of ['cli', 'docs', 'held']) expect(at(columns, name)).not.toMatch(/▸|…/)
      expect(at(columns, 'held')).toContain(t.needs.held.split('{time}').find(part => part !== '')?.trim() ?? '?')
    }
    expect(at(155, 'cli')).toContain(t.work.failed)
  }
  const cli = (columns: number) => /failed.*session/.exec(plain(rowsOf(ALL, [failed('cli', 6)], columns, 20).rows).join('\n'))?.[0]
  expect(cli(50)).toBe('failed · another session')
  expect(cli(95)).toMatch(/^failed \d\d:\d\d · another session$/)
})

for (const language of ['en', 'pt-BR', 'de'] as const) test(`a session that failed goes by its name on any band, with how many more, in ${language}`, { ...STILL, options: { ...STILL.options, language } }, async ($, on) => {
  const held = storing(on, { 'live:a': failed('storefront', 6) })
  session(on)
  const { clock, start, end } = await working($, on, { context: { tokens: 248_000, window: 400_000, percent: 62 } })
  await reading($, [five(62, 2), week(45)])
  const seen = async (columns: number) => {
    const ui = await $.ui.mount(bandAt(columns))
    const line = (await screenOf(ui)).join(' ')
    await ui.unmount()
    return line
  }
  for (const [more, pattern] of [[{}, /✗ storefront(?! \+)/], [{ 'live:b': failed('api', 2) }, /✗ storefront \+1/], [{ 'live:a': failed('', 6), 'live:b': undefined }, new RegExp(`✗ ${MESSAGES[language].needs.elsewhere.slice(0, 9)}`)]] as const) {
    Object.assign(held, more)
    for (const one of Object.values(held)) if ((one as Peer | undefined)?.name !== undefined) (one as Peer).at = await clock.now()
    await clock.advance(11_000)
    for (const columns of [40, 60, 75, 80, 100, 160]) expect(`${columns} ${await seen(columns)}`).toMatch(pattern)
  }
  // of two failures the band has the one of this session, which is the nearer, and the rows have both
  await start('a1')
  await end('a1', 'error')
  for (const columns of [60, 100, 160]) expect(await seen(columns)).toMatch(/^[^✗]*✗1 [^✗]*$/)
  // another session that waits stands beside it all the same
  held['live:c'] = waits('cms', 3, { at: await clock.now() })
  await clock.advance(11_000)
  expect(await seen(100)).toMatch(/✗1 ◆ cms 3m/)
})

// ---------- a session that goes on by itself ----------

test('one that comes back by itself has not finished, and one that wakes once or left a server running has', STILL, async ($, on) => {
  on('tool.run', { tool: /^Monitor$/ }, () => ({ result: { taskId: 'm1' } }) as never)
  const { ask, begin, finish, mine, clock } = await driven($, on, { focus: 'blurred' })
  const round = async (crons: (at: Date) => object[]) => {
    await begin()
    await clock.advance(3_000)
    await $.classic.Stop({ background_tasks: [], session_crons: crons(new Date((await clock.now()) + 10 * MIN)) } as never)
    await finish()
    return mine()?.status
  }
  const at = (one: Date) => `${one.getMinutes()} ${one.getHours()}`
  await ask()
  // a loop that paces itself, and one by the clock
  for (let i = 0; i < 3; i += 1) expect(await round(one => [{ id: 'c', schedule: `${at(one)} * * *`, recurring: false, prompt: 'x' }])).toBe(undefined)
  expect(await round(() => [{ id: 'c', schedule: '*/5 * * * *', recurring: true, prompt: 'x' }])).toBe(undefined)
  // the last round brings none
  expect(await round(() => [])).toBe('finished')
  expect(await round(one => [{ id: 'c', schedule: `${at(one)} ${one.getDate()} ${one.getMonth() + 1} *`, recurring: false, prompt: 'x' }])).toBe('finished')
  // one told as finished that goes round again is not any more
  expect(await round(() => [{ id: 'c', schedule: '*/5 * * * *', recurring: true, prompt: 'x' }])).toBe(undefined)

  await ask()
  await begin()
  await $.tool.run({ tool: 'Monitor', command: 'tail -f x', description: 'Watch' } as never)
  await $.classic.Stop({ background_tasks: [{ id: 'm1', type: 'monitor', description: 'Watch' }], session_crons: [] } as never)
  await finish()
  await clock.advance(MIN)
  expect(mine()?.status).toBe('busy')
})

// ---------- being there, where the terminal does not say ----------

test('with the focus unknown, an answer and the rows opened are the person being there, and the word leaves sooner', STILL, async ($, on) => {
  const { ask, begin, finish, turn, mine, clock } = await driven($, on, { focus: 'unknown' })
  const ui = await $.ui.mount(bandAt(100))
  await ask()
  await begin()
  await clock.advance(2 * MIN)
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' } as never)
  await clock.advance(MIN)
  await $.session.state({ status: 'busy' } as never)
  await clock.advance(5_000)
  await finish()
  expect(mine()).toBe(undefined)

  await ask()
  await begin()
  await clock.advance(2 * MIN)
  await ui.press({ key: 'work' })
  await clock.advance(5_000)
  await finish()
  expect(mine()).toBe(undefined)

  await turn(2 * MIN)
  expect(mine()?.status).toBe('finished')
  await ui.press({ key: 'work' })
  await clock.advance(2_100)
  expect(mine()).toBe(undefined)

  await turn(2 * MIN)
  await clock.advance(9 * MIN)
  expect(mine()?.status).toBe('finished')
  await clock.advance(MIN + 30_000)
  expect(mine()).toBe(undefined)
  await ui.unmount()
})

// ---------- what comes in while something is looked up ----------

// The focus is told only once it is let go.
const holding = (on: any) => {
  const held: { asked: number; go: (() => void) | null; isOn: boolean } = { asked: 0, go: null, isOn: false }
  on('state.get', { plugin: 'engine', key: 'focus' }, async () => {
    held.asked += 1
    if (held.isOn) await new Promise<void>(done => (held.go = done))
    return { value: { value: 'blurred', version: 1 } }
  })
  return held
}

for (const what of ['the person writes', 'a wake-up starts a turn'] as const)
  test(`${what} as a session that has just ended looks for the person: it is not told as finished`, STILL, async ($, on) => {
    const held = storing(on)
    session(on)
    const focus = holding(on)
    const { clock, complete } = await working($, on, { context: ROOM })
    await $.session.state({ status: 'busy' } as never)
    await $.turn.start({ turnId: 't1', text: 'hi' } as never)
    await clock.advance(5_000)
    await complete('answer')
    focus.isOn = true
    await $.session.state({ status: 'idle' } as never)
    await clock.advance(2_100)
    expect(focus.go === null).toBe(false)
    focus.isOn = false
    if (what === 'the person writes') await $.prompt.submit({ text: 'go on', wait: false, origin: { kind: 'composer' } } as never)
    else await $.session.state({ status: 'busy' } as never)
    focus.go?.()
    await clock.advance(1)
    expect((held['live:mine'] as Peer | undefined)?.status === 'finished').toBe(false)
    await clock.advance(2_100)
    expect((held['live:mine'] as Peer | undefined)?.status).toBe(what === 'the person writes' ? undefined : 'busy')
  })

test('one told as finished that goes on and is stopped has nothing left to say', STILL, async ($, on) => {
  const { turn, begin, finish, mine } = await driven($, on, { focus: 'blurred' })
  await turn(5_000)
  expect(mine()?.status).toBe('finished')
  await begin()
  await finish('aborted')
  expect(mine()).toBe(undefined)
})

test('what a workflow brought is one with the message that started it: together they took long enough', STILL, async ($, on) => {
  on('tool.run', { tool: /^Workflow$/ }, () => ({ result: { taskId: 'w1', runId: 'wf_1', workflowName: 'review-loop' } }) as never)
  const { ask, begin, finish, mine, clock } = await driven($, on, { focus: 'unknown' })
  await ask()
  await begin()
  await $.tool.run({ tool: 'Workflow', script: 'x' } as never)
  await finish()
  await clock.advance(2 * MIN)
  await $.session.append({ door: 'queue', origin: { kind: 'engine' }, uuid: 'q1', message: { type: 'user', role: 'user', content: [{ type: 'text', text: '<task-notification>\n<task-id>w1</task-id>\n<status>completed</status>' }] } } as never)
  await begin()
  await clock.advance(3_000)
  await finish()
  expect(mine()?.status).toBe('finished')
})

test('the end of a turn is told even where the session was at rest before it', STILL, async ($, on) => {
  const { ask, begin, complete, mine, clock } = await driven($, on, { focus: 'blurred' })
  await ask()
  await begin()
  await clock.advance(5_000)
  await $.session.state({ status: 'idle' } as never)
  await clock.advance(3_000)
  await complete('answer')
  await clock.advance(2_100)
  expect(mine()?.status).toBe('finished')
})

test('a /clear with a workflow at work leaves nothing to be told of the conversation before it', STILL, async ($, on) => {
  on('tool.run', { tool: /^Workflow$/ }, () => ({ result: { taskId: 'w1', runId: 'wf_1', workflowName: 'review-loop' } }) as never)
  const { ask, begin, finish, mine, clock } = await driven($, on, { focus: 'blurred' })
  await ask()
  await begin()
  await $.tool.run({ tool: 'Workflow', script: 'x' } as never)
  await finish()
  await $.session.end({ reason: 'clear', sessionId: 's1', resume: {} } as never)
  await $.session.append({ door: 'queue', origin: { kind: 'engine' }, uuid: 'q1', message: { type: 'user', role: 'user', content: [{ type: 'text', text: '<task-notification>\n<task-id>w1</task-id>\n<status>completed</status>' }] } } as never)
  await clock.advance(MIN)
  expect(mine()).toBe(undefined)
})

test('the tip about ◆ is for a session that waits, and not for one that failed or finished', STILL, async ($, on) => {
  const held = storing(on, { explained: ['rest', 'spent', 'pace', 'unused', 'cold', 'tight', 'wake'], 'live:a': failed('cli', 1), 'live:b': finished('docs', 1) })
  session(on)
  const { clock, toasts } = await working($, on, { context: ROOM })
  const said = async () => {
    for (const key of ['live:a', 'live:b', 'live:c']) if (held[key]) (held[key] as Peer).at = await clock.now()
    await clock.advance(35_000)
    return toasts.includes(MESSAGES.en.demo.waiting)
  }
  expect(await said()).toBe(false)
  held['live:c'] = waits('api', 1)
  expect(await said()).toBe(true)
})

test('loaded again in the middle of a turn, the mod knows it from the next request on', STILL, async ($, on) => {
  on('turn.step', async function* () {
    return { turnId: 't1', index: 0, answer: '', toolUses: [{ name: 'Read', input: { file_path: '/x/band.ts' } }], stopReason: 'tool_use', usage: null } as never
  })
  const { step, finish, clock } = await driven($, on, { focus: 'focused' })
  await $.session.state({ status: 'busy' } as never)
  await step()
  const ui = await $.ui.mount(bandAt(100))
  await ui.press({ key: 'work' })
  await clock.advance(3_000)
  const line = async () => (await screenOf(ui)).find(one => one.includes('This session'))
  expect(await line()).toMatch(/Read +band\.ts +3s/)
  await finish()
  expect(await line()).toBe(undefined)
  await ui.unmount()
})

// ---------- rows closed while they are measured ----------

for (const what of ['measured again', 'opened'] as const)
  test(`rows closed as they are ${what} stay closed, up to the moment they are written`, STILL, async ($, on) => {
    storing(on)
    session(on)
    on('session.messages', () => ({ value: [] }) as never)
    let hold: Promise<void> | null = null
    let reached = () => {}
    on('state.set', async (_: unknown, e: { key: string; value?: unknown }, next: any) => {
      if (e.key === 'detail' && e.value && hold) {
        const wait = hold
        hold = null
        reached()
        await wait
      }
      return next(e)
    })
    const { clock } = await working($, on)
    const ui = await $.ui.mount(bandAt(120))
    const isOpen = async () => (await screenOf(ui)).filter(line => line.trim() !== '').length > 1
    if (what === 'measured again') await ui.press({ key: 'context' })
    let go = () => {}
    const arrived = new Promise<void>(done => (reached = done))
    hold = new Promise<void>(done => (go = done))
    const under = what === 'opened' ? ui.press({ key: 'work' }) : reading($, [five(10), week(35)], { tokens: 250_000, window: 400_000, percent: 62, breakdown: FULL })
    await arrived
    if (what === 'opened') await $.session.end({ reason: 'clear', sessionId: 's1', resume: {} } as never)
    else await ui.press({ key: 'context' })
    expect(await isOpen()).toBe(false)
    go()
    await under
    await clock.advance(1)
    expect(await isOpen()).toBe(false)
    await ui.unmount()
  })

test('a session that ends round after round lights its sign once, and one that waits lights it each time', { timeoutMs: SLOW_MS }, async ($, on) => {
  const held = storing(on)
  session(on)
  let lights = 0
  on('state.set', { plugin: 'cockpit', key: 'effects' }, (_: unknown, e: { value: { kind: string; id: string; startedAt: number }[] }, next: any) => {
    const [one] = e.value.filter(it => it.kind === 'glint' && it.id === 'waiting')
    if (one && one.startedAt !== last) lights += 1
    last = one?.startedAt ?? last
    return next(e)
  })
  let last = 0
  const { clock } = await working($, on, { context: ROOM })
  const tell = async (status: 'finished' | 'waiting' | 'busy') => {
    const now = await clock.now()
    held['live:a'] = peer('api', { status, since: now, at: now })
    await clock.advance(11_000)
  }
  for (let round = 0; round < 4; round += 1) {
    await tell('finished')
    await tell('busy')
  }
  expect(lights).toBe(1)
  for (let round = 0; round < 2; round += 1) {
    await tell('waiting')
    await tell('busy')
  }
  expect(lights).toBe(3)
  // much later it is news again
  await clock.advance(11 * MIN)
  await tell('finished')
  expect(lights).toBe(4)
})
