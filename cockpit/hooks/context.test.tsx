import { expect, test } from 'claude-code/testing'

import { MESSAGES } from './i18n'
import { grownLens, lensOf, lensTotal } from './lens'
import { at, BAND, bandAt, breakdown, FULL, HOUR, limits, NOW, open, ROOM, screenOf, SLOW_MS, storing, usageOf } from './testing'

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
      // time for the count to climb, where it does
      if (animations) await clock.advance(6_000)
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
    const { text, toasts, session } = await open($, on, { context: { window: 1_000_000, ...before, breakdown: limits(1_000_000, 967_000) } })
    const step = stepOf($)
    await $.turn.start({ turnId: 't1', text: 'hi' } as never)
    session.context = { ...session.context, breakdown: limits(400_000, 367_000) }
    const seen: (string | undefined)[] = []
    for (let i = 0; i < 4; i++) {
      await step(i)
      seen.push(await text(/%$/))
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
  const { text, clock } = await open($, on, { context: { tokens: 90_000, window: 400_000, percent: 23 }, promptCache: cacheFor(45_000) } as never)
  expect(await text(/◷/)).toBe('◷ cache 0:45 · 90k')
  // the same model by its alias is no change
  await $.config.set({ key: 'model', value: 'opus' } as never)
  expect(await text(/◷/)).toBe('◷ cache 0:45 · 90k')
  await $.config.set({ key: 'model', value: 'claude-sonnet-5-5' } as never)
  expect(await text(/◷/)).toBe(undefined)
  await clock.advance(60_000)
  expect(await text(/◷|❄/)).toBe(undefined)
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

test('a screen reader turned on with the session open stills the band at the next turn, and hears the countdown four times', async ($, on) => {
  let isScreenReader = false
  storing(on)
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
  expect((await seen(/^[·✢✶✻✽]$/, 120, 6)).length > 1).toBe(true)
  await complete('answer')
  isScreenReader = true
  await $.turn.start({ turnId: 't2', text: 'hi' } as never)
  expect(await seen(/^[·✢✶✻✽]$/, 120, 6)).toEqual(['✻'])
  await complete('answer')
  // read again as a response would have it read
  await $.session.measure({ changed: ['promptCache'], context: { tokens: 90_000, window: 400_000, percent: 23 }, rateLimits: [] } as never)
  expect(await seen(/◷/, 1_000, 125)).toEqual([undefined, '◷ cache 1:00 · 90k', '◷ cache 0:45 · 90k', '◷ cache 0:30 · 90k', '◷ cache 0:15 · 90k'])
})

// ---------- the color of the model ----------

test('what moves on the band takes the color of the model, and not always that of Opus', async ($, on) => {
  requests(on, [{ total: 104_000 }])
  const { clock } = await open($, on, { context: { tokens: 100_000, window: 400_000, percent: 25 }, rateLimits: [{ kind: 'five_hour', percentUsed: 10, resetsAt: at(3 * HOUR) }] })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const colors = async () => {
    const all = await ui.findAll({ type: 'Text', text: /^▰+$|^\d+%$|^[·✢✶✻✽]$/ })
    return [...new Set(all.map(one => one.props.color as string))].sort()
  }
  for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-sonnet-5-5', messageCount: 1 } as never)) {
    // just drain the stream
  }
  await clock.advance(3_000)
  await $.turn.start({ turnId: 't2', text: 'hi' } as never)
  // the icon and the blinking cells beside the green of the levels
  expect(await colors()).toEqual(['ide', 'success'])
  await $.session.measure({ changed: ['rateLimits'], context: { tokens: 104_000, window: 400_000, percent: 26 }, rateLimits: [{ kind: 'five_hour', percentUsed: 50, resetsAt: at(3 * HOUR) }] } as never)
  await clock.advance(240)
  // the cells just gained and the figure on its way up
  const gained = (await ui.findAll({ type: 'Text', text: /^\d+%$/ })).map(one => one.props.color)
  expect(gained).toEqual(['ide', 'success'])
  expect(await colors()).toEqual(['ide', 'success'])
  expect(MESSAGES.en.context).toBe('Ctx')
  await ui.unmount()
})
