import { expect, test } from 'claude-code/testing'

import { isTold, readTold, timeLabel, withTold } from './band'
import { MESSAGES } from './i18n'
import { at, BAND, five, focusing, HOUR, MIN, NOW, open, reading, ROOM, storing, week } from './testing'

// ---------- a level of the quota is told once, where the person is ----------

const notice = (percent: number, hours = 3) => `5h at ${percent}%, resets ${timeLabel(NOW + hours * HOUR, NOW, MESSAGES.en)}`
const mark = (level: number, hours = 3) => ({ kind: 'five_hour', resetsAt: at(hours * HOUR), level })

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
  await reading($, [five(75)])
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
  await reading($, [five(71, 8)])
  expect(toasts).toEqual([notice(71, 8)])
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
  expect(isTold(told, w(3), 90)).toBe(true)
  // seconds apart it is the same reset; minutes apart it is another account
  expect(isTold(told, { ...w(3), resetsAt: at(3 * HOUR + 2_000) }, 90)).toBe(true)
  expect(isTold(told, { ...w(3), resetsAt: at(3 * HOUR + 10 * MIN) }, 90)).toBe(false)
  expect(isTold([mark(70)], w(3), 90)).toBe(false)
  expect(withTold([mark(70), mark(90, 5)], [w(3)], () => 90)).toEqual([mark(90, 5), mark(90)])
})
