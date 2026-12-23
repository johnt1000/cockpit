import { expect, test } from 'claude-code/testing'

import type { UsageWindow } from '../types'
import { cellWidth, clockLeft, resetLabel } from './band'
import { LOCALES, MESSAGES } from './i18n'
import { spanWidth } from './lens'
import { paceOf, quotaRows } from './quota'
import { mostNow, partsOf, shareOf, spendRows } from './spend'
import type { Session, Spent } from './spend'
import { at, BAND, bandAt, five, HOUR, linesOf, MIN, NOW, open, reading, ROOM, screenOf, SLOW_MS, spent, storing, week, working } from './testing'

const cacheFor = (ms: number) => ({ isWarm: true, expiresAt: NOW + ms })
const windowOf = (kind: string, percentUsed: number, hours?: number): UsageWindow => ({ kind, percentUsed, ...(hours === undefined ? {} : { resetsAt: at(hours * HOUR) }) })

test('the rows of the quota say how fast each window goes, where it is heading and when it resets', () => {
  const rows = linesOf(quotaRows([windowOf('five_hour', 62, 2.5), windowOf('seven_day', 40, 84)], null, MESSAGES.en, NOW, 100, 38))
  expect(rows[0]).toMatch(/^ {2}5h {2}━{6}┿╾─{4} {2}62% {2}1\.2× {2}⚠ out \d\d:\d\d {2,}resets \d\d:\d\d · 2h30/)
  expect(rows[1]).toMatch(/^ {2}7d {2}[━╾─┼┽┿]{12} {2}40% {2}0\.8× {2}ends at ~80% {2,}resets \S+ \d\d:\d\d · /)
  expect(rows[2]).toBe('  on this machine, in the 5 hours: this session ~38%')
  // with nothing written down there is no part to tell
  expect(quotaRows([windowOf('five_hour', 62, 2.5)], null, MESSAGES.en, NOW, 100, null).length).toBe(1)
})

test('a pace is told only once enough of the window has gone by, and of nothing that is used up', () => {
  expect(paceOf(windowOf('five_hour', 8, 4.9), NOW, null)).toBe(null)
  expect(paceOf(windowOf('five_hour', 100, 2), NOW, null)).toBe(null)
  expect(paceOf(windowOf('five_hour', 50, 2.5), NOW, null)).toBe(1)
  expect(paceOf(windowOf('five_hour', 50), NOW, null)).toBe(null)
})

test('the rows of the quota never ask for more room than there is, in any language', { timeoutMs: SLOW_MS }, () => {
  const wrong: string[] = []
  for (const locale of LOCALES)
    for (let columns = 0; columns <= 130; columns += 1)
      for (const row of quotaRows([windowOf('five_hour', 62, 2.5), windowOf('seven_day', 100, 84), windowOf('spend_limit', 12)], null, MESSAGES[locale], NOW, columns, 38, true, { most: { name: 'a-folder-with-a-long-name', share: 22 }, readAt: NOW - 3 * HOUR }))
        if (spanWidth(row) > columns) wrong.push(`${locale} ${columns}`)
  expect(wrong).toEqual([])
})

test('the part of a session goes by weight, and by the tokens where something has none', () => {
  const mine = [{ at: NOW, model: 'claude-opus-5-5', fresh: 100, load: 1_000 }]
  const all = [...mine, { at: NOW, model: 'claude-haiku-4-5', fresh: 300, load: 5_000 }]
  // Opus weighs five times as much as Haiku
  expect(shareOf(mine, all, NOW - HOUR)).toBe(50)
  expect(shareOf(mine, [...mine, { at: NOW, model: 'claude-haiku-4-5', fresh: 300 }], NOW - HOUR)).toBe(25)
  expect(shareOf([], [], NOW - HOUR)).toBe(null)
  expect(shareOf(mine, all, NOW + HOUR)).toBe(null)
})

test('the quota used up is followed by the time until it is back, down to the seconds', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const { clock } = await open($, on, { context: ROOM, rateLimits: [five(100, 2.5), week(40)] })
  const ui = await $.ui.mount(bandAt(120))
  const line = async () => (await screenOf(ui)).at(-1) ?? ''
  expect(await line()).toMatch(/5h ━{6} 100% ↺ \d\d:\d\d/)
  const narrow = await $.ui.mount(bandAt(36))
  expect((await screenOf(narrow)).at(-1)).toMatch(/5h 100% ↺ /)
  await narrow.unmount()
  await clock.advance(2.5 * HOUR - 4 * MIN)
  expect(await line()).toMatch(/5h ━{6} 100% ↺ [34]:\d\d/)
  await ui.unmount()
})

