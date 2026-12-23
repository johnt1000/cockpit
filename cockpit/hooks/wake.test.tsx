import { expect, test } from 'claude-code/testing'

import { timeLabel, wakeLabel } from './band'
import { MESSAGES } from './i18n'
import { BAND, bandAt, HOUR, MIN, NOW, plain, ROOM, screenOf, SLOW_MS, storing, working } from './testing'
import { comingWakes, leftAfter, nextMatch, wakesOf } from './wake'
import { NONE, workRows } from './work'

// ---------- when a schedule comes next, in local time ----------

const local = (month: number, day: number, hour: number, minute = 0, year = 2026) => new Date(year, month - 1, day, hour, minute).getTime()
// a Saturday
const SOME = local(12, 19, 22, 5)

test('the next moment of a schedule, field by field', () => {
  const next = (schedule: string, after = SOME) => nextMatch(schedule, after)
  expect(next('30 22 19 12 *')).toBe(local(12, 19, 22, 30))
  // past for today, so tomorrow
  expect(next('0 9 * * *')).toBe(local(12, 20, 9))
  expect(next('5 22 * * *')).toBe(local(12, 20, 22, 5))
  expect(next('*/15 * * * *')).toBe(local(12, 19, 22, 15))
  expect(next('7-59/20 * * * *')).toBe(local(12, 19, 22, 7))
  expect(next('0,30 8-10,23 * * *')).toBe(local(12, 19, 23))
  // weekdays, and Sunday by either of its numbers
  expect(next('0 9 * * 1-5')).toBe(local(12, 21, 9))
  expect([next('0 9 * * 0'), next('0 9 * * 7')]).toEqual([local(12, 20, 9), local(12, 20, 9)])
  // with a day of the month and one of the week, either will do
  expect(next('0 9 25 * 1')).toBe(local(12, 21, 9))
  expect(next('0 9 25 * 1', local(12, 22, 0))).toBe(local(12, 25, 9))
  expect(next('0 0 1 1 *')).toBe(local(1, 1, 0, 0, 2027))
  expect(next('0 12 29 2 *')).toBe(local(2, 29, 12, 0, 2028))
})

test('what is not a schedule has no moment', () => {
  for (const text of ['', '* * * *', '* * * * * *', '60 * * * *', '* 24 * * *', '* * 0 * *', '0 9 * * MON', '*/0 * * * *', '9-5 * * * *', 'soon * * * *', '0 0 31 2 *', '-1 * * * *']) expect(`${text} ${nextMatch(text, SOME)}`).toBe(`${text} null`)
})

test('the wake-ups come in order, and one that repeats is given time to start late', () => {
  const wakes = wakesOf([{ schedule: '0 9 * * *', recurring: true }, { schedule: 'broken', recurring: false }, { schedule: '30 22 19 12 *', recurring: false }], SOME)
  expect(wakes).toEqual([{ at: local(12, 19, 22, 30) }, { at: local(12, 20, 9), isRecurring: true, schedule: '0 9 * * *' }])
  expect(comingWakes(wakes, local(12, 19, 22, 29)).length).toBe(2)
  expect(comingWakes(wakes, local(12, 19, 22, 32))).toEqual([wakes[1]])
  expect(comingWakes(wakes, local(12, 20, 9, 30)).length).toBe(1)
  expect(comingWakes(wakes, local(12, 20, 9, 32))).toEqual([])
  expect(comingWakes(undefined, SOME)).toEqual([])
})

test('the next turn of a loop that paces itself is told apart from a task set for a day', () => {
  expect(wakesOf([{ schedule: '45 23 * * *', recurring: false }], SOME)).toEqual([{ at: local(12, 19, 23, 45), isLoop: true }])
  const wakes = [{ at: SOME - 1 }, { at: SOME + 1, isLoop: true }, { at: SOME + 2 }, { at: SOME + 3, isRecurring: true }]
  expect([false, true].map(isStopped => leftAfter(wakes, SOME, isStopped).map(one => one.at - SOME))).toEqual([[1, 2, 3], [2, 3]])
})

test('of the wake-ups that have passed only one that repeats comes again, in its place among the others', () => {
  const every = { at: local(12, 19, 22, 0), isRecurring: true, schedule: '*/20 * * * *' }
  expect(leftAfter([{ at: local(12, 19, 22, 1) }, every, { at: local(12, 19, 22, 10) }], SOME, false)).toEqual([{ at: local(12, 19, 22, 10) }, { ...every, at: local(12, 19, 22, 20) }])
  // one of which nothing is known but a moment that has passed
  expect(leftAfter([{ at: SOME - 1, isRecurring: true }], SOME, false)).toEqual([])
})

