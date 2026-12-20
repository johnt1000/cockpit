import { expect, mock, test } from 'claude-code/testing'

import { MESSAGES, resolveLocale } from './i18n'
import { alertLevel, bar, barParts, cellWidth, coldCache, contextCount, crewRise, estimateTokens, icon, isSameAccount, isTipOn, loadedContext, morphFrame, paceEta, readShared, runsOutLabel, timeLabel, topLevel } from './band'
import { lensCells, lensOf, lensRow, spanWidth, toolName } from './lens'

const BAND = { plugin: 'cockpit', component: 'AbovePrompt', props: { hasSurvey: false } as never } as const
const CONFIG_ROWS: never = [
  { key: 'model', label: 'Model', kind: 'enum', value: 'claude-opus-5-5', provider: { kind: 'settings' }, isLocked: false },
  { key: 'effortLevel', label: 'Effort', kind: 'enum', value: 'high', provider: { kind: 'settings' }, isLocked: false },
] as never

test('shows model, effort and quota windows with bars on every surface', async ($, on) => {
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('config.list', () => ({ value: CONFIG_ROWS }))
  on('env.get', () => ({ value: undefined }))
  on('session.usage', () => ({
    value: {
      startedAt: 0,
      context: { window: 200_000 },
      rateLimits: [
        { kind: 'seven_day_fable', percentUsed: 12.5 },
        { kind: 'seven_day', percentUsed: 41 },
        { kind: 'five_hour', percentUsed: 92 },
      ],
    },
  }))
  on('clock.now', () => ({ value: Date.parse('2026-12-17T20:00:00-03:00') }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect((await ui.find({ type: 'Text', text: /Opus 5\.5/ }))?.text).toBe('Opus 5.5')
    expect((await ui.find({ type: 'Text', text: /High$/ }))?.text).toBe('◕ High')
    expect((await ui.find({ type: 'Text', text: /^5h$/ }))?.text).toBe('5h')
    expect((await ui.find({ type: 'Text', text: /^92%$/ }))?.text).toBe('92%')
    expect((await ui.find({ type: 'Text', text: /^Fable$/ }))?.text).toBe('Fable')
    expect((await ui.find({ type: 'Text', text: /^13%$/ }))?.text).toBe('13%')
    // 92% rounds to 5 filled cells, and no text with a space inside the bar
    expect((await ui.find({ type: 'Text', text: /^▰{5}$/ }))?.text).toBe('▰▰▰▰▰')
    expect(await ui.find({ type: 'Text', text: /[▰▱] [▰▱]/ })).toBeFalsy()
    await ui.unmount()
  }
})

test('bar has 5 cells, and tells apart the ones it has just gained', () => {
  expect(bar(53)).toEqual({ filled: '▰▰▰', gained: '', empty: '▱▱' })
  expect(bar(53, 19)).toEqual({ filled: '▰', gained: '▰▰', empty: '▱▱' })
  expect(bar(1).filled).toBe('▰')
  expect(bar(35).filled).toBe('▰▰')
  expect(bar(100)).toEqual({ filled: '▰▰▰▰▰', gained: '', empty: '' })
  expect(bar(0)).toEqual({ filled: '', gained: '', empty: '▱▱▱▱▱' })
})

test('the next cell of a bar blinks while working, told apart from the level', () => {
  const blinks = [0, 240, 360, 600, 720].map(at => isTipOn({ phase: 'working', since: 0 }, at))
  expect(blinks).toEqual([true, true, false, false, true])
  expect(isTipOn({ phase: 'idle', since: 0 }, 0)).toBe(false)
  expect(barParts(bar(37), false)).toEqual([{ text: '▰▰', tone: 'filled' }, { text: '▱▱▱', tone: 'empty' }])
  expect(barParts(bar(37), true)).toEqual([
    { text: '▰▰', tone: 'filled' },
    { text: '▰', tone: 'tip' },
    { text: '▱▱', tone: 'empty' },
  ])
  expect(barParts(bar(100), true)).toEqual([{ text: '▰▰▰▰▰', tone: 'filled' }])
})

test('the icon breathes while working, blooms when done and rests', () => {
  const frames = Array.from({ length: 10 }, (_, i) => icon({ phase: 'working', since: 0 }, i * 120)).join('')
  expect(frames).toBe('·✢✶✻✽✽✻✶✢·')
  expect(icon({ phase: 'done', since: 0 }, 100)).toBe('✽')
  expect(icon({ phase: 'done', since: 0 }, 400)).toBe('✻')
  expect(icon({ phase: 'idle', since: 0 }, 0)).toBe('✻')
})

test('alert levels hold within five points, so a figure hovering around 70 alerts once', () => {
  expect(alertLevel(71)).toBe(70)
  expect(alertLevel(68, 70)).toBe(70)
  expect(alertLevel(60, 70)).toBe(0)
  expect(alertLevel(92, 70)).toBe(90)
})

test('effort and model come from the request; a quota rise shows as ↑ for one minute', async ($, on) => {
  const clock = mock.clock(on)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('config.list', () => ({ value: [] }))
  on('env.get', () => ({ value: undefined }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200_000 }, rateLimits: [{ kind: 'five_hour', percentUsed: 53 }] } }))
  on('session.measure', (_, e) => ({ changed: e.changed ?? [] }))
  on('turn.step', async function* () {
    return { turnId: 't1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: { model: 'claude-fable-5-2', input_tokens: 1, output_tokens: 1 } } as never
  })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  await $.session.measure({ changed: ['rateLimits'], rateLimits: [{ kind: 'five_hour', percentUsed: 54.5 }] } as never)
  for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-fable-5-2', effort: 'xhigh', messageCount: 1 } as never)) {
    // just drain the stream
  }

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /↑/ }))?.text).toBe('↑1.5')
  expect((await ui.find({ type: 'Text', text: /Fable/ }))?.text).toBe('Fable 5.2')
  expect((await ui.find({ type: 'Text', text: /Very high$/ }))?.text).toBe('● Very high')

  await clock.advance(61_000)
  expect(await ui.find({ type: 'Text', text: /↑/ })).toBeFalsy()
  await ui.unmount()
})

