import { expect, test } from 'claude-code/testing'

import type { Peer } from '../types'
import { timeLabel } from './band'
import { MESSAGES } from './i18n'
import { livePeers, readPeer, waitersOf } from './peers'
import { SLOW_MS, attach, bandAt, five, HOUR, inApp, MIN, NOW, open, peer, plain, reading, ROOM, screenOf, storing, wallOf, week, working } from './testing'
import { NONE, workRows } from './work'

// ---------- the sessions that wait, by name ----------

const session = (on: any) => {
  on('session.id', () => ({ value: 'mine' }))
  on('session.root', () => ({ value: '/home/me/cockpit' }))
  on('session.info', () => ({ value: { transcriptPath: '', state: { status: 'idle' } } }) as never)
}

test('one session that waits goes by its name, and more of them by their number', async ($, on) => {
  const held = storing(on, { 'live:a': peer('storefront', { status: 'waiting' }) })
  session(on)
  const { text, clock } = await working($, on, { context: ROOM })
  await clock.advance(5_100)
  expect(await text(/◆/)).toMatch(/^◆ storefront( \S+)?$/)
  // on a terminal of 80 columns the name outlasts the counts and the reset times, and a narrower one has room for the number alone
  await reading($, [five(10, 4), week(35)])
  await clock.advance(2_000)
  for (const [columns, line] of [
    [72, `✻ Opus 5.5 ◆ storefront ◕  5h ┽─── 10% ${timeLabel(NOW + 4 * HOUR, NOW, MESSAGES.en)}  7d ━┽── 35%  Ctx ━─── 25%`],
    [66, '✻ Opus 5.5 ◆ storefront ◕  5h ┽─── 10%  7d ━┽── 35%  Ctx ━─── 25%'],
    [60, '✻ Opus 5.5 ◆1 ◕  5h ┽─── 10%  7d ━┽── 35%  Ctx ━─── 25%'],
    [40, '✻ Opus 5.5 ◆1 ◕  5h 10%  7d 35%  Ctx 25%'],
  ] as const) {
    const narrow = await $.ui.mount(bandAt(columns))
    expect((await screenOf(narrow)).at(-1)).toBe(line)
    await narrow.unmount()
  }

  held['live:a'] = peer('a-folder-with-a-very-long-name', { status: 'waiting' })
  await clock.advance(5_100)
  expect(await text(/◆/)).toMatch(/^◆ a-folder-with-a…( \S+)?$/)
  held['live:b'] = peer('tools', { status: 'waiting' })
  await clock.advance(5_100)
  expect(await text(/◆/)).toMatch(/^◆2( \S+)?$/)
  // one that has no name to go by
  delete held['live:b']
  held['live:a'] = peer(' \u0007 ', { status: 'waiting' })
  await clock.advance(5_100)
  expect(await text(/◆/)).toMatch(/^◆1( \S+)?$/)
})

// ---------- how often the store is read for them ----------

// The store of the mod, and how many times it was gone over for the names of the others.
const counting = (on: any, held: Record<string, unknown> = {}) => {
  const count = { looks: 0 }
  storing(on, new Proxy(held, { ownKeys: it => ((count.looks += 1), Reflect.ownKeys(it)) }))
  session(on)
  return { held, count }
}
const during = async (count: { looks: number }, clock: { advance: (ms: number) => Promise<unknown> }, ms: number) => {
  const before = count.looks
  await clock.advance(ms)
  return count.looks - before
}

test('alone, a session looks for others six times a minute; with one at work it follows every five seconds, until a minute after the last has gone', { timeoutMs: SLOW_MS }, async ($, on) => {
  const { held, count } = counting(on)
  const { text, clock } = await working($, on, { context: ROOM })
  expect(await during(count, clock, 5 * MIN)).toBe(30)

  const line = async (status: 'busy' | 'waiting') => (held['live:a'] = peer('storefront', { status, at: await clock.now() }))
  await line('busy')
  expect(await during(count, clock, 10_000)).toBe(1)
  await line('busy')
  expect(await during(count, clock, MIN)).toBe(12)
  await line('waiting')
  await clock.advance(5_000)
  expect(await text(/◆/)).toMatch(/^◆ storefront( \S+)?$/)

  // between two of its turns it has no line, and the next one can stop on a question at once
  delete held['live:a']
  await clock.advance(5_000)
  expect(await text(/◆/)).toBe(undefined)
  await clock.advance(45_000)
  await line('waiting')
  await clock.advance(5_000)
  expect(await text(/◆/)).toMatch(/^◆ storefront( \S+)?$/)

  delete held['live:a']
  expect(await during(count, clock, MIN)).toBe(12)
  expect(await during(count, clock, 5 * MIN)).toBe(30)
})

