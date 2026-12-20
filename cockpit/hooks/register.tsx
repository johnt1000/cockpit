import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Activity, ContextUsage, Effect, Reading, SharedQuota, UsageWindow } from '../types'
import {
  CACHE_COUNTDOWN_MS,
  CELLS,
  COLD_MIN_TOKENS,
  RISE_VISIBLE_MS,
  TICK_MS,
  alertLevel,
  bar,
  barParts,
  cellWidth,
  coldCache,
  compactedContext,
  contextCount,
  crewRise,
  effortIcon,
  effortLabel,
  estimateTokens,
  fixedTokens,
  icon,
  isActive,
  isBlinkOn,
  isCut,
  isExpired,
  isPlanRule,
  isRunning,
  isSameAccount,
  isSameModel,
  isSameQuota,
  isSameWindow,
  isTipOn,
  levelAt,
  levels,
  liveContext,
  loadedContext,
  localNumber,
  modelName,
  morphFrame,
  morphStep,
  paceEta,
  paceStaleAt,
  pickDetail,
  readShared,
  runsOutLabel,
  shortTokens,
  shownActivity,
  squeezedBar,
  timeLabel,
  toContextUsage,
  toShared,
  toWindows,
  topLevel,
  windowName,
  withAgent,
  withLimit,
  withoutAgent,
} from './band'
import { MESSAGES, resolveLocale } from './i18n'
import type { Locale, Messages } from './i18n'
import { LENS_MS, lensOf, lensRow } from './lens'

const IDLE: Activity = { phase: 'idle', since: 0 }

const reading = atom({ plugin: 'cockpit', key: 'reading' } as const, null)
const activity = atom({ plugin: 'cockpit', key: 'activity' } as const, IDLE)
const effects = atom({ plugin: 'cockpit', key: 'effects' } as const, [])
const crew = atom({ plugin: 'cockpit', key: 'crew' } as const, null)
const lens = atom({ plugin: 'cockpit', key: 'lens' } as const, null)
const live = atom({ plugin: 'cockpit', key: 'live' } as const, null)
const isOff = atom({ plugin: 'cockpit', key: 'isOff' } as const, false)
const tick = atom({ plugin: 'cockpit', key: 'tick' } as const, 0)

type Timer = { cancel: () => void }

// Under the pointer a Button swaps its colors, which garbles a colored item: it keeps them, and its name is underlined.
const CALM = { inverse: false } as const

const usageColor = (p: number, top = 90) => (p >= top ? 'error' : p >= 70 ? 'warning' : 'success')

function messagesFor(data: Reading): Messages {
  return MESSAGES[(data.locale ?? 'en') as Locale] ?? MESSAGES.en
}

async function save($: EngineInterface, change: (previous: Reading) => Reading): Promise<void> {
  await update($, reading, previous => change(previous ?? { windows: [], model: null, effort: null }))
}

// ---------- reading the session ----------

async function fromConfig($: EngineInterface, keys: string[]): Promise<string | null> {
  try {
    const row = (await $.config.list()).find(r => keys.includes(r.key))
    return typeof row?.value === 'string' && row.value !== '' ? row.value : null
  } catch {
    return null
  }
}

async function detectLocale($: EngineInterface, option: unknown): Promise<Locale> {
  const claudeLanguage = await fromConfig($, ['language'])
  let system: string | undefined
  try {
    system = (await $.env.get('LC_ALL')) || (await $.env.get('LC_MESSAGES')) || (await $.env.get('LANG'))
  } catch {
    system = undefined
  }
  return resolveLocale(option, claudeLanguage, system)
}

// A 'summary' breakdown is estimated locally and sends no request.
async function refreshContextLimit($: EngineInterface): Promise<void> {
  try {
    const { breakdown } = (await $.session.usage({ breakdown: 'summary' })).context
    if (!breakdown) return
    // with this variable set, compaction runs earlier than the figure it reports
    const isOverridden = Boolean(await $.env.get('CLAUDE_AUTOCOMPACT_PCT_OVERRIDE'))
    await save($, previous => ({
      ...previous,
      contextLimit: breakdown.rawMaxTokens ?? previous.contextLimit,
      compactAt: isOverridden ? null : (breakdown.autoCompactThreshold ?? null),
    }))
  } catch {
    // the last limits stand
  }
}

// ---------- one clock for every animation ----------
// It runs only while something moves. Effects carry when they started, and the drawing works out the frame.

let ticker: Timer | null = null
let wakes = 0
let isAdvancing = false

function wake($: EngineInterface): void {
  wakes += 1
  if (ticker !== null) return
  ticker = $.clock.every(TICK_MS, () => {
    void advance($)
  })
}

function sleep(): void {
  ticker?.cancel()
  ticker = null
}