test('shows context usage with short token counts', async ($, on) => {
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('config.list', () => ({ value: CONFIG_ROWS }))
  on('env.get', () => ({ value: undefined }))
  on('session.usage', () => ({
    value: { startedAt: 0, context: { tokens: 230_000, window: 1_000_000, percent: 23 }, rateLimits: [{ kind: 'five_hour', percentUsed: 10 }] },
  }))
  on('clock.now', () => ({ value: Date.parse('2026-12-17T20:00:00-03:00') }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /^Ctx$/ }))?.text).toBe('Ctx')
  expect((await ui.find({ type: 'Text', text: /^23%$/ }))?.text).toBe('23%')
  expect((await ui.find({ type: 'Text', text: /\// }))?.text).toBe('230.0k/1M')
  await ui.unmount()
})

test('measures context against the compaction window when it is smaller than the model window', async ($, on) => {
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('config.list', () => ({ value: CONFIG_ROWS }))
  on('env.get', () => ({ value: undefined }))
  on('session.usage', (_, e) => ({
    value: {
      startedAt: 0,
      context: { tokens: 160_000, window: 1_000_000, percent: 16, ...(e.breakdown ? { breakdown: { rawMaxTokens: 400_000 } } : {}) },
      rateLimits: [{ kind: 'five_hour', percentUsed: 10 }],
    } as never,
  }))
  on('clock.now', () => ({ value: 1_000 }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /\// }))?.text).toBe('160.0k/400k')
  expect((await ui.find({ type: 'Text', text: /^40%$/ }))?.text).toBe('40%')
  await ui.unmount()
})

test('locale: explicit option, then Claude Code language, then system locale, then English', () => {
  expect(resolveLocale('de', 'portuguese', 'ja_JP.UTF-8')).toBe('de')
  expect(resolveLocale('auto', 'Português', 'en_US.UTF-8')).toBe('pt-BR')
  expect(resolveLocale('auto', null, 'zh_CN.UTF-8')).toBe('zh-CN')
  expect(resolveLocale('auto', null, 'es_ES.UTF-8')).toBe('es')
  expect(resolveLocale('auto', null, 'C')).toBe('en')
  expect(resolveLocale(undefined, null, undefined)).toBe('en')
})

const bandAt = (columns: number) => ({ ...BAND, props: { hasSurvey: false, bodyColumns: columns } as never, surface: 'terminal' as const })

test('a narrow band drops token counts, then reset times, then bars', async ($, on) => {
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('config.list', () => ({ value: CONFIG_ROWS }))
  on('env.get', () => ({ value: undefined }))
  on('session.usage', () => ({
    value: {
      startedAt: 0,
      context: { tokens: 159_000, window: 400_000, percent: 40 },
      rateLimits: [{ kind: 'five_hour', percentUsed: 10, resetsAt: '2026-12-17T23:30:00-03:00' }],
    },
  }))
  // a minute before the reset, so it reads as a time of day (not a weekday) in any time zone
  on('clock.now', () => ({ value: Date.parse('2026-12-17T23:29:00-03:00') }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  // full: "◆ Opus 5.5  ◕ High" 18, "  5h ▰▱▱▱▱ 10% ↺ 23:30" 22, "  Ctx ▰▰▱▱▱ 40% 159.0k/400k" 27
  const seen = async (columns: number) => {
    const ui = await $.ui.mount(bandAt(columns))
    const has = async (text: RegExp) => Boolean(await ui.find({ type: 'Text', text }))
    const result = [await has(/159\.0k/), await has(/↺/), await has(/▰/), await has(/^10%$/)]
    await ui.unmount()
    return result
  }
  expect(await seen(67)).toEqual([true, true, true, true])
  expect(await seen(66)).toEqual([false, true, true, true])
  expect(await seen(54)).toEqual([false, false, true, true])
  expect(await seen(46)).toEqual([false, false, false, true])
  expect(await seen(10)).toEqual([false, false, false, true])
})

test('morph frames keep one width, start from the old name and reach the new one', () => {
  const text = (step: number) => morphFrame({ from: 'Sonnet 5.5', to: 'Opus 5.5', step }).map(p => p.text).join('')
  for (let step = 0; step < 10; step++) expect([...text(step)].length).toBe(10)
  expect(text(0)).toBe('Sonnet\u00a05.5')
  expect(morphFrame({ from: 'Sonnet 5.5', to: 'Opus 5.5', step: 5 }).every(p => p.isParticle)).toBe(true)
  expect(cellWidth('上下文 5h')).toBe(9)
})

for (const animations of [true, false]) {
  test(`changing the model ${animations ? 'plays particles once' : 'does not animate when turned off'}`, { options: { animations } }, async ($, on) => {
    const clock = mock.clock(on)
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    on('config.list', () => ({ value: CONFIG_ROWS }))
    on('env.get', () => ({ value: undefined }))
    on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200_000 }, rateLimits: [] } }))
    on('turn.step', async function* () {
      return { turnId: 't1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: { model: 'claude-sonnet-5-5', input_tokens: 1, output_tokens: 1 } } as never
    })
    await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
    const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
    expect(await ui.find({ type: 'Text', text: /✦/ })).toBeFalsy()

    for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-sonnet-5-5', messageCount: 1 } as never)) {
      // just drain the stream
    }
    await clock.advance(480)
    expect(Boolean(await ui.find({ type: 'Text', text: /[⋆✧]/ }))).toBe(animations)
    await clock.advance(1_500)
    expect(await ui.find({ type: 'Text', text: /[⋆✧]/ })).toBeFalsy()
    expect((await ui.find({ type: 'Text', text: /Sonnet/ }))?.text).toBe('Sonnet 5.5')
    await ui.unmount()
  })
}

test('choosing opusplan keeps the model on screen until a request names one', async ($, on) => {
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('config.list', () => ({ value: CONFIG_ROWS }))
  on('config.set', (_, e) => ({ value: e.value }) as never)
  on('env.get', () => ({ value: undefined }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200_000 }, rateLimits: [] } }))
  on('clock.now', () => ({ value: 1_000 }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })

  await $.config.set({ key: 'model', value: 'opusplan' } as never)
  expect((await ui.find({ type: 'Text', text: /Opus/ }))?.text).toBe('Opus 5.5')
  expect(await ui.find({ type: 'Text', text: /✦/ })).toBeFalsy()
  await ui.unmount()
})

test('a settings change re-reads the context limit', async ($, on) => {
  let limit = 400_000
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('config.list', () => ({ value: CONFIG_ROWS }))
  on('config.set', (_, e) => ({ value: e.value }) as never)
  on('env.get', () => ({ value: undefined }))
  on('session.usage', () => ({
    value: { startedAt: 0, context: { tokens: 159_000, window: 1_000_000, percent: 16, breakdown: { rawMaxTokens: limit } }, rateLimits: [] } as never,
  }))
  on('clock.now', () => ({ value: 1_000 }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /\// }))?.text).toBe('159.0k/400k')

  limit = 600_000
  await $.config.set({ key: 'autoCompact', value: true } as never)
  expect((await ui.find({ type: 'Text', text: /\// }))?.text).toBe('159.0k/600k')
  await ui.unmount()
})

// Sat 2026-12-19 22:05 in Brazil; the week resets on Thu 2026-12-24 21:00, so it started on Thu 2026-12-17 21:00
const NOW = Date.parse('2026-12-19T22:05:00-03:00')
const WEEK_RESET = '2026-12-24T21:00:00-03:00'

test('pace: says when a window runs out, only when that is before the reset', () => {
  const eta = paceEta({ kind: 'seven_day', percentUsed: 50, resetsAt: WEEK_RESET }, NOW)
  // 49 h in at 50%: out after about 98 h, on Monday night
  expect(new Date(eta ?? 0).toISOString().slice(0, 13)).toBe('2026-12-22T02')
  expect(runsOutLabel(eta ?? 0, NOW, MESSAGES.en)).toMatch(/^(Mon|Tue)$/)
  expect(runsOutLabel(NOW + 60_000, NOW, MESSAGES.en)).toMatch(/\d\d:\d\d$/)
  // 36% would run out a day and a half early at a constant pace, but nights and days off are still to come
  expect(paceEta({ kind: 'seven_day', percentUsed: 36, resetsAt: WEEK_RESET }, NOW)).toBe(null)
  expect(paceEta({ kind: 'seven_day', percentUsed: 20, resetsAt: WEEK_RESET }, NOW)).toBe(null)
  // too early in the window to project
  expect(paceEta({ kind: 'five_hour', percentUsed: 30, resetsAt: '2026-12-20T02:50:00-03:00' }, NOW)).toBe(null)
  expect(paceEta({ kind: 'spend_limit', percentUsed: 80, resetsAt: WEEK_RESET }, NOW)).toBe(null)
})

test('the band shows the pace warning in place of the reset, and a model window only once it is used', async ($, on) => {
  let fable = 0
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('config.list', () => ({ value: CONFIG_ROWS }))
  on('env.get', () => ({ value: undefined }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200_000 }, rateLimits: [] } }))
  on('session.measure', (_, e) => ({ changed: e.changed ?? [] }))
  const clock = mock.clock(on, { now: NOW })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const measure = () =>
    $.session.measure({
      changed: ['rateLimits'],
      rateLimits: [
        { kind: 'seven_day', percentUsed: 50, resetsAt: WEEK_RESET },
        { kind: 'seven_day_fable', percentUsed: fable, resetsAt: WEEK_RESET },
      ],
    } as never)

  await measure()
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /⚠/ }))?.text).toMatch(/^⚠ out \S+$/)
  expect(await ui.find({ type: 'Text', text: /↺/ })).toBeFalsy()
  expect(await ui.find({ type: 'Text', text: /^Fable$/ })).toBeFalsy()

  fable = 8
  await measure()
  await clock.advance(1_500)
  expect((await ui.find({ type: 'Text', text: /^Fable$/ }))?.text).toBe('Fable')
  expect((await ui.find({ type: 'Text', text: /^8%$/ }))?.text).toBe('8%')
  await ui.unmount()
})

