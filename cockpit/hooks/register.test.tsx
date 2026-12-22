import { expect, mock, test } from 'claude-code/testing'

import type { Peer } from '../types'
import { alertLevel, bar, barParts, modelColor, cellWidth, coldCache, contextCount, estimateTokens, icon, isSameAccount, isTipOn, loadedContext, morphFrame, readShared, runsOutLabel, shortTokens, timeLabel, topLevel } from './band'
import { demoLength, playlist, SCENES, sceneAt, sceneTime } from './demo'
import type { SceneName } from './demo'
import { MESSAGES, resolveLocale } from './i18n'
import { paceEta, unusedShare } from './pace'
import { readSpent, spendRows, sumSpent, toSpent, windowStart, withSpent } from './spend'
import type { Spent } from './spend'
import { answering, askEffort, at, BAND, bandAt, CONFIG_ROWS, configRows, HOUR, limits, MIN, NOW, onModel, open, peer, ROOM, SLOW_MS, spent, storing, usageOf, WEEK_RESET, working } from './testing'
import { NONE, crewRise, doingOf } from './work'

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
  onModel(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await askEffort($)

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
  // by the figure as the band writes it, so that the color and the level change together
  expect([69.4, 69.5, 89.4, 89.6].map(percent => alertLevel(percent))).toEqual([0, 70, 70, 90])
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
  // some codes are words as well, and people write the code of the country too
  expect(['en español', 'En Français', 'de preferência em português', 'en US', 'de-AT', 'es'].map(named)).toEqual(['es', 'fr', 'pt-BR', 'en', 'de', 'es'])
  expect(['jp', 'cn', 'kr', 'ptbr', 'Brazilian', 'Inglés', '한글로'].map(named)).toEqual(['ja', 'zh-CN', 'ko', 'pt-BR', 'pt-BR', 'en', 'ko'])
  // what Claude Code writes for a language never set is no choice of English
  expect(['pt_BR.UTF-8', 'C.UTF-8', undefined].map(system => resolveLocale('auto', 'Default (English)', system))).toEqual(['pt-BR', 'en', 'en'])
})