test('one that comes once and whose moment has just passed is not taken for that of next year', () => {
  expect(wakesOf([{ schedule: '30 14 19 12 *', recurring: false }], SOME)).toEqual([])
  expect(wakesOf([{ schedule: '30 14 3 3 *', recurring: false }], SOME)).toEqual([{ at: local(3, 3, 14, 30, 2027) }])
  // one that repeats does come again
  expect(wakesOf([{ schedule: '30 14 19 12 *', recurring: true }], SOME).map(one => one.at)).toEqual([local(12, 19, 14, 30, 2027)])
})

test('a wake-up more than a week away is not written as one of this week', () => {
  const written = (at: number) => wakeLabel(at, SOME, MESSAGES.en)
  expect(written(local(12, 19, 23, 30))).toBe('23:30')
  expect(written(local(12, 25, 9))).toBe('Fri 09:00')
  expect(written(local(1, 15, 9, 0, 2027))).toBe('Fri 15 09:00')
})

// ---------- on the band and in the rows ----------

const cronAt = (ms: number) => {
  const d = new Date(ms)
  return `${d.getMinutes()} ${d.getHours()} ${d.getDate()} ${d.getMonth() + 1} *`
}
const label = (ms: number) => timeLabel(ms, NOW, MESSAGES.en)
const SECRET = 'check the deploy with the key abc123'

test('a session at rest tells when it will wake by itself, and never what for', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  storing(on)
  const { text, clock, complete } = await working($, on, { context: ROOM })
  const stop = (crons: object[]) => $.classic.Stop({ background_tasks: [], session_crons: crons } as never)
  const soon = NOW + 40 * MIN
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await stop([{ id: 'c1', schedule: '0 9 * * *', recurring: true, prompt: SECRET }, { id: 'c2', schedule: cronAt(soon), recurring: false, prompt: SECRET }])
  // the turn is still open
  expect(await text(/☾/)).toBe(undefined)
  await complete('answer')
  expect(await text(/☾/)).toBe(`☾ ${label(soon)}`)

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await ui.press({ key: 'work' })
  await clock.advance(1)
  // the columns are as wide as what they hold
  const rows = (await screenOf(ui)).map(line => line.trim().replace(/ {2,}/g, ' | '))
  const daily = nextMatch('0 9 * * *', NOW) ?? 0
  expect(rows.slice(-4)).toEqual(['nothing running', '', `☾ ${label(soon)} | wakes by itself`, `☾ ~${label(daily)} | wakes by itself · repeats`])
  // there is something to tell, so the rows do not close by themselves
  await clock.advance(10_000)
  expect((await screenOf(ui)).length).toBe(rows.length)
  await ui.press({ key: 'work' })
  await ui.unmount()

  // the first to go on a narrow band
  const full = await $.ui.mount(bandAt(120))
  const line = (await screenOf(full)).at(-1) ?? ''
  await full.unmount()
  expect(line).toMatch(/100\.0k\/400k.* {2}☾ /)
  // but for the wider space between the items
  const tight = line.replace(/ {4}/g, '  ')
  const narrow = await $.ui.mount(bandAt([...tight].length - 1))
  expect((await screenOf(narrow)).at(-1)).toBe(tight.replace(/ +☾ .*$/, ''))
  await narrow.unmount()

  // its time came and no turn did: nothing tells that it was cancelled, so it leaves by itself
  await clock.advance(42 * MIN)
  expect(await text(/☾/)).toBe(`☾ ~${timeLabel(daily, NOW + 42 * MIN, MESSAGES.en)}`)
  // the next turn that ends has the last word
  await stop([])
  expect(await text(/☾/)).toBe(undefined)
})

// Claude Code tells of a turn that failed or was stopped with no list of what is still to come.
test('a turn that brings no list leaves what is still to come, and one that is stopped takes the next turn of its loop', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  storing(on)
  const { text, clock, complete } = await working($, on, { context: ROOM })
  const hourAt = (ms: number) => `${new Date(ms).getMinutes()} ${new Date(ms).getHours()} * * *`
  const [every, once, loop] = [
    { schedule: hourAt(NOW + 5 * MIN), recurring: true },
    { schedule: cronAt(NOW + 50 * MIN), recurring: false },
    { schedule: hourAt(NOW + 40 * MIN), recurring: false },
  ]
  const turn = async (reason: string, crons?: object[]) => {
    await $.turn.start({ turnId: 't1', text: 'tick' } as never)
    if (crons) await $.classic.Stop({ background_tasks: [], session_crons: crons } as never)
    await complete(reason)
    return text(/☾/)
  }
  expect(await turn('answer', [every, once, loop])).toBe(`☾ ~${label(NOW + 5 * MIN)}`)
  expect(await turn('error')).toBe(`☾ ~${label(NOW + 5 * MIN)}`)
  // the turn it woke the session for fails: it comes again tomorrow
  await clock.advance(6 * MIN)
  expect(await turn('error')).toBe(`☾ ${label(NOW + 40 * MIN)}`)
  expect(await turn('aborted')).toBe(`☾ ${label(NOW + 50 * MIN)}`)
  await clock.advance(50 * MIN)
  expect(await text(/☾/)).toBe(`☾ ~${timeLabel(NOW + 5 * MIN + 24 * HOUR, NOW + 56 * MIN, MESSAGES.en)}`)
  // its last word is the list
  expect(await turn('answer', [])).toBe(undefined)
})

