import { expect, mock, test } from 'claude-code/testing'

import { resolveLocale } from './i18n'
import { bar } from './register'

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
    expect((await ui.find({ type: 'Text', text: /Opus 5\.5/ }))?.text).toBe('◆ Opus 5.5')
    expect((await ui.find({ type: 'Text', text: /high$/ }))?.text).toBe('◕ high')
    expect((await ui.find({ type: 'Text', text: /5 h/ }))?.text).toBe('◷ 5 h')
    expect((await ui.find({ type: 'Text', text: /^92%$/ }))?.text).toBe('92%')
    expect((await ui.find({ type: 'Text', text: /week Fable/ }))?.text).toBe('✦ week Fable')
    expect((await ui.find({ type: 'Text', text: /^13%$/ }))?.text).toBe('13%')
    // 92%: 4 filled cells plus the tip, and no text with a space inside the bar
    expect((await ui.find({ type: 'Text', text: /^▰{4}$/ }))?.text).toBe('▰▰▰▰')
    expect(await ui.find({ type: 'Text', text: /[▰▱] [▰▱]/ })).toBeFalsy()
    await ui.unmount()
  }
})

test('bar has 5 cells and the tip blinks only while responding', () => {
  expect(bar(53, false, 0)).toEqual({ filled: '▰▰', tip: '▱', empty: '▱▱' })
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
  expect((await ui.find({ type: 'Text', text: /Fable/ }))?.text).toBe('◆ Fable 5.2')
  expect((await ui.find({ type: 'Text', text: /very high$/ }))?.text).toBe('● very high')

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
  expect((await ui.find({ type: 'Text', text: /context/ }))?.text).toBe('◧ context')
  expect((await ui.find({ type: 'Text', text: /^23%$/ }))?.text).toBe('23%')
  expect((await ui.find({ type: 'Text', text: /\// }))?.text).toBe('230k/1M')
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

const EXPECTED = [
  ['en', 'week', 'context', '1.5M'],
  ['pt-BR', 'semana', 'contexto', '1,5M'],
  ['es', 'semana', 'contexto', '1,5M'],
  ['fr', 'semaine', 'contexte', '1,5M'],
  ['de', 'Woche', 'Kontext', '1,5M'],
  ['ja', '週', 'コンテキスト', '1.5M'],
  ['zh-CN', '本周', '上下文', '1.5M'],
  ['ko', '주간', '컨텍스트', '1.5M'],
] as const

for (const [language, week, context, used] of EXPECTED) {
  test(`draws the band in ${language}`, { options: { language } }, async ($, on) => {
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    on('config.list', () => ({ value: [] }))
    on('env.get', () => ({ value: undefined }))
    on('session.usage', () => ({
      value: { startedAt: 0, context: { tokens: 1_500_000, window: 2_000_000, percent: 75 }, rateLimits: [{ kind: 'seven_day', percentUsed: 10 }] },
    }))
    on('clock.now', () => ({ value: 1_000 }))
    await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

    const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
    expect((await ui.find({ type: 'Text', text: new RegExp(`▦ ${week}`) }))?.text).toBe(`▦ ${week}`)
    expect((await ui.find({ type: 'Text', text: new RegExp(`◧ ${context}`) }))?.text).toBe(`◧ ${context}`)
    expect((await ui.find({ type: 'Text', text: /\// }))?.text).toBe(`${used}/2M`)
    await ui.unmount()
  })
}
