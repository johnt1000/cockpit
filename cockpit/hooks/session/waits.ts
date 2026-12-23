import type { EngineInterface } from 'claude-code'

import type { Reading, Rhythm, UsageWindow, Wake } from '../../types'
import { CACHE_COUNTDOWN_MS, LARGE_TOKENS, LONG_COUNTDOWN_MS, CELLS, COLD_MIN_TOKENS, coldCache, emptied, isExpired, knownFor, modelName, READING_OLD_MS, RISE_VISIBLE_MS, SPENT_COUNTDOWN_MS, TTL_MS } from '../band'
import type { Messages } from '../i18n'
import { forecast, isSpent, resetTime, staleAt, windowDuration } from '../pace'
import { comingWakes, nextStep } from '../wake'
import { changeModel, playLevels } from './changes'
import { modelNow, refreshContextLimit } from './config'
import { answered, aside, changeTick, chosen, mainTurn, messagesFor, readReading, readRhythm, save, switches } from './state'
import type { Timer } from './state'

// Long waits: a reset, a pace, a cache, a rise, a wake-up. Each one is replaced in one go, with nothing awaited between the cancel and
// the new timer: two calls cannot leave a stray.

const HOUR_MS = 3_600_000
// how often the countdown of the cache is drawn, in its last minute
const COUNT_MS = { moving: 1_000, still: 15_000 }

let expiryTimer: Timer | null = null
let cacheTimer: Timer | null = null
let riseTimer: Timer | null = null
let paceTimer: Timer | null = null
let wakeTimer: Timer | null = null

export function stopWaits(): void {
  for (const one of [expiryTimer, cacheTimer, riseTimer, paceTimer, wakeTimer]) one?.cancel()
  wakeTimer = null
  expiryTimer = null
  cacheTimer = null
  riseTimer = null
  paceTimer = null
}

// What the reset of a window is written as changes each minute in its last hour, and the stroke of the pace moves a cell at a time.
// With the quota used up its bar fills by halves of a cell towards the reset, and the last minutes are counted down.
function nextChange(w: UsageWindow, now: number, rhythm: Rhythm | null): number[] {
  const [reset, duration] = [resetTime(w), windowDuration(w.kind)]
  if (!(reset > now)) return []
  const minutes = reset - now > HOUR_MS ? reset - HOUR_MS : reset - Math.ceil((reset - now) / 60_000 - 1) * 60_000
  if (duration === null) return [minutes]
  const { out } = forecast(w, now, rhythm)
  const outIn = out !== null && out > now && out - now <= HOUR_MS ? [out - Math.ceil((out - now) / 60_000 - 1) * 60_000] : []
  // one second later than each: the timer adds it
  const isLast = isSpent(w) && reset - now <= SPENT_COUNTDOWN_MS
  if (isLast) return [now + (chosen.isAnimated ? 0 : COUNT_MS.still - 1_000)]
  const last = isSpent(w) ? [reset - SPENT_COUNTDOWN_MS] : []
  const cell = duration / (isSpent(w) ? CELLS * 2 : CELLS)
  return [...outIn, ...last, minutes, reset - Math.ceil((reset - now) / cell - 1) * cell].filter(at => at > now && at < reset)
}

// One redraw when something the band says of the quota stops being true by the clock alone: a pace warning, so that an idle band never
// names a moment already past; a reading that has grown old; what another session read, once it is too old to show.
export async function armPace($: EngineInterface): Promise<void> {
  const now = await $.clock.now()
  const data = await readReading($)
  const rhythm = await readRhythm($)
  const known = data?.lastKnown
  const moments = [
    ...(data?.windows ?? []).flatMap(w => [...nextChange(w, now, rhythm), ...[staleAt(w, now, rhythm)].filter(at => at !== null)]),
    ...[data?.readAt === undefined ? 0 : data.readAt + READING_OLD_MS, ...(known?.windows ?? []).flatMap(w => [known ? known.at + knownFor(w.kind) : 0, w.resetsAt ? Date.parse(w.resetsAt) : 0])].filter(at => at > now),
  ]
  paceTimer?.cancel()
  paceTimer = null
  if (moments.length === 0) return
  paceTimer = $.clock.after(Math.max(0, Math.min(...moments) - now) + 1_000, () => {
    aside((async () => {
      await changeTick($, n => (n + 1) % 1_000_000)
      await armPace($)
    })())
  })
}