test('a moment close by is told by what is left, and beside a full stop by the second', () => {
  expect(resetLabel(NOW + 40 * MIN, NOW, MESSAGES.en)).toBe('40 min')
  expect(resetLabel(NOW + 40 * MIN, NOW, MESSAGES.en, true)).toBe('40 min')
  expect(resetLabel(NOW + 4.5 * MIN, NOW, MESSAGES.en, true)).toBe('4:30')
  expect(clockLeft(NOW - 1, NOW)).toBe('0:00')
})

test('a 5-hour window nobody has used says when it begins, where there is room', { options: { animations: false } }, async ($, on) => {
  await open($, on, { context: ROOM, rateLimits: [{ kind: 'five_hour', percentUsed: 0 }, week(40)] })
  for (const [columns, says] of [[140, true], [60, false]] as const) {
    const ui = await $.ui.mount(bandAt(columns))
    expect(((await screenOf(ui)).at(-1) ?? '').includes(MESSAGES.en.unstarted)).toBe(says)
    await ui.unmount()
  }
})

test('a response that takes five points of the 5 hours stands out', { options: { animations: false } }, async ($, on) => {
  await open($, on, { context: ROOM, rateLimits: [five(10, 4), week(40)] })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const bold = async () => (await ui.find({ type: 'Text', text: /^↑/ }))?.props.bold === true
  await reading($, [five(13, 4), week(40)])
  expect(await bold()).toBe(false)
  await reading($, [five(19, 4), week(40)])
  expect(await bold()).toBe(true)
  await ui.unmount()
})

test('the end of a large cache that lasts an hour is told by the minute from five on, and in color in the last one', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  storing(on)
  const { text, clock } = await open($, on, { context: { tokens: 200_000, window: 400_000, percent: 50 }, promptCache: { ...cacheFor(10 * MIN), ttl: '1h', recacheTokens: 200_000 } } as never)
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await text(/◷/)).toBe(undefined)
  await clock.advance(5 * MIN + 2_000)
  expect(await text(/◷/)).toBe('◷ cache 5 min · 200k')
  expect((await ui.find({ type: 'Text', text: /◷/ }))?.props.color).toBe(undefined)
  await clock.advance(2 * MIN)
  expect(await text(/◷/)).toBe('◷ cache 3 min · 200k')
  await clock.advance(2 * MIN + 10_000)
  expect(await text(/◷/)).toMatch(/^◷ cache [01]:\d\d · 200k$/)
  expect((await ui.find({ type: 'Text', text: /◷/ }))?.props.color).toBe('warning')
  await ui.unmount()
})

test('a wake-up that comes late says by how much, and one that will find the cache cold says so', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  storing(on)
  const { text, clock, complete } = await working($, on, { context: ROOM, promptCache: { ...cacheFor(5 * MIN), ttl: '5m', recacheTokens: 100_000 } } as never)
  const when = new Date(NOW + 20 * MIN)
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await $.classic.Stop({ background_tasks: [], session_crons: [{ id: 'c1', schedule: `${when.getMinutes()} ${when.getHours()} * * *`, recurring: true, prompt: 'x' }] } as never)
  await complete('answer')
  expect(await text(/☾/)).toMatch(/^☾ ~\d\d:\d\d ❄$/)
  await clock.advance(24 * MIN)
  expect(await text(/☾/)).toMatch(/^☾ ~\d\d:\d\d \+[34]m/)
})

test('every new word has its translation', () => {
  for (const locale of LOCALES) {
    const { quota, unstarted, minutes } = MESSAGES[locale]
    expect([quota.ends.includes('{n}'), quota.resets.includes('{time}'), quota.mine.includes('{n}'), quota.read.includes('{time}'), minutes.includes('{n}'), cellWidth(unstarted) <= 36]).toEqual([true, true, true, true, true, true])
  }
})

test('the click on the quota shows where it stands before what was used of it', async ($, on) => {
  storing(on, { 'spend:other': [spent('claude-opus-5-5', NOW - HOUR, 300_000)] })
  const { clock } = await open($, on, { context: ROOM, rateLimits: [five(62, 2.5), week(40)] })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await ui.press({ key: 'five_hour' })
  await clock.advance(1)
  const lines = await screenOf(ui)
  const [quota, tokens] = [lines.findIndex(line => /resets/.test(line)), lines.findIndex(line => /tokens by model/.test(line))]
  expect(quota > 0 && tokens > quota).toBe(true)
  await ui.unmount()
})

