import type { EngineInterface } from 'claude-code'

import type { Activity, Effect } from '../../types'
import { cellOf, EFFECT_MS, GLINT_MS, icon, isActive, isBreathing, isRunning, TICK_MS } from '../band'
import { agentsOf, shownActivity } from '../work'
import {
  aside,
  changeActivity,
  changeEffects,
  changeLive,
  changeTick,
  chosen,
  IDLE,
  gauge,
  liveTarget,
  mainTurn,
  readActivity,
  readDetail,
  readEffects,
  readIsOff,
  readLive,
  readReading,
  readWork,
  sight,
  signed,
} from './state'
import type { Timer } from './state'

// One clock for every animation. It runs only while something moves. Effects carry when they started, and the drawing works out the frame.

let ticker: Timer | null = null
// with the animations off, the band is drawn once a minute while agents work or a turn is open
let slowTicker: Timer | null = null
const SLOW_MS = 60_000
let wakes = 0
let isAdvancing = false

// The band is drawn again for what has changed on it, and not at every step of the clock: while something plays, once a second with rows open,
// and otherwise every few seconds, which is when the live count, the ages and what expires catch up.
const BEAT_TICKS = Math.round(6_000 / TICK_MS)
const ROWS_TICKS = Math.round(1_000 / TICK_MS)
let steps = 0
let heardCount = 0

export function wake($: EngineInterface): void {
  wakes += 1
  if (ticker !== null) return
  ticker = $.clock.every(TICK_MS, () => {
    aside(advance($))
  })
}

export function sleep(): void {
  for (const one of [ticker, slowTicker]) one?.cancel()
  ticker = null
  slowTicker = null
}

// While agents are at work the band has something to tell by itself: their breath or, with the animations off, that one of them has stopped.
export function attend($: EngineInterface): void {
  if (chosen.isAnimated) return wake($)
  slowTicker ??= $.clock.every(SLOW_MS, () => {
    aside(passMinute($))
  })
}

async function passMinute($: EngineInterface): Promise<void> {
  // the other clock may be on for something else, or be back in its place
  if (chosen.isAnimated || (agentsOf(await readWork($)).length === 0 && !mainTurn.isOpen)) {
    slowTicker?.cancel()
    slowTicker = null
    return
  }
  await changeTick($, n => (n + 1) % 1_000_000)
}

// The count on its way to its target: where it stood and where it goes, or null with nothing to add. It never goes back during a response;
// the correction waits for the end.
async function behind($: EngineInterface): Promise<{ from: number | null; to: number } | null> {
  const target = liveTarget()
  if (target === null) return null
  const data = await readReading($)
  const shown = await readLive($)
  return target > (shown ?? data?.context?.tokens ?? target) ? { from: shown, to: target } : null
}

// While nothing of the band is on the screen, as behind a question or once the person has collapsed it, the icon is tried once a second.
const UNSEEN_TICKS = Math.round(1_000 / TICK_MS)

async function advance($: EngineInterface): Promise<void> {
  if (isAdvancing) return
  sight.ticks += 1
  isAdvancing = true
  try {
    // nothing is drawn: turning the band on starts the clock again
    if (await readIsOff($)) return sleep()
    const seen = wakes
    const now = await $.clock.now()
    const step = await behind($)
    // the text coming in is counted as it comes: a count that moved is the model being heard
    if (heardCount !== gauge.streamed) mainTurn.heardAt = now
    heardCount = gauge.streamed
    const all = await readEffects($)
    const running = all.filter(one => isRunning(one, now))
    if (running.length < all.length) {
      await changeEffects($, list => list.filter(one => isRunning(one, now)))
    }
    const state = await readActivity($)
    const isBusy = isActive(state, now)
    if (!isBusy && state.phase !== 'idle') await changeActivity($, one => (one.since === state.since ? IDLE : one))
    const jobs = await readWork($)
    // the icon is painted over where it stands. A refusal says the band is not on the screen
    const shown = shownActivity(state, jobs, now)
    if (chosen.isAnimated && sight.site !== null && isBreathing(shown, now) && (!sight.isRefused || sight.ticks % UNSEEN_TICKS === 0)) {
      // a call that fails must not take the rest of the step with it
      const painted = await $.ui.blit({ requestId: sight.site, key: 'icon', cells: cellOf(signed(icon(shown, now))) }).catch(() => ({ deny: 'failed' }))
      sight.isRefused = painted.deny !== undefined
    }
    steps += 1
    // one write for each drawing. A ✦ stands still once the light has crossed its item: it is drawn when it comes and when it goes
    const isPlaying = running.some(one => one.kind !== 'fresh' || now - one.startedAt < GLINT_MS + TICK_MS)
    const isDue = steps % BEAT_TICKS === 0 || (steps % ROWS_TICKS === 0 && (await readDetail($)) !== null)
    // a count taken back meanwhile, as by a /clear, stays as it is
    if (isDue && step !== null) await changeLive($, was => (was === step.from ? step.to : was))
    else if (isPlaying || isDue) await changeTick($, n => (n + 1) % 1_000_000)
    // a wake that came meanwhile has something new to play
    const hasAgents = agentsOf(jobs).length > 0
    if (isBusy || (hasAgents && chosen.isAnimated) || step !== null || running.length > 0 || seen !== wakes) return
    sleep()
    if (hasAgents || mainTurn.isOpen) attend($)
  } finally {
    isAdvancing = false
  }
}

export async function play($: EngineInterface, effect: Effect): Promise<void> {
  await changeEffects($, list => [...list.filter(one => one.kind !== effect.kind || one.id !== effect.id), effect])
  wake($)
}

// A sign that stays for a few seconds is news, and not a movement: with the animations off one timer takes it away.
export async function show($: EngineInterface, effect: Effect): Promise<void> {
  if (chosen.isAnimated) return play($, effect)
  await changeEffects($, list => [...list.filter(one => one.kind !== effect.kind || one.id !== effect.id), effect])
  $.clock.after(EFFECT_MS[effect.kind], () => {
    aside(dropOver($))
  })
}

async function dropOver($: EngineInterface): Promise<void> {
  const now = await $.clock.now()
  await changeEffects($, list => list.filter(one => isRunning(one, now)))
}

// With the animations off nothing moves in a phase; only the red of a failure has to be taken away.
export async function enter($: EngineInterface, phase: Activity['phase']): Promise<void> {
  const since = await $.clock.now()
  await changeActivity($, () => ({ phase, since }))
  if (phase === 'failed' || (phase !== 'idle' && chosen.isAnimated)) wake($)
}
