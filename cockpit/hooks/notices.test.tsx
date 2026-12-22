import { expect, test } from 'claude-code/testing'

import { isTold, PACED, readTold, timeLabel, withTold } from './band'
import { MESSAGES } from './i18n'
import * as kit from './testing'
import { answering, at, BAND, focusing, HOUR, MIN, NOW, open, reading, ROOM, SLOW_MS, storing, week } from './testing'

// ---------- a level of the quota is told once, where the person is ----------

// with an hour and a half left, 68% lasts until the reset, 72% is ahead of time, and neither is on course to run out before it
const LEFT = 1.5
const five = (percentUsed: number, hours = LEFT) => kit.five(percentUsed, hours)
const notice = (percent: number, hours = LEFT) => `5h at ${percent}%, resets ${timeLabel(NOW + hours * HOUR, NOW, MESSAGES.en)}`
const mark = (level: number, hours = LEFT) => ({ kind: 'five_hour', resetsAt: at(hours * HOUR), level })

test('a session opened for one task tells a level nobody has told yet, on its first reading', async ($, on) => {
  const held = storing(on, { told: [] })
  const { toasts } = await open($, on, { context: ROOM })
  await reading($, [five(92), week(40)])
  expect(toasts).toEqual([notice(92)])
  expect(held.told).toEqual([mark(90)])
  await reading($, [five(94), week(40)])
  expect(toasts.length).toBe(1)
})

test('a level another session told is not told again, and the next one is', async ($, on) => {
  const held = storing(on, { told: [mark(70), { kind: 'seven_day', resetsAt: at(-HOUR), level: 90 }, 'broken'] })
  const { toasts } = await open($, on, { context: ROOM })
  await reading($, [five(72)])
  expect(toasts).toEqual([])
  await reading($, [five(91)])
  expect(toasts).toEqual([notice(91)])
  // what is over, or cannot be read, leaves
  expect(held.told).toEqual([mark(90)])
})

test('with no word of what was told before, as after an update, the levels are written down in silence', async ($, on) => {
  const held = storing(on)
  const { toasts } = await open($, on, { context: ROOM })
  await reading($, [five(92)])
  expect(toasts).toEqual([])
  expect(held.told).toEqual([mark(90)])
  // from there on they are told; a new window starts over
  await reading($, [five(91, 6)])
  expect(toasts).toEqual([notice(91, 6)])
})

test('a window on course to run out is told as soon as it is, once, and not again at 70%', async ($, on) => {
  const held = storing(on, { told: [] })
  const { toasts } = await open($, on, { context: ROOM })
  // an hour into the window
  await reading($, [five(15, 4), week(40)])
  expect(toasts).toEqual([])
  await reading($, [five(30, 4), week(40)])
  // 30% in an hour: the other 70 in two and a third more
  const label = (ms: number) => timeLabel(NOW + ms, NOW, MESSAGES.en)
  const paced = `5h runs out ${label(HOUR * (1 / 0.3 - 1))} at this pace, before it resets ${label(4 * HOUR)}`
  expect(toasts).toEqual([paced])
  expect(held.told).toEqual([mark(PACED, 4)])
  await reading($, [five(72, 4), week(40)])
  expect(toasts.length).toBe(1)
  await reading($, [five(91, 4), week(40)])
  expect(toasts).toEqual([paced, notice(91, 4)])
})

test('a warning that cooled down while it waited to be told is left for when it is one again', { timeoutMs: SLOW_MS }, async ($, on) => {
  const held = storing(on, { told: [] })
  focusing(on, () => 'blurred')
  const { toasts, clock, text } = await open($, on, { context: ROOM })
  await reading($, [five(10, 4), week(40)])
  // an hour into the window, just enough to run out before its reset; a minute later it no longer is
  await reading($, [five(21.4, 4), week(40)])
  expect(await text(/⚠/)).toMatch(/^⚠ out /)
  await clock.advance(2 * MIN)
  expect(await text(/⚠/)).toBe(undefined)
  expect(toasts).toEqual([])
  expect(held.told).toEqual([])
  await reading($, [five(40, 4), week(40)])
  await clock.advance(2 * MIN)
  expect(toasts.length).toBe(1)
  expect(toasts[0]).toMatch(/^5h runs out /)
})