test('a window that resets while idle goes to zero, and a used-up model window leaves', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('config.list', () => ({ value: CONFIG_ROWS }))
  on('env.get', () => ({ value: undefined }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200_000 }, rateLimits: [] } }))
  on('session.measure', (_, e) => ({ changed: e.changed ?? [] }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const soon = new Date(NOW + 60_000).toISOString()
  await $.session.measure({
    changed: ['rateLimits'],
    rateLimits: [
      { kind: 'five_hour', percentUsed: 80, resetsAt: soon },
      { kind: 'seven_day_fable', percentUsed: 40, resetsAt: soon },
    ],
  } as never)

  await clock.advance(1_500)
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /^80%$/ }))?.text).toBe('80%')
  expect((await ui.find({ type: 'Text', text: /^Fable$/ }))?.text).toBe('Fable')
  // the reset says so for a few seconds, then the band goes quiet
  await clock.advance(60_500)
  expect((await ui.find({ type: 'Text', text: /^✦$/ }))?.text).toBe('✦')
  await clock.advance(5_000)
  expect(await ui.find({ type: 'Text', text: /^✦$/ })).toBeFalsy()
  expect((await ui.find({ type: 'Text', text: /^0%$/ }))?.text).toBe('0%')
  expect(await ui.find({ type: 'Text', text: /^Fable$/ })).toBeFalsy()
  await ui.unmount()
})

for (const alerts of [true, false]) {
  test(`crossing 70% and 90% ${alerts ? 'is announced once per level' : 'is silent with alerts off'}`, { options: { alerts, language: 'pt-BR' } }, async ($, on) => {
    const toasts: string[] = []
    mock.clock(on, { now: NOW })
    on('ui.toast', (_, e) => {
      toasts.push(e.text)
      return { value: undefined }
    })
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    on('config.list', () => ({ value: CONFIG_ROWS }))
    on('env.get', () => ({ value: undefined }))
    // a session that opens already past 70% is not news
    on('session.usage', () => ({
      value: { startedAt: 0, context: { tokens: 150_000, window: 200_000, percent: 75 }, rateLimits: [{ kind: 'five_hour', percentUsed: 50 }] },
    }))
    on('session.measure', (_, e) => ({ changed: e.changed ?? [] }))
    await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
    const measure = (percentUsed: number) =>
      $.session.measure({
        changed: ['rateLimits'],
        context: { tokens: 150_000, window: 200_000, percent: 75 },
        rateLimits: [{ kind: 'five_hour', percentUsed, resetsAt: '2026-12-19T23:30:00-03:00' }],
      } as never)

    await measure(69)
    expect(toasts).toEqual([])
    await measure(71)
    await measure(75)
    await measure(91)
    await measure(95)
    // the notice gives the reset in the time zone of whoever runs the test
    const reset = timeLabel(Date.parse('2026-12-19T23:30:00-03:00'), NOW, MESSAGES['pt-BR'])
    expect(toasts).toEqual(alerts ? [`5h em 71%, renova ${reset}`, `5h em 91%, renova ${reset}`] : [])
  })
}

test('the last minute of the prompt cache counts down, then leaves', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  const expiresAt = NOW + 300_000
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('config.list', () => ({ value: CONFIG_ROWS }))
  on('env.get', () => ({ value: undefined }))
  on('session.usage', () => ({
    value: { startedAt: 0, context: { window: 200_000 }, rateLimits: [], promptCache: { isWarm: true, expiresAt, ttl: '5m' } } as never,
  }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /◷/ })).toBeFalsy()
  await clock.advance(255_000)
  expect((await ui.find({ type: 'Text', text: /◷/ }))?.text).toBe('◷ cache 0:45')
  await clock.advance(50_000)
  expect(await ui.find({ type: 'Text', text: /◷/ })).toBeFalsy()
  await ui.unmount()
})

test('a compaction that reports no size drains the context bar, then the item leaves', async ($, on) => {
  const clock = mock.clock(on)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('config.list', () => ({ value: CONFIG_ROWS }))
  on('env.get', () => ({ value: undefined }))
  on('session.usage', () => ({
    value: { startedAt: 0, context: { tokens: 160_000, window: 200_000, percent: 80 }, rateLimits: [] },
  }))
  const kept = [{ role: 'user', text: 'summary', toolUses: [], toolResults: [] }]
  on('session.compact', () => ({ messages: kept }) as never)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /^80%$/ }))?.text).toBe('80%')
  await $.session.compact({ trigger: 'manual', messages: kept } as never)
  expect((await ui.find({ type: 'Text', text: /^Ctx$/ }))?.text).toBe('Ctx')
  await clock.advance(360)
  expect((await ui.find({ type: 'Text', text: /^10%$/ }))?.text).toBe('10%')
  await clock.advance(2_000)
  expect(await ui.find({ type: 'Text', text: /^Ctx$/ })).toBeFalsy()
  await ui.unmount()
})

// 100k of the window is not conversation: a compaction to 40k leaves 140k
const BREAKDOWN = { totalTokens: 320_000, rawMaxTokens: 400_000, categories: [{ id: 'messages', tokens: 220_000 }, { id: 'system_tools', tokens: 100_000 }] }