// A window that resets while the band is idle goes to zero at that moment, without waiting for the next response.
export async function armExpiry($: EngineInterface): Promise<void> {
  const now = await $.clock.now()
  const before = await readReading($)
  if (before?.windows.some(w => isExpired(w, now))) {
    await save($, previous => ({
      ...previous,
      windows: previous.windows.map(w => (isExpired(w, now) ? emptied(w) : w)),
    }))
    const after = await readReading($)
    if (after) await playLevels($, before, after, now)
  }
  await armPace($)
  const resets = ((await readReading($))?.windows ?? []).map(w => (w.resetsAt ? Date.parse(w.resetsAt) : Number.NaN)).filter(at => at > now)
  expiryTimer?.cancel()
  expiryTimer = null
  if (resets.length === 0) return
  expiryTimer = $.clock.after(Math.min(...resets) - now + 1_000, () => {
    aside(armExpiry($))
  })
}

// The wake-ups the session has scheduled for itself, as Claude Code lists them when a turn ends.
export async function noteWakes($: EngineInterface, change: (previous: Wake[]) => Wake[]): Promise<void> {
  const before = (await readReading($))?.wakes ?? []
  const after = change(before)
  if (JSON.stringify(after) !== JSON.stringify(before)) await save($, previous => ({ ...previous, wakes: after }))
  await armWakes($)
}

// One that passes with no turn leaves the band: at rest nothing else draws it again.
export async function armWakes($: EngineInterface): Promise<void> {
  const now = await $.clock.now()
  const left = comingWakes((await readReading($))?.wakes, now).map(one => nextStep(one, now))
  wakeTimer?.cancel()
  wakeTimer = null
  if (left.length === 0) return
  wakeTimer = $.clock.after(Math.max(0, Math.min(...left) - now) + 1_000, () => {
    aside((async () => {
      await changeTick($, n => (n + 1) % 1_000_000)
      await armWakes($)
    })())
  })
}

// Whether `model` is one of those named. A bare family, as `sonnet`, stands for every version of it.
const isAmong = (model: string, names: readonly string[], t: Messages): boolean =>
  names.some(one => modelName(model, t) === modelName(one, t) || modelName(model, t).startsWith(`${modelName(one, t)} `))

// Each model has a cache of its own: with another one chosen since the last request, hurrying would save nothing.
function isOtherModel(past: Reading | null): boolean {
  if (!past?.cachedBy) return false
  const t = messagesFor(past)
  if (past.switchedTo) return !isAmong(past.cachedBy, past.switchedTo, t)
  return Boolean(past.model) && modelName(past.cachedBy, t) !== modelName(past.model, t)
}

// The API looks back some twenty blocks for what it cached, which a few requests add up to.
const NEAR_REQUESTS = 4
// Until when one of the models chosen, which answered in this conversation a moment ago, finds most of it in its own cache; null for none.
function keptUntil(past: Reading, now: number, ttl: number): number | null {
  const ends = [...answered.last].flatMap(([model, one]) => (now - one.at < ttl && answered.requests - one.n <= NEAR_REQUESTS && isAmong(model, past.switchedTo ?? [], messagesFor(past)) ? [one.at + ttl] : []))
  return ends.length ? Math.max(...ends) : null
}

async function noteSwitch($: EngineInterface, switchedTo: string[]): Promise<void> {
  await save($, previous => ({ ...previous, switchedTo }))
}

// Under these settings the session says it is on one model, and in plan mode the requests go to another.
const PLAN_RULES: Record<string, string[]> = { opusplan: ['opus', 'sonnet'], haiku: ['haiku', 'sonnet'] }
// Above this many tokens `opusplan` sends to Sonnet in plan mode too, though Claude Code still names Opus as the model of the next request.
const PLAN_LONG_TOKENS = 200_000
// Whether that is so now: the band names Opus, and the next message goes to Sonnet.
export const isPlanLong = (data: Pick<Reading, 'isPlanOn' | 'context'>): boolean => data.isPlanOn === true && (data.context?.tokens ?? 0) > PLAN_LONG_TOKENS