async function advance($: EngineInterface): Promise<void> {
  if (isAdvancing) return
  isAdvancing = true
  try {
    // nothing is drawn: turning the band on starts the clock again
    if (await read($, isOff)) return sleep()
    const seen = wakes
    const now = await $.clock.now()
    const isClimbing = await climb($, now)
    const running = (await read($, effects)).filter(one => isRunning(one, now))
    if (running.length < (await read($, effects)).length) {
      await update($, effects, list => list.filter(one => isRunning(one, now)))
    }
    const state = await read($, activity)
    const isBusy = isActive(state, now)
    if (!isBusy && state.phase !== 'idle') await update($, activity, one => (one.since === state.since ? IDLE : one))
    await update($, tick, n => (n + 1) % 1_000_000)
    // a wake that came meanwhile has something new to play
    const hasAgents = Boolean((await read($, crew))?.running.length)
    if (!isBusy && !hasAgents && !isClimbing && running.length === 0 && seen === wakes) sleep()
  } finally {
    isAdvancing = false
  }
}

async function play($: EngineInterface, effect: Effect): Promise<void> {
  await update($, effects, list => [...list.filter(one => one.kind !== effect.kind || one.id !== effect.id), effect])
  wake($)
}

async function enter($: EngineInterface, phase: Activity['phase']): Promise<void> {
  const since = await $.clock.now()
  await update($, activity, () => ({ phase, since }))
  if (phase !== 'idle') wake($)
}

// ---------- agents ----------

async function agentStarted($: EngineInterface, id: string, flags: { isNew: boolean; isAnimated: boolean }): Promise<void> {
  const now = await $.clock.now()
  const windows = (await read($, reading))?.windows ?? []
  await update($, crew, one => withAgent(one, id, { now, windows, isNew: flags.isNew }))
  if (flags.isAnimated && (await read($, crew))?.running.length) wake($)
}

// The session rests: no agent is left. What the quota went up by stays one more minute, as any rise does.
async function dismissCrew($: EngineInterface): Promise<void> {
  const past = await read($, crew)
  if (!past) return
  const now = await $.clock.now()
  await update($, crew, () => null)
  await save($, previous => ({
    ...previous,
    windows: previous.windows.map(w => {
      const rise = crewRise(past, w)
      return rise > 0 ? { ...w, rise, roseAt: now } : w
    }),
  }))
  armRise($)
}

// After a reload the agents of before may still be at work; in a session at rest there are none.
async function resumeCrew($: EngineInterface, isAnimated: boolean): Promise<void> {
  if (!(await read($, crew))) return
  let isBusy = false
  try {
    isBusy = (await $.session.info()).state?.status !== 'idle'
  } catch {
    isBusy = false
  }
  if (!isBusy) await update($, crew, () => null)
  else if (isAnimated) wake($)
}

// ---------- the context count, live ----------
// The exact figure comes at the end of each model request. Until then the text streaming in is counted roughly.

let compactions = 0
let anchor: number | null = null
let streamed = 0
// whether the anchor was measured during this turn
let isMeasured = false

function liveTarget(): number | null {
  return anchor === null ? null : Math.round(anchor + streamed)
}

function forgetLive(): void {
  anchor = null
  streamed = 0
  isMeasured = false
}

// Moves the count a step closer to its target. It never goes back during a response; the correction waits for the end.
async function climb($: EngineInterface, now: number): Promise<boolean> {
  const target = liveTarget()
  if (target === null) return false
  const data = await read($, reading)
  const shown = await read($, live)
  const from = shown ?? data?.context?.tokens ?? target
  const gap = target - from
  if (gap <= 0) return false
  const next = Math.min(target, from + Math.max(1, Math.ceil(gap * 0.25)))
  await update($, live, () => next)
  if (data) {
    const before = liveContext(data, from)?.percent
    const after = liveContext(data, next)?.percent
    if (before !== undefined && after !== undefined && after > before) {
      const rise: Effect = { kind: 'level', id: 'context', startedAt: now, from: before, to: after }
      await update($, effects, list => [...list.filter(one => one.kind !== 'level' || one.id !== 'context'), rise])
    }
  }
  return next < target
}

// The response is over: what is left to climb still climbs, and an estimate that ran high is corrected.
async function settleLive($: EngineInterface, isAnimated: boolean): Promise<void> {
  const target = liveTarget()
  if (target === null) return
  const shown = await read($, live)
  if (!isAnimated || shown === null || shown > target) await update($, live, () => target)
  else if (shown < target) wake($)
}

// What the turn added: the difference between two exact totals, or nothing.
async function saveGrowth($: EngineInterface): Promise<void> {
  const total = isMeasured && streamed === 0 ? anchor : null
  await save($, previous => ({
    ...previous,
    endedAt: total,
    growth: total !== null && previous.endedAt != null ? Math.max(0, total - previous.endedAt) : null,
  }))
}

// ---------- the lens ----------

let lensTimer: Timer | null = null
// counts openings and closings, so a measurement that comes back late opens nothing
let lensTurn = 0

async function closeLens($: EngineInterface): Promise<void> {
  lensTurn += 1
  lensTimer?.cancel()
  lensTimer = null
  if (await read($, lens)) await update($, lens, () => null)
}

// Turns the band over, or back. With no context to show, or no measurement, it stays as it is.
async function toggleLens($: EngineInterface): Promise<void> {
  if (await read($, lens)) return closeLens($)
  lensTurn += 1
  const turn = lensTurn
  try {
    const { breakdown } = (await $.session.usage({ breakdown: 'summary' })).context
    const open = lensOf(breakdown, await $.clock.now())
    const data = await read($, reading)
    if (!open || !data?.context || compactions > 0 || turn !== lensTurn) return
    await update($, lens, () => ({ ...open, compactAt: data.compactAt ?? null }))
    lensTimer?.cancel()
    lensTimer = $.clock.after(LENS_MS, () => {
      void closeLens($)
    })
  } catch {
    // nothing to show
  }
}