test('a pace nobody was told of, held at its edge, does not swallow the notice of 70%', { timeoutMs: SLOW_MS }, async ($, on) => {
  const held = storing(on, { told: [] })
  focusing(on, () => 'blurred')
  const { toasts, clock } = await open($, on, { context: ROOM })
  await reading($, [five(10, 4), week(40)])
  await reading($, [five(21.4, 4), week(40)])
  await clock.advance(2 * MIN)
  // from here on just ahead of time: enough to hold the level, and not to warn
  for (const hours of [2, 3, 3.5]) {
    await clock.advance(NOW + (hours - 1) * HOUR - (await clock.now()))
    await reading($, [five(hours * 20.4, 4), week(40)])
    await clock.advance(1.5 * MIN)
  }
  expect(toasts.length).toBe(1)
  expect(toasts[0]).toMatch(/^5h at 71%, resets /)
  expect(held.told).toEqual([mark(70, 4)])
})

// a 5-hour window used at an even pace, read each time it moves a whole point, with the requests of one long turn in between
for (const [perHour, from, to, what] of [[21.5, 0.6, 2.2, 'on the edge of running out'], [20.1, 3.4, 4.4, 'past 70% and on time']] as const)
  for (const isInteractive of [true, false])
    test(`a level is told once, ${what}${isInteractive ? '' : ', with nobody at the keyboard'}`, { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
      on('turn.step', answering(() => 100_000))
      storing(on, { told: [] })
      const { toasts, clock, step } = await open($, on, { context: ROOM }, isInteractive)
      const start = NOW - from * HOUR
      const window = (percentUsed: number) => ({ kind: 'five_hour', percentUsed, resetsAt: new Date(start + 5 * HOUR).toISOString() })
      const usedAt = (now: number) => Math.floor(((now - start) / HOUR) * perHour)
      let used = usedAt(NOW)
      await reading($, [window(used), week(40)])
      await $.turn.start({ turnId: 't1', text: 'a long task' } as never)
      for (let now = NOW; now <= start + to * HOUR; now += MIN) {
        if (usedAt(now) > used) await reading($, [window((used = usedAt(now))), week(40)])
        await step()
        await clock.advance(MIN)
      }
      expect(toasts.length).toBe(1)
    })

test('the end of a request leaves the level of the quota to the readings, one that comes at the same moment included', { options: { animations: false } }, async ($, on) => {
  on('turn.step', answering(() => 100_000))
  // what the end of the request has to read is held back, so that a reading comes in between
  let held: Promise<void> | null = null
  let release: () => void = () => {}
  on('state.get', { plugin: 'cockpit', key: 'rhythm' }, async (_: unknown, e: unknown, next: any) => {
    const wait = held
    held = null
    await wait
    return next(e)
  })
  storing(on, { told: [] })
  const { toasts, clock, step } = await open($, on, { context: ROOM }, false)
  await reading($, [five(68), week(40)])
  held = new Promise<void>(resolve => {
    release = resolve
  })
  const stepping = step()
  await clock.settle()
  await reading($, [five(92), week(40)])
  release()
  await stepping
  await reading($, [five(93), week(40)])
  expect(toasts).toEqual([notice(92)])
})

test('a quota that goes down in the middle of a window, with another plan, is warned of again as it climbs', async ($, on) => {
  const held = storing(on, { told: [] })
  const { toasts } = await open($, on, { context: ROOM })
  for (const percent of [60, 72, 91, 9, 40, 72, 91]) await reading($, [five(percent), week(40)])
  expect(toasts).toEqual([notice(72), notice(91), notice(72), notice(91)])
  expect(held.told).toEqual([mark(90)])
})

test('the week on course to run out is not told: Claude Code itself does', async ($, on) => {
  storing(on, { told: [] })
  const { toasts, text } = await open($, on, { context: ROOM })
  await reading($, [five(10), week(60, 118)])
  expect(await text(/⚠/)).toMatch(/^⚠ out/)
  expect(toasts).toEqual([])
  // at 70% ahead of time it is news, as it always was
  await reading($, [five(10), week(71, 118)])
  expect(toasts).toEqual([`7d at 71%, resets ${timeLabel(NOW + 118 * HOUR, NOW, MESSAGES.en)}`])
})

test('whoever uses most of a window on time is not warned at 70%, in words or in color', async ($, on) => {
  storing(on, { told: [] })
  const { toasts, clock } = await open($, on, { context: ROOM })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const colorAt = async (percent: number) => {
    await reading($, [five(10), week(percent, 25)])
    await clock.advance(3_000)
    return (await ui.find({ type: 'Text', text: /^7d$/ }))?.props.color
  }
  // 85% of the week has passed
  expect(await colorAt(78)).toBe('success')
  expect(toasts).toEqual([])
  expect(await colorAt(88)).toBe('warning')
  expect(toasts.length).toBe(1)
  expect(await colorAt(93)).toBe('error')
  expect(toasts.length).toBe(2)
  await ui.unmount()
})

