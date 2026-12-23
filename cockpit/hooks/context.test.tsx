import { expect, test } from 'claude-code/testing'

import { MESSAGES } from './i18n'
import { grownLens, lensOf, lensTotal } from './lens'
import type { Spent } from './spend'
import { at, BAND, bandAt, breakdown, FULL, HOUR, limits, MIN, NOW, open, ROOM, screenOf, SLOW_MS, storing, usageOf, painting } from './testing'

// ---------- past the window Claude Code tells ----------

// as after a change of model, when Claude Code goes by a wider window than the one it tells
test('a conversation far past the window it is said to be compacted at is counted against the window of the model', { options: { animations: false } }, async ($, on) => {
  const context = { tokens: 788_000, window: 1_000_000, percent: 79, breakdown: limits(400_000, 367_000) }
  const { text } = await open($, on, { context } as never)
  expect([await text(/^\d+%$/), await text(/\/1M$/), await text(/↓|⚠/)]).toEqual(['79%', '788.0k/1M', undefined])
})

// ---------- the context, request by request ----------

// Each step of the turn answers with the next of these: the text the model writes, the input of the tools it calls, and the exact total.
type Request = { text?: string; json?: string; total: number; output?: number }
const requests = (on: any, list: Request[]) => {
  const left = [...list]
  on('turn.step', async function* (_: unknown, e: { turnId: string; index: number }) {
    const one = left.shift()
    if (one?.text) yield { kind: 'text', index: 0, text: one.text } as never
    if (one?.json) yield { kind: 'input', index: 1, json: one.json } as never
    const output = one?.output ?? 0
    yield { kind: 'stop', stopReason: 'end_turn', usage: usageOf((one?.total ?? 0) - output, output) } as never
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as never
  })
}
const stepOf = ($: any) => async (index: number) => {
  for await (const _ of $.turn.step({ turnId: 't1', index, model: 'claude-opus-5-5', messageCount: 1 })) {
    // just drain the stream
  }
}

for (const animations of [false, true]) {
  test(`a long turn is told as it fills the context, with the animations ${animations ? 'on' : 'off'}`, { options: { animations }, timeoutMs: SLOW_MS }, async ($, on) => {
    requests(on, [200_000, 290_000, 320_000, 372_000].map(total => ({ total })))
    const { text, toasts, clock, complete } = await open($, on, { context: { tokens: 160_000, window: 400_000, percent: 40, breakdown: limits(400_000, 380_000) } } as never)
    const step = stepOf($)
    await $.turn.start({ turnId: 't1', text: 'hi' } as never)
    const seen: (string | undefined)[] = []
    for (let i = 0; i < 4; i++) {
      await step(i)
      // time for the count to climb, where it does, and for a notice to have been read
      await clock.advance(8_000)
      seen.push(await text(/400k$|↓/))
    }
    expect(seen).toEqual(['200.0k/400k', '290.0k/400k', '320.0k/400k', '↓8k'])
    // the second level stands ahead of the compaction; each one is told once, and nothing waits for the end of the turn
    expect(toasts).toEqual(['Context at 73%', 'Context at 93%'])
    await $.session.measure({ changed: ['context'], context: { tokens: 372_000, window: 400_000, percent: 93 }, rateLimits: [] } as never)
    await complete('answer')
    expect(toasts.length).toBe(2)
  })
}

test('with the animations off a window that has just reset says so for a few seconds', { options: { animations: false } }, async ($, on) => {
  const { text, clock } = await open($, on, { rateLimits: [{ kind: 'five_hour', percentUsed: 80, resetsAt: at(60_000) }] })
  expect(await text(/^✦$/)).toBe(undefined)
  await clock.advance(61_500)
  expect(await text(/^✦$/)).toBe('✦')
  // the figure is there at once: nothing counts down to it
  expect(await text(/%$/)).toBe('~0%')
  await clock.advance(4_000)
  expect(await text(/^✦$/)).toBe(undefined)
})

// ---------- what fills the context, between two measurements ----------

test('what comes in between two measurements goes to the tools, but for the words of the conversation', () => {
  const lens = lensOf(FULL)
  if (!lens) throw new Error('no lens')
  expect(lensTotal(lens)).toBe(248_000)
  const measured = { ...lens, said: 1_000 }
  // 61k more, 1k of them written by the model
  expect(grownLens(measured, 309_000, 2_000).parts).toEqual({ ...lens.parts, messages: 47_000, tools: 210_000 })
  expect(grownLens(measured, 249_000, 9_000).parts).toEqual({ ...lens.parts, messages: 47_000 })
  // nothing new, or a shorter conversation: as measured
  expect(grownLens(measured, 248_000, 5_000)).toBe(measured)
  expect(grownLens(measured, 90_000, 5_000)).toBe(measured)
})