// The setting the person is on, when it is one of those with a model of its own for plan mode; an empty string for any other.
async function planSetting($: EngineInterface): Promise<string> {
  try {
    const row = (await $.config.list()).find(one => one.key === 'model')
    const name = String(row?.value).replace(/\[.*\]$/, '')
    return name in PLAN_RULES ? name : ''
  } catch {
    return ''
  }
}

// Plan mode going on or off moves the requests to the other model of the setting, with nothing chosen: the one the next request goes to, or
// null for a switch of any other kind.
async function planSwitch($: EngineInterface, past: Reading, from: string, to: string, tokens: number): Promise<string | null> {
  const setting = await planSetting($)
  const [one, other] = PLAN_RULES[setting] ?? []
  if (!one || !other) return null
  const is = (model: string, name: string) => isAmong(model, [name], messagesFor(past))
  if (!(is(from, one) && is(to, other)) && !(is(from, other) && is(to, one))) return null
  return setting === 'opusplan' && is(to, 'opus') && tokens > PLAN_LONG_TOKENS ? from : to
}

// Claude Code names the model the next request goes to, as one is chosen and as a rule changes it by itself: `opusplan` and `haiku` on the way
// in and out of plan mode.
export async function hearSwitch(
  $: EngineInterface,
  e: { source: string; from_model?: string; to_model?: string; requested_model?: string | null; context_tokens?: number },
): Promise<void> {
  if (!e.to_model) return
  switches.isHeard = true
  // of a conversation brought back Claude Code says by itself what it sends again
  if (e.source === 'resume') return
  if (e.source === 'auto') {
    const past = await readReading($)
    const planned = past && e.from_model ? await planSwitch($, past, e.from_model, e.to_model, e.context_tokens ?? 0) : null
    if (planned !== null) {
      const isPlanOn = /opus/i.test(e.to_model) && (await planSetting($)) === 'opusplan'
      await save($, previous => ({ ...previous, isPlanOn }))
      await noteSwitch($, [planned])
      await armCache($)
      return
    }
    // any other switch of its own is nothing the person chose: it only moves what one of theirs left
    if (!past?.switchedTo) return
  }
  if ((await readReading($))?.isPlanOn) await save($, previous => ({ ...previous, isPlanOn: false }))
  // of a long conversation `opusplan` sends to Sonnet in plan mode too, and the event still names Opus
  const isSplit = (e.source === 'auto' || e.requested_model === 'opusplan') && /opus/i.test(e.to_model)
  await noteSwitch($, isSplit ? [e.to_model, 'sonnet'] : [e.to_model])
  await armCache($)
}

// Where the switches are not told, the model the session says it is on stands for them. Under a rule that is either of its two: which one, the
// permission mode decides, and nothing tells it as it changes.
async function guessSwitch($: EngineInterface, model: string): Promise<void> {
  await noteSwitch($, [model, ...(PLAN_RULES[await planSetting($)] ?? [])])
}

// Another model may have been chosen, for good or for this session alone. The countdown of the cache leaves with the one that wrote it, and
// `❄` says what the next message sends again; both are as they were once that one is chosen back with nothing sent.
// `fallback`: the model of the response that is over, for when the session does not say which one it is on.
export async function followModel($: EngineInterface, fallback: string | null = null): Promise<void> {
  const model = (await modelNow($)) ?? fallback
  if (!model || !(await changeModel($, model))) return
  // each has an effort of its own as well, and a window: the next request tells the one, Claude Code the other
  await save($, previous => ({ ...previous, effort: null }))
  if (!switches.isHeard) await guessSwitch($, model)
  await armCache($)
  await refreshContextLimit($)
}