test('the session the person is at tells what another one read, and that one keeps quiet', async ($, on) => {
  const held = storing(on, { told: [] })
  focusing(on, () => 'focused')
  const { toasts, clock } = await open($, on, { context: ROOM })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await reading($, [five(68), week(40)])
  held.quota = { at: NOW + 1_000, windows: [five(92), week(40)] }
  await clock.advance(30_100)
  expect(toasts).toEqual([notice(92)])
  expect((await ui.find({ type: 'Text', text: /^5h$/ }))?.props.inverse).toBe(true)
  expect(held.told).toEqual([mark(90)])
  await ui.unmount()
})

for (const other of ['tells it', 'does not'] as const) {
  test(`a session read in the background waits for the one the person is at, which ${other}`, async ($, on) => {
    const held = storing(on, { told: [] })
    focusing(on, () => 'blurred')
    const { toasts, clock } = await open($, on, { context: ROOM })
    await reading($, [five(68)])
    await reading($, [five(92)])
    expect(toasts).toEqual([])
    await clock.advance(20_000)
    if (other === 'tells it') held.told = [mark(90)]
    // the level is never lost: after a while it says so itself
    await clock.advance(2 * MIN)
    expect(toasts).toEqual(other === 'tells it' ? [] : [notice(92)])
    expect(held.told).toEqual([mark(90)])
  })
}

test('a terminal that does not say who is there tells what it read at once, and what others read after a while', async ($, on) => {
  const held = storing(on, { told: [] })
  const { toasts, clock } = await open($, on, { context: ROOM })
  await reading($, [five(68), week(40)])
  await reading($, [five(72), week(40)])
  expect(toasts).toEqual([notice(72)])
  held.quota = { at: NOW + 1_000, windows: [five(92), week(40)] }
  await clock.advance(35_000)
  expect(toasts.length).toBe(1)
  await clock.advance(MIN)
  expect(toasts).toEqual([notice(72), notice(92)])
})

for (const quiet of ['the band off', 'the alerts off'] as const) {
  test(`with ${quiet} a level is written down and not told`, { options: { alerts: quiet !== 'the alerts off' } }, async ($, on) => {
    const held = storing(on, { told: [], isOff: quiet === 'the band off' })
    const { toasts } = await open($, on, { context: ROOM })
    await reading($, [five(68)])
    await reading($, [five(92)])
    expect(toasts).toEqual([])
    expect(held.told).toEqual([mark(90)])
  })
}

test('with no one at the keyboard a session speaks for itself and leaves the word to the others', async ($, on) => {
  const held = storing(on, { told: [] })
  const { toasts } = await open($, on, { context: ROOM }, false)
  await reading($, [five(68)])
  await reading($, [five(92)])
  expect(toasts).toEqual([notice(92)])
  expect(held.told).toEqual([])
})

test('a store that another session holds is asked again, and one that never answers does not silence the notice', async ($, on) => {
  let isBusy = true
  const held = storing(on, { told: [] }, name => name === 'told' && isBusy)
  const { toasts } = await open($, on, { context: ROOM })
  await reading($, [five(68)])
  await reading($, [five(92)])
  expect(toasts).toEqual([])
  isBusy = false
  await reading($, [five(93)])
  expect(toasts).toEqual([notice(93)])
  expect(held.told).toEqual([mark(90)])
})

test('what was told belongs to a window of one account', () => {
  const w = (hours: number, percentUsed = 92) => ({ kind: 'five_hour', percentUsed, resetsAt: at(hours * HOUR) })
  const told = readTold([mark(90), null, { kind: 'five_hour' }, mark(90, -1)], NOW)
  expect(told).toEqual([mark(90)])
  expect(readTold({ told }, NOW)).toEqual([])
  expect(isTold(told, w(LEFT), 90)).toBe(true)
  expect(isTold(told, w(LEFT), PACED)).toBe(true)
  // seconds apart it is the same reset; minutes apart it is another account
  expect(isTold(told, { ...w(LEFT), resetsAt: at(LEFT * HOUR + 2_000) }, 90)).toBe(true)
  expect(isTold(told, { ...w(LEFT), resetsAt: at(LEFT * HOUR + 10 * MIN) }, 90)).toBe(false)
  expect(isTold([mark(70)], w(LEFT), PACED)).toBe(false)
  // the slack of the levels, below which the quota has gone down
  expect([85, 84].map(percent => isTold(told, w(LEFT, percent), 90))).toEqual([true, false])
  expect(isTold([mark(PACED)], w(LEFT, 3), PACED)).toBe(true)
  expect(withTold([mark(70), mark(90, 5)], [w(LEFT)], () => 90)).toEqual([mark(90, 5), mark(90)])
})
