import { expect, mock, test } from 'claude-code/testing'

import { MESSAGES, resolveLocale } from './i18n'
import { alertLevel, bar, barParts, modelColor, cellWidth, coldCache, contextCount, estimateTokens, fullerModel, icon, isSameAccount, isTipOn, loadedContext, morphFrame, paceEta, readShared, runsOutLabel, shortTokens, timeLabel, topLevel, unusedShare } from './band'
import { imageExcess, lensCells, lensOf, lensRows, rowGaps, spanWidth, toolName } from './lens'
import type { Span } from './lens'
import { isSamePeer, livePeers, readPeer } from './peers'
import { readSpent, spendRows, sumSpent, toSpent, windowStart, withSpent } from './spend'
import type { Spent } from './spend'
import { NONE, age, clean, crewRise, doingOf, ended, forgiven, noticeEnd, rejoined, settled, shellLabel, started, workRows } from './work'
import type { Pulse } from './work'
import type { Job, Peer, Work } from '../types'
import { DEMO_MS, SCENES, sceneAt, sceneTime } from './demo'
import type { SceneName } from './demo'

// for the tests that play a whole minute of animation, frame by frame
const SLOW_MS = 20_000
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
    // the last cell waits for 100%: 92% is 4 filled cells, and no text with a space inside the bar
    expect((await ui.find({ type: 'Text', text: /^▰{4}$/ }))?.text).toBe('▰▰▰▰')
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
  // a full bar says the window is used up, and nothing less
  expect(bar(99)).toEqual({ filled: '▰▰▰▰', gained: '', empty: '▱' })
  expect(bar(90).filled).toBe('▰▰▰▰')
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
  // a name counts wherever it stands, and of two the first one
  const named = (language: string) => resolveLocale('auto', language, 'fr_FR.UTF-8')
  expect(['Brazilian Portuguese', 'Simplified Chinese', 'Latin American Spanish', 'American English', '简体中文'].map(named)).toEqual(['pt-BR', 'zh-CN', 'es', 'en', 'zh-CN'])
  expect(named('Portuguese, with the technical terms in English')).toBe('pt-BR')
  expect(['Klingon', 'Estonian'].map(named)).toEqual(['fr', 'fr'])
})

test('a figure short of a million is never written as a thousand thousands', () => {
  expect([999, 1_000, 999_499, 999_500, 999_999, 1_000_000, 1_260_000].map(n => shortTokens(n, MESSAGES.en))).toEqual(['999', '1k', '999k', '1M', '1M', '1M', '1.3M'])
})