// Follows the prompt cache: asleep until its last minute, then a redraw a second for the countdown, or a few in all with the animations off.
export async function armCache($: EngineInterface): Promise<void> {
  let expiresAt: number | null = null
  let recacheTokens: number | null = null
  let coldTokens: number | null = null
  let kept: number | null = null
  let countMs = CACHE_COUNTDOWN_MS
  try {
    const cache = (await $.session.usage()).promptCache
    const past = await readReading($)
    const isOther = isOtherModel(past)
    // chosen by the person, and not one that only answered: the next message sends all of it to a model that has none of it
    const isSwitched = isOther && Boolean(past?.switchedTo)
    kept = isSwitched && past !== null && cache !== undefined ? keptUntil(past, await $.clock.now(), TTL_MS[cache.ttl]) : null
    expiresAt = cache?.isWarm && !isOther ? (cache.expiresAt ?? null) : null
    recacheTokens = cache?.recacheTokens ?? null
    // a cache that lasts minutes would count down after every response
    if (cache?.ttl === '1h' && (recacheTokens ?? 0) >= LARGE_TOKENS) countMs = LONG_COUNTDOWN_MS
    // after a rewind Claude Code still tells the size of the longer conversation: while the context is an estimate, no more than it holds
    const most = past?.context?.isEstimate ? past.context.tokens : null
    const sized = cache?.recacheTokens !== undefined && most !== null ? { ...cache, recacheTokens: Math.min(cache.recacheTokens, most) } : cache
    coldTokens = mainTurn.isOpen || kept !== null ? null : coldCache(sized, Boolean(past?.cacheExpiresAt || past?.coldTokens), isSwitched)
  } catch {
    expiresAt = null
  }
  const now = await $.clock.now()
  const until = expiresAt !== null && expiresAt > now ? expiresAt : null
  await save($, previous => ({ ...previous, cacheExpiresAt: until, cacheCountMs: countMs, recacheTokens, coldTokens }))
  cacheTimer?.cancel()
  cacheTimer = null
  // held back for a model that answered a moment ago: looked at again once its cache is over too
  if (kept !== null) {
    cacheTimer = $.clock.after(Math.max(0, kept - now) + 1_000, () => {
      aside(armCache($))
    })
    return
  }
  // a small one leaves without a word, and so does one with no size: the conversation was rewritten since the last response, as by a compaction
  if (until === null || (recacheTokens ?? 0) < COLD_MIN_TOKENS) return
  const left = until - now
  if (left > countMs) {
    cacheTimer = $.clock.after(left - countMs, () => {
      aside(armCache($))
    })
    return
  }
  // by the minute until the last one
  if (left > CACHE_COUNTDOWN_MS) {
    cacheTimer = $.clock.after((left - CACHE_COUNTDOWN_MS) % 60_000 || 60_000, () => {
      aside((async () => {
        await changeTick($, n => (n + 1) % 1_000_000)
        await armCache($)
      })())
    })
    return
  }
  if (!chosen.isAnimated) {
    cacheTimer = $.clock.after(left % COUNT_MS.still || COUNT_MS.still, () => {
      aside((async () => {
        await changeTick($, n => (n + 1) % 1_000_000)
        await armCache($)
      })())
    })
    return
  }
  cacheTimer = $.clock.every(COUNT_MS.moving, () => {
    aside((async () => {
      if ((await $.clock.now()) >= until) return armCache($)
      // a turn takes it off the band
      if (!mainTurn.isOpen) await changeTick($, n => (n + 1) % 1_000_000)
    })())
  })
}

// A machine that sleeps stops the timers of some systems (Linux), and not the clock on the wall: what was two hours away comes two hours after
// it wakes. The short timers are the first to see that the time has jumped, and set the long ones again.
const JUMP_MS = 30_000
let lookedAt: number | null = null
export async function catchUp($: EngineInterface): Promise<void> {
  const now = await $.clock.now()
  const hasJumped = lookedAt !== null && now - lookedAt > JUMP_MS
  lookedAt = now
  if (!hasJumped) return
  await armExpiry($)
  await armCache($)
  await armWakes($)
  await changeTick($, n => (n + 1) % 1_000_000)
}

// Nothing else redraws an idle band, so drop the "↑" from the state once its minute is over. Two windows can rise at different moments:
// the timer is for the first one, and what is left after it has the next.
export function armRise($: EngineInterface, after = RISE_VISIBLE_MS): void {
  riseTimer ??= $.clock.after(after, () => {
    riseTimer = null
    aside((async () => {
      const now = await $.clock.now()
      await save($, previous => ({
        ...previous,
        windows: previous.windows.map(w =>
          w.roseAt !== undefined && now - w.roseAt >= RISE_VISIBLE_MS ? { ...w, rise: undefined, roseAt: undefined } : w,
        ),
      }))
      const left = ((await readReading($))?.windows ?? []).flatMap(w => (w.roseAt === undefined ? [] : [w.roseAt + RISE_VISIBLE_MS - now]))
      if (left.length > 0) armRise($, Math.min(...left))
    })())
  })
}