test('a session that was killed leaves the band as its line grows old, and the line it left keeps nobody looking', { timeoutMs: SLOW_MS }, async ($, on) => {
  const { count } = counting(on, { 'live:a': peer('storefront', { status: 'waiting' }) })
  const { text, clock } = await working($, on, { context: ROOM })
  await clock.advance(75_000)
  expect(await text(/◆/)).toMatch(/^◆ storefront( \S+)?$/)
  await clock.advance(5_000)
  expect(await text(/◆/)).toBe(undefined)
  await clock.advance(MIN)
  expect(await during(count, clock, 5 * MIN)).toBe(30)
})

test('after the machine sleeps a session looks at once, and goes on looking until the others have renewed their lines', { timeoutMs: SLOW_MS }, async ($, on) => {
  const { held, count } = counting(on)
  const { wall, on: beneath } = wallOf(on)
  const { text, clock } = await working($, beneath, { context: ROOM })
  await clock.advance(30_000)
  wall.ahead += HOUR
  expect(await during(count, clock, 5_000)).toBe(1)

  held['live:a'] = peer('storefront', { status: 'waiting', at: await clock.now() + wall.ahead })
  await clock.advance(30_000)
  expect(await text(/◆/)).toMatch(/^◆ storefront( \S+)?$/)
  wall.ahead += 2 * HOUR
  await clock.advance(5_000)
  expect(await text(/◆/)).toBe(undefined)
  await clock.advance(25_000)
  held['live:a'] = peer('storefront', { status: 'waiting', at: await clock.now() + wall.ahead })
  await clock.advance(5_000)
  expect(await text(/◆/)).toMatch(/^◆ storefront( \S+)?$/)
})

test('with the band off nobody is looked for, and once it is back on they are told within seconds', { timeoutMs: SLOW_MS }, async ($, on) => {
  const { held, count } = counting(on)
  const { text, clock } = await working($, on, { context: ROOM })
  await $.command.run({ command: 'cockpit', args: 'off' } as never)
  expect(await during(count, clock, 2 * MIN)).toBe(0)
  held['live:a'] = peer('storefront', { status: 'waiting', at: await clock.now() })
  await $.command.run({ command: 'cockpit', args: 'on' } as never)
  await clock.advance(5_000)
  expect(await text(/◆/)).toMatch(/^◆ storefront( \S+)?$/)
})

// ---------- a session that failed ----------

const failed = (name: string, minutesAgo: number, more: Partial<Peer> = {}) => peer(name, { status: 'waiting', since: NOW - minutesAgo * MIN, failedAt: NOW - minutesAgo * MIN, isInTurn: false, ...more })

test('a session whose last response failed says so to the others, until something new is asked of it', { timeoutMs: SLOW_MS }, async ($, on) => {
  const held = storing(on)
  session(on)
  const { clock, complete } = await working($, on, { context: ROOM })
  const mine = () => held['live:mine'] as Peer | undefined
  const turn = async (reason: string) => {
    await $.session.state({ status: 'busy' } as never)
    await $.turn.start({ turnId: 't1', text: 'hi' } as never)
    await complete(reason)
    await $.session.state({ status: 'idle' } as never)
    await clock.advance(2_100)
  }
  // one that ended well, or that the person stopped, is at rest
  for (const reason of ['answer', 'aborted']) {
    await turn(reason)
    expect(mine()).toBe(undefined)
  }
  await turn('error')
  const since = mine()?.failedAt
  expect(mine()).toMatchObject({ name: 'cockpit', status: 'waiting', isInTurn: false, agents: 0, doing: null })
  expect(typeof since).toBe('number')
  // it goes on saying so while it rests: the others drop a line that grows old
  await clock.advance(3 * MIN)
  expect(mine()?.failedAt).toBe(since)
  expect((await clock.now()) - (mine()?.at ?? 0) < 40_000).toBe(true)

  await turn('answer')
  expect(mine()).toBe(undefined)
  await turn('refusal')
  expect(mine()?.failedAt === undefined).toBe(false)
  await $.session.end({ reason: 'clear', sessionId: 's1', resume: {} } as never)
  await clock.advance(MIN)
  expect(mine()).toBe(undefined)
})