test('with the animations off nothing moves from one drawing to the next, and a turn still counts as one', { options: { animations: false } }, async ($, on) => {
  on('session.state', (_: unknown, e: { status: string }) => ({ status: e.status }) as never)
  on('agent.spawn', () => ({ model: 'claude-haiku-5-5', agentId: 'a1' }) as never)
  const rateLimits = [{ kind: 'five_hour', percentUsed: 20, resetsAt: at(2 * HOUR) }]
  const context = { tokens: 80_000, window: 400_000, percent: 20 }
  const { clock, text, complete } = await open($, on, { context, rateLimits, promptCache: { isWarm: true, expiresAt: NOW + 45_000, recacheTokens: 90_000 } } as never)
  // the countdown waits for the end of the turn
  expect(await text(/cache/)).toBe('◷ cache 0:45 · 90k')
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  expect(await text(/cache/)).toBe(undefined)
  await complete('answer')
  expect(await text(/cache/)).toBe('◷ cache 0:45 · 90k')

  await $.agent.spawn({ prompt: 'one', description: 'one', subagentType: 'x' } as never)
  await $.turn.start({ turnId: 'a1', agentId: 'a1', text: '' } as never)
  expect(await text(/×/)).toBe('×1')
  const seen = new Set<string>()
  for (let i = 1; i <= 8; i++) {
    await clock.advance(1_130)
    await $.session.measure({ changed: ['context'], context: { ...context, tokens: context.tokens + i }, rateLimits } as never)
    seen.add(`${await text(/^[·✢✶✻✽]$/)} ${await text(/^▱+$/)}`)
  }
  expect([...seen]).toEqual(['✻ ▱▱▱▱'])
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
    expect(await count()).toBe(animations ? '~102.0k/400k' : '100.0k/400k')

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
  expect(await count()).toBe('~110.0k/400k')
  await stream.next()
  await clock.advance(1_000)
  expect(await count()).toBe('~110.0k/400k')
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
  test(`agents at work show on the band while the conversation rests${animations ? '' : ', still when animations are off'}`, { options: { animations }, timeoutMs: SLOW_MS }, async ($, on) => {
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

    // told in either order: the spawn first, or the turn first; a spawn with no turn is nothing yet
    await $.agent.spawn({ prompt: 'one', description: 'one', subagentType: 'general-purpose' } as never)
    expect(await text(/×/)).toBe(undefined)
    for (const id of ['a1', 'a2']) await $.turn.start({ turnId: id, agentId: id, text: '' } as never)
    expect(await text(/×/)).toBe('×1')
    await $.agent.spawn({ prompt: 'two', description: 'two', subagentType: 'general-purpose' } as never)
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
  const crew = { ...NONE, from: [{ kind: 'five_hour', percentUsed: 90, resetsAt: '2026-12-17T20:00:00Z' }] }
  expect(crewRise(crew, { kind: 'five_hour', percentUsed: 92.5, resetsAt: '2026-12-17T20:00:00Z' })).toBe(2.5)
  expect(crewRise(crew, { kind: 'five_hour', percentUsed: 4, resetsAt: '2026-12-18T01:00:00Z' })).toBe(4)
  expect(crewRise(crew, { kind: 'seven_day', percentUsed: 4 })).toBe(0)
  expect(crewRise(NONE, { kind: 'five_hour', percentUsed: 4 })).toBe(0)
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
  expect(at200(150_000)).toEqual({ text: '↓17k', isWarning: false })
  expect(at200(170_000).text).toBe('↓0')
  expect(contextCount({ tokens: 150_000, window: 200_000, percent: 75, isEstimate: true }, { compactAt: 167_000 }, t).text).toBe('↓~17k')
  expect(contextCount({ tokens: 199_000, window: 200_000, percent: 99 }, { compactAt: null }, t).text).toBe('199.0k/200k')
  // the last turn added 40k, and 27k were left at its end: a warning, which holds while the count climbs
  expect(at200(140_000, { endedAt: 140_000, growth: 40_000 })).toEqual({ text: '↓27k', isWarning: true })
  expect(at200(145_000, { endedAt: 140_000, growth: 40_000 })).toEqual({ text: '↓22k', isWarning: true })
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
  expect(await text(/↓/)).toBe('↓27k')
  await turn(158_000)
  expect(await text(/↓/)).toBe('↓9k')
  expect(toasts).toEqual(['Context at 70%', 'Context at 79%'])

  session.context = { tokens: 158_000, window: 200_000, percent: 79, breakdown: limits(200_000) } as never
  await $.config.set({ key: 'autoCompactEnabled', value: false } as never)
  expect(await text(/↓/)).toBe(undefined)
  expect(await text(/200k$/)).toBe('158.0k/200k')
})

// ---------- the rows under the band ----------
// The test kit cannot press a key at the prompt, so these open them with a click: the shortcuts are checked in a live session.

const breakdown = (inside?: { tools: number; messages: number; attachments: number }) =>
  ({
    ...limits(400_000, 367_000),
    totalTokens: 248_000,
    categories: [
      { id: 'system_prompt', name: 'System prompt', kind: 'used', tokens: 9_000 },
      { id: 'system_tools', name: 'System tools', kind: 'used', tokens: 14_000 },
      { id: 'memory_files', name: 'Memory files', kind: 'used', tokens: 9_500 },
      { id: 'messages', name: 'Messages', kind: 'used', tokens: 216_000 },
      { id: 'free_space', name: 'Free space', kind: 'free', tokens: 150_000 },
    ],
    messageBreakdown: inside && {
      toolCallTokens: 0,
      toolResultTokens: inside.tools,
      userMessageTokens: 0,
      assistantMessageTokens: inside.messages,
      // the last of them belongs to the fixed part
      attachmentTokens: inside.attachments + 70_000,
      redirectedContextTokens: 0,
      unattributedTokens: 0,
      toolCallsByType: [
        { name: 'mcp__claude_ai_Gmail__search_threads', callTokens: 0, resultTokens: inside.tools * 0.6 },
        { name: 'Bash', callTokens: 0, resultTokens: inside.tools * 0.4 },
      ],
      attachmentsByType: [{ name: 'invoked_skills', tokens: inside.attachments }, { name: 'prompt_snapshot', tokens: 70_000 }],
    },
  }) as never

const FULL = breakdown({ tools: 150_000, messages: 46_000, attachments: 20_000 })
const plain = (rows: Span[][]) => rows.map(row => row.map(one => one.text).join('').trimEnd())

test('the lens tells apart what fills the context, and its parts add up to the total', () => {
  const lens = lensOf(FULL)
  expect(lens?.parts).toEqual({ fixed: 32_000, attachments: 20_000, messages: 46_000, tools: 150_000 })
  expect(lens?.tops.tools).toEqual([{ name: 'search_threads', tokens: 90_000 }, { name: 'Bash', tokens: 60_000 }])
  expect(lens?.tops.fixed).toEqual([{ name: 'System tools', tokens: 14_000 }, { name: 'Memory files', tokens: 9_500 }])
  // counted above or below the total: every part is scaled to it
  expect(lensOf(breakdown({ tools: 75_000, messages: 23_000, attachments: 10_000 }))?.parts).toEqual(lens?.parts)
  const over = lensOf(breakdown({ tools: 300_000, messages: 132_000, attachments: 0 }))
  expect(over?.parts).toEqual({ fixed: 32_000, attachments: 0, messages: 66_000, tools: 150_000 })
  expect(lensOf(breakdown())?.parts).toEqual({ fixed: 32_000, attachments: 0, messages: 216_000, tools: 0 })
  expect(lensOf(undefined)).toBe(null)
  expect(toolName('a_tool_with_a_very_long_name')).toBe('a_tool_with_a_v…')
})

test('an image weighs what it takes, not the length of its data', () => {
  const image = (length: number) => ({ type: 'image', source: { type: 'base64', data: 'x'.repeat(length) } })
  const excess = imageExcess([
    { content: [{ type: 'text', text: 'look' }, image(406_000)] },
    { content: [{ type: 'tool_use', id: 't1', name: 'Bash' }] },
    { content: [{ type: 'tool_result', tool_use_id: 't1', content: [image(86_000), image(40)] }, { type: 'tool_result', tool_use_id: 't2', content: 'ok' }] },
  ])
  expect([...excess]).toEqual([['', 100_000], ['Bash', 20_000]])
  // the same conversation as without the two images
  const full = FULL as unknown as { messageBreakdown: { toolCallsByType: { name: string; resultTokens: number }[] } }
  const inside = full.messageBreakdown
  const swollen = { ...full, messageBreakdown: { ...inside, userMessageTokens: 100_000, toolResultTokens: 170_000, toolCallsByType: inside.toolCallsByType.map(one => (one.name === 'Bash' ? { ...one, resultTokens: 80_000 } : one)) } }
  expect(lensOf(swollen as never, excess)).toEqual(lensOf(FULL))
  expect(lensOf(swollen as never)?.parts.messages).toBe(93_857)
})

test('the context rows: the bar with the room left, then each part with its heaviest names', () => {
  const lens = lensOf(FULL)
  if (!lens) throw new Error('no lens')
  expect(plain(lensRows(lens, MESSAGES.en, 100, 7))).toEqual([
    '  ░░░▒▒▓▓▓▓▓███████████████···········┆···  ↓~119k',
    '  █ tools        ~150k  search_threads ~90k · Bash ~60k',
    '  ▓ messages      ~46k',
    '  ▒ attachments   ~20k',
    '  ░ fixed         ~32k  System tools ~14k · Memory files ~10k',
  ])
  expect(plain(lensRows(lens, MESSAGES.en, 46, 2))[1]).toBe('  █ tools        ~150k  search_threads ~90k')
  expect(lensRows(lens, MESSAGES.en, 46, 2).length).toBe(2)
  // compaction off, or already passed: no figure to give
  expect(plain(lensRows({ ...lens, compactAt: null }, MESSAGES.en, 100, 1))[0]).not.toContain('↓')
  expect(plain(lensRows({ ...lens, compactAt: 200_000 }, MESSAGES.en, 100, 1))[0]).not.toContain('↓')

  for (const tools of [0, 1, 500, 90_000, 400_000])
    for (let length = 12; length <= 40; length++) {
      const cells = lensCells({ window: 400_000, parts: { fixed: 3, attachments: 0, messages: 1, tools } }, length)
      expect(cells.reduce((n, one) => n + one, 0)).toBe(length)
      expect(cells.every((one, i) => one >= ([3, 0, 1, tools][i] ? 1 : 0))).toBe(true)
    }
})

const agent = (id: string, startedAt = 0, more: Partial<Job> = {}): Job => ({ id, kind: 'agent', label: id, startedAt, ...more })
const doing = (what: string | null, since: number, tokens = 0): Pulse => {
  const [tool = '', ...target] = (what ?? '').split(' ')
  return { doing: what === null ? null : { tool, target: target.join(' ') }, since, tokens, out: 0 }
}
const peer = (name: string, more: Partial<Peer> = {}): Peer => ({ at: NOW, name, model: 'claude-opus-5-5', status: 'busy', since: NOW - 4 * MIN, doing: null, isInTurn: true, agents: 0, ...more })
const MIN = 60_000

test('the list of background tasks has the last word, but for what it does not name', () => {
  const w: Work = {
    ...NONE,
    jobs: [agent('listed'), agent('gone'), agent('ofRun', 0, { runId: 'wf_1' }), agent('child', 0, { parentId: 'listed' }), agent('orphan', 0, { parentId: 'gone' }), agent('new', 99_000), { id: 'sh', kind: 'shell', label: 'sh', startedAt: 0 }],
  }
  const list = [
    { id: 'listed', type: 'subagent', description: 'x' },
    { id: 'run', type: 'workflow', description: 'x' },
    { id: 'unheard', type: 'shell', description: 'a  server' },
    { id: 'unknown', type: 'subagent', description: 'x' },
  ]
  expect(settled(w, list, 100_000).jobs.map(j => j.id)).toEqual(['listed', 'ofRun', 'child', 'new', 'unheard'])
  expect(settled(w, list, 100_000).jobs[4]).toEqual({ id: 'unheard', kind: 'shell', label: 'a server', startedAt: null })
  expect(settled(w, [], 100_000).jobs.map(j => j.id)).toEqual(['new'])
})

test('a shell goes by its description or its program, and never by its command', () => {
  const secret = 'curl -H "Authorization: Bearer abc123" https://example.com'
  expect(shellLabel('Local dev  server', 'npm run dev')).toBe('Local dev server')
  expect(shellLabel(undefined, 'npm run dev')).toBe('npm')
  expect(shellLabel(secret, secret)).toBe('curl')
  expect(shellLabel('', 'TOKEN=abc123 NAME="a b" npm start')).toBe('npm')
  expect(shellLabel('', 'TOKEN=abc123')).toBe('')
  expect(shellLabel(undefined, undefined)).toBe('')
  // the same for one that only the list of background tasks tells of
  expect(settled(NONE, [{ id: 's', type: 'shell', description: secret, command: secret }], 0).jobs[0]?.label).toBe('curl')
})

test('the notice of an end is read once, and never from anything but a notice', () => {
  const notice = (status: string) => `<task-notification>\n<task-id>b1</task-id>\n<status>${status}</status>\n<summary>failed</summary>\n</task-notification>`
  expect(noticeEnd(notice('completed'))).toEqual({ id: 'b1', outcome: 'done' })
  expect(noticeEnd(notice('failed'))).toEqual({ id: 'b1', outcome: 'failed' })
  expect(noticeEnd(notice('killed'))).toEqual({ id: 'b1', outcome: 'stopped' })
  expect(noticeEnd(notice('running'))).toBe(null)
  expect(noticeEnd('<task-notification>\n<task-id>m1</task-id>\n<event>x</event>')).toBe(null)
  expect(noticeEnd(`look at this: ${notice('failed')}`)).toBe(null)
  const one = started(NONE, { id: 'b1', kind: 'shell', label: 'tests', startedAt: 0 }, 0, [])
  const after = ended(one, 'b1', 'failed', 5)
  expect(after.failed).toEqual([{ id: 'b1', kind: 'shell', label: 'tests', at: 5, model: undefined, ms: 5, tokens: 0 }])
  expect(after.done).toBe(undefined)
  expect(ended(one, 'b1', 'stopped', 5)).toEqual({ ...NONE })
  expect(ended({ ...one, done: [{ id: 'old', kind: 'agent', label: 'old', at: -60_000 }] }, 'b1', 'done', 5).done?.map(it => it.id)).toEqual(['b1'])
  expect(ended(after, 'b1', 'failed', 6)).toBe(after)
  expect(forgiven(NONE)).toBe(NONE)
  // an agent of a workflow takes its shells along; any other leaves them running
  const tree: Work = { ...NONE, jobs: [agent('a'), agent('b', 0, { parentId: 'a' }), { id: 's', kind: 'shell', label: 's', startedAt: 0, parentId: 'a' }] }
  expect(ended(tree, 'a', 'done', 1).jobs.map(j => j.id)).toEqual(['b', 's'])
  const run = { ...tree, jobs: tree.jobs.map(j => (j.id === 'a' ? { ...j, runId: 'wf_1' } : j)) }
  expect(ended(run, 'a', 'done', 1).jobs.map(j => j.id)).toEqual(['b'])
})

// Only Claude Code itself can swap a conversation: the crossing itself is checked in a live session.
test('what was at work crosses a /clear, but for what ended meanwhile', () => {
  const before: Work = { ...NONE, jobs: [agent('a'), agent('over'), { id: 's', kind: 'shell', label: 's', startedAt: 0 }], from: [], since: 5 }
  const after = rejoined({ ...NONE, jobs: [agent('a', 9), agent('new', 9)] }, before, job => job.id !== 'over')
  expect(after).toEqual({ jobs: [{ id: 's', kind: 'shell', label: 's', startedAt: 0 }, agent('a', 9), agent('new', 9)], failed: [], from: [], since: 5 })
})

test('what an agent is doing: the tool and its target, never the command', () => {
  expect(doingOf([{ name: 'Bash', input: { command: 'curl -H "Authorization: x"', description: 'Call the API' } }])).toEqual({ tool: 'Bash', target: 'Call the API', isPrivate: true })
  expect(doingOf([{ name: 'Bash', input: { command: 'secret' } }])).toEqual({ tool: 'Bash', target: '' })
  expect(doingOf([{ name: 'Read', input: { file_path: '/a/b/band.ts' } }, { name: 'Grep' }, { name: 'Grep' }])).toEqual({ tool: 'Read', target: 'band.ts (+2)' })
  expect(doingOf([{ name: 'WebFetch', input: { url: 'https://user:pass@docs.python.org:443/3/?q=1' } }])).toEqual({ tool: 'WebFetch', target: 'docs.python.org' })
  expect(doingOf([{ name: 'SubagentHandback' }])).toBe(null)
  expect(clean('a\n\tb\u0007 🚀 c')).toBe('a b c')
  expect([12_000, 9 * MIN, 65 * MIN, 49 * 60 * MIN].map(age)).toEqual(['12s', '9m', '1h05', '2d'])
})

const HAIKU = 'claude-haiku-5-5'
const BUSY: Work = {
  ...NONE,
  failed: [{ id: 'f', kind: 'agent', label: 'check:api', at: NOW, model: HAIKU, ms: 65_000, tokens: 9_000 }],
  jobs: [agent('parent', NOW - 12 * MIN), agent('inner', NOW - 2 * MIN, { parentId: 'parent', model: HAIKU }), agent('review:types', NOW - 9 * MIN, { model: 'claude-opus-5-5' }), { id: 's', kind: 'shell', label: 'Dev server', startedAt: NOW - 22 * MIN }],
  done: [{ id: 'd', kind: 'agent', label: 'read the API', at: NOW - 30_000, model: HAIKU, ms: 61_000, tokens: 18_000 }, { id: 'old', kind: 'agent', label: 'long gone', at: NOW - 61_000 }],
}
const BUSY_PULSE = new Map([
  ['parent', doing('Agent inner', NOW - 8 * MIN, 12_000)],
  ['inner', doing(null, NOW - 1_000, 18_000)],
  ['review:types', doing('Bash Run unit tests', NOW - 6 * MIN, 84_000)],
])

test('the work rows: a title, failures, the quiet ones, the rest, and what has just finished', () => {
  const view = workRows(BUSY, BUSY_PULSE, [], MESSAGES.en, NOW, 100, 10)
  const at = (ms: number) => timeLabel(ms, NOW, MESSAGES.en)
  expect(plain(view.rows)).toEqual([
    '  3 agents · 1 shell',
    `  ✗ Check:api     Haiku 5.5  failed ${at(NOW)}                       1m     9k`,
    '  ✻ Review:types  Opus 5.5   Bash   Run unit tests · 6m         9m    84k',
    '  ✶ Parent                   Agent  inner · 8m                 12m    12k',
    '  ✶ Inner         Haiku 5.5  thinking                           2m    18k',
    '  ▪ Dev server               shell                             22m',
    `  ✓ Read the API  Haiku 5.5  finished ${at(NOW - 30_000)}                     1m    18k`,
  ])
  expect(view.breaks).toEqual([0, 1])
  const { rows } = view
  expect(rows[2]?.find(one => one.text.includes('6m'))?.color).toBe('warning')
  // one that waits for an agent of its own is not quiet
  expect(rows[3]?.find(one => one.text.includes('8m'))?.color).toBe(undefined)
  // only a figure well above the others stands out
  expect(rows.map(row => row.some(one => one.isBold))).toEqual([false, false, true, false, false, false, false])
  const even = new Map(BUSY.jobs.map(j => [j.id, doing(null, NOW, 33_000)]))
  expect(workRows(BUSY, even, [], MESSAGES.en, NOW, 100, 10).rows.some(row => row.some(one => one.isBold))).toBe(false)
  expect(plain(workRows(NONE, BUSY_PULSE, [], MESSAGES.en, NOW, 90, 7).rows)).toEqual(['  nothing running'])
  // the model is the first to go
  const narrow = plain(workRows(BUSY, BUSY_PULSE, [], MESSAGES.en, NOW, 64, 10).rows)
  expect(narrow[2]).toBe('  ✻ Review:types  Bash   Run unit tests · 6m         9m    84k')
})

const PEERS = [
  peer('tools', { model: 'claude-sonnet-5-5', doing: { tool: 'Edit', target: 'search.ts' }, agents: 2 }),
  peer('cms', { isInTurn: false, agents: 1, since: NOW - 2 * MIN }),
  peer('storefront', { status: 'waiting', since: NOW - 12 * MIN }),
]

test('the other sessions come under the work of this one, those that wait for the person first', () => {
  const live = livePeers(PEERS, NOW)
  const view = workRows(NONE, new Map(), live, MESSAGES.en, NOW, 100, 10)
  expect(plain(view.rows)).toEqual([
    '  other sessions',
    '  ◆ storefront  Opus 5.5    waiting for you                   12m',
    '  ▸ tools       Sonnet 5.5  Edit  search.ts · 2 agents         4m',
    '  ▸ cms         Opus 5.5    1 agent                            2m',
  ])
  expect(view.breaks).toEqual([0])
  // with much to show, they still keep their rows
  const full = workRows(CROWD, CROWD_PULSE, live, MESSAGES.en, NOW, 120, 10)
  expect(full.rows.length).toBe(10)
  expect(plain(full.rows)[6]).toBe('  +15')
  expect(plain(full.rows)[7]).toBe('  other sessions · +1')
  expect(full.breaks).toEqual([0, 7, 1])
})

test('a session gone silent does not count, and neither does what cannot be read', () => {
  expect(livePeers([peer('a', { at: NOW - 80_000 }), null, peer('b', { at: NOW - 70_000 })], NOW).map(one => one.name)).toEqual(['b'])
  expect(readPeer(peer('a'))).toEqual(peer('a'))
  for (const broken of [null, 'x', {}, { ...peer('a'), status: 'idle' }, { ...peer('a'), doing: {} }, { ...peer('a'), at: 'now' }]) expect(readPeer(broken)).toBe(null)
  expect(isSamePeer(peer('a'), peer('a', { at: 5 }))).toBe(true)
  expect(isSamePeer(peer('a'), peer('a', { agents: 1 }))).toBe(false)
})

const CROWD: Work = {
  ...NONE,
  failed: Array.from({ length: 4 }, (_, i) => ({ id: `f${i}`, kind: 'agent' as const, label: `audit:失敗${i}`, at: NOW })),
  jobs: Array.from({ length: 16 }, (_, i) => agent(`a${i}`, NOW - i * MIN, { label: `audit the ${'very '.repeat(i)}long module ${i}` })),
}
const CROWD_PULSE = new Map(CROWD.jobs.map((j, i) => [j.id, doing(i % 3 ? `Bash ${'実行する '.repeat(i)}` : null, NOW - i * 30_000, i * 70_000)]))

test('twenty at once give seven rows, and neither view is ever wider or taller than its room', { timeoutMs: SLOW_MS }, () => {
  expect(plain(workRows(CROWD, CROWD_PULSE, [], MESSAGES.en, NOW, 120, 7).rows).length).toBe(7)
  expect(plain(workRows(CROWD, CROWD_PULSE, [], MESSAGES.en, NOW, 120, 7).rows)[6]).toBe('  +15')
  expect(plain(workRows(CROWD, CROWD_PULSE, [], MESSAGES.en, NOW, 120, 1).rows)).toEqual([`  ✗ Audit:失敗0  failed ${timeLabel(NOW, NOW, MESSAGES.en)}`])
  expect(workRows(CROWD, CROWD_PULSE, [], MESSAGES.en, NOW, 120, 0).rows).toEqual([])
  const lens = lensOf(FULL)
  if (!lens) throw new Error('no lens')
  const tooBig: string[] = []
  for (const t of Object.values(MESSAGES))
    for (let columns = 0; columns <= 160; columns++)
      for (const limit of [1, 4, 10]) {
        const views = [
          lensRows(lens, t, columns, limit),
          ...[CROWD, BUSY, NONE].map(w => workRows(w, CROWD_PULSE, w === BUSY ? [] : PEERS, t, NOW, columns, limit).rows),
        ]
        if (views.some(rows => rows.length > limit || rows.some(row => spanWidth(row) > columns))) tooBig.push(`${limit} rows, ${columns} columns`)
      }
  expect(tooBig).toEqual([])
})

test('a click on the context opens its rows and closes them; they stay, and follow the context', async ($, on) => {
  const { clock, text, session } = await open($, on, { context: { tokens: 248_000, window: 400_000, percent: 62, breakdown: FULL }, rateLimits: [{ kind: 'five_hour', percentUsed: 10 }] })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const click = async (key: string) => {
    await ui.press({ key })
    await clock.advance(1)
  }
  await click('context')
  expect(await text(/tools/)).toBe(' tools        ~150k')
  // the band stays on top
  expect(await text(/400k$/)).toBe('248.0k/400k')
  expect(await text(/^5h$/)).toBe('5h')
  await clock.advance(HOUR)
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  expect(await text(/tools/)).toBe(' tools        ~150k')

  const more = { tokens: 248_000, window: 400_000, percent: 62, breakdown: breakdown({ tools: 190_000, messages: 20_000, attachments: 0 }) }
  session.context = more as never
  await $.session.measure({ changed: ['context'], context: more, rateLimits: [] } as never)
  expect(await text(/tools/)).toBe(' tools     ~195k')
  await click('context')
  expect(await text(/tools/)).toBe(undefined)
  await ui.unmount()

  // a native button there
  const desktop = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await desktop.find({ type: 'Button' })).toBeFalsy()
  await desktop.unmount()
})

// A session whose agents, shells and lists of tasks the test drives.
async function working($: any, on: any, options: { context?: object } = {}) {
  on('session.state', (_: unknown, e: { status: string }) => ({ status: e.status }))
  on('agent.spawn', (_: unknown, e: { prompt: string }) => ({ model: 'claude-haiku-5-5', agentId: e.prompt }))
  on('classic.Stop', () => ({}))
  on('prompt.submit', (_: unknown, e: { text: string }) => ({ text: e.text }))
  on('tool.run', { tool: 'Bash' }, () => ({ result: { stdout: '', stderr: '', backgroundTaskId: 'sh1' } }))
  const base = await open($, on, { context: { tokens: 248_000, window: 400_000, percent: 62, breakdown: FULL }, ...options })
  const start = async (id: string) => {
    await $.agent.spawn({ prompt: id, description: `work ${id}`, subagentType: 'general-purpose' })
    await $.turn.start({ turnId: id, agentId: id, text: '' })
  }
  const end = (id: string, reason = 'answer') => $.turn.complete({ turnId: id, agentId: id, reason, answer: '', durationMs: 1 })
  return { ...base, start, end }
}

test('an agent that failed is told until the person writes again, not until a notice wakes Claude', async ($, on) => {
  const { text, start, end } = await working($, on)
  await start('a1')
  await start('a2')
  await end('a1', 'error')
  expect(await text(/×/)).toBe('×1')
  expect(await text(/✗/)).toBe('✗1')
  await end('a2', 'aborted')
  expect(await text(/×/)).toBe(undefined)
  expect(await text(/✗/)).toBe('✗1')
  for (const kind of ['task-notification', 'peer-send-message', 'scheduled-trigger']) await $.prompt.submit({ text: 'x', wait: false, origin: { kind } } as never)
  await $.turn.start({ turnId: 't1', text: '<agent-message from="a2">' } as never)
  expect(await text(/✗/)).toBe('✗1')
  await $.prompt.submit({ text: 'go on', wait: false, origin: { kind: 'composer' } } as never)
  expect(await text(/✗/)).toBe(undefined)
})

test('the work rows open with a click, follow what runs, and give way to the context', { timeoutMs: SLOW_MS }, async ($, on) => {
  on('turn.step', async function* () {
    const usage = { input_tokens: 1_000, cache_read_input_tokens: 20_000, cache_creation_input_tokens: 0, output_tokens: 500 }
    return { turnId: 'a1', index: 0, answer: '', toolUses: [{ name: 'Read', input: { file_path: '/x/band.ts' } }], stopReason: 'tool_use', usage } as never
  })
  const { text, clock, start, end } = await working($, on)
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const click = async (key: string) => {
    await ui.press({ key })
    await clock.advance(1)
  }
  await start('a1')
  await $.tool.run({ tool: 'Bash', tool_use_id: 'u1', command: 'npm run dev', description: 'Local dev server', run_in_background: true } as never)
  expect(await text(/×/)).toBe('×1')
  await click('work')
  expect(await text(/^Work a1/)).toBe('Work a1         ')
  expect(await text(/^Local dev/)).toBe('Local dev server')
  for await (const _ of $.turn.step({ turnId: 'a1', agentId: 'a1', index: 0, model: 'haiku', messageCount: 1 } as never)) {
    // just drain the stream
  }
  await clock.advance(61_000)
  expect((await text(/band\.ts/))?.trimEnd()).toBe('band.ts · 1m')
  expect(await text(/^ +22k$/)).toBe('    22k')

  await click('context')
  expect(await text(/^Work a1/)).toBe(undefined)
  expect(await text(/tools/)).toBe(' tools        ~150k')
  await click('work')
  expect(await text(/tools/)).toBe(undefined)

  // the shell outlives the agents, and the count stays to close the rows with a click
  await end('a1')
  await $.session.state({ status: 'idle' } as never)
  // the shell is still there; the agent stays for a minute, as finished
  expect(await text(/×|✓1|▪1/)).toBe(undefined)
  expect(await text(/^ +22k$/)).toBe('    22k')
  expect(await text(/^Work a1/)).toBe('Work a1         ')
  expect(await text(/^finished/)).toMatch(/^finished /)
  await clock.advance(61_000)
  expect(await text(/^Work a1/)).toBe(undefined)
  expect(await text(/^Local dev/)).toBe('Local dev server')
  await $.session.append({ door: 'queue', origin: { kind: 'engine' }, uuid: 'q1', message: { type: 'user', role: 'user', content: [{ type: 'text', text: '<task-notification>\n<task-id>sh1</task-id>\n<status>completed</status>' }] } } as never)
  await clock.advance(1)
  expect(await text(/✓ 1/)).toBe('  ✓ 1 shell')
  // with nothing left to tell, the rows close by themselves
  await clock.advance(61_500)
  expect(await text(/nothing/)).toBe('  nothing running')
  expect(await text(/×|✓/)).toBe(undefined)
  await clock.advance(6_000)
  expect(await text(/nothing/)).toBe(undefined)
  await ui.unmount()
})

test('a short terminal gives the rows less room, and they never ask for more', async ($, on) => {
  const { start } = await working($, on)
  for (let i = 0; i < 20; i++) await start(`a${i}`)
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal', props: { hasSurvey: false, maxRows: 5, bodyColumns: 80 } as never })
  await ui.press({ key: 'work' })
  expect((await ui.find({ type: 'Text', text: /^ {2}\+/ }))?.text).toBe('  +18')
  await ui.unmount()
  // the least a terminal of 24 rows was seen to give
  const least = await $.ui.mount({ ...BAND, surface: 'terminal', props: { hasSurvey: false, maxRows: 2, bodyColumns: 80 } as never })
  expect((await least.find({ type: 'Text', text: /^Work a0/ }))?.text).toBe('Work a0')
  expect(await least.find({ type: 'Text', text: /^Work a1|^ {2}\+/ })).toBeFalsy()
  await least.unmount()
})

test('agents at work outlive a /clear', async ($, on) => {
  const { text, start, end } = await working($, on)
  await start('a1')
  await start('a2')
  await end('a2', 'error')
  await $.session.end({ reason: 'clear', sessionId: 's1', resume: {} } as never)
  expect(await text(/×/)).toBe('×1')
  expect(await text(/✗/)).toBe(undefined)
  await end('a1')
  expect(await text(/×/)).toBe(undefined)
})

// ---------- /cockpit on and off ----------

// The store of the mod, shared with any other session.
function storing(on: any, held: Record<string, unknown> = {}, isBusy: (name: string) => boolean = () => false): Record<string, unknown> {
  // a version for each key, as the real store keeps one
  const versions: Record<string, number> = {}
  const versionOf = (name: string) => (held[name] === undefined ? 0 : (versions[name] ??= 1))
  type Call = { key: string; value?: unknown; isVersioned?: boolean; ifVersion?: number }
  on('store.get', (_: unknown, e: Call) => ({ value: held[e.key], ...(e.isVersioned ? { version: versionOf(e.key) } : {}) }))
  on('store.set', (_: unknown, e: Call) => {
    const { ifVersion } = e
    if (ifVersion !== undefined && (isBusy(e.key) || ifVersion !== versionOf(e.key))) return { value: { isSet: false, version: versionOf(e.key) } }
    versions[e.key] = versionOf(e.key) + 1
    held[e.key] = e.value
    return { value: ifVersion === undefined ? undefined : { isSet: true, version: versions[e.key] } }
  })
  on('store.delete', (_: unknown, e: Call) => {
    delete held[e.key]
    return { value: { isDeleted: true, version: 0 } }
  })
  on('store.keys', () => ({ value: Object.keys(held) }))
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
  expect(await run('maybe')).toBe('Usage: /cockpit [on|off|demo]')
  expect(await text(/^5h$/)).toBe('5h')

  // a demo ends with the band, and still plays on one already off
  await run('demo')
  expect(await text(/^▶ demo/)).toMatch(/demo/)
  await run('off')
  expect(await text(/^▶ demo/)).toBe(undefined)
  expect(await text(/^5h$/)).toBe(undefined)
  await run('demo')
  expect(await text(/^▶ demo/)).toMatch(/demo/)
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
  expect(await text(/❄/)).toBe('❄ cache 152k')
  await clock.advance(HOUR)
  expect(await text(/❄/)).toBe('❄ cache 152k')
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

// ---------- what each model used ----------

const spent = (model: string, at: number, fresh: number): Spent => ({ at, model, fresh })
const linesOf = (rows: readonly (readonly Span[])[]) => rows.map(row => row.map(one => one.text).join(''))

test('requests add up by model and ten minutes, and leave after the longest window', () => {
  const usage = { model: 'claude-haiku-5-5', input_tokens: 10, cache_creation_input_tokens: 200, cache_read_input_tokens: 5_000, output_tokens: 90 }
  // the model that answered counts, not the one asked for, and the cache read again does not
  expect(toSpent(usage, 'opus', 25 * MIN)).toEqual(spent('claude-haiku-5-5', 20 * MIN, 300))
  expect(toSpent(null, 'opus', 0)).toBe(null)
  expect(toSpent({ input_tokens: 0, output_tokens: 0 }, 'opus', 0)).toBe(null)

  const held = [spent('a', 0, 1), spent('b', 0, 2)]
  expect(withSpent(held, [spent('a', 0, 4), spent('a', 10 * MIN, 8)], MIN)).toEqual([spent('a', 0, 5), spent('b', 0, 2), spent('a', 10 * MIN, 8)])
  expect(withSpent(held, [], 8 * 24 * HOUR)).toEqual([])
  expect(readSpent([{ ...spent('a', 0, 1), cached: 4 }, null, 3, { model: 'a' }, { ...spent('a', 0, 1), fresh: '1' }])).toEqual([spent('a', 0, 1)])
  expect(readSpent({ a: 1 })).toEqual([])
})

test('a window counts from its own start, and one that has not begun counts nothing', () => {
  const now = 100 * HOUR
  expect(windowStart({ kind: 'five_hour', percentUsed: 10, resetsAt: new Date(now + HOUR).toISOString() }, now)).toBe(now - 4 * HOUR)
  expect(windowStart({ kind: 'seven_day', percentUsed: 10 }, now)).toBe(now - 168 * HOUR)
  expect(windowStart({ kind: 'five_hour', percentUsed: 0 }, now)).toBe(now)
  const name = (id: string) => id.replace(/-2026.*/, '')
  const all = [spent('a', 20 * MIN, 5), spent('a-20260101', 30 * MIN, 5), spent('b', 10 * MIN, 99), spent('old', 0, 1)]
  expect(sumSpent(all, [20 * MIN, 10 * MIN], name)).toEqual([
    { name: 'b', fresh: [0, 99] },
    { name: 'a', fresh: [10, 10] },
  ])
})

test('the rows of the models stand side by side for both windows, and never ask for more room than there is', () => {
  const some = { windows: ['five_hour', 'seven_day'], from: NOW, models: [{ name: 'Opus 5.5', fresh: [310_000, 4_200_000] }, { name: 'Fable 5.2', fresh: [0, 2_000_000] }] }
  expect(linesOf(spendRows(some, MESSAGES.en, NOW, 100, 7)).slice(1)).toEqual([
    '                 5h             7d         ',
    '    Opus 5.5     ▰▰▰▰▰  310k    ▰▰▰▱▱  4.2M',
    '    Fable 5.2    ▱▱▱▱▱     0    ▰▰▱▱▱    2M',
  ])
  expect(linesOf(spendRows(some, MESSAGES.en, NOW, 40, 3))).toEqual(['                   5h      7d', '    Opus 5.5     310k    4.2M', '    Fable 5.2       0      2M'])

  const models = Array.from({ length: 9 }, (_, i) => ({ name: `Model ${i}`, fresh: [i * 1_000, 10 ** (9 - i)] }))
  // one check at the end: tens of thousands of them take longer than a test may
  const tooBig: string[] = []
  for (const t of Object.values(MESSAGES)) {
    for (const count of [0, 1, 3, 9]) {
      for (const rows of [0, 1, 2, 3, 4, 7]) {
        for (let columns = 0; columns <= 120; columns += 1) {
          const drawn = spendRows({ windows: some.windows, from: NOW, models: models.slice(0, count) }, t, NOW, columns, rows)
          if (drawn.length > rows || drawn.some(row => spanWidth(row) > columns)) tooBig.push(`${count} models, ${rows} rows, ${columns} columns`)
        }
      }
    }
  }
  expect(tooBig).toEqual([])
  expect(linesOf(spendRows({ ...some, models }, MESSAGES.en, NOW, 100, 7)).at(-1)).toBe('  +5')
})

test('the quota opens what each model used, over every session of the machine', async ($, on) => {
  const held = storing(on, { 'spend:other': [spent('claude-haiku-4-5-20251001', NOW - HOUR, 300_000), spent('claude-opus-5-5', NOW - 30 * HOUR, 9_000_000)] })
  on('session.id', () => ({ value: 'mine' }))
  on('turn.step', async function* () {
    yield { kind: 'stop', stopReason: 'end_turn', usage: { model: 'claude-opus-5-5', input_tokens: 100_000, cache_read_input_tokens: 0, cache_creation_input_tokens: 500_000, output_tokens: 0 } } as never
    return { turnId: 't1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as never
  })
  const rateLimits = [{ kind: 'five_hour', percentUsed: 50, resetsAt: at(3 * HOUR) }, { kind: 'seven_day', percentUsed: 40, resetsAt: at(90 * HOUR) }]
  const { text, step, clock } = await open($, on, { context: ROOM, rateLimits })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const click = async (key: string) => {
    await ui.press({ key })
    await clock.advance(1)
  }
  await step()
  expect(held['spend:mine']).toBe(undefined)
  await click('five_hour')
  expect((held['spend:mine'] as Spent[]).map(one => one.fresh)).toEqual([600_000])
  expect(await text(/machine/)).toMatch(/^ {2}tokens by model since /)
  expect(await text(/ 5h/)).toMatch(/^ {4}5h +$/)
  expect(await text(/^600k$/)).toBe('600k')
  // the week reaches further back
  expect(await text(/^9\.6M$/)).toBe('9.6M')
  expect(await text(/Haiku 4\.5/)).toBe('Haiku 4.5')

  // the rows follow what is written while they are open, here and elsewhere
  held['spend:third'] = [spent('claude-haiku-4-5', NOW, 100_000)]
  await step()
  await clock.advance(10_500)
  expect(await text(/^10\.2M$/)).toBe('10.2M')
  expect(await text(/^400k$/)).toBe('400k')
  // what each model gained since the rows were opened is told beside it, so they are seen to move
  expect(await text(/↑600k$/)).toBe('  ↑600k')
  expect(await text(/↑100k$/)).toBe('  ↑100k')
  // a minute after the last rise the rows settle
  await clock.advance(70_000)
  expect(await text(/↑/)).toBe(undefined)

  // either window closes them
  await click('seven_day')
  expect(await text(/Haiku/)).toBe(undefined)
  await ui.unmount()
})

test('what could not be written goes with the next one, and old sessions are dropped', async ($, on) => {
  let isFree = false
  const held = storing(on, { 'spend:old': [spent('a', NOW - 9 * 24 * HOUR, 5)], 'spend:new': [spent('a', NOW - HOUR, 5)] }, name => !isFree && name === 'spend:mine')
  on('session.id', () => ({ value: 'mine' }))
  on('turn.step', async function* () {
    return { turnId: 'a1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: { model: 'claude-haiku-5-5', input_tokens: 7, output_tokens: 0 } } as never
  })
  const { clock } = await open($, on, { context: ROOM })
  expect(Object.keys(held).filter(one => one.startsWith('spend:'))).toEqual(['spend:new'])
  const step = async () => {
    for await (const _ of $.turn.step({ turnId: 'a1', agentId: 'a1', index: 0, model: 'haiku', messageCount: 1 } as never)) {
      // just drain the stream
    }
    await clock.advance(10_500)
  }
  await step()
  expect(held['spend:mine']).toBe(undefined)
  isFree = true
  await step()
  expect((held['spend:mine'] as Spent[]).reduce((n, one) => n + one.fresh, 0)).toBe(14)
})

test('the rows breathe only where there is room to spare', () => {
  const view = (rows: number, breaks: number[]) => ({ rows: Array.from({ length: rows }, () => []), breaks })
  expect(rowGaps(view(5, [0, 1]), 9)).toEqual([1, 1, 0, 0, 0])
  expect(rowGaps(view(5, [0, 3, 1]), 2)).toEqual([1, 0, 0, 1, 0])
  expect(rowGaps(view(3, [0, 1]), 1)).toEqual([1, 0, 0])
  expect(rowGaps(view(3, [0, 1]), 0)).toEqual([0, 0, 0])
  expect(rowGaps(view(1, [0, 1]), -1)).toEqual([0])
  expect(rowGaps(view(1, [0, 1]), 2)).toEqual([1])
  expect(rowGaps(view(0, [0, 1]), 9)).toEqual([])
})

test('an alias in the settings does not hide the version a request named', () => {
  expect(fullerModel('opus', 'claude-opus-5-5')).toBe('claude-opus-5-5')
  expect(fullerModel('claude-opus-5-5', 'opus')).toBe('claude-opus-5-5')
  expect(fullerModel('haiku', 'claude-opus-5-5')).toBe('haiku')
  expect(fullerModel(null, 'claude-opus-5-5')).toBe('claude-opus-5-5')
  expect(fullerModel('opus', null)).toBe('opus')
})

// ---------- what the sessions tell each other ----------

test('a session at work tells the others, and takes its line away when it rests', async ($, on) => {
  const held = storing(on, { 'live:killed': peer('killed', { at: NOW - HOUR }), 'live:other': peer('tools', { status: 'waiting' }) })
  on('session.id', () => ({ value: 'mine' }))
  on('session.root', () => ({ value: '/home/me/cockpit' }))
  on('session.info', () => ({ value: { transcriptPath: '', state: { status: 'idle' } } }) as never)
  on('turn.step', async function* () {
    return { turnId: 't1', index: 0, answer: '', toolUses: [{ name: 'Bash', input: { command: 'curl secret', description: 'Call the API' } }], stopReason: 'tool_use', usage: null } as never
  })
  const { text, clock, step, start } = await working($, on)
  expect(held['live:killed']).toBe(undefined)
  expect(held['live:mine']).toBe(undefined)

  await $.session.state({ status: 'busy' } as never)
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await step()
  await start('a1')
  await clock.advance(2_100)
  expect(held['live:mine']).toEqual({ at: NOW + 2_000, name: 'cockpit', model: 'claude-opus-5-5', status: 'busy', since: NOW, doing: { tool: 'Bash', target: '' }, isInTurn: true, agents: 1 })

  // it sees the other one, and not itself
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await ui.press({ key: 'work' })
  await clock.advance(1)
  expect(await text(/^tools/)).toMatch(/^tools/)
  expect(await text(/waiting/)).toMatch(/^waiting for you/)
  expect(await text(/^cockpit/)).toBe(undefined)
  delete held['live:other']
  await clock.advance(4_000)
  expect(await text(/tools/)).toBe(undefined)

  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' } as never)
  await clock.advance(2_100)
  expect((held['live:mine'] as Peer).status).toBe('waiting')
  await $.session.state({ status: 'idle' } as never)
  await clock.advance(2_100)
  expect(held['live:mine']).toBe(undefined)
  await ui.unmount()
})

test('the notice that an agent is over can come first: it still keeps the tokens', async ($, on) => {
  on('turn.step', async function* () {
    const usage = { input_tokens: 1_000, cache_read_input_tokens: 20_000, cache_creation_input_tokens: 0, output_tokens: 500 }
    return { turnId: 'a1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage } as never
  })
  const { start, text, clock } = await working($, on)
  await start('a1')
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await ui.press({ key: 'work' })
  for await (const _ of $.turn.step({ turnId: 'a1', agentId: 'a1', index: 0, model: 'haiku', messageCount: 1 } as never)) {
    // just drain the stream
  }
  await $.session.append({ door: 'queue', origin: { kind: 'engine' }, uuid: 'q1', message: { type: 'user', role: 'user', content: [{ type: 'text', text: '<task-notification>\n<task-id>a1</task-id>\n<status>completed</status>' }] } } as never)
  await clock.advance(1)
  expect(await text(/✓ 1 agent/)).toBe('  ✓ 1 agent')
  expect(await text(/^ +22k$/)).toBe('    22k')
  await ui.unmount()
})

test('the band tells how many other sessions wait for the person, and a click shows them', async ($, on) => {
  const held = storing(on, {})
  on('session.id', () => ({ value: 'mine' }))
  on('session.root', () => ({ value: '/home/me/cockpit' }))
  on('session.info', () => ({ value: { transcriptPath: '', state: { status: 'idle' } } }) as never)
  const { text, clock, start } = await working($, on)
  expect(await text(/◆/)).toBe(undefined)
  held['live:a'] = peer('storefront', { status: 'waiting' })
  held['live:b'] = peer('tools')
  await clock.advance(5_100)
  expect(await text(/◆/)).toBe('◆1')
  await start('a1')
  expect(await text(/×/)).toBe('×1')
  expect(await text(/◆/)).toBe('◆1')

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await ui.press({ key: 'work' })
  await clock.advance(1)
  expect((await ui.find({ type: 'Text', text: /^storefront/ }))?.text).toMatch(/^storefront/)
  await ui.unmount()
  held['live:a'] = peer('storefront', { at: NOW + 5_000 })
  await clock.advance(5_100)
  expect(await text(/◆\d/)).toBe(undefined)

  // a menu the person opened is not a question, and a permission is
  await $.session.state({ status: 'waiting', waitingFor: 'dialog open' } as never)
  await clock.advance(2_100)
  expect(held['live:mine']).toBe(undefined)
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' } as never)
  await clock.advance(2_100)
  expect((held['live:mine'] as Peer).status).toBe('waiting')
})

test('the name of the model opens the rows with nothing at work, and closes them', async ($, on) => {
  const { clock } = await working($, on)
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const nothing = async () => (await ui.find({ type: 'Text', text: /nothing/ }))?.text
  for (const shown of ['  nothing running', undefined]) {
    await ui.press({ key: 'work' })
    await clock.advance(1)
    expect(await nothing()).toBe(shown)
  }
  await ui.unmount()
})

test('near its reset, the week says how much of it will go unused', async ($, on) => {
  const week = (percentUsed: number, hours: number, kind = 'seven_day') => unusedShare({ kind, percentUsed, resetsAt: new Date(NOW + hours * HOUR).toISOString() }, NOW)
  // 43% in 132 of 168 hours ends at 54.7%
  expect(week(43, 36)).toBe(45)
  expect(week(43, 37)).toBe(null)
  expect(week(43, 0)).toBe(null)
  expect(week(0, 10)).toBe(100)
  // 59% ends at 75.09%
  expect(week(58, 36)).toBe(25)
  expect(week(59, 36)).toBe(null)
  expect(week(10, 1, 'five_hour')).toBe(null)
  expect(unusedShare({ kind: 'seven_day', percentUsed: 10 }, NOW)).toBe(null)

  const resetsAt = new Date(NOW + 30 * HOUR).toISOString()
  const { text } = await open($, on, { context: { tokens: 80_000, window: 400_000, percent: 20 }, rateLimits: [{ kind: 'five_hour', percentUsed: 10 }, { kind: 'seven_day', percentUsed: 43, resetsAt }] })
  expect(await text(/◌/)).toBe('◌ ~45% will go unused')
  // the deadline stays beside it
  expect(await text(/↺/)).toBe(`↺ ${timeLabel(NOW + 30 * HOUR, NOW, MESSAGES.en)}`)
  const narrow = await $.ui.mount({ ...BAND, surface: 'terminal', props: { hasSurvey: false, maxRows: 20, bodyColumns: 60 } as never })
  expect(await narrow.find({ type: 'Text', text: /◌/ })).toBeFalsy()
  await narrow.unmount()
})

test('an agent at work breathes with the band, one still for long stops, and the model takes the color of the band', () => {
  const view = workRows(BUSY, BUSY_PULSE, [], MESSAGES.en, NOW, 100, 10, '✶')
  const marks = view.rows.map(row => row[1])
  expect(marks.map(one => one?.text)).toEqual([undefined, '✗', '✻', '✶', '✶', '▪', '✓'])
  expect(marks[2]?.color).toBe('warning')
  expect(marks[3]?.color).toBe('claude')
  expect(view.rows[2]?.find(one => one.text.includes('Opus'))?.color).toBe('claude')
  // a folder keeps its name as it is
  expect(plain(workRows(NONE, new Map(), [peer('cms')], MESSAGES.en, NOW, 100, 10).rows)[1]).toMatch(/^ {2}▸ cms /)
})

test('what is searched for is shown here and told to no other session; sessions long silent go into one key', async ($, on) => {
  expect(doingOf([{ name: 'Grep', input: { pattern: 'API_KEY=' } }])).toEqual({ tool: 'Grep', target: 'API_KEY=', isPrivate: true })
  const slot = NOW - (NOW % 600_000)
  const old = [{ at: slot - 8 * HOUR, model: 'claude-opus-5-5', fresh: 1_000 }]
  const held = storing(on, {
    'spend:gone': old,
    'spend:other': old,
    'spend:recent': [{ at: slot - HOUR, model: 'claude-opus-5-5', fresh: 5 }],
    'spend:past': [{ at: slot - 8 * HOUR, model: 'claude-opus-5-5', fresh: 10 }],
  })
  on('session.id', () => ({ value: 'mine' }))
  on('session.root', () => ({ value: '/home/me/cockpit' }))
  on('session.info', () => ({ value: { transcriptPath: '', state: { status: 'idle' } } }) as never)
  on('turn.step', async function* () {
    return { turnId: 't1', index: 0, answer: '', toolUses: [{ name: 'Grep', input: { pattern: 'API_KEY=' } }], stopReason: 'tool_use', usage: null } as never
  })
  const { clock, step } = await working($, on)
  expect(Object.keys(held).filter(one => one.startsWith('spend:')).sort()).toEqual(['spend:past', 'spend:recent'])
  expect(held['spend:past']).toEqual([{ at: slot - 8 * HOUR, model: 'claude-opus-5-5', fresh: 2_010 }])

  await $.session.state({ status: 'busy' } as never)
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await step()
  await clock.advance(2_100)
  expect((held['live:mine'] as Peer).doing).toEqual({ tool: 'Grep', target: '' })
})

test('a session that could not be gathered keeps its key, and an older reading of the quota takes no place', async ($, on) => {
  const slot = NOW - (NOW % 600_000)
  const old = [{ at: slot - 8 * HOUR, model: 'claude-opus-5-5', fresh: 1_000 }]
  const newer = { at: NOW + 60_000, windows: [{ id: 'five_hour', percentUsed: 80, resetsAt: new Date(NOW + 2 * HOUR).toISOString() }] }
  const held = storing(on, { 'spend:gone': old, quota: newer }, name => name === 'spend:past')
  on('session.id', () => ({ value: 'mine' }))
  await working($, on)
  // the key of everyone was busy: what was taken away went back
  expect(held['spend:gone']).toEqual(old)
  expect(held['spend:past']).toBeUndefined()
  expect(held.quota).toEqual(newer)
})

test('/cockpit demo plays every scene on the band, and leaves what the session holds as it was', async ($, on) => {
  const held = storing(on)
  const { text, clock } = await open($, on, { context: ROOM, rateLimits: [{ kind: 'five_hour', percentUsed: 50 }] })
  const run = async (args: string) => (await $.command.run({ command: 'cockpit', args } as never)).text
  const before = JSON.stringify(held)
  expect(sceneAt(0)).toBe(0)
  expect(sceneAt(DEMO_MS - 1)).toBe(SCENES.length - 1)

  expect(await run('demo')).toBe(MESSAGES.en.command.demo)
  const shows: Record<SceneName, RegExp[]> = {
    rest: [/^▶ demo 1:\d\d$/, /^34%$/, /^45%$/, /^ {2}1\/17 · The band at rest/],
    response: [/^~\d\d\.\dk\/400k$/],
    rise: [/^48%$/, /^↑14$/],
    pace: [/^62%$/, /^⚠ /],
    seventy: [/^72%$/],
    ninety: [/^91%$/],
    fresh: [/^✦$/, /^3%$/],
    unused: [/^◌ ~45% will go unused$/],
    cache: [/^◷ cache 0:0\d · 152k$/],
    cold: [/^❄ cache 152k$/],
    tight: [/^↓8/, /^83%$/],
    compacting: [new RegExp(`^${MESSAGES.en.compacting}$`)],
    compacted: [/^~56\.0k\/400k$/],
    agents: [/^×3$/, /^✗1$/, /^◆1$/, /^  14\/17 · ×3 agents at work/, /Review the change/, /storefront/],
    lens: [/^  15\/17 · ctrl\+x l/, /System tools ~14k/],
    spend: [/^  16\/17 · ctrl\+x u/, /Opus 5\.5/, /6\.1M/],
    model: [/^Sonnet 5\.5$/],
  }
  let at = 0
  const missing: string[] = []
  for (const name of SCENES) {
    await clock.advance(sceneTime(name) - at)
    at = sceneTime(name)
    for (const pattern of shows[name]) if ((await text(pattern)) === undefined) missing.push(`${name} ${pattern}`)
  }
  expect(missing).toEqual([])

  // it ends by itself, and the session is on the band again; nothing of it went to the other sessions
  await clock.advance(DEMO_MS - at + 500)
  expect(await text(/^▶ demo/)).toBe(undefined)
  expect(await text(/^50%$/)).toBe('50%')
  expect(JSON.stringify(held)).toBe(before)

  // asked for again, a message of the person or a turn ends it at once
  await run('demo')
  expect(await text(/^34%$/)).toBe('34%')
  expect(await run('demo')).toBe(MESSAGES.en.command.demoOver)
  expect(await text(/^50%$/)).toBe('50%')
  await run('demo')
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  expect(await text(/^▶ demo/)).toBe(undefined)
  // and it plays over a band that is off
  await run('off')
  await run('demo')
  expect(await text(/^34%$/)).toBe('34%')
  await run('demo')
  expect(await text(/^34%$/)).toBe(undefined)
})

test('every scene of the demo has its line in every language, and none is wider than a narrow terminal', () => {
  for (const [locale, t] of Object.entries(MESSAGES)) {
    expect(Object.keys(t.demo).sort()).toEqual([...SCENES].sort())
    expect(t.demoJobs.filter(one => one.length > 0 && cellWidth(one) <= 30).length).toBe(5)
    for (const name of SCENES) expect(`${locale} ${name} ${cellWidth(t.demo[name]) <= 100}`).toBe(`${locale} ${name} true`)
    // it names the item to click as the band does
    expect(`${locale} ${t.demo.lens.includes(t.context) && (t.context === 'Ctx' || !t.demo.lens.includes('Ctx'))}`).toBe(`${locale} true`)
  }
})

test('with the animations off the model of the conversation is still marked while it responds', { options: { animations: false } }, async ($, on) => {
  storing(on, { 'spend:other': [spent('claude-opus-5-5', NOW - HOUR, 300_000)] })
  on('session.id', () => ({ value: 'mine' }))
  const rateLimits = [{ kind: 'five_hour', percentUsed: 50, resetsAt: at(3 * HOUR) }, { kind: 'seven_day', percentUsed: 40, resetsAt: at(90 * HOUR) }]
  const { complete, clock } = await open($, on, { context: ROOM, rateLimits })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await ui.press({ key: 'five_hour' })
  await clock.advance(1)
  const mark = async () => (await ui.find({ type: 'Text', text: /^✶ $/ }))?.text
  expect(await mark()).toBe(undefined)
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  expect(await mark()).toBe('✶ ')
  await complete('answer')
  expect(await mark()).toBe(undefined)
})

test('a model at work breathes in the rows of what each model used, with the cells of the band', () => {
  const some = { windows: ['five_hour', 'seven_day'], from: NOW, models: [{ name: 'Opus 5.5', fresh: [310_000, 4_200_000] }, { name: 'Haiku 5.5', fresh: [90_000, 900_000] }] }
  const lines = linesOf(spendRows(some, MESSAGES.en, NOW, 100, 7, 'Opus 5.5', new Set(['Haiku 5.5']), '✶')).slice(2)
  expect(lines).toEqual(['    Opus 5.5     ▰▰▰▰▱  310k    ▰▰▰▰▱  4.2M', '  ✶ Haiku 5.5    ▰▱▱▱▱   90k    ▰▱▱▱▱  900k'])
})

test('each family of models has one color, wherever it is named, and none of the alert levels', () => {
  expect(['claude-opus-5-5', 'Opus 4.7', 'claude-sonnet-5-5', 'Haiku 5.5', 'claude-fable-5-2', null, 'gpt-x'].map(modelColor)).toEqual([
    'claude',
    'claude',
    'ide',
    'planMode',
    'bashBorder',
    'claude',
    'inactive',
  ])
  const some = { windows: ['five_hour'], from: NOW, models: [{ name: 'Opus 5.5', fresh: [300] }, { name: 'Haiku 5.5', fresh: [100] }] }
  const rows = spendRows(some, MESSAGES.en, NOW, 100, 7, 'Opus 5.5', new Set(['Haiku 5.5']), '✶').slice(2)
  expect(rows.map(row => row.filter(span => /▰|✶|Opus|Haiku/.test(span.text)).map(span => span.color))).toEqual([
    ['claude', 'claude'],
    ['planMode', 'planMode', 'planMode'],
  ])
})

// The band only informs: with its own state and clock failing, what it listens to goes on, once, and answers as it would without it.
test('a failure of the band never stops, repeats or changes what it listens to', async ($, on) => {
  let isBroken = false
  const ran: string[] = []
  const kept = [{ role: 'user', text: 'summary', toolUses: [], toolResults: [] }]
  const fail = () => {
    if (isBroken) throw new Error('broken on purpose')
  }
  // what the mod keeps comes back as something it cannot read
  on('state.get', (_, e, next) => (isBroken ? ({ value: null, version: 1 }) as never : next(e)))
  on('clock.now', () => {
    fail()
    return { value: 0 }
  })
  on('clock.every', () => ({ value: undefined }) as never)
  on('clock.after', () => ({ value: undefined }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('config.list', () => ({ value: CONFIG_ROWS }))
  on('env.get', () => ({ value: undefined }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { tokens: 80_000, window: 200_000, percent: 40 }, rateLimits: [] } }))
  on('prompt.submit', (_: unknown, e: { text: string }) => {
    ran.push('prompt.submit')
    return { text: e.text }
  })
  on('config.set', (_, e) => {
    ran.push('config.set')
    return { value: e.value } as never
  })
  on('session.compact', () => {
    ran.push('session.compact')
    return { messages: kept } as never
  })
  on('agent.spawn', () => {
    ran.push('agent.spawn')
    return { agentId: 'a1', model: 'claude-haiku-5-5' } as never
  })
  on('tool.run', { tool: 'Bash' }, () => {
    ran.push('tool.run')
    return { result: { stdout: '', stderr: '', backgroundTaskId: 'b1' } }
  })
  on('classic.Stop', () => {
    ran.push('classic.Stop')
    return {}
  })
  on('turn.step', async function* () {
    ran.push('turn.step')
    yield { kind: 'text', index: 0, text: 'one ' }
    yield { kind: 'stop', stopReason: 'end_turn', usage: { input_tokens: 5, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } as never
    yield { kind: 'text', index: 0, text: 'two' }
    return { turnId: 't1', index: 0, answer: 'one two', toolUses: [], stopReason: 'end_turn' } as never
  })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  isBroken = true

  expect((await $.prompt.submit({ text: 'hello', origin: { kind: 'composer' } } as never) as { text?: string }).text).toBe('hello')
  expect(await $.config.set({ key: 'model', value: 'claude-haiku-5-5' } as never)).toEqual({ value: 'claude-haiku-5-5' })
  expect(await $.session.compact({ trigger: 'manual', messages: kept } as never)).toEqual({ messages: kept })
  expect((await $.agent.spawn({ description: 'x', prompt: 'x', subagentType: 'Explore' } as never) as { agentId?: string }).agentId).toBe('a1')
  const { result } = (await $.tool.run({ tool: 'Bash', tool_use_id: 'u1', command: 'sleep 1', description: 'x' } as never)) as { result?: { backgroundTaskId?: string } }
  expect(result?.backgroundTaskId).toBe('b1')
  await $.classic.Stop({ background_tasks: [] } as never)
  // failing before the response, and in the middle of it
  for (const [agentId, isLate] of [[undefined, false], ['a1', false], [undefined, true], ['a1', true]] as const) {
    isBroken = !isLate
    let text = ''
    for await (const chunk of $.turn.step({ turnId: 't1', index: 0, model: 'claude-haiku-5-5', messageCount: 1, agentId } as never)) {
      if (chunk.kind === 'text') text += chunk.text
      isBroken = true
    }
    expect(text).toBe('one two')
  }
  expect(ran).toEqual(['prompt.submit', 'config.set', 'session.compact', 'agent.spawn', 'tool.run', 'classic.Stop', 'turn.step', 'turn.step', 'turn.step', 'turn.step'])
})