const FULL_CONTEXT = { tokens: 248_000, window: 400_000, percent: 62, breakdown: FULL }

test('Claude Code 2.1.333 gives the parts of the context with no id, and the conversation goes by its name', () => {
  const full = FULL as { categories: { id: string }[] }
  const asThen = { ...full, categories: full.categories.map(one => ({ ...one, id: undefined })) } as never
  expect(lensOf(asThen)).toEqual(lensOf(FULL))
  expect(lensOf(FULL)?.tops.fixed.map(one => one.name)).toEqual(['System tools', 'Memory files'])
})

test('the open rows tell what the tools bring in the middle of a turn, and what was said', { options: { animations: false } }, async ($, on) => {
  requests(on, [
    // a long message of the person opens the turn, and the model writes 2k
    { total: 260_000, output: 2_000, text: 'x'.repeat(8_000) },
    // the files it read took 50k; it writes 1k of text and a file of 3k
    { total: 314_000, output: 4_000, text: 'x'.repeat(4_000), json: 'x'.repeat(12_000) },
  ])
  const { text, clock } = await open($, on, { context: FULL_CONTEXT } as never)
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await ui.press({ key: 'context' })
  await clock.advance(1)
  const parts = async () => [await text(/tools/), await text(/messages/), await text(/k\/400k$/)]
  expect(await parts()).toEqual([' tools        ~150k', ' messages      ~46k', '248.0k/400k'])
  const step = stepOf($)
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await step(0)
  expect(await parts()).toEqual([' tools        ~150k', ' messages      ~58k', '260.0k/400k'])
  await step(1)
  expect(await parts()).toEqual([' tools        ~203k', ' messages      ~59k', '314.0k/400k'])

  // opened in the middle of the turn, they start from what is there and never count it twice
  await ui.press({ key: 'context' })
  await clock.advance(1)
  await ui.press({ key: 'context' })
  await clock.advance(1)
  expect((await parts())[2]).toBe('314.0k/400k')
  await ui.unmount()
})

test('rows opened in the middle of a turn add up to the band, whatever the last reading was', { options: { animations: false } }, async ($, on) => {
  requests(on, [{ total: 300_000, output: 500 }, { total: 320_000, output: 500 }])
  const { text, clock, session } = await open($, on, { context: { tokens: 100_000, window: 400_000, percent: 25, breakdown: breakdown() } } as never)
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const step = stepOf($)
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await step(0)
  // Claude Code already counts the first request; the reading on the band is still the one before the turn
  session.context = { tokens: 100_000, window: 400_000, percent: 25, breakdown: { ...(FULL as object), totalTokens: 299_500 } } as never
  await ui.press({ key: 'context' })
  await clock.advance(1)
  // each part is written to the nearest thousand
  const isSum = async (thousands: number) => {
    const figures = await Promise.all([/tools/, /messages/, /attachments/, /fixed/].map(text))
    return Math.abs(figures.reduce((n, one) => n + Number(/~(\d+)k/.exec(one ?? '')?.[1] ?? 0), 0) - thousands) <= 2
  }
  expect(await isSum(300)).toBe(true)
  await step(1)
  expect(await text(/k\/400k$/)).toBe('320.0k/400k')
  expect(await isSum(320)).toBe(true)
  await ui.unmount()
})

// ---------- the rows, through a compaction ----------

// 32k that no compaction shrinks, and a conversation of 20k
const SHORT = {
  ...(breakdown({ tools: 6_000, messages: 12_000, attachments: 2_000 }) as unknown as object),
  totalTokens: 52_000,
  categories: [{ id: 'system_tools', name: 'System tools', kind: 'used', tokens: 32_000 }, { id: 'messages', name: 'Messages', kind: 'used', tokens: 20_000 }],
}
const kept = [{ role: 'user', text: 'summary', toolUses: [], toolResults: [] }]