test('a session whose folder has no name is counted, and leaves the band when it goes', async ($, on) => {
  const held = storing(on, { 'live:a': peer('', { status: 'waiting' }) })
  session(on)
  const { text, clock } = await working($, on, { context: ROOM })
  const seen: (string | undefined)[] = []
  for (const more of [{}, { 'live:b': peer('tools', { status: 'waiting' }) }, { 'live:b': undefined }, { 'live:a': undefined }]) {
    Object.assign(held, more)
    // and past the light that crosses the sign
    await clock.advance(8_000)
    seen.push((await text(/◆/))?.split(' ')[0])
  }
  expect(seen).toEqual(['◆1', '◆2', '◆1', undefined])
})

test('the others see a session that failed for half an hour on the band, and for as long as it stands in their rows', { timeoutMs: SLOW_MS }, async ($, on) => {
  const held = storing(on, { 'live:a': failed('storefront', 0) })
  session(on)
  const { text, clock } = await working($, on, { context: ROOM })
  await clock.advance(5_100)
  expect(await text(/✗/)).toMatch(/^✗ storefront( \S+)?$/)
  held['live:a'] = failed('storefront', 0, { at: NOW + 29 * MIN })
  await clock.advance(29 * MIN)
  expect(await text(/✗/)).toMatch(/^✗ storefront( \S+)?$/)
  held['live:a'] = failed('storefront', 0, { at: NOW + 31 * MIN })
  await clock.advance(2 * MIN)
  expect(await text(/✗|◆/)).toBe(undefined)
})

test('with the quota used up a failure is no news on the band', async ($, on) => {
  const held = storing(on, { 'live:a': failed('storefront', 0), 'live:b': peer('tools', { status: 'waiting' }) })
  session(on)
  const { text, clock } = await working($, on, { context: ROOM })
  await reading($, [five(100, 2), week(40)])
  await clock.advance(5_100)
  // the one that waits for an answer is told as ever
  expect(await text(/◆/)).toMatch(/^◆ tools( \S+)?$/)
  delete held['live:b']
  await clock.advance(5_100)
  expect(await text(/◆|✗/)).toBe(undefined)
})

test('a session that failed stands after those that wait and before those at work', () => {
  const all = [peer('busy', { since: NOW - 9 * HOUR }), failed('storefront', 12), peer('waits', { status: 'waiting', since: NOW - MIN })]
  const live = livePeers(all.map(one => ({ ...one, at: NOW })), NOW)
  expect(plain(workRows(NONE, new Map(), live, MESSAGES.en, NOW, 100, 10).rows)).toEqual([
    '  1 other session at work',
    '  ◆ waits       Opus 5.5  waiting for you                    1m',
    `  ✗ storefront  Opus 5.5  failed ${timeLabel(NOW - 12 * MIN, NOW, MESSAGES.en)} · another session    12m`,
    '  ▸ busy        Opus 5.5  thinking                         9h00',
  ])
  expect(waitersOf(live, NOW, false)).toEqual([{ name: 'waits', since: NOW - MIN, call: 'waiting' }])
  expect(waitersOf(live.slice(1), NOW, false)).toEqual([{ name: 'storefront', since: NOW - 12 * MIN, call: 'failed' }])
  // what an older version of the mod wrote, and what no version did
  expect(readPeer(peer('a', { status: 'waiting' }))).toEqual(peer('a', { status: 'waiting' }))
  expect(readPeer(failed('a', 1))).toEqual(failed('a', 1))
  expect(readPeer({ ...failed('a', 1), failedAt: 'now' })).toBe(null)
})

// ---------- the mod loaded again in an open session ----------

// Claude Code tells what the session is doing before the start of the new copy, which counts as present only from then on.
const reloaded = (on: any, state: { status: string }) => {
  on('session.id', () => ({ value: 'mine' }))
  on('session.root', () => ({ value: '/home/me/cockpit' }))
  on('session.state', (_: unknown, e: { status: string }) => ({ status: e.status }))
  let isTold = false
  on('session.info', async ($: any) => {
    if (!isTold) {
      isTold = true
      await $.session.state(state)
    }
    return { value: { transcriptPath: '', state } }
  })
}

