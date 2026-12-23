import { expect, test } from 'claude-code/testing'

import { cellWidth, isTold, PACED, readTold, timeLabel, withTold } from './band'
import { MESSAGES } from './i18n'
import { paceEta } from './pace'
import * as kit from './testing'
import { answering, at, attach, BAND, focusing, HOUR, inApp, MIN, NOW, open, reading, ROOM, SLOW_MS, storing, week } from './testing'

// ---------- a level of the quota is told once, where the person is ----------

// with an hour and a half left, 68% lasts until the reset, 72% is ahead of time, and neither is on course to run out before it
const LEFT = 1.5
const five = (percentUsed: number, hours = LEFT) => kit.five(percentUsed, hours)
const label = (ms: number) => timeLabel(ms, NOW, MESSAGES.en)
// `later`: how long after the reading it is told; past 90% it says when the window runs out, which moves with the clock
const notice = (percent: number, hours = LEFT, later = 0) => {
  const out = paceEta(five(percent, hours), NOW + later)
  return `5h at ${percent}%, ${percent >= 90 && out !== null ? `runs out ${label(out)}, ` : ''}resets ${label(NOW + hours * HOUR)}`
}
// how long a notice stands, and the next one waits
const SHOWN_MS = 8_000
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

test('a window on course to run out is told once half of it is used, once, and not again at 70%', async ($, on) => {
  const held = storing(on, { told: [] })
  const { toasts, clock, text } = await open($, on, { context: ROOM })
  // an hour into the window
  await reading($, [five(15, 4), week(40)])
  expect(await text(/⚠/)).toBe(undefined)
  await reading($, [five(30, 4), week(40)])
  // the band says so from the first moment, and the notice waits
  expect(await text(/⚠/)).toMatch(/^⚠ (out |\d+ min$)/)
  expect(toasts).toEqual([])
  expect(held.told).toEqual([])
  await reading($, [five(50, 4), week(40)])
  // half of it in an hour: the other half in one more
  const paced = `5h runs out ${label(NOW + HOUR)} at this pace, before it resets ${label(NOW + 4 * HOUR)}`
  expect(toasts).toEqual([paced])
  expect(held.told).toEqual([mark(PACED, 4)])
  await reading($, [five(72, 4), week(40)])
  await clock.advance(SHOWN_MS)
  expect(toasts.length).toBe(1)
  await reading($, [five(91, 4), week(40)])
  expect(toasts).toEqual([paced, notice(91, 4, SHOWN_MS)])
})

test('the longest notice fits a terminal of 80 columns in every language, with a weekday in both of its times', () => {
  // in one line, as the classic mode writes it: with the name of the mod before it, and cut past 76 cells
  for (const [locale, t] of Object.entries(MESSAGES))
    for (const day of t.days) {
      const said = `cockpit: ${t.alertPaceReset.replace('{label}', '5h').replace('{out}', `${day} 00:52`).replace('{time}', `${day} 02:46`)}`
      expect(`${locale} ${said} ${cellWidth(said) <= 76}`).toBe(`${locale} ${said} true`)
    }
})

test('the last notice before the quota is gone says when that is, but for the week, and fits one line in every language', async ($, on) => {
  storing(on, { told: [] })
  const { toasts, clock } = await open($, on, { context: ROOM })
  await reading($, [five(92), week(91, 60)])
  await clock.advance(SHOWN_MS)
  expect(notice(92)).toMatch(/^5h at 92%, runs out \d\d:\d\d, resets \d\d:\d\d$/)
  // that of a week is a guess, and the band alone has it
  expect(toasts).toEqual([notice(92), `7d at 91%, resets ${label(NOW + 60 * HOUR)}`])
  // where a notice is one line, 80 columns have room for 76 cells of it, with the name of the mod before it
  for (const [locale, t] of Object.entries(MESSAGES)) {
    const said = t.alertOut.replace('{label}', t.spendLimit).replace('{percent}', '100').replace('{out}', `${t.days[3]} 00:52`).replace('{time}', `${t.days[3]} 02:35`)
    expect(`${locale} ${cellWidth(`cockpit: ${said}`) <= 76}`).toBe(`${locale} true`)
  }
})

test('a notice that waits its turn is not shown once the band is turned off', async ($, on) => {
  storing(on, { told: [] })
  const { toasts, clock } = await open($, on, { context: ROOM })
  await reading($, [five(92), week(91, 60)])
  expect(toasts).toEqual([notice(92)])
  await $.command.run({ command: 'cockpit', args: 'off' } as never)
  await clock.advance(3 * SHOWN_MS)
  // nor when it is back on, with another one to tell
  await $.command.run({ command: 'cockpit', args: 'on' } as never)
  await clock.advance(3 * SHOWN_MS)
  expect(toasts).toEqual([notice(92)])
})

test('a warning that cooled down while it waited to be told is left for when it is one again', { timeoutMs: SLOW_MS }, async ($, on) => {
  const held = storing(on, { told: [] })
  focusing(on, () => 'blurred')
  const { toasts, clock, text } = await open($, on, { context: ROOM })
  await reading($, [five(10, 2.5), week(40)])
  // half of the window gone, and just enough used to run out before its reset; a minute later it no longer is
  await reading($, [five(52.8, 2.5), week(40)])
  expect(await text(/⚠/)).toMatch(/^⚠ (out |\d+ min$)/)
  await clock.advance(2 * MIN)
  expect(await text(/⚠/)).toBe(undefined)
  expect(toasts).toEqual([])
  expect(held.told).toEqual([])
  await reading($, [five(60, 2.5), week(40)])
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
for (const [perHour, from, to, what] of [[21.5, 2.2, 3.2, 'on the edge of running out'], [20.1, 3.4, 4.4, 'past 70% and on time']] as const)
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
  const { toasts, clock } = await open($, on, { context: ROOM })
  for (const percent of [60, 72, 91, 9, 40, 72, 91]) {
    await reading($, [five(percent), week(40)])
    await clock.advance(SHOWN_MS)
  }
  expect(toasts).toEqual([notice(72), notice(91, LEFT, 2 * SHOWN_MS), notice(72), notice(91, LEFT, 6 * SHOWN_MS)])
  expect(held.told).toEqual([mark(90)])
})

