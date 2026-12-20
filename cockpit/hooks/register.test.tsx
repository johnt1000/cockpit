import { expect, mock, test } from 'claude-code/testing'

import { resolveLocale } from './i18n'
import { bar, cellWidth, morphFrame } from './register'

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
    expect((await ui.find({ type: 'Text', text: /Fable/ }))?.text).toBe('7d Fable')
    expect((await ui.find({ type: 'Text', text: /^13%$/ }))?.text).toBe('13%')
    // 92% rounds to 5 filled cells, and no text with a space inside the bar
    expect((await ui.find({ type: 'Text', text: /^▰{5}$/ }))?.text).toBe('▰▰▰▰▰')
    expect(await ui.find({ type: 'Text', text: /[▰▱] [▰▱]/ })).toBeFalsy()
    await ui.unmount()
  }
})

test('bar has 5 cells and the tip blinks only while responding', () => {
  expect(bar(53, false, 0)).toEqual({ filled: '▰▰▰', tip: '▱', empty: '▱' })
  expect(bar(1, false, 0).filled).toBe('▰')
  expect(bar(35, false, 0).filled).toBe('▰▰')
  expect(bar(53, true, 0).tip).toBe('▰')
  expect(bar(53, true, 1).tip).toBe('▱')
  expect(bar(100, true, 0)).toEqual({ filled: '▰▰▰▰▰', tip: '', empty: '' })
  expect(bar(0, false, 0)).toEqual({ filled: '', tip: '▱', empty: '▱▱▱▱' })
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
  expect((await ui.find({ type: 'Text', text: /\// }))?.text).toBe('230k/1M')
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
  expect((await ui.find({ type: 'Text', text: /\// }))?.text).toBe('160k/400k')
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

  // full: "◆ Opus 5.5  ◕ High" 18, "  5h ▰▱▱▱▱ 10% ↺ 23:30" 22, "  Ctx ▰▰▱▱▱ 40% 159k/400k" 25
  const seen = async (columns: number) => {
    const ui = await $.ui.mount(bandAt(columns))
    const has = async (text: RegExp) => Boolean(await ui.find({ type: 'Text', text }))
    const result = [await has(/159k/), await has(/↺/), await has(/▰/), await has(/^10%$/)]
    await ui.unmount()
    return result
  }
  expect(await seen(65)).toEqual([true, true, true, true])
  expect(await seen(64)).toEqual([false, true, true, true])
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
    expect(Boolean(await ui.find({ type: 'Text', text: /✦/ }))).toBe(animations)
    await clock.advance(1_500)
    expect(await ui.find({ type: 'Text', text: /✦/ })).toBeFalsy()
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
  expect((await ui.find({ type: 'Text', text: /\// }))?.text).toBe('159k/400k')

  limit = 600_000
  await $.config.set({ key: 'autoCompact', value: true } as never)
  expect((await ui.find({ type: 'Text', text: /\// }))?.text).toBe('159k/600k')
  await ui.unmount()
})

const EXPECTED = [
  ['en', 'Medium', 'Ctx', '1.5M'],
  ['pt-BR', 'Médio', 'Ctx', '1,5M'],
  ['es', 'Medio', 'Ctx', '1,5M'],
  ['fr', 'Moyen', 'Ctx', '1,5M'],
  ['de', 'Mittel', 'Ctx', '1,5M'],
  ['ja', '中', 'コンテキスト', '1.5M'],
  ['zh-CN', '中', '上下文', '1.5M'],
  ['ko', '보통', '컨텍스트', '1.5M'],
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