for (const what of ['goes on', 'ends at once'] as const)
  test(`the line of before a reload is taken up by the new copy: the work ${what}`, async ($, on) => {
    const since = NOW - 10 * MIN
    const held = storing(on, { 'live:mine': peer('cockpit', { at: NOW - 20_000, since, isInTurn: false, agents: 1 }) })
    const state = { status: 'busy' }
    reloaded(on, state)
    const { clock } = await open($, on, { context: ROOM })
    if (what === 'ends at once') await $.session.state({ status: 'idle' } as never)
    await clock.advance(2_100)
    // renewed, with the time it has been at work, or gone: nobody is told of work that is over
    expect(held['live:mine']).toEqual(what === 'goes on' ? expect.objectContaining({ at: NOW + 2_000, status: 'busy', since }) : undefined)
  })

test('a session that failed goes on saying so after a reload, and one brought back after a crash does not', { timeoutMs: SLOW_MS }, async ($, on) => {
  const held = storing(on, { 'live:mine': failed('cockpit', 12, { at: NOW - 20_000 }) })
  reloaded(on, { status: 'idle' })
  const { clock } = await open($, on, { context: ROOM })
  await clock.advance(3 * MIN)
  expect(held['live:mine']).toMatchObject({ status: 'waiting', failedAt: NOW - 12 * MIN })
  expect((await clock.now()) - ((held['live:mine'] as Peer).at ?? 0) < 40_000).toBe(true)
})

test('a line gone silent says nothing of the session brought back under its id', async ($, on) => {
  const held = storing(on, { 'live:mine': failed('cockpit', 200, { at: NOW - HOUR }) })
  reloaded(on, { status: 'idle' })
  const { clock } = await open($, on, { context: ROOM })
  await clock.advance(MIN)
  expect(held['live:mine']).toBe(undefined)
})

// ---------- a session the quota stopped ----------

test('a session the quota stopped says until when, and calls only when it is still stopped after that', { timeoutMs: SLOW_MS }, async ($, on) => {
  const held = storing(on)
  session(on)
  const { clock, complete } = await working($, on, { context: ROOM })
  await $.session.state({ status: 'busy' } as never)
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await reading($, [five(100, 2), week(61)])
  await complete('error')
  await $.session.state({ status: 'idle' } as never)
  await clock.advance(2_500)
  const line = held['live:mine'] as Peer
  const back = timeLabel(NOW + 2 * HOUR, NOW, MESSAGES.en)
  const seen = (ms: number, isSpent: boolean) => {
    const now = NOW + ms
    const peers = livePeers([{ ...line, at: now }], now)
    return [waitersOf(peers, now, isSpent).length, plain(workRows(NONE, new Map(), peers, MESSAGES.en, now, 60, 10).rows).at(-1)?.replace(/^ *(.) [^ ]+ */, '$1 ').replace(/ +/g, ' ')]
  }
  expect(seen(5_000, false)).toEqual([0, `✗ Opus 5.5 out of quota until ${back} 5s`])
  expect(seen(HOUR, true)).toEqual([0, `✗ Opus 5.5 out of quota until ${back} 1h00`])
  // Claude Code goes on by itself a minute or two after that
  expect(seen(2 * HOUR + MIN, false)).toEqual([0, `✗ Opus 5.5 out of quota until ${back} 2h01`])
  expect(seen(2 * HOUR + 6 * MIN, false)).toEqual([1, '◆ Opus 5.5 waiting for you 2h06'])
  expect(seen(2 * HOUR + 40 * MIN, false)).toEqual([0, '◆ Opus 5.5 waiting for you 2h40'])
})

test('a session the quota stops in its first turn is told of it a moment after it failed', { timeoutMs: SLOW_MS }, async ($, on) => {
  const held = storing(on)
  session(on)
  const { clock, complete } = await working($, on, { context: ROOM })
  await $.session.state({ status: 'busy' } as never)
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await complete('error')
  await $.session.state({ status: 'idle' } as never)
  await reading($, [five(100, 2), week(61)])
  await clock.advance(2_500)
  expect((held['live:mine'] as Peer).freeAt).toBe(NOW + 2 * HOUR)
  // and it stands as the line is renewed
  await clock.advance(MIN)
  expect((held['live:mine'] as Peer).freeAt).toBe(NOW + 2 * HOUR)
})

test('one that fails for another reason with the quota used up, as on usage credits, says that it failed', { timeoutMs: SLOW_MS }, async ($, on) => {
  const held = storing(on)
  session(on)
  on('classic.StopFailure', () => ({}) as never)
  const { clock, complete } = await working($, on, { context: ROOM })
  const isHeldAfter = async (error: string) => {
    await $.session.state({ status: 'busy' } as never)
    await $.turn.start({ turnId: 't1', text: 'hi' } as never)
    await reading($, [five(100, 2), week(61)])
    await $.classic.StopFailure({ error } as never)
    await complete('error')
    await $.session.state({ status: 'idle' } as never)
    await clock.advance(2_500)
    return (held['live:mine'] as Peer).freeAt !== undefined
  }
  expect([await isHeldAfter('rate_limit'), await isHeldAfter('server_error')]).toEqual([true, false])
})