for (const outcome of ['compacted', 'skipped', 'failed'] as const) {
  test(`the context bar moves during a compaction, and stays on the band after one that ${outcome}`, async ($, on) => {
    const clock = mock.clock(on, { now: NOW })
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    on('config.list', () => ({ value: CONFIG_ROWS }))
    on('env.get', () => ({ value: undefined }))
    on('session.usage', () => ({
      value: { startedAt: 0, context: { tokens: 320_000, window: 1_000_000, percent: 32, breakdown: BREAKDOWN }, rateLimits: [] } as never,
    }))
    on('session.measure', (_, e) => ({ changed: e.changed }) as never)
    let finish: () => void = () => {}
    const gate = new Promise<void>(resolve => {
      finish = resolve
    })
    const kept = [{ role: 'user', text: 'summary', toolUses: [], toolResults: [] }]
    on('session.compact', async () => {
      await gate
      if (outcome === 'failed') throw new Error('no summary')
      return (outcome === 'skipped' ? { skip: 'blocked' } : { messages: kept, tokensAfter: 40_000 }) as never
    })
    await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
    const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
    expect(await ui.find({ type: 'Text', text: /^320\.0k\/400k$/ })).toBeTruthy()

    const compaction = $.session.compact({ trigger: 'manual', messages: kept } as never).catch(() => null)
    await clock.advance(360)
    expect(await ui.find({ type: 'Text', text: /^compacting$/ })).toBeTruthy()
    expect((await ui.find({ type: 'Text', text: /^▰+$/ }))?.text).toBe('▰▰▰')
    await clock.advance(360)
    expect((await ui.find({ type: 'Text', text: /^▰+$/ }))?.text).toBe('▰▰')
    // a reading without a context figure does not take the item away meanwhile
    await $.session.measure({ context: { window: 1_000_000 }, rateLimits: [], changed: ['context'] } as never)
    expect(await ui.find({ type: 'Text', text: /^Ctx$/ })).toBeTruthy()

    finish()
    await compaction
    await clock.advance(2_000)
    await $.session.measure({ context: { window: 1_000_000 }, rateLimits: [], changed: ['context'] } as never).catch(() => null)
    expect(await ui.find({ type: 'Text', text: /^compacting$/ })).toBeFalsy()
    expect((await ui.find({ type: 'Text', text: /^✻$/ }))?.text).toBe('✻')
    if (outcome === 'compacted') {
      expect(await ui.find({ type: 'Text', text: /^~140\.0k\/400k$/ })).toBeTruthy()
      expect(await ui.find({ type: 'Text', text: /^35%$/ })).toBeTruthy()
      // the next response measures it, and the mark goes
      await $.session.measure({ context: { tokens: 152_000, window: 1_000_000, percent: 15 }, rateLimits: [], changed: ['context'] } as never)
      expect(await ui.find({ type: 'Text', text: /^152\.0k\/400k$/ })).toBeTruthy()
    }
    await ui.unmount()
  })
}

// A session with a measured context, whose turn.step streams what the test pushes
const usageOf = (input: number, output: number) => ({ input_tokens: input, output_tokens: output, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 })

for (const animations of [true, false]) {
  test(`the context count ${animations ? 'climbs while text streams' : 'moves only to exact figures with animations off'}`, { options: { animations } }, async ($, on) => {
    const clock = mock.clock(on, { now: NOW })
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    on('config.list', () => ({ value: CONFIG_ROWS }))
    on('env.get', () => ({ value: undefined }))
    on('session.usage', () => ({
      value: { startedAt: 0, context: { tokens: 100_000, window: 400_000, percent: 25 }, rateLimits: [] },
    }))
    on('turn.start', (_, e) => ({ turnId: e.turnId }) as never)
    on('turn.complete', () => ({ text: '' }) as never)
    on('turn.step', async function* () {
      yield { kind: 'text', index: 0, text: 'x'.repeat(8_000) } as never
      yield { kind: 'stop', stopReason: 'end_turn', usage: usageOf(101_000, 3_000) } as never
      return { turnId: 't1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as never
    })
    await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
    const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
    const count = async () => (await ui.find({ type: 'Text', text: /\/400k$/ }))?.text
    expect(await count()).toBe('100.0k/400k')

    await $.turn.start({ turnId: 't1', text: 'hi' } as never)
    const stream = $.turn.step({ turnId: 't1', index: 0, model: 'claude-opus-5-5', messageCount: 1 } as never)
    const first = await stream.next()
    expect((first.value as { text?: string }).text?.length).toBe(8_000)
    await clock.advance(240)
    const early = await count()
    // 25% is one cell; the blinking tip is the second one
    expect((await ui.find({ type: 'Text', text: /^▱+$/ }))?.text).toBe(animations ? '▱▱▱' : '▱▱▱▱')
    // same color while working: undimmed, it would take the terminal's own text color
    expect((await ui.find({ type: 'Text', text: /\/400k$/ }))?.props.dimColor).toBe(true)
    await clock.advance(6_000)
    // 8,000 characters are about 2,000 tokens
    expect(early === '100.0k/400k').toBe(!animations)
    expect(await count()).toBe(animations ? '102.0k/400k' : '100.0k/400k')

    for (let r = await stream.next(); !r.done; r = await stream.next()) {
      // just drain the stream
    }
    await $.turn.complete({ turnId: 't1', reason: 'answer', answer: '', durationMs: 1 } as never)
    await clock.advance(6_000)
    expect(await count()).toBe('104.0k/400k')
    await ui.unmount()
  })
}

test('an estimate that ran high holds during the response and is corrected at its end', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('config.list', () => ({ value: CONFIG_ROWS }))
  on('env.get', () => ({ value: undefined }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { tokens: 100_000, window: 400_000, percent: 25 }, rateLimits: [] } }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }) as never)
  on('turn.complete', () => ({ text: '' }) as never)
  on('turn.step', async function* () {
    yield { kind: 'thinking', index: 0, text: 'x'.repeat(40_000) } as never
    yield { kind: 'stop', stopReason: 'end_turn', usage: usageOf(101_000, 1_000) } as never
    return { turnId: 't1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as never
  })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const count = async () => (await ui.find({ type: 'Text', text: /\/400k$/ }))?.text

  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  const stream = $.turn.step({ turnId: 't1', index: 0, model: 'claude-opus-5-5', messageCount: 1 } as never)
  await stream.next()
  await clock.advance(8_000)
  expect(await count()).toBe('110.0k/400k')
  await stream.next()
  await clock.advance(1_000)
  expect(await count()).toBe('110.0k/400k')
  for (let r = await stream.next(); !r.done; r = await stream.next()) {
    // just drain the stream
  }
  await $.turn.complete({ turnId: 't1', reason: 'answer', answer: '', durationMs: 1 } as never)
  expect(await count()).toBe('102.0k/400k')
  await ui.unmount()
})

test('a percentage counts up to its new figure', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('config.list', () => ({ value: CONFIG_ROWS }))
  on('env.get', () => ({ value: undefined }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200_000 }, rateLimits: [{ kind: 'five_hour', percentUsed: 10 }] } }))
  on('session.measure', (_, e) => ({ changed: e.changed ?? [] }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const percent = async () => Number.parseInt((await ui.find({ type: 'Text', text: /%$/ }))?.text ?? '', 10)

  await $.session.measure({ changed: ['rateLimits'], rateLimits: [{ kind: 'five_hour', percentUsed: 50 }] } as never)
  expect(await percent()).toBe(10)
  await clock.advance(240)
  const midway = await percent()
  expect(midway > 10 && midway < 50).toBe(true)
  await clock.advance(1_500)
  expect(await percent()).toBe(50)
  await ui.unmount()
})