for (const outcome of ['compacted', 'closed meanwhile', 'skipped'] as const) {
  test(`the context rows after a compaction: ${outcome}`, async ($, on) => {
    let finish: () => void = () => {}
    const gate = new Promise<void>(resolve => {
      finish = resolve
    })
    on('session.compact', async () => {
      await gate
      return (outcome === 'skipped' ? { skip: 'blocked' } : { messages: kept, tokensAfter: 20_000 }) as never
    })
    const { text, clock, session } = await open($, on, { context: FULL_CONTEXT } as never)
    const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
    await ui.press({ key: 'context' })
    await clock.advance(1)
    const compaction = $.session.compact({ trigger: 'manual', messages: kept } as never)
    await clock.advance(1_000)
    // what is being compacted stays in sight
    expect(await text(/^compacting$/)).toBe('compacting')
    expect(await text(/tools/)).toBe(' tools        ~150k')
    if (outcome === 'closed meanwhile') await ui.press({ key: 'context' })
    finish()
    await compaction
    // Claude Code takes a moment to put the shorter conversation in place
    await clock.advance(1_200)
    if (outcome === 'compacted') expect(await text(/tools/)).toBe(' tools        ~150k')
    if (outcome !== 'skipped') session.context = { tokens: 52_000, window: 400_000, percent: 13, breakdown: SHORT } as never
    await clock.advance(1_200)
    expect(await text(/tools/)).toBe({ compacted: ' tools         ~6k', 'closed meanwhile': undefined, skipped: ' tools        ~150k' }[outcome])
    await ui.unmount()
  })
}

test('the first turn of a session tells the context as it goes, however long it is', { options: { animations: false } }, async ($, on) => {
  requests(on, [100_000, 200_000, 300_000, 330_000].map(total => ({ total })))
  // the window is known from the start, and what fills it from the first response on
  const { text, toasts, complete } = await open($, on, { context: { window: 400_000, breakdown: limits(400_000) } })
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  const seen: (string | undefined)[] = [await text(/%$/)]
  for (const index of [0, 1, 2, 3]) {
    await stepOf($)(index)
    seen.push(await text(/%$/))
  }
  expect(seen).toEqual([undefined, '25%', '50%', '75%', '83%'])
  await $.session.measure({ changed: ['context'], context: { tokens: 330_000, window: 400_000, percent: 83 }, rateLimits: [] } as never)
  await complete('answer')
  expect(toasts).toEqual(['Context at 75%'])
})

// until that turn, the whole window of the model: with nothing in it, or with a conversation just brought back
for (const [what, before] of [['a new conversation', {}], ['one brought back', { tokens: 90_000, percent: 9 }]] as const)
  test(`the first turn goes by the window Claude Code compacts at, settled as it starts: ${what}`, { options: { animations: false } }, async ($, on) => {
    requests(on, [100_000, 200_000, 300_000, 360_000].map(total => ({ total })))
    const { text, toasts, session, clock } = await open($, on, { context: { window: 1_000_000, ...before, breakdown: limits(1_000_000, 967_000) } })
    const step = stepOf($)
    await $.turn.start({ turnId: 't1', text: 'hi' } as never)
    session.context = { ...session.context, breakdown: limits(400_000, 367_000) }
    const seen: (string | undefined)[] = []
    for (let i = 0; i < 4; i++) {
      await step(i)
      seen.push(await text(/%$/))
      await clock.advance(8_000)
    }
    expect(seen).toEqual(['25%', '50%', '75%', '90%'])
    expect(toasts).toEqual(['Context at 75%', 'Context at 90%'])
  })

test('a compaction shows with the animations off, and nothing that belongs to a session at rest', { options: { animations: false } }, async ($, on) => {
  let finish: () => void = () => {}
  const gate = new Promise<void>(resolve => {
    finish = resolve
  })
  on('session.compact', async () => {
    await gate
    return { messages: kept, tokensAfter: 20_000 } as never
  })
  const { text, clock } = await open($, on, { context: FULL_CONTEXT, promptCache: cacheFor(50_000) } as never)
  expect(await text(/◷/)).toBe('◷ cache 0:50 · 90k')
  const compaction = $.session.compact({ trigger: 'manual', messages: kept } as never)
  await clock.advance(1_000)
  expect([await text(/^compacting$/), await text(/◷/), await text(/^[·✢✶✻✽]$/)]).toEqual(['compacting', undefined, '✻'])
  // on a narrow band too, where nothing else would say so
  const narrow = await $.ui.mount(bandAt(75))
  expect((await screenOf(narrow)).at(-1)).toMatch(/ compacting$/)
  await narrow.unmount()
  finish()
  await compaction
  expect(await text(/^compacting$/)).toBe(undefined)
})