test('a window that has just opened has no end to foretell', () => {
  const rows = linesOf(quotaRows([windowOf('five_hour', 3, 4.9), windowOf('seven_day', 5, 162)], null, MESSAGES.en, NOW, 100, null))
  expect(rows.some(row => /ends at/.test(row))).toBe(false)
})

test('who used the 5 hours of this machine: this session and the other that spent most, never cut', { timeoutMs: SLOW_MS }, () => {
  const line = (columns: number, mine: number, most: { name: string; share: number } | null = { name: 'api', share: 22 }) => linesOf(quotaRows([], null, MESSAGES.en, NOW, columns, mine, false, { most }))[0]
  expect([line(100, 64), line(55, 64), line(38, 64)]).toEqual([
    '  on this machine, in the 5 hours: this session ~64% · api ~22%',
    '  this machine, 5h: this session ~64% · api ~22%',
    '  this machine, 5h: this session ~64%',
  ])
  expect([line(100, 100, null), line(100, 78), line(100, 60, null)].map(one => one?.split('hours: ')[1])).toEqual(['this session ~100%', 'this session ~78% · api ~22%', 'this session ~60%'])
  const wrong: string[] = []
  for (const locale of LOCALES)
    for (const columns of [60, 75, 80, 100, 160]) {
      const row = linesOf(quotaRows([], null, MESSAGES[locale], NOW, columns, 64, false, { most: { name: 'storefront', share: 22 } }))[0] ?? ''
      const namesake = linesOf(quotaRows([], null, MESSAGES[locale], NOW, columns, 64, false, { most: { name: 'storefront', share: 22, isNamesake: true } }))[0] ?? ''
      if (cellWidth(namesake) > columns || !namesake.includes(`${MESSAGES[locale].quota.another} ~22%`)) wrong.push(`${locale} ${columns} ${namesake}`)
      if (cellWidth(row) > columns || row.includes('…') || !row.includes('storefront ~22%')) wrong.push(`${locale} ${columns} ${row}`)
    }
  expect(wrong).toEqual([])
})

test('a reading of the quota says how old it is after ten minutes', () => {
  const last = (ago: number) => linesOf(quotaRows([windowOf('five_hour', 62, 2.5)], null, MESSAGES.en, NOW, 100, null, false, { readAt: NOW - ago })).at(-1)
  expect(last(9 * MIN)).toMatch(/resets/)
  expect(last(14 * MIN)).toBe('  quota read 14m ago')
})

test('the sessions are ranked under every id each has had, and one with no name leaves the place empty', () => {
  const of = (id: string, fresh: number, folder: Session['folder'] = null): Session => ({ id, spent: [{ at: NOW, model: 'claude-opus-5-5', fresh, load: fresh }], folder })
  const parts = (sessions: Session[], ids = ['b']) => partsOf(sessions, new Set(ids), NOW - HOUR, NOW)
  // this one was "a" until a /clear, and so was the other one twice
  const mine = [of('a', 30, { name: 'shop' }), of('b', 20, { name: 'shop', of: 'a' })]
  const api = [of('x', 10, { name: 'api' }), of('y', 15, { name: 'api', of: 'x' })]
  expect(parts([...mine, ...api, of('z', 20, { name: 'docs' }), of('past', 5)])).toEqual({ mine: 50, most: { name: 'api', share: 25 } })
  // the entry of the sessions gone silent is no session, whatever is in it
  expect(parts([...mine, ...api, of('past', 25)])).toEqual({ mine: 50, most: { name: 'api', share: 25 } })
  // opened again under its first id, it is not the one that went on
  expect(parts([...mine, ...api], ['a'])).toEqual({ mine: 40, most: { name: 'api', share: expect.any(Number) } } as never)
  // of an older version, with no name: the one after it did not spend most
  expect(parts([...mine, ...api, of('old', 25), of('old2', 100)]).most).toBe(null)
  expect(parts([of('x', 10, { name: 'api' })])).toEqual({ mine: 0, most: { name: 'api', share: 100 } })
  expect(parts([])).toEqual({ mine: null, most: null })
})