test('with no language set in Claude Code the band speaks that of the system, until one is set', async ($, on) => {
  let rows = CONFIG_ROWS
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('config.list', () => ({ value: rows }))
  on('config.set', (_, e) => ({ value: e.value }) as never)
  on('env.get', (_, e) => ({ value: e.name === 'LANG' ? 'pt_BR.UTF-8' : undefined }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 400_000 }, rateLimits: [] } }))
  on('clock.now', () => ({ value: 1_000 }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const promised = async () => (await ui.find({ type: 'Text', text: /^(Cota|Quota|使用量)/ }))?.text
  expect(await promised()).toBe(MESSAGES['pt-BR'].quotaPending)
  // chosen in the menu, the list of the settings has it only a moment after the band is told
  await $.config.set({ key: 'language', value: 'Japanese' } as never)
  expect(await promised()).toBe(MESSAGES.ja.quotaPending)
  rows = configRows('Japanese')
  await $.config.set({ key: 'language', value: '' } as never)
  expect(await promised()).toBe(MESSAGES['pt-BR'].quotaPending)
  await ui.unmount()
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
  onModel(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await askEffort($)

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
  // 21 characters, two of them written over the one before
  expect(cellWidth('ตรวจสอบการเปลี่ยนแปลง')).toBe(19)
  // in cells, and not in letters
  for (const [from, to] of [['Sonnet 5.5', 'デフォルト'], ['默认', 'Opus 5.5'], ['기본값', '默认']] as const) {
    const widths = Array.from({ length: 10 }, (_, step) => cellWidth(morphFrame({ from, to, step }).map(p => p.text).join('')))
    expect(`${from} ${[...new Set(widths)].join()}`).toBe(`${from} ${Math.max(cellWidth(from), cellWidth(to))}`)
    expect(morphFrame({ from, to, step: 0 }).map(p => p.text).join('').replace(/\u00a0+$/, '')).toBe(from.replace(' ', '\u00a0'))
  }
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
    onModel(on)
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

test('the band names the model the session is on, as it opens and whatever it is chosen by', { options: { animations: false } }, async ($, on) => {
  on('config.set', (_, e) => ({ value: e.value }) as never)
  const { text, session } = await open($, on, {})
  // nobody chose it: the settings say only that it is the default
  expect(await text(/^(Default|Opus|Sonnet|Haiku)/)).toBe('Opus 5.5')
  for (const [value, model, name] of [
    ['haiku', 'claude-haiku-5-5', 'Haiku 5.5'],
    // the default again, from the menu
    ['default', 'claude-opus-5-5', 'Opus 5.5'],
    // Opus in plan mode, and Sonnet otherwise
    ['opusplan', 'claude-sonnet-5-5', 'Sonnet 5.5'],
    ['opus[1m]', 'claude-opus-5-5[1m]', 'Opus 5.5'],
  ] as const) {
    session.model = model
    await $.config.set({ key: 'model', value } as never)
    expect(await text(/^(Default|Opus|Sonnet|Haiku)/)).toBe(name)
  }
})

test('a model picked for this session alone changes no setting, and is on the band at once with the window it has', { options: { animations: false } }, async ($, on) => {
  let pick = () => {}
  on('command.run', { command: 'model' }, () => {
    pick()
    return {}
  })
  on('classic.PostModelSwitch', () => ({}) as never)
  const within = (window: number) => ({ tokens: 100_000, window: 400_000, percent: 25, breakdown: limits(window) })
  const { text, session } = await open($, on, { context: within(400_000) } as never)
  const seen = async () => [await text(/^(Opus|Sonnet|Haiku)/), await text(/High$/), await text(/^\d+%$/)]
  expect(await seen()).toEqual(['Opus 5.5', '◕ High', '25%'])
  // from the menu that the command opens
  pick = () => {
    session.model = 'claude-haiku-5-5'
  }
  session.context = within(200_000)
  await $.command.run({ command: 'model', args: '' } as never)
  expect(await seen()).toEqual(['Haiku 5.5', undefined, '50%'])
  // and from that of the shortcut. A switch of Claude Code's own may name one that no request goes to
  session.model = 'claude-sonnet-5-5'
  session.context = within(400_000)
  await $.classic.PostModelSwitch({ source: 'auto' } as never)
  expect(await seen()).toEqual(['Haiku 5.5', undefined, '50%'])
  await $.classic.PostModelSwitch({ source: 'picker' } as never)
  expect(await seen()).toEqual(['Sonnet 5.5', undefined, '25%'])
})

test('in plan mode the model that answers stays on the band, and not the one the session rests on', { options: { animations: false } }, async ($, on) => {
  on('turn.step', answering(() => 100_000))
  on('command.run', { command: 'model' }, () => ({}))
  const { text, step, session, clock } = await open($, on, { context: ROOM })
  const seen = async () => [await text(/^(Opus|Sonnet|Haiku)/), await text(/High$/)]
  // what Claude Code says of the session under `opusplan`, in plan mode too
  session.model = 'claude-sonnet-5-5'
  for (const turnId of ['t1', 't2']) {
    await $.turn.start({ turnId, text: 'hi' } as never)
    await step('claude-opus-5-5', 'high')
    await $.turn.complete({ turnId, reason: 'answer', answer: '', durationMs: 1, usage: { ...usageOf(1_000, 0), model: 'claude-opus-5-5' } } as never)
    expect(await seen()).toEqual(['Opus 5.5', '◕ High'])
  }
  // the menu of the models, closed with nothing chosen
  await $.command.run({ command: 'model', args: '' } as never)
  expect(await seen()).toEqual(['Opus 5.5', '◕ High'])
  // the cache is that of the model that answered, and so is its countdown
  session.promptCache = { isWarm: true, expiresAt: (await clock.now()) + 45_000, ttl: '1h', recacheTokens: 90_000 }
  await $.session.measure({ changed: ['promptCache'], context: ROOM, rateLimits: [] })
  expect(await text(/^◷/)).toBe('◷ cache 0:45 · 90k')
})

test('a model chosen while a response comes in stands once it is over', { options: { animations: false } }, async ($, on) => {
  on('config.set', (_, e) => ({ value: e.value }) as never)
  on('turn.step', answering(() => 1_000))
  const { text, step, session } = await open($, on, { context: ROOM })
  const seen = async () => [await text(/^(Opus|Sonnet|Haiku)/), await text(/High$/)]
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await step('claude-opus-5-5', 'high')
  session.model = 'claude-haiku-5-5'
  await $.config.set({ key: 'model', value: 'haiku' } as never)
  expect(await seen()).toEqual(['Haiku 5.5', undefined])
  // the turn goes on with the model it began with
  await step('claude-opus-5-5', 'high')
  expect(await seen()).toEqual(['Opus 5.5', '◕ High'])
  await $.turn.complete({ turnId: 't1', reason: 'answer', answer: '', durationMs: 1, usage: { ...usageOf(1_000, 0), model: 'claude-opus-5-5' } } as never)
  expect(await seen()).toEqual(['Haiku 5.5', undefined])
})

test('the effort is that of the last request, or the one asked for since, and none where nobody knows it', { options: { animations: false } }, async ($, on) => {
  let forced: string | undefined
  on('env.get', { name: 'CLAUDE_CODE_EFFORT_LEVEL' }, () => ({ value: forced }))
  on('config.set', (_, e) => ({ value: e.value }) as never)
  on('turn.step', answering(() => 1_000))
  const { text, step, session } = await open($, on, { effort: '' })
  const effort = () => text(/Low$|Medium$|High$|Max$/)
  const ask = async (args: string) => {
    await askEffort($, args)
    return effort()
  }
  // the first request tells it
  expect(await effort()).toBe(undefined)
  await step('claude-opus-5-5', 'medium')
  expect(await effort()).toBe('◑ Medium')
  expect(await ask('high')).toBe('◕ High')
  // what came out of the menu, or of any other word, nobody says
  for (const args of ['', 'auto', 'ultracode on']) {
    await step('claude-opus-5-5', 'low')
    expect([await effort(), await ask(' MAX '), await ask(args)]).toEqual(['◔ Low', '◉ Max', undefined])
  }
  // another model has an effort of its own, and its menu changes that of the same one
  for (const model of ['claude-sonnet-5-5', 'claude-sonnet-5-5']) {
    await step('claude-opus-5-5', 'high')
    session.model = model
    await $.config.set({ key: 'model', value: 'sonnet' } as never)
    expect(await effort()).toBe(undefined)
    await step(model, 'medium')
    expect(await effort()).toBe('◑ Medium')
  }
  // set by the environment, it stays as it is whatever the person asks for
  forced = 'medium'
  expect([await ask('high'), await ask('')]).toEqual(['◑ Medium', '◑ Medium'])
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

test('the band shows the pace warning beside the reset, and a model window only once it is used', async ($, on) => {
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
  // how long it would leave the person without quota is told by the two together
  expect((await ui.find({ type: 'Text', text: /↺/ }))?.text).toBe(`↺ ${timeLabel(Date.parse(WEEK_RESET), NOW, MESSAGES.en)}`)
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
  // nobody read it: the clock says so
  expect((await ui.find({ type: 'Text', text: /^~0%$/ }))?.text).toBe('~0%')
  expect(await ui.find({ type: 'Text', text: /^Fable$/ })).toBeFalsy()
  await ui.unmount()
})

for (const alerts of [true, false]) {
  test(`passing 70% ahead of time, and 90%, ${alerts ? 'is announced once per level' : 'is silent with alerts off'}`, { options: { alerts, language: 'pt-BR' } }, async ($, on) => {
    const toasts: string[] = []
    const clock = mock.clock(on, { now: NOW })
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
    // 72% of the window has passed: at 71% it lasts until its reset
    await measure(71)
    expect(toasts).toEqual([])
    for (const percent of [75, 75.2, 91, 95]) {
      await measure(percent)
      // long enough for a notice to be read, which the next one waits for
      await clock.advance(8_000)
    }
    // the notice gives the reset in the time zone of whoever runs the test
    const reset = timeLabel(Date.parse('2026-12-19T23:30:00-03:00'), NOW, MESSAGES['pt-BR'])
    const out = timeLabel(paceEta({ kind: 'five_hour', percentUsed: 91, resetsAt: '2026-12-19T23:30:00-03:00' }, NOW) ?? 0, NOW, MESSAGES['pt-BR'])
    expect(toasts).toEqual(alerts ? [`5h em 75%, renova ${reset}`, `5h em 91%, acaba ${out}, renova ${reset}`] : [])
  })
}

for (const recacheTokens of [152_000, 49_000, undefined]) {
  test(`the last minute of a prompt cache of ${recacheTokens ?? 'no known'} tokens ${recacheTokens === 152_000 ? 'counts down, then leaves' : 'passes without a word'}`, async ($, on) => {
    const clock = mock.clock(on, { now: NOW })
    const expiresAt = NOW + 300_000
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    on('config.list', () => ({ value: CONFIG_ROWS }))
    on('env.get', () => ({ value: undefined }))
    on('session.usage', () => ({
      value: { startedAt: 0, context: { window: 200_000 }, rateLimits: [], promptCache: { isWarm: true, expiresAt, ttl: '5m', recacheTokens } } as never,
    }))
    await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

    const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
    expect(await ui.find({ type: 'Text', text: /◷/ })).toBeFalsy()
    await clock.advance(255_000)
    expect((await ui.find({ type: 'Text', text: /◷/ }))?.text).toBe(recacheTokens === 152_000 ? '◷ cache 0:45 · 152k' : undefined)
    await clock.advance(50_000)
    expect(await ui.find({ type: 'Text', text: /◷/ })).toBeFalsy()
    await ui.unmount()
  })
}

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

for (const animations of [true, false]) {
  test(`the context count ${animations ? 'climbs while text streams' : 'moves only to exact figures with animations off'}`, { options: { animations }, timeoutMs: SLOW_MS }, async ($, on) => {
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

test('an estimate that ran high holds during the response and is corrected at its end', { timeoutMs: SLOW_MS }, async ($, on) => {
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
  expect((await ui.find({ type: 'Text', text: /%$/ }))?.text).toBe('~0%')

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
  expect(await text(/%$/)).toBe('~0%')
  await $.session.measure({ changed: ['cost'], context: { window: 400_000 }, rateLimits: limits } as never)
  await clock.advance(2_000)
  expect(await text(/%$/)).toBe('~0%')
  expect(toasts).toEqual([])
})

test('an idle band never names a moment already past as the one a window runs out', { timeoutMs: SLOW_MS }, async ($, on) => {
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
  expect(await text(/%$/)).toBe('~0%')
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
  let stopReason: string | null = null
  on('turn.step', async function* (_: unknown, e: { turnId: string; index: number }) {
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason, usage: null } as never
  })
  const { text, step, complete } = await open($, on, {})
  const turn = async (reason: string) => {
    await step()
    await complete(reason)
    await $.session.measure({ changed: ['context'], context: { window: 400_000 }, rateLimits: [] } as never)
  }
  await turn('error')
  expect(await text(/^Quota/)).toBeTruthy()
  stopReason = 'end_turn'
  await turn('answer')
  expect(await text(/^Quota/)).toBeFalsy()
  await $.session.measure({ changed: ['rateLimits'], context: { window: 400_000 }, rateLimits: [{ kind: 'five_hour', percentUsed: 3 }] } as never)
  expect(await text(/^5h$/)).toBe('5h')
})

for (const animations of [true, false]) {
  test(`a response that failed has a sign as well as a color, with the animations ${animations ? 'on' : 'off'}`, { options: { animations }, timeoutMs: SLOW_MS }, async ($, on) => {
    const { clock, complete, text } = await open($, on, { context: ROOM })
    const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
    await $.turn.start({ turnId: 't1', text: 'hi' } as never)
    await complete('error')
    expect((await ui.find({ type: 'Text', text: /^✗$/ }))?.props.color).toBe('error')
    await clock.advance(3_500)
    expect([await text(/^✗$/), await text(/^✻$/)]).toEqual([undefined, '✻'])
    await ui.unmount()
  })
}

test('a moment within twelve hours goes by its time alone, since that comes once', () => {
  const label = (hours: number) => timeLabel(NOW + hours * HOUR, NOW, MESSAGES.en)
  // the test may run in any time zone: what counts is whether a day is named
  expect([-13, -11.9, 0, 2.5, 11.9].map(hours => /^\d\d:\d\d$/.test(label(hours)))).toEqual([/^\d\d:\d\d$/.test(label(-13)), true, true, true, true])
  expect(label(24)).toMatch(/^[A-Z][a-z][a-z] \d\d:\d\d$/)
  expect(label(90)).toMatch(/^[A-Z][a-z][a-z] \d\d:\d\d$/)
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
    // before anything names the model
    onModel(on, () => '')
    on('config.list', () => ({ value: CONFIG_ROWS }))
    on('env.get', () => ({ value: undefined }))
    on('session.usage', () => ({
      value: { startedAt: 0, context: { tokens: 1_500_000, window: 2_000_000, percent: 75 }, rateLimits: [{ kind: 'seven_day', percentUsed: 10 }] },
    }))
    on('clock.now', () => ({ value: 1_000 }))
    await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
    await askEffort($, 'medium')

    const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
    const { defaultModel } = MESSAGES[language]
    expect((await ui.find({ type: 'Text', text: new RegExp(`^${defaultModel}`) }))?.text).toBe(defaultModel)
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

test('close to automatic compaction, the count gives way to the room left', () => {
  const t = MESSAGES.en
  const at200 = (tokens: number, more = {}) => contextCount({ tokens, window: 200_000, percent: 0 }, { compactAt: 167_000, ...more }, t)
  expect(at200(124_000)).toEqual({ text: '124.0k/200k', isWarning: false })
  expect(at200(150_000)).toEqual({ text: '↓17k', isWarning: false })
  expect(at200(170_000).text).toBe('↓0')
  expect(contextCount({ tokens: 150_000, window: 200_000, percent: 75, isEstimate: true }, { compactAt: 167_000 }, t).text).toBe('↓~17k')
  expect(contextCount({ tokens: 199_000, window: 200_000, percent: 99 }, { compactAt: null }, t).text).toBe('199.0k/200k')
  // the last turn added 40k, and 27k were left at its end: a warning, which holds while the count climbs
  expect(at200(140_000, { endedAt: 140_000, growth: 40_000 })).toEqual({ text: '⚠ ↓27k', isWarning: true })
  expect(at200(145_000, { endedAt: 140_000, growth: 40_000 })).toEqual({ text: '⚠ ↓22k', isWarning: true })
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
    await clock.advance(8_000)
  }
  await turn(100_000)
  expect(await text(/200k$/)).toBe('100.0k/200k')
  await turn(140_000)
  expect(await text(/↓/)).toBe('⚠ ↓27k')
  await turn(158_000)
  expect(await text(/↓/)).toBe('⚠ ↓9k')
  expect(toasts).toEqual(['Context at 70%', 'Context at 79%'])

  session.context = { tokens: 158_000, window: 200_000, percent: 79, breakdown: limits(200_000) } as never
  await $.config.set({ key: 'autoCompactEnabled', value: false } as never)
  expect(await text(/↓/)).toBe(undefined)
  expect(await text(/200k$/)).toBe('158.0k/200k')
})

// ---------- /cockpit on and off ----------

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
  expect(held.quota).toEqual({ at: NOW, isDated: true, windows: [five(51), week] })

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
  for (const bad of [undefined, null, 'x', {}, { at: 1 }, { at: 1, windows: [null] }, { at: 1, windows: [{ kind: 'five_hour' }] }]) expect(readShared(bad, NOW)).toBe(null)
  expect([0, 30_000, HOUR].map(ahead => readShared({ at: NOW + ahead, windows: [w('five_hour', HOUR)] }, NOW) !== null)).toEqual([true, true, false])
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

test('requests add up by model and ten minutes, and leave after the longest window', () => {
  const usage = { model: 'claude-haiku-5-5', input_tokens: 10, cache_creation_input_tokens: 200, cache_read_input_tokens: 5_000, output_tokens: 90 }
  // the model that answered counts, not the one asked for, and the cache read again does not
  expect(toSpent(usage, 'opus', 25 * MIN)).toEqual(spent('claude-haiku-5-5', 20 * MIN, 300))
  expect(toSpent(null, 'opus', 0)).toBe(null)
  expect(toSpent({ input_tokens: 0, output_tokens: 0 }, 'opus', 0)).toBe(null)

  const held = [spent('a', 0, 1), spent('b', 0, 2)]
  expect(withSpent(held, [spent('a', 0, 4), spent('a', 10 * MIN, 8)], 10 * MIN)).toEqual([spent('a', 0, 5), spent('b', 0, 2), spent('a', 10 * MIN, 8)])
  expect(withSpent(held, [], 8 * 24 * HOUR)).toEqual([])
  // written by a clock that was set back since: it would count in every window until its hour came again
  expect(withSpent(held, [spent('a', 20 * MIN, 8)], 10 * MIN)).toEqual(held)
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

test('the band tells which other sessions wait for the person, and a click shows them', async ($, on) => {
  const held = storing(on, {})
  on('session.id', () => ({ value: 'mine' }))
  on('session.root', () => ({ value: '/home/me/cockpit' }))
  on('session.info', () => ({ value: { transcriptPath: '', state: { status: 'idle' } } }) as never)
  const { text, clock, start } = await working($, on)
  expect(await text(/◆/)).toBe(undefined)
  held['live:a'] = peer('storefront', { status: 'waiting' })
  held['live:b'] = peer('tools')
  await clock.advance(5_100)
  expect(await text(/◆/)).toBe('◆ storefront')
  await start('a1')
  expect(await text(/×/)).toBe('×1')
  expect(await text(/◆/)).toBe('◆ storefront')

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await ui.press({ key: 'work' })
  await clock.advance(1)
  expect((await ui.find({ type: 'Text', text: /^storefront/ }))?.text).toMatch(/^storefront/)
  await ui.unmount()
  held['live:a'] = peer('storefront', { at: NOW + 5_000 })
  await clock.advance(5_100)
  expect(await text(/◆/)).toBe(undefined)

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
  // in fewer words on a narrow band, and never gone
  const narrow = await $.ui.mount(bandAt(60))
  expect((await narrow.find({ type: 'Text', text: /◌/ }))?.text).toBe('◌ ~45%')
  await narrow.unmount()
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

// A script that runs one session after another, each over in a moment.
for (const isTaken of [false, true])
  test(`a session with nobody at the keyboard adds to the entry of the silent ones${isTaken ? ', or to its own when that one is taken' : ', and leaves none behind'}`, async ($, on) => {
    const slot = NOW - (NOW % 600_000)
    const reads: string[] = []
    const others = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`spend:${i}`, [spent('claude-opus-5-5', slot, 5)]]))
    const held = storing(on, new Proxy<Record<string, unknown>>({ ...others, 'spend:past': [spent('claude-opus-5-5', slot, 7)] }, { get: (all, name) => (reads.push(String(name)), Reflect.get(all, name)) }), name => isTaken && name === 'spend:past')
    on('session.id', () => ({ value: 'mine' }))
    on('turn.step', answering(() => 1_000))
    const { step } = await open($, on, { context: ROOM }, false)
    // it goes over none of the others as it starts, and its first request does not wait for them
    expect(reads.filter(name => name.startsWith('spend:'))).toEqual([])
    await step()
    await $.session.end({ reason: 'other', sessionId: 's1' } as never)
    // the first of them says since when they are counted
    expect(held.spendSince).toBe(NOW)
    expect([held['spend:past'], held['spend:mine']]).toEqual(isTaken ? [[spent('claude-opus-5-5', slot, 7)], [spent('claude-opus-5-5', slot, 1_000)]] : [[spent('claude-opus-5-5', slot, 1_007)], undefined])
  })

test('a session starts without waiting for the entries of the others to be put in order', async ($, on) => {
  const slot = NOW - (NOW % 600_000)
  // a store that never answers of one of them
  on('store.get', { key: 'spend:other' }, () => new Promise(() => {}))
  storing(on, { 'spend:other': [spent('claude-opus-5-5', slot - 8 * HOUR, 5)] })
  on('session.id', () => ({ value: 'mine' }))
  const { text } = await open($, on, { context: ROOM })
  expect(await text(/^Ctx$/)).toBe('Ctx')
})

test('what no window reaches any more leaves the entry of the silent sessions as well', async ($, on) => {
  const [old, recent] = [NOW - 9 * 24 * HOUR, NOW - 30 * HOUR].map(at => at - (at % (10 * MIN)))
  const held = storing(on, { 'spend:past': [spent('claude-opus-5-5', old ?? 0, 5), spent('claude-opus-5-5', recent ?? 0, 7)] })
  on('session.id', () => ({ value: 'mine' }))
  await open($, on, { context: ROOM })
  expect(held['spend:past']).toEqual([spent('claude-opus-5-5', recent ?? 0, 7)])
})

test('/cockpit demo plays every scene on the band, and leaves what the session holds as it was', { timeoutMs: SLOW_MS }, async ($, on) => {
  const held = storing(on)
  const { text, clock } = await open($, on, { context: ROOM, rateLimits: [{ kind: 'five_hour', percentUsed: 50 }] })
  const run = async (args: string) => (await $.command.run({ command: 'cockpit', args } as never)).text
  const before = JSON.stringify(held)
  expect(sceneAt(0)).toBe(0)
  expect(sceneAt(demoLength() - 1)).toBe(SCENES.length - 1)

  expect(await run('demo')).toBe(MESSAGES.en.command.demo)
  const shows: Record<SceneName, RegExp[]> = {
    opening: [/^▶ demo 1:\d\d$/, /^~34%$/, /^~45%$/],
    rest: [/^34%$/, /^45%$/],
    response: [/^~\d\d\.\dk\/400k$/],
    rise: [/^48%$/, /^↑14$/],
    pace: [/^62%$/, /^⚠ out/, /^↺ /],
    seventy: [/^72%$/],
    ninety: [/^91%$/],
    spent: [/^100%$/, /^▰{5}$/, /^↺ /],
    fresh: [/^✦$/, /^3%$/],
    unused: [/^◌ ~45% will go unused$/],
    cache: [/^◷ cache 0:0\d · 89k$/],
    cold: [/^❄ cache 89k$/],
    tight: [/^⚠ ↓8k$/, /^83%$/],
    compacting: [new RegExp(`^${MESSAGES.en.compacting}$`)],
    compacted: [/^~56\.0k\/400k$/],
    agents: [/^×3$/, /^ · 12m$/, /^✗1$/],
    waiting: [/^◆ storefront$/],
    rows: [/3 agents · 1 shell/, /^⚠$/, /^▪$/, /^◆$/, /^▸$/, /Review the change/, /Dev server/, /storefront/, /^tools/],
    lens: [/System tools ~14k/, /^┆$/],
    spend: [/Opus 5\.5/, /6\.1M/],
    wake: [/^☾ ~/, /wakes by itself · repeats/],
    model: [/^Sonnet 5\.5$/],
  }
  let at = 0
  const missing: string[] = []
  for (const name of SCENES) {
    await clock.advance(sceneTime(name) - at)
    at = sceneTime(name)
    // the line under the band, with the number of the scene
    expect(await text(/^ {2}\d+\/\d+ · /)).toBe(`  ${SCENES.indexOf(name) + 1}/${SCENES.length} · ${MESSAGES.en.demo[name]}`)
    for (const pattern of shows[name]) if ((await text(pattern)) === undefined) missing.push(`${name} ${pattern}`)
  }
  expect(missing).toEqual([])

  // it ends by itself, and the session is on the band again; nothing of it went to the other sessions
  await clock.advance(demoLength() - at + 500)
  expect(await text(/^▶ demo/)).toBe(undefined)
  expect(await text(/^50%$/)).toBe('50%')
  expect(JSON.stringify(held)).toBe(before)

  // asked for again, a message of the person or a turn ends it at once
  await run('demo')
  expect(await text(/^~34%$/)).toBe('~34%')
  expect(await run('demo')).toBe(MESSAGES.en.command.demoOver)
  expect(await text(/^50%$/)).toBe('50%')
  await run('demo')
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  expect(await text(/^▶ demo/)).toBe(undefined)
  // and it plays over a band that is off
  await run('off')
  await run('demo')
  expect(await text(/^~34%$/)).toBe('~34%')
  await run('demo')
  expect(await text(/^~34%$/)).toBe(undefined)
})

test('a command leaves the demo playing, and a message of the person ends it', async ($, on) => {
  storing(on)
  const { text } = await working($, on, { context: ROOM })
  await $.command.run({ command: 'cockpit', args: 'demo' } as never)
  const say = async (words: string) => {
    await $.prompt.submit({ text: words, wait: false, origin: { kind: 'composer' } } as never)
    return (await text(/^▶/)) !== undefined
  }
  expect([await say('/cost'), await say('hi')]).toEqual([true, false])
})

test('off the terminal the demo leaves out the scenes about the rows, and counts the others', { timeoutMs: SLOW_MS }, async ($, on) => {
  storing(on)
  on('session.surfaces', () => ({ value: ['desktop'] }) as never)
  const { clock } = await open($, on, { context: ROOM, rateLimits: [{ kind: 'five_hour', percentUsed: 50 }] })
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const text = async (pattern: RegExp) => (await ui.find({ type: 'Text', text: pattern }))?.text
  const run = async () => (await $.command.run({ command: 'cockpit', args: 'demo' } as never)).text
  await run()
  const names = playlist(false).map(one => one.name)
  expect(SCENES.filter(name => !names.includes(name))).toEqual(['rows', 'lens', 'spend'])
  let at = 0
  for (const name of names) {
    await clock.advance(sceneTime(name, false) - at)
    at = sceneTime(name, false)
    expect(await text(/^ {2}\d+\/\d+ · /)).toBe(`  ${names.indexOf(name) + 1}/${SCENES.length - 3} · ${MESSAGES.en.demo[name]}`)
    // and none of the others opens any
    expect(await text(/nothing running/)).toBe(undefined)
  }
  // it is over sooner, and asked for again it starts again
  await clock.advance(demoLength(false) - at + 500)
  expect(await text(/^50%$/)).toBe('50%')
  expect(await run()).toBe(MESSAGES.en.command.demo)
  await ui.unmount()
})

test('every scene of the demo has its line in every language, and none is cut on a terminal of 80 columns', () => {
  for (const [locale, t] of Object.entries(MESSAGES)) {
    expect(Object.keys(t.demo).sort()).toEqual([...SCENES].sort())
    expect(t.demoJobs.filter(one => one.length > 0 && cellWidth(one) <= 30).length).toBe(6)
    // Claude Code keeps five columns for itself, and the line starts with the number of the scene
    for (const name of SCENES) expect(`${locale} ${name} ${cellWidth(`  ${SCENES.length}/${SCENES.length} · ${t.demo[name]}`) <= 75}`).toBe(`${locale} ${name} true`)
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
  on('command.run', { command: 'effort' }, () => {
    ran.push('command.run')
    return { text: 'as it was' }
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
  on('classic.SessionStart', () => {
    ran.push('classic.SessionStart')
    return {}
  })
  on('turn.start', (_: unknown, e: { turnId: string }) => {
    ran.push('turn.start')
    return { turnId: e.turnId }
  })
  on('turn.complete', () => {
    ran.push('turn.complete')
    return { text: 'as it was' }
  })
  on('session.measure', (_: unknown, e: { changed?: string[] }) => {
    ran.push('session.measure')
    return { changed: e.changed ?? [] } as never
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
  expect((await askEffort($)).text).toBe('as it was')
  expect(await $.session.compact({ trigger: 'manual', messages: kept } as never)).toEqual({ messages: kept })
  expect((await $.agent.spawn({ description: 'x', prompt: 'x', subagentType: 'Explore' } as never) as { agentId?: string }).agentId).toBe('a1')
  const { result } = (await $.tool.run({ tool: 'Bash', tool_use_id: 'u1', command: 'sleep 1', description: 'x' } as never)) as { result?: { backgroundTaskId?: string } }
  expect(result?.backgroundTaskId).toBe('b1')
  expect(await $.classic.Stop({ background_tasks: [], session_crons: [{ id: 'c1', schedule: '0 9 * * *', recurring: true, prompt: 'x' }] } as never)).toEqual({})
  expect(await $.classic.SessionStart({ source: 'resume', context_tokens: 152_000, prompt_cache_likely_expired: true } as never)).toEqual({})
  expect(await $.turn.start({ turnId: 't0', text: 'hello' } as never)).toEqual({ turnId: 't0' })
  expect(await $.session.measure({ changed: ['rateLimits'], context: { window: 200_000 }, rateLimits: [{ kind: 'five_hour', percentUsed: 92 }] } as never)).toEqual({ changed: ['rateLimits'] })
  expect((await $.turn.complete({ turnId: 't0', reason: 'error', answer: '', durationMs: 1 } as never) as { text?: string }).text).toBe('as it was')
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
  const once = ['prompt.submit', 'config.set', 'command.run', 'session.compact', 'agent.spawn', 'tool.run', 'classic.Stop', 'classic.SessionStart', 'turn.start', 'session.measure', 'turn.complete']
  expect(ran).toEqual([...once, 'turn.step', 'turn.step', 'turn.step', 'turn.step'])
})