test('what a compaction uses counts for the model of its conversation, and one made ahead counts once', { options: { animations: false } }, async ($, on) => {
  const held = storing(on) as Record<string, Spent[] | undefined>
  on('session.id', () => ({ value: 'mine' }))
  on('agent.spawn', () => ({ model: 'claude-haiku-5-5', agentId: 'a1' }) as never)
  // as the types have it, one that puts in place a summary made ahead has no figures of its own, and one refused did nothing
  let answer: object = {}
  on('session.compact', () => answer as never)
  const { clock } = await open($, on, { context: FULL_CONTEXT } as never)
  await $.agent.spawn({ prompt: 'a1', description: 'look', subagentType: 'x' } as never)
  const written = async (call: object, result: object) => {
    answer = result
    await $.session.compact({ messages: kept, ...call } as never)
    await clock.advance(11_000)
    return (held['spend:mine'] ?? []).map(one => `${one.model} ${one.fresh}`)
  }
  const done = { messages: kept, tokensAfter: 20_000 }
  expect(await written({ trigger: 'manual' }, { ...done, usage: usageOf(300_000, 6_000) })).toEqual(['claude-opus-5-5 306000'])
  expect(await written({ trigger: 'precompute' }, { ...done, usage: usageOf(10_000, 5_000) })).toEqual(['claude-opus-5-5 321000'])
  expect(await written({ trigger: 'auto' }, done)).toEqual(['claude-opus-5-5 321000'])
  expect(await written({ trigger: 'manual' }, { skip: 'blocked' })).toEqual(['claude-opus-5-5 321000'])
  expect(await written({ trigger: 'auto', agentId: 'a1' }, { ...done, usage: usageOf(40_000, 2_000) })).toEqual(['claude-opus-5-5 321000', 'claude-haiku-5-5 42000'])
})

test('rows closed while they are measured after a compaction stay closed', async ($, on) => {
  on('session.compact', () => ({ messages: kept, tokensAfter: 20_000 }) as never)
  const { text, clock, session } = await open($, on, { context: FULL_CONTEXT } as never)
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await ui.press({ key: 'context' })
  await clock.advance(1)
  await $.session.compact({ trigger: 'manual', messages: kept } as never)
  let arrive: () => void = () => {}
  const gate = new Promise<void>(resolve => {
    arrive = resolve
  })
  let isMeasuring = false
  Object.defineProperty(session, 'hold', {
    get: () => {
      isMeasuring = true
      return gate
    },
  })
  session.context = { tokens: 52_000, window: 400_000, percent: 13, breakdown: SHORT }
  const passing = clock.advance(600)
  // each look at the band leaves the measurement time to begin
  for (let i = 0; i < 100 && !isMeasuring; i++) await text(/tools/)
  expect(isMeasuring).toBe(true)
  await ui.press({ key: 'context' })
  arrive()
  await passing
  await clock.advance(1_000)
  expect(await text(/tools/)).toBe(undefined)
  await ui.unmount()
})

test('rows that cannot be measured after a compaction close instead of telling the old figures', async ($, on) => {
  let forget: () => void = () => {}
  on('session.compact', () => {
    forget()
    return { messages: kept, tokensAfter: 20_000 } as never
  })
  const { text, clock, session } = await open($, on, { context: FULL_CONTEXT } as never)
  forget = () => {
    session.context = { window: 400_000 } as never
  }
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await ui.press({ key: 'context' })
  await clock.advance(1)
  await $.session.compact({ trigger: 'manual', messages: kept } as never)
  await clock.advance(8_000)
  expect(await text(/tools/)).toBe(undefined)
  expect(await text(/^Ctx$/)).toBe('Ctx')
  await ui.unmount()
})

// ---------- the prompt cache ----------

const cacheFor = (ms: number) => ({ isWarm: true, expiresAt: NOW + ms, ttl: '5m', recacheTokens: 90_000 })