// ---------- a clock that is set back ----------

test('a line dated ahead of the clock is of no session, and one at work writes its own again', { timeoutMs: SLOW_MS }, async ($, on) => {
  const { wall, on: beneath } = wallOf(on)
  const held = storing(on, { 'live:ghost': peer('ghost', { at: NOW + 2 * HOUR, status: 'waiting' }) })
  session(on)
  const { text, clock } = await working($, beneath, { context: ROOM })
  expect(held['live:ghost']).toBe(undefined)
  held['live:ghost'] = peer('ghost', { at: NOW + 2 * HOUR, status: 'waiting' })
  await clock.advance(5_100)
  expect(await text(/◆/)).toBe(undefined)

  await $.session.state({ status: 'busy' } as never)
  await clock.advance(2_100)
  expect((held['live:mine'] as Peer).status).toBe('busy')
  wall.ahead = -HOUR
  await clock.advance(31_000)
  // by the new time, and not only once the clock is back where it was
  expect((held['live:mine'] as Peer).at < NOW).toBe(true)
})

// ---------- a session drawn by an app ----------

const APP_STATE = { status: 'waiting', waitingFor: 'permission prompt' } as never

test('a session drawn by an app follows the others and is told to them from when the app is there, and one with nobody there is not', { timeoutMs: SLOW_MS }, async ($, on) => {
  let looks = 0
  const held = { 'live:a': peer('storefront', { status: 'waiting' }) } as Record<string, unknown>
  storing(on, new Proxy(held, { ownKeys: it => ((looks += 1), Reflect.ownKeys(it)) }))
  session(on)
  on('session.state', (_, e) => ({ status: e.status }))
  const now: string[] = []
  inApp(on, now)
  const { text, clock } = await open($, on, { context: ROOM }, false)
  await $.session.state(APP_STATE)
  await reading($, [five(37), week(40)])
  looks = 0
  await clock.advance(MIN)
  expect([looks, await text(/◆/), held['live:mine']]).toEqual([0, undefined, undefined])

  await attach($, now)
  await clock.advance(2_100)
  // what it was at before anyone came is told as well
  expect((held['live:mine'] as Peer | undefined)?.status).toBe('waiting')
  held['live:a'] = peer('storefront', { status: 'waiting', at: NOW + 80_000 })
  held.quota = { at: NOW + 70_000, windows: [five(55), week(40)] }
  await clock.advance(30_000)
  expect([await text(/◆/), await text(/^5\d%$/)]).toEqual([expect.stringMatching(/^◆ storefront/), '55%'])
  // a second page changes nothing
  looks = 0
  await clock.advance(MIN)
  const alone = looks
  await attach($, now, 'phone')
  looks = 0
  await clock.advance(MIN)
  expect(looks).toBe(alone)
  held.isOff = true
  await clock.advance(30_000)
  expect(await text(/^5h$/)).toBe(undefined)
})

test('the mod loaded again in a session an app is already drawing goes on following the others', async ($, on) => {
  storing(on, { 'live:a': peer('storefront', { status: 'waiting' }) })
  session(on)
  inApp(on, ['desktop'])
  const { text, clock } = await open($, on, { context: ROOM }, false)
  await clock.advance(5_100)
  expect(await text(/◆/)).toMatch(/^◆ storefront( \S+)?$/)
})

test('a session that goes on under another id takes its line along, and leaves none behind', { timeoutMs: SLOW_MS }, async ($, on) => {
  const held = storing(on)
  let id = 'first'
  on('session.id', () => ({ value: id }))
  on('session.root', () => ({ value: '/home/me/cockpit' }))
  on('session.info', () => ({ value: { transcriptPath: '', state: { status: 'idle' } } }) as never)
  const { clock } = await working($, on, { context: ROOM })
  const lines = () => Object.keys(held).filter(name => name.startsWith('live:'))
  await $.session.state({ status: 'busy' } as never)
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await clock.advance(2_100)
  expect(lines()).toEqual(['live:first'])
  id = 'second'
  await clock.advance(MIN)
  expect(lines()).toEqual(['live:second'])
})