test('a window that is over is not told of again before its timer takes it away', async ($, on) => {
  storing(on, { told: [] })
  const { toasts, clock } = await open($, on, { context: ROOM })
  await reading($, [five(92, 0.1), week(40)])
  expect(toasts.length).toBe(1)
  // half a second past the reset a turn fails, and Claude Code tells the figures it holds
  await clock.advance(0.1 * HOUR + 500)
  await $.session.measure({ changed: ['cost'], context: ROOM, rateLimits: [five(92, 0.1), week(40)] } as never)
  expect(toasts.length).toBe(1)
})

test('the week on course to run out is not told: Claude Code itself does', async ($, on) => {
  storing(on, { told: [] })
  const { toasts, text } = await open($, on, { context: ROOM })
  await reading($, [five(10), week(60, 118)])
  expect(await text(/⚠/)).toMatch(/^⚠ (out |\d+ min$)/)
  expect(toasts).toEqual([])
  // at 70% ahead of time it is news, as it always was
  await reading($, [five(10), week(71, 118)])
  expect(toasts).toEqual([`7d at 71%, resets ${timeLabel(NOW + 118 * HOUR, NOW, MESSAGES.en)}`])
})

test('whoever uses most of a window on time is not warned at 70%, and a little ahead of it in words alone', async ($, on) => {
  storing(on, { told: [] })
  const { toasts, clock } = await open($, on, { context: ROOM })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const colorAt = async (percent: number) => {
    await reading($, [five(10), week(percent, 25)])
    await clock.advance(SHOWN_MS)
    return (await ui.find({ type: 'Text', text: /^7d$/ }))?.props.color
  }
  // 85% of the week has passed
  expect(await colorAt(78)).toBe(undefined)
  expect(toasts).toEqual([])
  expect(await colorAt(88)).toBe(undefined)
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
  expect(toasts).toEqual([notice(92, LEFT, 30_000)])
  // the light crosses it, once
  const isLit = async () => (await ui.findAll({ type: 'Text', text: /./ })).some(one => one.props.color === 'text' && one.props.bold === true && /^(5h?|h|[━╾┿]+|9?2?%)$/.test(one.text))
  await clock.advance(240)
  expect(await isLit()).toBe(true)
  await clock.advance(1_500)
  expect(await isLit()).toBe(false)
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
    expect(toasts).toEqual(other === 'tells it' ? [] : [notice(92, LEFT, MIN)])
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
  expect(toasts).toEqual([notice(72), notice(92, LEFT, 1.5 * MIN)])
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

test('a session drawn by an app tells a level for all, and once the app has left it leaves the word to the others', async ($, on) => {
  const held = storing(on, { told: [] })
  const now: string[] = []
  inApp(on, now)
  const { toasts, clock } = await open($, on, { context: ROOM }, false)
  await attach($, now)
  await reading($, [five(68), week(40)])
  await reading($, [five(72), week(40)])
  expect(held.told).toEqual([mark(70)])
  await clock.advance(SHOWN_MS)
  // the page now shows another chat
  now.pop()
  await reading($, [five(91), week(40)])
  expect(held.told).toEqual([mark(70)])
  await clock.advance(SHOWN_MS)
  // back at this one, where nobody else has told it
  await attach($, now)
  await reading($, [five(92), week(40)])
  expect(held.told).toEqual([mark(90)])
  await clock.advance(SHOWN_MS)
  await reading($, [five(93), week(40)])
  expect(toasts).toEqual([notice(72), notice(91), notice(92)])
})

test('what sessions long gone have spent is gathered in an app too, once it has come', async ($, on) => {
  const slot = NOW - (NOW % 600_000)
  const old = [{ at: slot - 8 * HOUR, model: 'claude-opus-5-5', fresh: 1_000 }]
  const held = storing(on, { 'spend:gone': old })
  on('session.id', () => ({ value: 'mine' }))
  const now: string[] = []
  inApp(on, now)
  const { clock } = await open($, on, { context: ROOM }, false)
  expect(held['spend:gone']).toEqual(old)
  await attach($, now)
  await clock.advance(1)
  expect([held['spend:gone'], held['spend:past']]).toEqual([undefined, old])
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

test('notices given together come one after the other: outside the full-screen mode the last one would be all there is to read', async ($, on) => {
  storing(on, { told: [] })
  const { toasts, clock } = await open($, on, { context: ROOM })
  await reading($, [five(60), week(40)])
  await reading($, [five(92), week(91)], { tokens: 300_000, window: 400_000, percent: 75 })
  const all = ['Context at 75%', notice(92), `7d at 91%, resets ${timeLabel(NOW + 90 * HOUR, NOW, MESSAGES.en)}`]
  for (const n of [1, 2, 3, 3]) {
    expect(toasts).toEqual(all.slice(0, n))
    await clock.advance(SHOWN_MS - 100)
    expect(toasts.length).toBe(n)
    await clock.advance(100)
  }
  // and once they are over the next one does not wait
  await reading($, [five(92), week(91)], { tokens: 372_000, window: 400_000, percent: 93 })
  expect(toasts.at(-1)).toBe('Context at 93%')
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