test('the wake-ups of a session outlive a /clear and a /branch, and not the change to another conversation', { options: { animations: false } }, async ($, on) => {
  storing(on)
  const { text, session } = await working($, on, { context: ROOM })
  // Claude Code ends the conversation that leaves while it loads the one that comes
  session.leave = () => $.session.end({ reason: 'resume', sessionId: 's1', resume: { id: 's1' } } as never)
  await $.classic.Stop({ background_tasks: [], session_crons: [{ id: 'c1', schedule: '0 9 * * *', recurring: true, prompt: SECRET }] } as never)
  expect(await text(/☾/)).toMatch(/^☾ ~/)
  await $.session.end({ reason: 'clear', sessionId: 's1', resume: {} } as never)
  expect(await text(/☾/)).toMatch(/^☾ ~/)
  // a copy of the same conversation
  await $.session.load({ messages: [{ role: 'user', text: 'hi', toolUses: [], toolResults: [] }] } as never)
  expect(await text(/☾/)).toMatch(/^☾ ~/)
  await $.session.load({ id: 's2' } as never)
  expect(await text(/☾/)).toBe(undefined)
})

test('a wake-up takes a row for its time, with nothing else to run', () => {
  const at = NOW + HOUR
  const rows = plain(workRows(NONE, new Map(), [], MESSAGES.en, NOW, 80, 10, '✶', [{ at }, { at: at + HOUR, isRecurring: true }]).rows)
  expect(rows.map(line => line.trim().replace(/ {2,}/g, ' | '))).toEqual(['nothing running', `☾ ${label(at)} | wakes by itself`, `☾ ~${label(at + HOUR)} | wakes by itself · repeats`])
})

// ---------- a conversation brought back ----------

const resumed = (more: object = {}) => ({ source: 'resume', context_tokens: 152_000, prompt_cache_likely_expired: true, ...more }) as never

test('a conversation brought back after its cache expired says what the first message sends again', async ($, on) => {
  storing(on)
  on('classic.SessionStart', () => ({}))
  const { text, complete } = await working($, on, { context: ROOM })
  expect(await text(/❄/)).toBe(undefined)
  // Claude Code gives its answer as it would without the band
  expect(await $.classic.SessionStart(resumed())).toEqual({})
  expect(await text(/❄/)).toBe('❄ cache 152k')
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  expect(await text(/❄/)).toBe(undefined)
  await complete('answer')
  expect(await text(/❄/)).toBe(undefined)
  await $.classic.SessionStart(resumed({ source: 'fork' }))
  expect(await text(/❄/)).toBe('❄ cache 152k')
  // it is gone with the conversation
  await $.session.end({ reason: 'clear', sessionId: 's1', resume: {} } as never)
  expect(await text(/❄/)).toBe(undefined)
})

test('a small conversation, a warm cache or a new session have nothing to warn of', async ($, on) => {
  storing(on)
  on('classic.SessionStart', () => ({}))
  const { text } = await working($, on, { context: ROOM })
  for (const more of [{ context_tokens: 49_999 }, { prompt_cache_likely_expired: false }, { source: 'startup' }, { source: 'compact' }, { context_tokens: undefined }, { agent_id: 'a1' }]) {
    await $.classic.SessionStart(resumed(more))
    expect(await text(/❄/)).toBe(undefined)
  }
})

test('a conversation brought back and compacted before its first message sends little of it again', async ($, on) => {
  storing(on)
  on('classic.SessionStart', () => ({}))
  const kept = [{ role: 'user', text: 'summary', toolUses: [], toolResults: [] }]
  on('session.compact', () => ({ messages: kept, tokensAfter: 12_000 }) as never)
  const { text } = await working($, on, { context: ROOM })
  await $.classic.SessionStart(resumed())
  expect(await text(/❄/)).toBe('❄ cache 152k')
  await $.session.compact({ trigger: 'manual', messages: kept } as never)
  expect(await text(/❄/)).toBe(undefined)
})

test('a figure of the cache read after the resume does not wipe the warning out', async ($, on) => {
  storing(on)
  on('classic.SessionStart', () => ({}))
  const { text } = await working($, on, { context: ROOM })
  await $.classic.SessionStart(resumed())
  await $.session.measure({ changed: ['promptCache'], context: ROOM, rateLimits: [] } as never)
  expect(await text(/❄/)).toBe('❄ cache 152k')
})
