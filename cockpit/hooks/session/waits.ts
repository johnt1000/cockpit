import type { EngineInterface } from 'claude-code'

import type { Reading, Wake } from '../../types'
import { CACHE_COUNTDOWN_MS, COLD_MIN_TOKENS, coldCache, emptied, isExpired, knownFor, modelName, READING_OLD_MS, RISE_VISIBLE_MS } from '../band'
import { forecast } from '../pace'
import { comingWakes, goneAt } from '../wake'
import { changeModel, playLevels } from './changes'
import { modelNow, refreshContextLimit } from './config'
import { aside, changeTick, chosen, mainTurn, messagesFor, readReading, readRhythm, save } from './state'
import type { Timer } from './state'

// Long waits: a reset, a pace, a cache, a rise, a wake-up. Each one is replaced in one go, with nothing awaited between the cancel and
// the new timer: two calls cannot leave a stray.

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

// One redraw when something the band says of the quota stops being true by the clock alone: a pace warning, so that an idle band never
// names a moment already past; a reading that has grown old; what another session read, once it is too old to show.
export async function armPace($: EngineInterface): Promise<void> {
  const now = await $.clock.now()
  const data = await readReading($)
  const rhythm = await readRhythm($)
  const known = data?.lastKnown
  const moments = [
    ...(data?.windows ?? []).flatMap(w => forecast(w, now, rhythm).staleAt ?? []),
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
  const left = comingWakes((await readReading($))?.wakes, now).map(one => goneAt(one))
  wakeTimer?.cancel()
  wakeTimer = null
  if (left.length === 0) return
  wakeTimer = $.clock.after(Math.min(...left) - now + 1_000, () => {
    aside((async () => {
      await changeTick($, n => (n + 1) % 1_000_000)
      await armWakes($)
    })())
  })
}

// Each model has a cache of its own: with another one chosen since the last request, hurrying would save nothing.
function isOtherModel(past: Reading | null): boolean {
  if (!past?.cachedBy || !past.model) return false
  const t = messagesFor(past)
  return modelName(past.cachedBy, t) !== modelName(past.model, t)
}

// Another model may have been chosen, for good or for this session alone. The countdown of the cache leaves with the one that wrote it, and is
// back with it as long as nothing was sent.
// `answered`: the model of the response that is over, for when the session does not say which one it is on.
export async function followModel($: EngineInterface, answered: string | null = null): Promise<void> {
  if (!(await changeModel($, (await modelNow($)) ?? answered))) return
  // each has an effort of its own as well, and a window: the next request tells the one, Claude Code the other
  await save($, previous => ({ ...previous, effort: null }))
  await armCache($)
  await refreshContextLimit($)
}

// Follows the prompt cache: asleep until its last minute, then a redraw a second for the countdown, or a few in all with the animations off.
export async function armCache($: EngineInterface): Promise<void> {
  let expiresAt: number | null = null
  let recacheTokens: number | null = null
  let coldTokens: number | null = null
  try {
    const cache = (await $.session.usage()).promptCache
    const past = await readReading($)
    expiresAt = cache?.isWarm && !isOtherModel(past) ? (cache.expiresAt ?? null) : null
    recacheTokens = cache?.recacheTokens ?? null
    coldTokens = mainTurn.isOpen ? null : coldCache(cache, Boolean(past?.cacheExpiresAt || past?.coldTokens))
  } catch {
    expiresAt = null
  }
  const now = await $.clock.now()
  const until = expiresAt !== null && expiresAt > now ? expiresAt : null
  await save($, previous => ({ ...previous, cacheExpiresAt: until, recacheTokens, coldTokens }))
  cacheTimer?.cancel()
  cacheTimer = null
  // a small one leaves without a word, and so does one with no size: the conversation was rewritten since the last response, as by a compaction
  if (until === null || (recacheTokens ?? 0) < COLD_MIN_TOKENS) return
  const left = until - now
  if (left > CACHE_COUNTDOWN_MS) {
    cacheTimer = $.clock.after(left - CACHE_COUNTDOWN_MS, () => {
      aside(armCache($))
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
      await changeTick($, n => (n + 1) % 1_000_000)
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