test('a window already past its reset when the session opens reads zero, and alerts start over', async ($, on) => {
  const toasts: string[] = []
  const clock = mock.clock(on, { now: NOW })
  on('ui.toast', (_, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('config.list', () => ({ value: CONFIG_ROWS }))
  on('env.get', () => ({ value: undefined }))
  on('session.usage', () => ({
    value: {
      startedAt: 0,
      context: { window: 200_000 },
      rateLimits: [{ kind: 'five_hour', percentUsed: 95, resetsAt: new Date(NOW - 1_000).toISOString() }],
    },
  }))
  on('session.measure', (_, e) => ({ changed: e.changed ?? [] }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /%$/ }))?.text).toBe('0%')

  // first reading of the new window, already past 70%: announced, and no false "↑"
  await $.session.measure({
    changed: ['rateLimits'],
    rateLimits: [{ kind: 'five_hour', percentUsed: 75, resetsAt: new Date(NOW + 5 * 3_600_000).toISOString() }],
  } as never)
  await clock.advance(1_500)
  expect(toasts.length).toBe(1)
  expect(await ui.find({ type: 'Text', text: /↑/ })).toBeFalsy()
  await ui.unmount()
})

test('two items crossing a level together both blink', async ($, on) => {
  mock.clock(on, { now: NOW })
  on('ui.toast', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('config.list', () => ({ value: CONFIG_ROWS }))
  on('env.get', () => ({ value: undefined }))
  on('session.usage', () => ({
    value: { startedAt: 0, context: { window: 200_000 }, rateLimits: [{ kind: 'five_hour', percentUsed: 60 }, { kind: 'seven_day', percentUsed: 60 }] },
  }))
  on('session.measure', (_, e) => ({ changed: e.changed ?? [] }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.session.measure({
    changed: ['rateLimits'],
    rateLimits: [{ kind: 'five_hour', percentUsed: 72 }, { kind: 'seven_day', percentUsed: 72 }],
  } as never)
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  for (const label of [/^5h$/, /^7d$/]) {
    expect((await ui.find({ type: 'Text', text: label }))?.props.inverse).toBe(true)
  }
  await ui.unmount()
})

test('/clear forgets the context and keeps the quota', async ($, on) => {
  mock.clock(on, { now: NOW })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.end', (_, e) => ({ sessionId: e.sessionId }) as never)
  on('config.list', () => ({ value: CONFIG_ROWS }))
  on('env.get', () => ({ value: undefined }))
  on('session.usage', () => ({
    value: { startedAt: 0, context: { tokens: 100_000, window: 400_000, percent: 25 }, rateLimits: [{ kind: 'five_hour', percentUsed: 33 }] },
  }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /^Ctx$/ }))?.text).toBe('Ctx')
  await $.session.end({ reason: 'clear', sessionId: 's1', resume: {} } as never)
  expect(await ui.find({ type: 'Text', text: /^Ctx$/ })).toBeFalsy()
  expect((await ui.find({ type: 'Text', text: /^33%$/ }))?.text).toBe('33%')
  await ui.unmount()
})

// ---------- figures that must not outlive what they measured ----------

const HOUR = 3_600_000
const at = (ms: number) => new Date(NOW + ms).toISOString()

// A session whose usage the test can change, with every event the band follows answered.
async function open($: any, on: any, usage: { context?: object; rateLimits?: object[] }) {
  const clock = mock.clock(on, { now: NOW })
  const toasts: string[] = []
  const session = { context: { window: 400_000 }, rateLimits: [], ...usage }
  on('ui.toast', (_: unknown, e: { text: string }) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('session.end', () => ({ sessionId: 's1' }))
  on('session.load', () => ({ skip: 'on hold' }))
  on('session.measure', (_: unknown, e: { changed?: string[] }) => ({ changed: e.changed ?? [] }))
  on('session.usage', () => ({ value: { startedAt: 0, ...session } }))
  on('config.list', () => ({ value: CONFIG_ROWS }))
  on('env.get', () => ({ value: undefined }))
  on('turn.start', (_: unknown, e: { turnId: string }) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const text = async (pattern: RegExp): Promise<string | undefined> => (await ui.find({ type: 'Text', text: pattern }))?.text
  const step = async (model = 'claude-opus-5-5', effort?: string) => {
    for await (const _ of $.turn.step({ turnId: 't1', index: 0, model, effort, messageCount: 1 })) {
      // just drain the stream
    }
  }
  const complete = (reason: string) => $.turn.complete({ turnId: 't1', reason, answer: '', durationMs: 1 })
  return { clock, toasts, session, text, step, complete }
}

const answering = (input: () => number) =>
  async function* () {
    yield { kind: 'stop', stopReason: 'end_turn', usage: usageOf(input(), 0) } as never
    return { turnId: 't1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as never
  }

// Only Claude Code itself can answer that a conversation was swapped, so a test can drive the refusal alone.
test('a rewind that is refused leaves the context as it is; the estimate after one comes from the breakdown', async ($, on) => {
  const { text } = await open($, on, { context: { tokens: 240_000, window: 400_000, percent: 60 } })
  await $.session.load({ id: 'refused' } as never)
  expect(await text(/400k$/)).toBe('240.0k/400k')
  expect(loadedContext({ window: 400_000, breakdown: { totalTokens: 82_000 } })).toEqual({ tokens: 82_000, window: 400_000, percent: 21, isEstimate: true })
  expect(loadedContext({ window: 400_000 })).toBe(null)
})

test('a context that shrank unannounced is corrected by the next request, not at the end of the turn', async ($, on) => {
  on('turn.step', answering(() => 80_000))
  const { text, clock, step } = await open($, on, { context: { tokens: 250_000, window: 400_000, percent: 63 } })
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await step()
  await clock.advance(2_000)
  expect(await text(/400k$/)).toBe('80.0k/400k')
})

test('a reading from before the reset does not bring the old window back, nor alert', async ($, on) => {
  const limits = [{ kind: 'five_hour', percentUsed: 92, resetsAt: at(60_000) }]
  const { text, clock, toasts } = await open($, on, { rateLimits: limits })
  await clock.advance(70_000)
  expect(await text(/%$/)).toBe('0%')
  await $.session.measure({ changed: ['cost'], context: { window: 400_000 }, rateLimits: limits } as never)
  await clock.advance(2_000)
  expect(await text(/%$/)).toBe('0%')
  expect(toasts).toEqual([])
})

test('an idle band never names a moment already past as the one a window runs out', async ($, on) => {
  const w = { kind: 'five_hour', percentUsed: 90, resetsAt: at(1.7 * HOUR) }
  const { text, clock } = await open($, on, { rateLimits: [w] })
  let redraws = 0
  let shown = await text(/⚠/)
  expect(shown).toBeTruthy()
  // nobody touches the band for an hour and a half: only its own timer can have redrawn it
  for (let minute = 1; minute <= 90; minute++) {
    await clock.advance(60_000)
    const now = NOW + minute * 60_000
    const label = await text(/⚠/)
    const ahead = Array.from({ length: 103 - minute }, (_, i) => `⚠ out ${timeLabel(now + i * 60_000, now, MESSAGES.en)}`)
    if (label !== undefined) expect(ahead).toContain(label)
    if (label !== shown) redraws += 1
    shown = label
  }
  expect(shown).toBeFalsy()
  expect(redraws < 12).toBe(true)
  expect(await text(/↺/)).toBeTruthy()
})

test('after a /resume an idle window still resets on time', async ($, on) => {
  const { text, clock } = await open($, on, { rateLimits: [{ kind: 'five_hour', percentUsed: 85, resetsAt: at(600_000) }] })
  await $.session.end({ reason: 'resume', sessionId: 's1', resume: { id: 's1' } } as never)
  expect(await text(/%$/)).toBe('85%')
  await clock.advance(660_000)
  expect(await text(/%$/)).toBe('0%')
})

test('a model without effort levels shows none', async ($, on) => {
  on('turn.step', answering(() => 1_000))
  const { text, clock, step } = await open($, on, {})
  expect(await text(/High$/)).toBe('◕ High')
  await step('claude-haiku-4-5')
  await clock.advance(3_000)
  expect(await text(/Haiku/)).toBe('Haiku 4.5')
  expect(await text(/High$/)).toBeFalsy()
  await step('claude-opus-5-5', 'high')
  expect(await text(/High$/)).toBe('◕ High')
})

test('the quota notice leaves once a response shows there is no quota, and the windows come if they arrive later', async ($, on) => {
  const { text, complete } = await open($, on, {})
  await complete('error')
  expect(await text(/^Quota/)).toBeTruthy()
  await complete('answer')
  expect(await text(/^Quota/)).toBeFalsy()
  await $.session.measure({ changed: ['rateLimits'], context: { window: 400_000 }, rateLimits: [{ kind: 'five_hour', percentUsed: 3 }] } as never)
  expect(await text(/^5h$/)).toBe('5h')
})

test('token estimate: four characters to a token, one for a CJK character', () => {
  expect(estimateTokens('abcdefgh')).toBe(2)
  expect(estimateTokens('上下文')).toBe(3)
})

const EXPECTED = [
  ['en', 'Medium', 'Ctx', '1.50M'],
  ['pt-BR', 'Médio', 'Ctx', '1,50M'],
  ['es', 'Medio', 'Ctx', '1,50M'],
  ['fr', 'Moyen', 'Ctx', '1,50M'],
  ['de', 'Mittel', 'Ctx', '1,50M'],
  ['ja', '中', 'コンテキスト', '1.50M'],
  ['zh-CN', '中', '上下文', '1.50M'],
  ['ko', '보통', '컨텍스트', '1.50M'],
] as const

for (const [language, effort, context, used] of EXPECTED) {
  test(`draws the band in ${language}`, { options: { language } }, async ($, on) => {
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    on('config.list', () => ({ value: [{ key: 'effortLevel', value: 'medium' }] as never }))
    on('env.get', () => ({ value: undefined }))
    on('session.usage', () => ({
      value: { startedAt: 0, context: { tokens: 1_500_000, window: 2_000_000, percent: 75 }, rateLimits: [{ kind: 'seven_day', percentUsed: 10 }] },
    }))
    on('clock.now', () => ({ value: 1_000 }))
    await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

    const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
    expect((await ui.find({ type: 'Text', text: /◑/ }))?.text).toBe(`◑ ${effort}`)
    expect((await ui.find({ type: 'Text', text: new RegExp(`^${context}$`) }))?.text).toBe(context)
    expect((await ui.find({ type: 'Text', text: /\// }))?.text).toBe(`${used}/2M`)
    await ui.unmount()
  })
}

for (const animations of [true, false]) {
  test(`agents at work show on the band while the conversation rests${animations ? '' : ', still when animations are off'}`, { options: { animations } }, async ($, on) => {
    const clock = mock.clock(on)
    const ids = ['a1', 'a2']
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    on('config.list', () => ({ value: CONFIG_ROWS }))
    on('env.get', () => ({ value: undefined }))
    on('session.usage', () => ({
      value: { startedAt: 0, context: { tokens: 80_000, window: 400_000, percent: 20 }, rateLimits: [{ kind: 'five_hour', percentUsed: 20 }] },
    }))
    on('session.measure', (_, e) => ({ changed: e.changed ?? [] }))
    on('session.state', (_, e) => ({ status: e.status }))
    on('agent.spawn', () => ({ model: 'claude-haiku-5-5', agentId: ids.shift() }) as never)
    on('turn.start', (_, e) => ({ turnId: e.turnId }) as never)
    on('turn.complete', () => ({ text: '' }) as never)
    const quota = (percentUsed: number) =>
      $.session.measure({ changed: ['rateLimits'], context: { tokens: 80_000, window: 400_000, percent: 20 }, rateLimits: [{ kind: 'five_hour', percentUsed }] } as never)
    const ends = (agentId: string) => $.turn.complete({ turnId: agentId, agentId, reason: 'answer', answer: '', isAborted: false, durationMs: 1 } as never)

    await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
    const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
    const text = async (pattern: RegExp) => (await ui.find({ type: 'Text', text: pattern }))?.text
    const icons = async () => {
      const seen = new Set<string | undefined>()
      for (let i = 0; i < 6; i++) {
        seen.add(await text(/^[·✢✶✻✽]$/))
        await clock.advance(120)
      }
      return seen.size
    }

    // an agent nobody started: a fork of the engine's own
    await $.turn.start({ turnId: 'fork', agentId: 'fork', text: '' } as never)
    expect(await text(/×/)).toBe(undefined)

    for (const prompt of ['one', 'two']) await $.agent.spawn({ prompt, description: prompt, subagentType: 'general-purpose' } as never)
    expect(await text(/×/)).toBe('×2')
    expect((await icons()) > 1).toBe(animations)

    // it adds up, and outlives the minute
    await quota(21)
    await clock.advance(50_000)
    await quota(23)
    await clock.advance(90_000)
    expect(await text(/↑/)).toBe('↑3')

    await ends('a1')
    expect(await text(/×/)).toBe('×1')
    await ends('a2')
    expect(await text(/×/)).toBe(undefined)
    await clock.advance(1_000)
    expect(await icons()).toBe(1)
    // between two steps of the work: the sum holds, and an agent can go back to it
    expect(await text(/↑/)).toBe('↑3')
    await $.turn.start({ turnId: 'again', agentId: 'a1', text: '' } as never)
    expect(await text(/×/)).toBe('×1')

    // an agent whose end was never heard leaves with the session's rest
    await $.session.state({ status: 'idle' })
    expect(await text(/×/)).toBe(undefined)
    expect(await text(/↑/)).toBe('↑3')
    await clock.advance(61_000)
    expect(await text(/↑/)).toBe(undefined)
    await ui.unmount()
  })
}

test('what the quota went up by while agents work starts over with a new window', () => {
  const crew = { since: 0, known: ['a'], running: ['a'], from: [{ kind: 'five_hour', percentUsed: 90, resetsAt: '2026-12-17T20:00:00Z' }] }
  expect(crewRise(crew, { kind: 'five_hour', percentUsed: 92.5, resetsAt: '2026-12-17T20:00:00Z' })).toBe(2.5)
  expect(crewRise(crew, { kind: 'five_hour', percentUsed: 4, resetsAt: '2026-12-18T01:00:00Z' })).toBe(4)
  expect(crewRise(crew, { kind: 'seven_day', percentUsed: 4 })).toBe(0)
  expect(crewRise(null, { kind: 'five_hour', percentUsed: 4 })).toBe(0)
})

// ---------- the room before automatic compaction ----------

const limits = (window: number, autoCompactThreshold?: number) => ({
  totalTokens: 0,
  rawMaxTokens: window,
  categories: [],
  autoCompactThreshold,
  isAutoCompactEnabled: autoCompactThreshold !== undefined,
})

test('close to automatic compaction, the count gives way to the room left', () => {
  const t = MESSAGES.en
  const at200 = (tokens: number, more = {}) => contextCount({ tokens, window: 200_000, percent: 0 }, { compactAt: 167_000, ...more }, t)
  expect(at200(124_000)).toEqual({ text: '124.0k/200k', isWarning: false })
  expect(at200(150_000)).toEqual({ text: '⇣ 17k', isWarning: false })
  expect(at200(170_000).text).toBe('⇣ 0')
  expect(contextCount({ tokens: 150_000, window: 200_000, percent: 75, isEstimate: true }, { compactAt: 167_000 }, t).text).toBe('⇣ ~17k')
  expect(contextCount({ tokens: 199_000, window: 200_000, percent: 99 }, { compactAt: null }, t).text).toBe('199.0k/200k')
  // the last turn added 40k, and 27k were left at its end: a warning, which holds while the count climbs
  expect(at200(140_000, { endedAt: 140_000, growth: 40_000 })).toEqual({ text: '⇣ 27k', isWarning: true })
  expect(at200(145_000, { endedAt: 140_000, growth: 40_000 })).toEqual({ text: '⇣ 22k', isWarning: true })
  expect(at200(140_000, { endedAt: 140_000, growth: 20_000 }).isWarning).toBe(false)
})

test('the second level of the context comes before automatic compaction', () => {
  const data = (window: number, compactAt: number | null) => ({ windows: [], model: null, effort: null, context: { tokens: 1, window, percent: 1 }, compactAt })
  expect(topLevel(data(200_000, 167_000))).toBe(78)
  expect(topLevel(data(400_000, 367_000))).toBe(86)
  expect(topLevel(data(1_000_000, 967_000))).toBe(90)
  expect(topLevel(data(200_000, null))).toBe(90)
  expect(alertLevel(79, 70, 78)).toBe(90)
  expect(alertLevel(74, 90, 78)).toBe(90)
  expect(alertLevel(72, 90, 78)).toBe(70)
})

test('a 200k session is told before it is compacted, and what a turn adds is measured between two turns', async ($, on) => {
  let total = 100_000
  on('turn.step', answering(() => total))
  on('config.set', (_, e) => ({ value: e.value }) as never)
  const { text, toasts, session, clock, step, complete } = await open($, on, {
    context: { tokens: 100_000, window: 200_000, percent: 50, breakdown: limits(200_000, 167_000) },
  })
  const turn = async (tokens: number) => {
    total = tokens
    await $.turn.start({ turnId: 't1', text: 'hi' } as never)
    await step()
    await $.session.measure({ changed: ['context'], context: { tokens, window: 200_000, percent: tokens / 2_000 }, rateLimits: [] } as never)
    await complete('answer')
    await clock.advance(3_000)
  }
  await turn(100_000)
  expect(await text(/200k$/)).toBe('100.0k/200k')
  await turn(140_000)
  expect(await text(/⇣/)).toBe('⇣ 27k')
  await turn(158_000)
  expect(await text(/⇣/)).toBe('⇣ 9k')
  expect(toasts).toEqual(['Context at 70%', 'Context at 79%'])

  session.context = { tokens: 158_000, window: 200_000, percent: 79, breakdown: limits(200_000) } as never
  await $.config.set({ key: 'autoCompactEnabled', value: false } as never)
  expect(await text(/⇣/)).toBe(undefined)
  expect(await text(/200k$/)).toBe('158.0k/200k')
})

// ---------- the lens ----------
// The test kit cannot press a key at the prompt, so these open it with a click: the shortcut is checked in a live session.

const breakdown = (inside?: { tools: number; messages: number; attachments: number }) =>
  ({
    ...limits(400_000, 367_000),
    totalTokens: 248_000,
    categories: [{ id: 'system_prompt', tokens: 32_000 }, { id: 'messages', tokens: 216_000 }],
    messageBreakdown: inside && {
      toolCallTokens: 0,
      toolResultTokens: inside.tools,
      userMessageTokens: 0,
      assistantMessageTokens: inside.messages,
      attachmentTokens: inside.attachments,
      redirectedContextTokens: 0,
      unattributedTokens: 0,
      toolCallsByType: [{ name: 'mcp__claude_ai_Gmail__search_threads', callTokens: 0, resultTokens: inside.tools }],
      attachmentsByType: [],
    },
  }) as never

test('the lens tells apart what fills the context, and its parts add up to the total', () => {
  // attachments come with parts counted elsewhere: only what is left of the conversation is theirs
  const lens = lensOf(breakdown({ tools: 150_000, messages: 46_000, attachments: 90_000 }), 0)
  expect(lens?.parts).toEqual({ fixed: 32_000, attachments: 20_000, messages: 46_000, tools: 150_000 })
  expect(lens?.top).toEqual({ name: 'search_threads', tokens: 150_000 })
  // counted above the total: scaled down to it
  const over = lensOf(breakdown({ tools: 300_000, messages: 132_000, attachments: 0 }), 0)
  expect(over?.parts).toEqual({ fixed: 32_000, attachments: 0, messages: 66_000, tools: 150_000 })
  expect(lensOf(breakdown(), 0)?.parts).toEqual({ fixed: 32_000, attachments: 0, messages: 216_000, tools: 0 })
  expect(lensOf(undefined, 0)).toBe(null)
  expect(toolName('a_tool_with_a_very_long_name')).toBe('a_tool_with_a_v…')
})

test('a click on the context turns the band over and back; it also turns back by itself, or when a turn starts', async ($, on) => {
  const { clock, text } = await open($, on, {
    context: { tokens: 248_000, window: 400_000, percent: 62, breakdown: breakdown({ tools: 150_000, messages: 46_000, attachments: 90_000 }) },
  })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const click = async () => {
    await ui.press({ key: 'context' })
    await clock.advance(1)
  }
  expect(await text(/400k$/)).toBe('248.0k/400k')
  await click()
  expect(await text(/tools/)).toBe(' tools ~150k (search_threads ~150k)')
  expect(await text(/^62%$/)).toBe('62%')
  expect(await text(/400k$/)).toBe(undefined)
  await click()
  expect(await text(/tools/)).toBe(undefined)
  expect(await text(/400k$/)).toBe('248.0k/400k')

  await click()
  await clock.advance(11_000)
  expect(await text(/tools/)).toBe(' tools ~150k (search_threads ~150k)')
  await clock.advance(1_100)
  expect(await text(/tools/)).toBe(undefined)

  await click()
  await $.turn.start({ turnId: 'agent', agentId: 'a1', text: '' } as never)
  expect(await text(/tools/)).toBe(' tools ~150k (search_threads ~150k)')
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  expect(await text(/tools/)).toBe(undefined)
  await ui.unmount()

  // a native button there
  const desktop = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await desktop.find({ type: 'Button' })).toBeFalsy()
  await desktop.unmount()
})

test('the lens fits any width, in every language', () => {
  const lens = lensOf(breakdown({ tools: 150_000, messages: 46_000, attachments: 90_000 }), 0)
  if (!lens) throw new Error('no lens')
  for (const t of Object.values(MESSAGES)) for (let columns = 0; columns <= 160; columns++) expect(spanWidth(lensRow(lens, t, columns)) <= columns).toBe(true)
  const text = (columns: number) => lensRow(lens, MESSAGES.en, columns).map(one => one.text).join('')
  expect(text(130)).toBe('  ░░░▒▒▓▓▓▓███████████████···········┆···  █ tools ~150k (search_threads ~150k)  ▓ messages ~46k  ▒ attachments ~20k  ░ fixed ~32k')
  expect(text(45)).toBe('  █ tools  ▓ messages  ▒ attachments  ░ fixed')

  for (const tools of [0, 1, 500, 90_000, 400_000])
    for (let length = 12; length <= 40; length++) {
      const cells = lensCells({ window: 400_000, parts: { fixed: 3, attachments: 0, messages: 1, tools } }, length)
      expect(cells.reduce((n, one) => n + one, 0)).toBe(length)
      expect(cells.every((one, i) => one >= ([3, 0, 1, tools][i] ? 1 : 0))).toBe(true)
    }
})

// ---------- /cockpit on and off ----------

// The store of the mod, shared with any other session.
function storing(on: any, held: Record<string, unknown> = {}): Record<string, unknown> {
  on('store.get', (_: unknown, e: { key: string }) => ({ value: held[e.key] }))
  on('store.set', (_: unknown, e: { key: string; value: unknown }) => {
    held[e.key] = e.value
    return { value: undefined }
  })
  on('command.register', () => ({ value: undefined }))
  return held
}

const ROOM = { tokens: 100_000, window: 400_000, percent: 25 }

test('/cockpit turns the band off and on, silently, and the choice is kept', async ($, on) => {
  const held = storing(on)
  const { text, toasts, clock } = await open($, on, { context: ROOM, rateLimits: [{ kind: 'five_hour', percentUsed: 50 }] })
  const run = async (args: string) => (await $.command.run({ command: 'cockpit', args } as never)).text
  expect(await text(/^5h$/)).toBe('5h')

  expect(await run('off')).toBe('Band off. To bring it back: /cockpit on')
  expect(held.isOff).toBe(true)
  expect(await text(/^5h$/)).toBe(undefined)
  await $.session.measure({ changed: ['rateLimits'], context: ROOM, rateLimits: [{ kind: 'five_hour', percentUsed: 75 }] } as never)
  expect(toasts).toEqual([])

  expect(await run('')).toBe('Band on.')
  expect(held.isOff).toBe(false)
  await clock.advance(2_000)
  expect(await text(/^75%$/)).toBe('75%')
  expect(await run('maybe')).toBe('Usage: /cockpit [on|off]')
  expect(await text(/^5h$/)).toBe('5h')
})

test('a band turned off in another session leaves this one too, and comes back with it', async ($, on) => {
  const held = storing(on, { isOff: true })
  const { text, clock } = await open($, on, { context: ROOM })
  expect(await text(/^Ctx$/)).toBe(undefined)
  held.isOff = false
  await clock.advance(31_000)
  expect(await text(/^Ctx$/)).toBe('Ctx')
  held.isOff = true
  await clock.advance(31_000)
  expect(await text(/^Ctx$/)).toBe(undefined)
})

// ---------- the quota other sessions read ----------

test('an idle session follows the quota another one read, with no second notice', async ($, on) => {
  const held = storing(on)
  const week = { kind: 'seven_day', percentUsed: 40, resetsAt: at(90 * HOUR) }
  const five = (percentUsed: number, reset = 3 * HOUR) => ({ kind: 'five_hour', percentUsed, resetsAt: at(reset) })
  const { text, clock, toasts } = await open($, on, { context: ROOM, rateLimits: [five(50), week] })
  // its own reading goes to the others
  await $.session.measure({ changed: ['rateLimits'], context: ROOM, rateLimits: [five(51), week] } as never)
  expect(held.quota).toEqual({ at: NOW, windows: [five(51), week] })

  await clock.advance(5_000)
  held.quota = { at: NOW + 5_000, windows: [five(72), week] }
  await clock.advance(27_000)
  expect(await text(/^72%$/)).toBe('72%')
  expect(await text(/↑/)).toBe('↑21')
  expect(toasts).toEqual([])

  // an older reading, then one of another account, whose week resets at another time
  held.quota = { at: NOW + 1_000, windows: [five(20), week] }
  await clock.advance(31_000)
  expect(await text(/^72%$/)).toBe('72%')
  held.quota = { at: NOW + 60_000, windows: [five(5), { ...week, resetsAt: at(50 * HOUR) }] }
  await clock.advance(31_000)
  expect(await text(/^72%$/)).toBe('72%')

  // the 5-hour window reset meanwhile: the week still tells it is the same account
  held.quota = { at: NOW + 95_000, windows: [five(3, 8 * HOUR), week] }
  await clock.advance(31_000)
  await clock.advance(2_000)
  expect(await text(/^3%$/)).toBe('3%')
})

test('a shared reading is taken only when it is whole and of the same account', () => {
  const w = (kind: string, ms?: number) => ({ kind, percentUsed: 1, resetsAt: ms === undefined ? undefined : at(ms) })
  expect(isSameAccount([w('five_hour', HOUR)], [w('five_hour', HOUR + 1_000)])).toBe(true)
  expect(isSameAccount([w('five_hour', HOUR), w('seven_day', 9 * HOUR)], [w('five_hour', HOUR), w('seven_day', 30 * HOUR)])).toBe(false)
  expect(isSameAccount([w('five_hour')], [w('five_hour', HOUR)])).toBe(false)
  expect(isSameAccount([], [w('five_hour', HOUR)])).toBe(false)
  for (const bad of [undefined, null, 'x', {}, { at: 1 }, { at: 1, windows: [null] }, { at: 1, windows: [{ kind: 'five_hour' }] }]) expect(readShared(bad)).toBe(null)
})

// ---------- the weight of a cold cache ----------

test('an expired cache says what the next message caches again, until it is sent', async ($, on) => {
  storing(on)
  const expiresAt = NOW + 120_000
  const warm = { isWarm: true, expiresAt, ttl: '5m', recacheTokens: 152_000 }
  const { text, clock, session } = await open($, on, { context: ROOM, promptCache: warm } as never)
  await clock.advance(75_000)
  expect(await text(/◷/)).toBe('◷ cache 0:45 · 152k')
  ;(session as { promptCache?: object }).promptCache = { ...warm, isWarm: false }
  await clock.advance(46_000)
  expect(await text(/◷/)).toBe(undefined)
  expect(await text(/❄/)).toBe('❄ 152k')
  await clock.advance(HOUR)
  expect(await text(/❄/)).toBe('❄ 152k')
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  expect(await text(/❄/)).toBe(undefined)
})

test('a small cache, or an account that never caches, shows no weight', () => {
  expect(coldCache({ isWarm: false, expiresAt: 1, recacheTokens: 50_000 }, false)).toBe(50_000)
  expect(coldCache({ isWarm: false, expiresAt: 1, recacheTokens: 49_999 }, false)).toBe(null)
  expect(coldCache({ isWarm: false, expiresAt: 1 }, true)).toBe(null)
  expect(coldCache({ isWarm: false, recacheTokens: 90_000 }, false)).toBe(null)
  expect(coldCache({ isWarm: false, recacheTokens: 90_000 }, true)).toBe(90_000)
  expect(coldCache({ isWarm: true, expiresAt: 1, recacheTokens: 90_000 }, true)).toBe(null)
  expect(coldCache(undefined, true)).toBe(null)
})
