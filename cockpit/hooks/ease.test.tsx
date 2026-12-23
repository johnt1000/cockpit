import { expect, test } from 'claude-code/testing'

import type { Reading } from '../types'
import { LOCALES, MESSAGES } from './i18n'
import { signsOn } from './session/explain'
import { askEffort, at, BAND, bandAt, five, FULL, HOUR, limits, MIN, NOW, open, ROOM, screenOf, SLOW_MS, storing, week, working } from './testing'

const T = MESSAGES.en

test('a level picked in the menu of /effort shows at once, and one for this session alone waits for the next request', { options: { animations: false } }, async ($, on) => {
  let level: string | undefined = 'medium'
  let picked: string | undefined = 'high'
  on('settings.read', () => ({ value: { modelSettings: { 'claude-opus-5-5': level === undefined ? {} : { effortLevel: level } } } }) as never)
  on('command.run', { command: 'effort' }, () => {
    level = picked
    return {}
  })
  const { text } = await open($, on, { effort: '' })
  const effort = () => text(/^[◔◑◕●◉]$/)
  await askEffort($, '')
  expect(await effort()).toBe('◕')
  // nothing changed in the settings: closed with nothing chosen, or chosen for this session alone
  await askEffort($, '')
  expect(await effort()).toBe(undefined)
  picked = 'low'
  await askEffort($, '')
  expect(await effort()).toBe('◔')
})

test('each sign is explained once, by one session, and only while nothing is being answered', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const held = storing(on, { explained: [] })
  const { toasts, clock, complete } = await open($, on, { context: ROOM, rateLimits: [five(20, 2.5), week(40, 84)] })
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await clock.advance(31_000)
  expect(toasts).toEqual([])
  await complete('answer')
  await clock.advance(31_000)
  expect(toasts).toEqual([T.demo.rest])
  expect(held.explained).toEqual(['rest'])
  await clock.advance(5 * MIN)
  expect(toasts.length).toBe(1)
})

test('what another session has explained is not said again, nor anything with the notices off', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  storing(on, { explained: ['rest'] })
  const { toasts, clock } = await open($, on, { context: ROOM, rateLimits: [five(20, 2.5), week(40, 84)] })
  await clock.advance(2 * MIN)
  expect(toasts).toEqual([])
})
test('with the notices off no sign is explained', { options: { animations: false, alerts: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  storing(on, { explained: [] })
  const { toasts, clock } = await open($, on, { context: ROOM, rateLimits: [five(20, 2.5), week(40, 84)] })
  await clock.advance(2 * MIN)
  expect(toasts).toEqual([])
})

test('of the signs on the band, the one that asks for something is explained first', () => {
  const data = { windows: [five(62, 2.5), week(40, 84)], model: null, effort: null, coldTokens: 90_000 } as unknown as Reading
  expect(signsOn(data, null, 1, NOW, T).slice(0, 3)).toEqual(['pace', 'waiting', 'cold'])
  expect(signsOn({ windows: [], model: null, effort: null }, null, 0, NOW, T)).toEqual([])
})

test('a click on the cache opens the context, and one on the wake-up what is at work', { options: { animations: false } }, async ($, on) => {
  storing(on)
  const context = { tokens: 100_000, window: 400_000, percent: 25, breakdown: FULL }
  const { clock, complete } = await working($, on, { context, promptCache: { isWarm: true, expiresAt: NOW + 40_000, ttl: '5m', recacheTokens: 90_000 } } as never)
  const when = new Date(NOW + 20 * MIN)
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await $.classic.Stop({ background_tasks: [], session_crons: [{ id: 'c1', schedule: `${when.getMinutes()} ${when.getHours()} * * *`, recurring: true, prompt: 'x' }] } as never)
  await complete('answer')
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  for (const [key, shows] of [['cache', /┆/], ['wake', /wakes by itself/]] as const) {
    await ui.press({ key })
    await clock.advance(1)
    expect((await screenOf(ui)).some(line => shows.test(line))).toBe(true)
    await ui.press({ key })
    await clock.advance(1)
  }
  await ui.unmount()
})

for (const language of LOCALES) {
  test(`a screen reader hears words and no signs, in ${language}`, { options: { language } }, async ($, on) => {
    on('session.info', () => ({ value: { transcriptPath: '', isScreenReader: true } }) as never)
    await open($, on, { context: { tokens: 332_000, window: 400_000, percent: 83, breakdown: limits(400_000, 340_000) }, rateLimits: [{ kind: 'five_hour', percentUsed: 62, resetsAt: at(2.5 * HOUR) }, week(40, 84)] } as never)
    const ui = await $.ui.mount(bandAt(120))
    const line = (await screenOf(ui)).at(-1) ?? ''
    expect(/[━╾─┼┽┿┤┥⚠↺↓◔◑◕●◉✻×◆❄◷☾]/.test(line)).toBe(false)
    expect(line).toContain('5h 62%')
    expect(/\{\w+\}/.test(line)).toBe(false)
    await ui.unmount()
  })
}