// ---------- changes worth showing ----------

// Records the model and, when it is a different one, plays the change.
async function changeModel($: EngineInterface, model: string | null, isAnimated: boolean): Promise<void> {
  const before = await read($, reading)
  if (isPlanRule(model) && before?.model) return
  if (before?.model !== model) await save($, previous => ({ ...previous, model }))
  if (!isAnimated || !before?.model || isPlanRule(before.model)) return
  const t = messagesFor(before)
  const from = modelName(before.model, t)
  const to = modelName(model, t)
  if (!isSameModel(from, to)) await play($, { kind: 'model', id: 'model', startedAt: await $.clock.now(), from, to })
}

// A percentage that went up counts up with its bar; a window that has reset drains and says so.
async function playLevels($: EngineInterface, before: Reading | null, after: Reading, now: number): Promise<void> {
  const old = levels(before)
  for (const { id, percent, window } of levels(after)) {
    if (!window) continue
    const past = old.find(one => one.id === id)
    if (past?.window && percent < past.percent && !isSameWindow(past.window, window)) {
      await play($, { kind: 'level', id, startedAt: now, from: past.percent, to: percent })
      await play($, { kind: 'fresh', id, startedAt: now })
    } else if (Math.round(percent) > Math.round(past?.percent ?? 0)) {
      await play($, { kind: 'level', id, startedAt: now, from: past?.percent ?? 0, to: percent })
    }
  }
}

// Announces an item crossing 70% or 90%, once per level. One seen for the first time is only recorded.
async function syncAlerts(
  $: EngineInterface,
  before: Reading | null,
  after: Reading,
  now: number,
  flags: { hasAlerts: boolean; isAnimated: boolean },
): Promise<void> {
  const t = messagesFor(after)
  const known = levels(before)
  const alerted: Record<string, number> = {}
  for (const { id, percent, window } of levels(after)) {
    const past = known.find(one => one.id === id)
    const isRenewed = Boolean(past?.window && window && !isSameWindow(past.window, window))
    const announced = isRenewed ? 0 : (after.alerted?.[id] ?? 0)
    const reached = alertLevel(percent, announced, window ? 90 : topLevel(after))
    alerted[id] = reached
    if (!flags.hasAlerts || !past || reached <= announced) continue
    const label = window ? windowName(window.kind, t) : t.contextName
    const reset = window?.resetsAt ? timeLabel(Date.parse(window.resetsAt), now, t) : ''
    const text = (reset ? t.alertReset : t.alert)
      .replace('{label}', label)
      .replace('{percent}', String(Math.round(percent)))
      .replace('{time}', reset)
    $.ui.toast(text, { timeoutMs: 8_000 })
    if (flags.isAnimated) await play($, { kind: 'blink', id, startedAt: now })
  }
  await save($, previous => ({ ...previous, alerted }))
}

// The size of what a compaction leaves alone, estimated locally.
async function measureFixed($: EngineInterface): Promise<number | null> {
  try {
    return fixedTokens((await $.session.usage({ breakdown: 'summary' })).context.breakdown)
  } catch {
    return null
  }
}

// The conversation turned out shorter than the band shows: take the exact figure at once.
async function correctContext($: EngineInterface, tokens: number): Promise<void> {
  await update($, live, () => null)
  await save($, previous => {
    if (!previous.context) return previous
    const { window } = previous.context
    return { ...previous, growth: null, endedAt: null, context: { tokens, window, percent: Math.round((tokens / window) * 100) } }
  })
}

// After a compaction the bar falls to the estimated new level. With no estimate it drains, and the item leaves until the next response.
async function dropContext($: EngineInterface, before: ContextUsage | null, after: ContextUsage | null, isAnimated: boolean): Promise<void> {
  const data = await read($, reading)
  const shown = data ? liveContext({ ...data, context: before }, await read($, live)) : null
  forgetLive()
  anchor = after?.tokens ?? null
  await update($, live, () => null)
  await save($, previous => ({ ...previous, growth: null, endedAt: null, context: after, recacheTokens: null, coldTokens: null }))
  if (!shown || !isAnimated) return
  const to = after ? withLimit(after, data?.contextLimit).percent : 0
  await play($, { kind: 'level', id: 'context', startedAt: await $.clock.now(), from: shown.percent, to })
}

// ---------- what sessions share ----------
// Two values in the mod's own store on this machine: the last quota reading, and whether the band is off.

const SHARE_MS = 30_000
let shareTimer: Timer | null = null

async function storedQuota($: EngineInterface): Promise<SharedQuota | null> {
  return readShared(await $.store.get('quota'))
}

// This session has a fresh reading: leave it for the others.
async function shareQuota($: EngineInterface, now: number): Promise<void> {
  try {
    const mine = toShared((await read($, reading))?.windows ?? [], now)
    if (mine.windows.length > 0 && !isSameQuota(await storedQuota($), mine)) await $.store.set('quota', mine)
  } catch {
    // the others keep what they have
  }
}