test('the countdown of the cache leaves with the model that wrote it', async ($, on) => {
  on('config.set', (_, e) => ({ value: e.value }) as never)
  const { text, clock, session } = await open($, on, { context: { tokens: 90_000, window: 400_000, percent: 23 }, promptCache: cacheFor(45_000) } as never)
  expect(await text(/◷/)).toBe('◷ cache 0:45 · 90k')
  // the same model by its alias is no change
  await $.config.set({ key: 'model', value: 'opus' } as never)
  expect(await text(/◷/)).toBe('◷ cache 0:45 · 90k')
  session.model = 'claude-sonnet-5-5'
  await $.config.set({ key: 'model', value: 'sonnet' } as never)
  // in its place, what the next message sends again to the model chosen
  expect([await text(/◷/), await text(/❄/)]).toEqual([undefined, '❄ cache 90k'])
  await clock.advance(60_000)
  expect([await text(/◷/), await text(/❄/)]).toEqual([undefined, '❄ cache 90k'])
})

test('the countdown is back with the model that wrote the cache, as long as nothing was sent with another one', { options: { animations: false } }, async ($, on) => {
  on('config.set', (_, e) => ({ value: e.value }) as never)
  requests(on, [{ total: 90_000 }])
  const { text, clock, session, complete } = await open($, on, { context: { tokens: 90_000, window: 400_000, percent: 23 }, promptCache: cacheFor(5 * MIN) } as never)
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await stepOf($)(0)
  await complete('answer')
  const choose = async (model: string) => {
    session.model = model
    await $.config.set({ key: 'model', value: model } as never)
  }
  await choose('claude-sonnet-5-5')
  await clock.advance(4.25 * MIN)
  expect(await text(/◷/)).toBe(undefined)
  await choose('claude-opus-5-5')
  expect(await text(/◷/)).toBe('◷ cache 0:45 · 90k')
  // and once it is over the next message sends all of it again, which was not told either
  session.promptCache = { ...cacheFor(5 * MIN), isWarm: false }
  await clock.advance(MIN)
  expect(await text(/◷|❄/)).toBe('❄ cache 90k')
})

for (const left of [5, 0.75])
  test(`the countdown is not of the cache a compaction left behind, ${left === 5 ? 'before' : 'in'} its last minute`, { options: { animations: false } }, async ($, on) => {
    on('session.compact', () => ({ messages: kept, tokensAfter: 20_000 }) as never)
    const { text, clock, session } = await open($, on, { context: FULL_CONTEXT, promptCache: cacheFor(left * MIN) } as never)
    expect(await text(/◷/)).toBe(left === 5 ? undefined : '◷ cache 0:45 · 90k')
    await $.session.compact({ trigger: 'manual', messages: kept } as never)
    // Claude Code keeps the hour of the old one, and does not know the size of the new one until a response
    session.promptCache = { isWarm: true, expiresAt: NOW + left * MIN, ttl: '5m' }
    for (let seconds = 0; seconds < left * 60; seconds += 15) {
      expect(await text(/◷|❄/)).toBe(undefined)
      await clock.advance(15_000)
    }
    session.promptCache = { ...cacheFor((left + 0.75) * MIN), recacheTokens: 52_000 }
    await $.session.measure({ changed: ['promptCache'], context: ROOM, rateLimits: [] } as never)
    expect(await text(/◷/)).toBe('◷ cache 0:45 · 52k')
  })

test('with the animations off the countdown ends as the cache does, wherever in its last minute it began', { options: { animations: false } }, async ($, on) => {
  const { text, clock } = await open($, on, { context: ROOM, promptCache: cacheFor(46_000) } as never)
  const seen: (string | undefined)[] = [await text(/◷/)]
  for (const ms of [1_100, 15_000, 15_000]) {
    await clock.advance(ms)
    seen.push(await text(/◷/))
  }
  expect(seen).toEqual(['◷ cache 0:46 · 90k', '◷ cache 0:45 · 90k', '◷ cache 0:30 · 90k', '◷ cache 0:15 · 90k'])
  await clock.advance(15_000)
  expect(await text(/◷/)).toBe(undefined)
})

test('a reload of the mod keeps the warning of a context with little room', { options: { animations: false } }, async ($, on) => {
  requests(on, [{ total: 280_000 }, { total: 330_000 }])
  const { text, complete, session } = await open($, on, { context: { tokens: 250_000, window: 400_000, percent: 63, breakdown: limits(400_000, 340_000) } })
  for (const index of [0, 1]) {
    await $.turn.start({ turnId: 't1', text: 'hi' } as never)
    await stepOf($)(index)
    await complete('answer')
  }
  expect(await text(/↓/)).toBe('⚠ ↓10k')
  session.context = { tokens: 330_000, window: 400_000, percent: 83, breakdown: limits(400_000, 340_000) }
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(await text(/↓/)).toBe('⚠ ↓10k')
})