test('who spends most right now goes by the last minutes, whoever spent most of the window', () => {
  const at = (minutes: number, fresh: number): Spent => ({ at: NOW - minutes * MIN, model: 'claude-opus-5-5', fresh, load: fresh })
  const of = (id: string, name: string, ...spent: Spent[]): Session => ({ id, spent, folder: { name } }) as Session
  const now = (...sessions: Session[]) => mostNow(sessions, new Set(['mine']), NOW)
  const mine = of('mine', 'here', at(120, 900), at(5, 10))
  expect(now(mine, of('a', 'api', at(5, 90)))).toMatchObject({ name: 'api' })
  expect(now(mine, of('a', 'api', at(120, 90)))).toMatchObject({ isMine: true })
  // nobody spent anything since, or the one that did cannot be named
  expect(now(of('mine', 'here', at(120, 900)), of('a', 'api', at(90, 5)))).toBe(null)
  expect(now(mine, of('a', '', at(5, 90)))).toBe(null)
  const line = (most: object | null, latest: object | null, columns = 140) =>
    linesOf(quotaRows([windowOf('five_hour', 62, 2.5)], null, MESSAGES.en, NOW, columns, 64, false, { most, latest } as never)).at(-1)
  const [api, cms, own] = [{ name: 'api', share: 22 }, { name: 'cms', share: 80 }, { name: '', share: 90, isMine: true }]
  expect(line(api, cms)).toBe('  on this machine, in the 5 hours: this session ~64% · api ~22% · most now: cms')
  expect(line(api, own)).toMatch(/· most now: this session$/)
  // alone, it goes without saying
  expect(line(null, own)).toBe('  on this machine, in the 5 hours: this session ~64%')
  // with less room, who spends now stays longer than who spent most, and nothing is cut
  expect(line(api, cms, 56)).toBe('  this machine, 5h: this session ~64% · most now: cms')
  expect(line(api, cms, 45)).toBe('  this machine, 5h: this session ~64%')
})