// Another session may have read the quota since. The one that read it gave the notice; here it is only recorded.
async function adoptQuota($: EngineInterface, isAnimated: boolean): Promise<void> {
  const shared = await storedQuota($)
  const before = await read($, reading)
  if (!shared || !before || shared.at <= (before.readAt ?? 0) || !isSameAccount(before.windows, shared.windows)) return
  const now = await $.clock.now()
  await save($, previous => ({ ...previous, windows: toWindows(shared.windows, previous.windows, now), readAt: shared.at }))
  const after = await read($, reading)
  if (!after) return
  if (after.windows.some(w => w.roseAt === now)) armRise($)
  if (isAnimated) await playLevels($, before, after, now)
  await syncAlerts($, before, after, now, { hasAlerts: false, isAnimated })
  await armExpiry($, isAnimated)
}

async function applyOff($: EngineInterface, next: boolean): Promise<void> {
  if ((await read($, isOff)) === next) return
  await closeLens($)
  await update($, isOff, () => next)
  if (!next) wake($)
}

async function followOthers($: EngineInterface, isAnimated: boolean): Promise<void> {
  try {
    await applyOff($, (await $.store.get('isOff')) === true)
    await adoptQuota($, isAnimated)
  } catch {
    // no store to read: this session goes by itself
  }
}

// ---------- long waits ----------
// Each one is replaced in one go, with nothing awaited between the cancel and the new timer: two calls cannot leave a stray.

let expiryTimer: Timer | null = null
let cacheTimer: Timer | null = null
// a request of the main conversation is warming the cache up
let isInTurn = false
let riseTimer: Timer | null = null
let paceTimer: Timer | null = null

function stopWaits(): void {
  for (const one of [expiryTimer, cacheTimer, riseTimer, paceTimer]) one?.cancel()
  expiryTimer = null
  cacheTimer = null
  riseTimer = null
  paceTimer = null
}

// One redraw when a pace warning stops being true, so an idle band never names a moment already past.
async function armPace($: EngineInterface): Promise<void> {
  const now = await $.clock.now()
  const moments = ((await read($, reading))?.windows ?? []).map(w => paceStaleAt(w, now)).filter(at => at !== null)
  paceTimer?.cancel()
  paceTimer = null
  if (moments.length === 0) return
  paceTimer = $.clock.after(Math.max(0, Math.min(...moments) - now) + 1_000, () => {
    void (async () => {
      await update($, tick, n => (n + 1) % 1_000_000)
      await armPace($)
    })()
  })
}

// A window that resets while the band is idle goes to zero at that moment, without waiting for the next response.
async function armExpiry($: EngineInterface, isAnimated: boolean): Promise<void> {
  const now = await $.clock.now()
  const before = await read($, reading)
  if (before?.windows.some(w => isExpired(w, now))) {
    await save($, previous => ({
      ...previous,
      windows: previous.windows.map(w => (isExpired(w, now) ? { kind: w.kind, percentUsed: 0 } : w)),
    }))
    const after = await read($, reading)
    if (after && isAnimated) await playLevels($, before, after, now)
  }
  await armPace($)
  const resets = ((await read($, reading))?.windows ?? []).map(w => (w.resetsAt ? Date.parse(w.resetsAt) : Number.NaN)).filter(at => at > now)
  expiryTimer?.cancel()
  expiryTimer = null
  if (resets.length === 0) return
  expiryTimer = $.clock.after(Math.min(...resets) - now + 1_000, () => {
    void armExpiry($, isAnimated)
  })
}

// Follows the prompt cache: asleep until its last minute, then a redraw a second for the countdown.
async function armCache($: EngineInterface): Promise<void> {
  let expiresAt: number | null = null
  let recacheTokens: number | null = null
  let coldTokens: number | null = null
  try {
    const cache = (await $.session.usage()).promptCache
    const past = await read($, reading)
    expiresAt = cache?.isWarm ? (cache.expiresAt ?? null) : null
    recacheTokens = cache?.recacheTokens ?? null
    coldTokens = isInTurn ? null : coldCache(cache, Boolean(past?.cacheExpiresAt || past?.coldTokens))
  } catch {
    expiresAt = null
  }
  const now = await $.clock.now()
  const until = expiresAt !== null && expiresAt > now ? expiresAt : null
  await save($, previous => ({ ...previous, cacheExpiresAt: until, recacheTokens, coldTokens }))
  cacheTimer?.cancel()
  cacheTimer = null
  if (until === null) return
  const left = until - now
  if (left > CACHE_COUNTDOWN_MS) {
    cacheTimer = $.clock.after(left - CACHE_COUNTDOWN_MS, () => {
      void armCache($)
    })
    return
  }
  cacheTimer = $.clock.every(1_000, () => {
    void (async () => {
      if ((await $.clock.now()) >= until) return armCache($)
      await update($, tick, n => (n + 1) % 1_000_000)
    })()
  })
}

// Nothing else redraws an idle band, so drop the "↑" from the state once its minute is over.
function armRise($: EngineInterface): void {
  riseTimer?.cancel()
  riseTimer = $.clock.after(RISE_VISIBLE_MS, () => {
    void (async () => {
      const now = await $.clock.now()
      await save($, previous => ({
        ...previous,
        windows: previous.windows.map(w =>
          w.roseAt !== undefined && now - w.roseAt >= RISE_VISIBLE_MS ? { ...w, rise: undefined, roseAt: undefined } : w,
        ),
      }))
    })()
  })
}