for (const [endedAt, what] of [[101_000, 'as measured'], [null, 'as the estimate it was, of a turn that was stopped']] as const)
  test(`the count of the context stands ${what} when the mod is loaded again`, { options: { animations: false } }, async ($, on) => {
    // what the copy before this one left: the last request, with the reply in it, and what the turn ended at
    const left: Record<string, unknown> = { live: 101_000, reading: { windows: [], model: 'claude-opus-5-5', effort: 'high', endedAt } }
    on('state.get', (_: unknown, e: { plugin: string; key: string }, next: any) => (e.plugin === 'cockpit' && left[e.key] !== undefined ? { value: { value: left[e.key], version: 0 } } : next(e)))
    on('state.set', (_: unknown, e: { plugin: string; key: string }, next: any) => {
      if (e.plugin === 'cockpit') delete left[e.key]
      return next(e)
    })
    const { text } = await open($, on, { context: { tokens: 100_500, window: 400_000, percent: 25 } })
    expect(await text(/400k$/)).toBe(`${endedAt === null ? '~' : ''}101.0k/400k`)
    delete left.live
  })

test('a screen reader turned on with the session open stills the band at the next turn, and hears the countdown four times', async ($, on) => {
  let isScreenReader = false
  storing(on)
  const painted = painting(on)
  on('session.info', () => ({ value: { transcriptPath: '', isScreenReader } }) as never)
  const { text, clock, complete } = await open($, on, { context: { tokens: 90_000, window: 400_000, percent: 23 }, promptCache: cacheFor(120_000) } as never)
  const seen = async (pattern: RegExp, ms: number, times: number) => {
    const all = new Set<string | undefined>()
    for (let i = 0; i < times; i++) {
      all.add(await text(pattern))
      await clock.advance(ms)
    }
    return [...all]
  }
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await clock.advance(720)
  expect(new Set(painted()).size > 1).toBe(true)
  await complete('answer')
  isScreenReader = true
  await $.turn.start({ turnId: 't2', text: 'hi' } as never)
  painted()
  expect(await seen(/^[·✢✶✻✽]$/, 120, 6)).toEqual([undefined])
  expect(await text(/^Opus/)).toBe('Opus 5.5, effort high.')
  expect(painted()).toEqual([])
  await complete('answer')
  // read again as a response would have it read
  await $.session.measure({ changed: ['promptCache'], context: { tokens: 90_000, window: 400_000, percent: 23 }, rateLimits: [] } as never)
  expect(await seen(/^cache/, 1_000, 125)).toEqual([undefined, 'cache 1:00 · 90k.', 'cache 0:45 · 90k.', 'cache 0:30 · 90k.', 'cache 0:15 · 90k.'])
})

// ---------- the color of the model ----------

test('what a bar has just gained is lit, and at rest it is as quiet as the rest', async ($, on) => {
  requests(on, [{ total: 104_000 }])
  const { clock } = await open($, on, { context: { tokens: 100_000, window: 400_000, percent: 25 }, rateLimits: [{ kind: 'five_hour', percentUsed: 10, resetsAt: at(3 * HOUR) }] })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const colors = async () => {
    const all = await ui.findAll({ type: 'Text', text: /^[━╾┿┽]+$/ })
    return all.map(one => [one.text, one.props.color, one.props.dimColor === true])
  }
  for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-sonnet-5-5', messageCount: 1 } as never)) {
    // just drain the stream
  }
  await clock.advance(3_000)
  await $.turn.start({ turnId: 't2', text: 'hi' } as never)
  expect(await colors()).toEqual([['╾', undefined, true], ['━╾', undefined, true]])
  await $.session.measure({ changed: ['rateLimits'], context: { tokens: 104_000, window: 400_000, percent: 26 }, rateLimits: [{ kind: 'five_hour', percentUsed: 50, resetsAt: at(3 * HOUR) }] } as never)
  await clock.advance(240)
  // the cells just gained and the figure on its way up
  expect((await colors()).some(([, color]) => color === 'text')).toBe(true)
  expect((await ui.findAll({ type: 'Text', text: /^\d+%$/ })).map(one => one.props.bold)).toEqual([true, false])
  expect(MESSAGES.en.context).toBe('Ctx')
  await ui.unmount()
})
