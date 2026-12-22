import { expect, test } from 'claude-code/testing'

import type { Peer } from '../types'
import { timeLabel } from './band'
import { MESSAGES } from './i18n'
import { livePeers, readPeer, waitersOf } from './peers'
import { SLOW_MS, bandAt, five, HOUR, MIN, NOW, peer, plain, reading, ROOM, screenOf, storing, week, working } from './testing'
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
  expect(await text(/◆/)).toBe('◆ storefront')
  // on a terminal of 80 columns the name outlasts the counts and the reset times, and a narrower one has room for the number alone
  await reading($, [five(10, 4), week(35)])
  await clock.advance(2_000)
  for (const [columns, line] of [
    [74, '✻ Opus 5.5 ◆ storefront  ◕ High  5h ▰▱▱▱▱ 10%  7d ▰▰▱▱▱ 35%  Ctx ▰▱▱▱▱ 25%'],
    [73, '✻ Opus 5.5 ◆1  ◕ High  5h ▰▱▱▱▱ 10%  7d ▰▰▱▱▱ 35%  Ctx ▰▱▱▱▱ 25%'],
    [40, '✻ Opus 5.5 ◆1  ◕ High  5h 10%  7d 35%  Ctx 25%'],
  ] as const) {
    const narrow = await $.ui.mount(bandAt(columns))
    expect((await screenOf(narrow)).at(-1)).toBe(line)
    await narrow.unmount()
  }

  held['live:a'] = peer('a-folder-with-a-very-long-name', { status: 'waiting' })
  await clock.advance(5_100)
  expect(await text(/◆/)).toBe('◆ a-folder-with-a…')
  held['live:b'] = peer('tools', { status: 'waiting' })
  await clock.advance(5_100)
  expect(await text(/◆/)).toBe('◆2')
  // one that has no name to go by
  delete held['live:b']
  held['live:a'] = peer(' \u0007 ', { status: 'waiting' })
  await clock.advance(5_100)
  expect(await text(/◆/)).toBe('◆1')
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
    await clock.advance(5_100)
    seen.push(await text(/◆/))
  }
  expect(seen).toEqual(['◆1', '◆2', '◆1', undefined])
})

test('the others see a session that failed for half an hour on the band, and for as long as it stands in their rows', { timeoutMs: SLOW_MS }, async ($, on) => {
  const held = storing(on, { 'live:a': failed('storefront', 0) })
  session(on)
  const { text, clock } = await working($, on, { context: ROOM })
  await clock.advance(5_100)
  expect(await text(/◆/)).toBe('◆ storefront')
  held['live:a'] = failed('storefront', 0, { at: NOW + 29 * MIN })
  await clock.advance(29 * MIN)
  expect(await text(/◆/)).toBe('◆ storefront')
  held['live:a'] = failed('storefront', 0, { at: NOW + 31 * MIN })
  await clock.advance(2 * MIN)
  expect(await text(/◆/)).toBe(undefined)
})

test('with the quota used up a failure is no news on the band', async ($, on) => {
  const held = storing(on, { 'live:a': failed('storefront', 0), 'live:b': peer('tools', { status: 'waiting' }) })
  session(on)
  const { text, clock } = await working($, on, { context: ROOM })
  await reading($, [five(100, 2), week(40)])
  await clock.advance(5_100)
  // the one that waits for an answer is told as ever
  expect(await text(/◆/)).toBe('◆ tools')
  delete held['live:b']
  await clock.advance(5_100)
  expect(await text(/◆/)).toBe(undefined)
})

test('a session that failed stands after those that wait and before those at work', () => {
  const all = [peer('busy', { since: NOW - 9 * HOUR }), failed('storefront', 12), peer('waits', { status: 'waiting', since: NOW - MIN })]
  const live = livePeers(all.map(one => ({ ...one, at: NOW })), NOW)
  expect(plain(workRows(NONE, new Map(), live, MESSAGES.en, NOW, 100, 10).rows)).toEqual([
    '  other sessions',
    '  ◆ waits       Opus 5.5  waiting for you                    1m',
    `  ✗ storefront  Opus 5.5  failed ${timeLabel(NOW - 12 * MIN, NOW, MESSAGES.en)}                      12m`,
    '  ▸ busy        Opus 5.5  thinking                         9h00',
  ])
  expect(waitersOf(live, NOW, false)).toEqual(['waits', 'storefront'])
  // what an older version of the mod wrote, and what no version did
  expect(readPeer(peer('a', { status: 'waiting' }))).toEqual(peer('a', { status: 'waiting' }))
  expect(readPeer(failed('a', 1))).toEqual(failed('a', 1))
  expect(readPeer({ ...failed('a', 1), failedAt: 'now' })).toBe(null)
})