export const register: Register = (on, options) => {
  const isAnimated = options.animations !== false
  const hasAlerts = options.alerts !== false

  on('session.start', async ($, e, next) => {
    const r = await next(e)
    // a reload can cut an animation short
    await update($, effects, () => [])
    await update($, activity, () => IDLE)
    await closeLens($)
    const model = await fromConfig($, ['model'])
    const effort = await fromConfig($, ['effortLevel', 'effort'])
    const locale = await detectLocale($, options.language)
    try {
      await update($, isOff, () => false)
      if ((await $.store.get('isOff')) === true) await update($, isOff, () => true)
    } catch {
      // never turned off
    }
    const now = await $.clock.now()
    let windows: UsageWindow[] = []
    let context: ContextUsage | null = null
    try {
      const u = await $.session.usage()
      windows = toWindows(u.rateLimits, [], now)
      context = toContextUsage(u.context)
    } catch {
      windows = []
    }
    await save($, previous => ({
      windows: windows.length ? windows : previous.windows,
      model: isPlanRule(model) ? (previous.model ?? model) : (model ?? previous.model),
      effort: effort ?? previous.effort ?? null,
      context: context ?? (previous.context?.isEstimate ? previous.context : null),
      contextLimit: previous.contextLimit ?? null,
      hasNoQuota: previous.hasNoQuota,
      locale,
    }))
    if (!context) await update($, live, () => null)
    await refreshContextLimit($)
    const loaded = await read($, reading)
    if (loaded) await syncAlerts($, null, loaded, now, { hasAlerts: false, isAnimated })
    await armExpiry($, false)
    await armCache($)
    await resumeCrew($, isAnimated)
    await followOthers($, isAnimated)
    try {
      if (e.isInteractive) {
        shareTimer?.cancel()
        shareTimer = $.clock.every(SHARE_MS, () => {
          void followOthers($, isAnimated)
        })
      }
      const { description } = MESSAGES[locale].command
      await $.command.register({ name: 'cockpit', description, argumentHint: '[on|off]', immediate: true })
    } catch {
      // the band does without
    }
    return r
  })

  // The choice is kept for the next sessions, and the open ones follow it.
  on('command.run', { command: 'cockpit' }, async ($, e) => {
    const t = MESSAGES[((await read($, reading))?.locale ?? 'en') as Locale] ?? MESSAGES.en
    const word = e.args.trim().toLowerCase()
    if (word !== '' && word !== 'on' && word !== 'off') return { text: t.command.usage, isTextDisplayOnly: true }
    const next = word === '' ? !(await read($, isOff)) : word === 'off'
    await applyOff($, next)
    try {
      await $.store.set('isOff', next)
    } catch {
      // it holds for this session
    }
    return { text: next ? t.command.off : t.command.on, isTextDisplayOnly: true }
  })

  // An agent starts, from the Agent tool or a workflow. Its id comes with the answer.
  on('agent.spawn', async ($, e, next) => {
    const r = await next(e)
    if (r.agentId) await agentStarted($, r.agentId, { isNew: true, isAnimated })
    return r
  })

  // At rest, the session has no turn and no background agent left.
  on('session.state', async ($, e, next) => {
    if (e.status === 'idle') await dismissCrew($)
    return next(e)
  })

  // A turn of the main conversation starts: the icon comes alive, and the count knows where it climbs from.
  on('turn.start', async ($, e, next) => {
    if (!e.agentId) {
      await closeLens($)
      isInTurn = true
      isMeasured = false
      if ((await read($, reading))?.coldTokens) await save($, previous => ({ ...previous, coldTokens: null }))
      if (anchor === null) {
        const tokens = Math.max((await read($, live)) ?? 0, (await read($, reading))?.context?.tokens ?? 0)
        if (tokens > 0) anchor = tokens
      }
      if (isAnimated) await enter($, 'working')
    } else {
      // one that had ended its turn can be sent back to work
      await agentStarted($, e.agentId, { isNew: false, isAnimated })
    }
    return next(e)
  })

  // Each model request carries the model and effort actually sent (after any adjustment).
  // turn.step streams the response: the hook only observes, and passes every chunk on as it came.
  on('turn.step', async function* ($, e, next) {
    if (e.agentId) return yield* next(e)
    const effort = typeof e.effort === 'string' ? e.effort : typeof e.effort === 'number' ? String(e.effort) : null
    if (e.model) await changeModel($, e.model, isAnimated)
    // a model without effort levels sends none
    if ((await read($, reading))?.effort !== effort) await save($, previous => ({ ...previous, effort }))

    const stream = next(e)
    for await (const chunk of stream) {
      if (chunk.kind === 'text' || chunk.kind === 'thinking') streamed += estimateTokens(chunk.text)
      else if (chunk.kind === 'input') streamed += estimateTokens(chunk.json)
      else if (chunk.kind === 'stop' && chunk.usage) {
        const u = chunk.usage
        const before = anchor
        anchor = u.input_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens + u.output_tokens
        streamed = 0
        isMeasured = true
        if (isCut(anchor, before)) await correctContext($, anchor)
      }
      yield chunk
    }
    return await stream.result
  })

  // Quota windows arrive with the API responses and when one of them moves a whole point.
  // Context usage comes in the same event; it is missing right after a compaction, until the next response:
  // the estimate stands in for it meanwhile, and the old figure while the compaction runs.
  on('session.measure', async ($, e, next) => {
    const r = await next(e)
    const now = await $.clock.now()
    const before = await read($, reading)
    const context = toContextUsage(e.context)
    await save($, previous => ({
      ...previous,
      windows: e.rateLimits.length ? toWindows(e.rateLimits, previous.windows, now) : previous.windows,
      readAt: e.rateLimits.length ? now : previous.readAt,
      context: context ?? (compactions > 0 || previous.context?.isEstimate ? previous.context : null),
    }))
    // a figure is back: stop the fall to the estimate
    if (context) await update($, effects, list => list.filter(one => one.kind !== 'level' || one.id !== 'context' || one.to > one.from))
    const after = await read($, reading)
    if (after) {
      if (after.windows.some(w => w.roseAt === now)) armRise($)
      if (isAnimated) await playLevels($, before, after, now)
      await syncAlerts($, before, after, now, { hasAlerts: hasAlerts && !(await read($, isOff)), isAnimated })
      await armExpiry($, isAnimated)
    }
    if (e.changed?.includes('promptCache')) await armCache($)
    if (e.rateLimits.length) await shareQuota($, now)
    return r
  })

  on('session.compact', async ($, e, next) => {
    // a precompute installs nothing, and a subagent's transcript is not on the band
    if (e.agentId || e.trigger === 'precompute') return next(e)
    await closeLens($)
    const resumed = await read($, activity)
    const before = (await read($, reading))?.context ?? null
    const fixed = await measureFixed($)
    compactions += 1
    try {
      if (isAnimated) await enter($, 'compacting')
      const r = await next(e)
      try {
        if (r.skip === undefined) await dropContext($, before, before && compactedContext(before, fixed, r.tokensAfter), isAnimated)
      } catch {
        // the band is not worth failing a compaction for
      }
      return r
    } finally {
      compactions = Math.max(0, compactions - 1)
      // one that ran in the middle of a turn goes back to it
      await update($, activity, one => (one.phase !== 'compacting' ? one : resumed.phase === 'working' ? resumed : IDLE))
    }
  })

  on('turn.complete', async ($, e, next) => {
    const r = await next(e)
    if (e.agentId) {
      const { agentId } = e
      await update($, crew, one => withoutAgent(one, agentId))
    } else {
      isInTurn = false
      await settleLive($, isAnimated)
      await saveGrowth($)
      if (e.reason === 'answer') await save($, previous => ({ ...previous, hasNoQuota: previous.windows.length === 0 }))
      const hasFailed = e.reason === 'error' || e.reason === 'refusal'
      if (hasFailed) await enter($, 'failed')
      else if (isAnimated) await enter($, e.reason === 'aborted' ? 'idle' : 'done')
      const model = e.usage?.model
      if (model) await changeModel($, model, isAnimated)
      await refreshContextLimit($)
    }
    return r
  })

  // A rewind, a resume or a branch swaps the conversation: the count starts again from a local estimate of the new one.
  on('session.load', async ($, e, next) => {
    const r = await next(e)
    if (r.skip !== undefined) return r
    await closeLens($)
    forgetLive()
    let context: ContextUsage | null = null
    try {
      // neither an id nor messages: a new, empty conversation
      if (e.id !== undefined || e.messages) context = loadedContext((await $.session.usage({ breakdown: 'summary' })).context)
    } catch {
      context = null
    }
    await update($, live, () => null)
    await save($, previous => ({ ...previous, growth: null, endedAt: null, context }))
    await armExpiry($, isAnimated)
    await armCache($)
    return r
  })

  // A /clear ends the conversation and no session.start follows it: forget what belonged to it, keep the quota.
  on('session.end', async ($, e, next) => {
    sleep()
    stopWaits()
    await closeLens($)
    forgetLive()
    compactions = 0
    isInTurn = false
    if (e.reason !== 'unload') {
      await update($, effects, () => [])
      await update($, activity, () => IDLE)
      await update($, live, () => null)
      await update($, crew, () => null)
      await save($, previous => ({ ...previous, growth: null, endedAt: null, context: null, cacheExpiresAt: null, recacheTokens: null, coldTokens: null }))
      if (e.reason === 'clear' || e.reason === 'resume') await armExpiry($, isAnimated)
    }
    return next(e)
  })

  // A change through /model, /effort or the settings, before the next response.
  on('config.set', async ($, e, next) => {
    const r = await next(e)
    const value = typeof e.value === 'string' && e.value !== '' ? e.value : null
    if (e.key === 'model') await changeModel($, value, isAnimated)
    if (e.key === 'effortLevel' || e.key === 'effort') await save($, previous => ({ ...previous, effort: value }))
    if (e.key === 'language') {
      const locale = await detectLocale($, options.language)
      await save($, previous => ({ ...previous, locale }))
    }
    // the model and the compaction settings both move the context limit
    await refreshContextLimit($)
    return r
  })

  // Turns the band over, with a draft in the box or not. The key does not wait for the measurement.
  on('ui.key', { component: 'Prompt', key: 'ctrl+x l' }, async ($, e, next) => {
    if (await read($, isOff)) return next(e)
    void toggleLens($)
    return {}
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const data = await read($, reading)
    if (e.props.hasSurvey || data === null || (await read($, isOff))) return next(e)

    const { Box, Button, Text } = $.ui.resolve(e)
    // elsewhere a Button is drawn as a native one
    const isClickable = e.surface === 'terminal'
    await read($, tick)
    const now = await $.clock.now()
    const state = await read($, activity)
    const running = (await read($, effects)).filter(one => isRunning(one, now))
    const t = messagesFor(data)
    const isWorking = state.phase === 'working'
    const isCompacting = state.phase === 'compacting'
    const agents = await read($, crew)
    const shownState = shownActivity(state, agents, now)
    const agentCount = agents?.running.length ? `×${agents.running.length}` : ''
    // agents spend the quota, not this conversation's context
    const hasTip = (id: string) => isTipOn(id === 'context' ? state : shownState, now)
    const hasFailed = state.phase === 'failed' && isActive(state, now)

    const change = running.find(one => one.kind === 'model')
    const nameParts =
      change?.kind === 'model'
        ? morphFrame({ from: change.from, to: change.to, step: morphStep(change, now) })
        : [{ text: modelName(data.model, t), isParticle: false }]
    const effort = effortLabel(data.effort, t)

    const item = (id: string, label: string, percent: number, isLive = false) => {
      const move = running.find(one => one.kind === 'level' && one.id === id)
      const from = move?.kind === 'level' ? move.from : percent
      const isRising = move?.kind === 'level' && move.to > move.from
      // the live count already climbs by itself; only its fall is played
      const shown = move?.kind === 'level' && (!isLive || !isRising) ? levelAt(move, now) : percent
      const blink = running.find(one => one.kind === 'blink' && one.id === id)
      return {
        id,
        label,
        color: usageColor(shown, id === 'context' ? topLevel(data) : 90),
        bar: bar(shown, isRising ? from : shown),
        // as wide as the figure it is going to, so nothing shifts on the way from 9 to 10
        percent: `${String(Math.round(shown)).padStart(String(Math.round(percent)).length, '\u00a0')}%`,
        isRising,
        isBlinking: blink !== undefined && isBlinkOn(blink, now),
        rise: '',
        warning: '',
        warningWord: '',
        reset: '',
        isFresh: running.some(one => one.kind === 'fresh' && one.id === id),
        tokens: '',
        isTight: false,
      }
    }

    const items = levels(data)
      .filter(level => level.window)
      .map(({ id, percent, window: w }) => {
        const base = item(id, windowName(id, t), percent)
        if (!w) return base
        const eta = paceEta(w, now)
        // while agents work, all they added; otherwise the last step, for a minute
        const rise = crewRise(agents, w) || (w.roseAt !== undefined && now - w.roseAt < RISE_VISIBLE_MS ? (w.rise ?? 0) : 0)
        const resetAt = w.resetsAt ? timeLabel(Date.parse(w.resetsAt), now, t) : ''
        return {
          ...base,
          rise: rise > 0 ? `↑${localNumber(rise, t)}` : '',
          // on pace to run out before the reset: say when, in place of the reset
          warning: eta !== null ? runsOutLabel(eta, now, t) : '',
          warningWord: t.runsOut,
          reset: eta === null && resetAt ? `↺ ${resetAt}` : '',
        }
      })
    const context = liveContext(data, await read($, live))
    if (context) {
      const count = contextCount(context, data, t)
      const base = item('context', t.context, context.percent, true)
      items.push(isCompacting ? { ...base, bar: squeezedBar(context.percent, state, now), tokens: t.compacting } : { ...base, tokens: count.text, isTight: count.isWarning })
    } else if (running.some(one => one.kind === 'level' && one.id === 'context')) {
      // draining after a compaction
      items.push(item('context', t.context, 0))
    }

    const open = await read($, lens)
    if (open && isClickable && context && now - open.openedAt < LENS_MS) {
      const color = usageColor(context.percent, topLevel(data))
      const percent = `${Math.round(context.percent)}%`
      const row = lensRow(open, t, (e.props.bodyColumns ?? 120) - cellWidth(`✻ ${t.context} ${percent}`))
      return (
        <Box flexDirection="column" marginTop={1}>
          <Box key="context-hover">
            <Button key="context" plain hover={CALM} onPress={() => toggleLens($)}>
              <Text color="claude" bold>
                {icon(shownState, now)}
              </Text>
              <Text dimColor>{' '}</Text>
              <Text color={color} hover={{ underline: true }}>
                {t.context}
              </Text>
              <Text dimColor>{' '}</Text>
              <Text color={color} bold>
                {percent}
              </Text>
              {row.map((one, i) =>
                one.isDim ? (
                  <Text key={`part-${i}`} dimColor>
                    {one.text}
                  </Text>
                ) : (
                  <Text key={`part-${i}`} color={one.color}>
                    {one.text}
                  </Text>
                ),
              )}
            </Button>
          </Box>
        </Box>
      )
    }

    const isPending = data.windows.length === 0 && !data.hasNoQuota
    const cacheLeft = data.cacheExpiresAt ? data.cacheExpiresAt - now : 0
    const isResting = !isWorking && !isCompacting
    const isCounting = isResting && cacheLeft > 0 && cacheLeft <= CACHE_COUNTDOWN_MS
    const cacheText = (hasTokens: boolean) => {
      if (isCounting) {
        const left = `${Math.floor(cacheLeft / 60_000)}:${String(Math.floor((cacheLeft % 60_000) / 1_000)).padStart(2, '0')}`
        const weight = hasTokens && (data.recacheTokens ?? 0) >= COLD_MIN_TOKENS ? ` · ${shortTokens(data.recacheTokens ?? 0, t)}` : ''
        return `◷ ${t.cache} ${left}${weight}`
      }
      return isResting && hasTokens && cacheLeft <= 0 && data.coldTokens ? `❄ ${shortTokens(data.coldTokens, t)}` : ''
    }

    const warningText = (one: { warning: string; warningWord: string }, hasWord: boolean) =>
      one.warning ? `⚠ ${hasWord ? `${one.warningWord} ` : ''}${one.warning}` : ''

    // 2 cells between groups, 1 inside a group
    const detail = pickDetail(e.props.bodyColumns, d => {
      const head = 2 + cellWidth(nameParts.map(p => p.text).join('')) + (agentCount ? 1 + cellWidth(agentCount) : 0) + (effort ? 4 + cellWidth(effort) : 0)
      const pending = isPending ? 2 + cellWidth(t.quotaPending) : 0
      const cache = cacheText(d.tokens)
      const tail = cache ? 2 + cellWidth(cache) : 0
      return items.reduce((n, one) => {
        const time = one.isFresh ? '✦' : d.resets ? one.reset : ''
        const parts = [one.label, one.percent, one.rise, warningText(one, d.tokens), time, d.tokens || one.isTight ? one.tokens : '']
        return n + 1 + (d.bars ? CELLS + 1 : 0) + parts.reduce((m, part) => m + (part ? cellWidth(part) + 1 : 0), 0)
      }, head + pending + tail)
    })

    const cache = cacheText(detail.tokens)

    // An item as runs of text with a space between them. A Button lays out only text inline, so the bar stays a run of its own.
    const pieces = (one: (typeof items)[number]) =>
      [
        [
          <Text key="label" color={one.color} inverse={one.isBlinking} hover={one.id === 'context' && isClickable ? { underline: true } : undefined}>
            {one.label}
          </Text>,
        ],
        detail.bars
          ? barParts(one.bar, hasTip(one.id)).map(part =>
              part.tone === 'empty' ? (
                <Text key={part.tone} dimColor>
                  {part.text}
                </Text>
              ) : (
                <Text key={part.tone} color={part.tone === 'filled' ? one.color : 'claude'}>
                  {part.text}
                </Text>
              ),
            )
          : [],
        [
          <Text key="percent" color={one.isRising ? 'claude' : one.color} bold>
            {one.percent}
          </Text>,
        ],
        one.rise ? [<Text key="rise" color="warning">{one.rise}</Text>] : [],
        one.warning ? [<Text key="warning" color="warning">{warningText(one, detail.tokens)}</Text>] : [],
        one.isFresh ? [<Text key="fresh" color="success">✦</Text>] : [],
        !one.isFresh && detail.resets && one.reset ? [<Text key="reset" dimColor>{one.reset}</Text>] : [],
        one.isTight
          ? [<Text key="tokens" color="warning">{one.tokens}</Text>]
          : detail.tokens && one.tokens
            ? [<Text key="tokens" dimColor>{one.tokens}</Text>]
            : [],
      ].filter(piece => piece.length > 0)

    return (
      <Box flexDirection="column" marginTop={1}>
        <Box gap="md">
          <Box gap="xs">
            <Text color={hasFailed ? 'error' : 'claude'} bold>
              {icon(shownState, now)}
            </Text>
            <Box>
              {nameParts.map((part, i) => (
                <Text key={`name-${i}`} color={part.isParticle ? 'warning' : 'claude'} bold={!part.isParticle}>
                  {part.text}
                </Text>
              ))}
            </Box>
            {agentCount ? <Text color="claude">{agentCount}</Text> : null}
          </Box>
          {effort ? (
            <Text color="suggestion">
              {effortIcon(data.effort)} {effort}
            </Text>
          ) : null}
          {isPending ? <Text dimColor>{t.quotaPending}</Text> : null}
          {items.map(one =>
            one.id === 'context' && isClickable ? (
              <Box key="context-hover">
                <Button key="context" plain hover={CALM} onPress={() => toggleLens($)}>
                  {pieces(one).flatMap((piece, i) => (i === 0 ? piece : [<Text key={`space-${i}`} dimColor>{' '}</Text>, ...piece]))}
                </Button>
              </Box>
            ) : (
              <Box key={one.id} gap="xs">
                {pieces(one).map((piece, i) => (piece.length === 1 ? piece[0] : <Box key={`piece-${i}`}>{piece}</Box>))}
              </Box>
            ),
          )}
          {cache ? isCounting ? <Text color="warning">{cache}</Text> : <Text dimColor>{cache}</Text> : null}
        </Box>
      </Box>
    )
  })
}