test('a session is one over a /clear, is told by its folder alone, and its name leaves the store with what it spent', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const old: Spent[] = [{ at: NOW - 7 * HOUR, model: 'claude-opus-5-5', fresh: 5, load: 5 }]
  const held = storing(on, { 'spend:other': [{ at: NOW, model: 'claude-opus-5-5', fresh: 1_000, load: 10_000 }], 'folder:other': { name: 'api' }, 'spend:done': old, 'folder:done': { name: 'long gone' }, 'folder:lost': { name: 'lost' } })
  let id = 'first'
  on('session.id', () => ({ value: id }))
  on('session.root', () => ({ value: '/home/me/secret/storefront' }))
  on('turn.step', async function* () {
    const usage = { input_tokens: 500, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
    yield { kind: 'stop', stopReason: 'end_turn', usage } as never
    return { turnId: 't1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage } as never
  })
  const { clock, step } = await open($, on, { context: ROOM, rateLimits: [five(62, 2.5), week(40)] })
  await clock.settle()
  expect(Object.keys(held).filter(one => one.startsWith('folder:'))).toEqual(['folder:other'])
  await step()
  await clock.advance(11_000)
  await $.session.end({ reason: 'clear', sessionId: 'first' } as never)
  id = 'second'
  await reading($, [five(63, 2.5), week(40)])
  await step()
  await clock.advance(11_000)
  expect([held['folder:first'], held['folder:second']]).toEqual([{ name: 'storefront' }, { name: 'storefront', of: 'first' }])
  const ui = await $.ui.mount(bandAt(120))
  await ui.press({ key: 'five_hour' })
  await clock.advance(1)
  const ranked = async () => (await screenOf(ui)).find(line => line.includes('this session'))?.replace(/ · most now: .*/, '')
  expect(await ranked()).toBe('  on this machine, in the 5 hours: this session ~50% · api ~50%')
  // another conversation taken up in the same terminal: the one it was in is another session, in a folder of the same name
  await ui.press({ key: 'five_hour' })
  await $.session.end({ reason: 'resume', sessionId: 'second' } as never)
  id = 'third'
  await reading($, [five(63, 2.5), week(40)])
  await ui.press({ key: 'five_hour' })
  await clock.advance(1)
  expect(await ranked()).toBe('  on this machine, in the 5 hours: this session ~0% · api ~50%')
  held['spend:other'] = [{ at: NOW, model: 'claude-opus-5-5', fresh: 200, load: 2_000 }]
  await clock.advance(10_500)
  expect(await ranked()).toBe('  on this machine, in the 5 hours: this session ~0% · another session ~83%')
  // and opened again under its first id, it does not take what came after the /clear for its own
  await ui.press({ key: 'five_hour' })
  await $.session.end({ reason: 'resume', sessionId: 'third' } as never)
  id = 'first'
  await reading($, [five(63, 2.5), week(40)])
  await ui.press({ key: 'five_hour' })
  await clock.advance(1)
  expect(await ranked()).toBe('  on this machine, in the 5 hours: this session ~42% · another session ~42%')
  await ui.unmount()
})

test('on a short terminal every model has its row or is counted, and what the band has as well gives way', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const of = (model: string, fresh: number) => ({ at: NOW, model, fresh })
  storing(on, { 'spend:mine': [of('claude-opus-5-5', 900_000)], 'spend:b': [of('claude-haiku-5-5', 300_000), of('claude-sonnet-5-6', 90_000)] })
  on('session.id', () => ({ value: 'mine' }))
  const { clock } = await working($, on, { context: ROOM, rateLimits: [five(42), week(61)] } as never)
  const first = await $.ui.mount(bandAt(100))
  await first.press({ key: 'five_hour' })
  await clock.advance(1)
  await first.unmount()
  const rowsAt = async (maxRows: number) => {
    const at = bandAt(100)
    const ui = await $.ui.mount({ ...at, props: { ...(at.props as object), maxRows } as never })
    const rows = (await screenOf(ui)).filter(line => line.trim() !== '').slice(1)
    await ui.unmount()
    return rows.map(line => /Opus|Haiku|Sonnet|resets|this session|tokens by|\+\d/.exec(line)?.[0] ?? 'windows')
  }
  expect(await rowsAt(24)).toEqual(['resets', 'resets', 'this session', 'tokens by', 'windows', 'Opus', 'Haiku', 'Sonnet'])
  expect(await rowsAt(8)).toEqual(['resets', 'resets', 'tokens by', 'windows', 'Opus', 'Haiku', 'Sonnet'])
  expect(await rowsAt(6)).toEqual(['tokens by', 'windows', 'Opus', 'Haiku', 'Sonnet'])
  expect(await rowsAt(5)).toEqual(['windows', 'Opus', 'Haiku', 'Sonnet'])
  // what has no row is counted
  expect((await rowsAt(4)).slice(0, 2)).toEqual(['windows', 'Opus'])
  const few = linesOf(spendRows({ windows: ['five_hour'], from: NOW, models: ['Opus', 'Haiku', 'Sonnet'].map(name => ({ name, fresh: [10] })) }, MESSAGES.en, NOW, 100, 2))
  expect(few.at(-1)).toMatch(/Opus .* \+2$/)
})

test('the rows of the quota say how old the reading is, and a /branch goes on as the same session, by a name with no sign in it', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const held = storing(on, { 'spend:other': [{ at: NOW, model: 'claude-opus-5-5', fresh: 500, load: 5_000 }], 'folder:other': { name: 'api' } })
  let id = 'first'
  on('session.id', () => ({ value: id }))
  on('session.root', () => ({ value: '/home/me/shop\u0007 🚀 front' }))
  on('turn.step', async function* () {
    const usage = { input_tokens: 500, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
    yield { kind: 'stop', stopReason: 'end_turn', usage } as never
    return { turnId: 't1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage } as never
  })
  const { clock, step, session } = await open($, on, { context: ROOM, rateLimits: [five(62, 2.5), week(40)] })
  await reading($, [five(63, 2.5), week(40)])
  await step()
  await clock.advance(11_000)
  session.leave = () => $.session.end({ reason: 'resume', sessionId: 'first' } as never)
  await $.session.load({ messages: [{ role: 'user', text: 'hi', toolUses: [], toolResults: [] }] } as never)
  id = 'second'
  await reading($, [five(64, 2.5), week(40)])
  await step()
  await clock.advance(11_000)
  expect([held['folder:first'], held['folder:second']]).toEqual([{ name: 'shop front' }, { name: 'shop front', of: 'first' }])
  const ui = await $.ui.mount(bandAt(120))
  await ui.press({ key: 'five_hour' })
  await clock.advance(1)
  expect((await screenOf(ui)).some(line => line.includes('quota read'))).toBe(false)
  await clock.advance(12 * MIN)
  expect((await screenOf(ui)).find(line => line.includes('quota read'))).toBe('  quota read 12m ago')
  await ui.unmount()
})
