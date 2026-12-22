import type { EngineInterface } from 'claude-code'

import type { Activity, Effect } from '../../types'
import { EFFECT_MS, isActive, isRunning, liveContext, TICK_MS } from '../band'
import { agentsOf } from '../work'
import {
  aside,
  changeActivity,
  changeEffects,
  changeLive,
  changeTick,
  chosen,
  IDLE,
  liveTarget,
  readActivity,
  readEffects,
  readIsOff,
  readLive,
  readReading,
  readWork,
} from './state'
import type { Timer } from './state'

// One clock for every animation. It runs only while something moves. Effects carry when they started, and the drawing works out the frame.

let ticker: Timer | null = null
// with the animations off, the band is drawn once a minute while agents work
let slowTicker: Timer | null = null
const SLOW_MS = 60_000
let wakes = 0
let isAdvancing = false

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
  if (chosen.isAnimated || agentsOf(await readWork($)).length === 0) {
    slowTicker?.cancel()
    slowTicker = null
    return
  }
  await changeTick($, n => (n + 1) % 1_000_000)
}

// Moves the count a step closer to its target. It never goes back during a response; the correction waits for the end.
async function climb($: EngineInterface, now: number): Promise<boolean> {
  const target = liveTarget()
  if (target === null) return false
  const data = await readReading($)
  const shown = await readLive($)
  const from = shown ?? data?.context?.tokens ?? target
  const gap = target - from
  if (gap <= 0) return false
  const next = Math.min(target, from + Math.max(1, Math.ceil(gap * 0.25)))
  await changeLive($, () => next)
  if (data) {
    const before = liveContext(data, from)?.percent
    const after = liveContext(data, next)?.percent
    if (before !== undefined && after !== undefined && after > before) {
      const rise: Effect = { kind: 'level', id: 'context', startedAt: now, from: before, to: after }
      await changeEffects($, list => [...list.filter(one => one.kind !== 'level' || one.id !== 'context'), rise])
    }
  }
  return next < target
}

async function advance($: EngineInterface): Promise<void> {
  if (isAdvancing) return
  isAdvancing = true
  try {
    // nothing is drawn: turning the band on starts the clock again
    if (await readIsOff($)) return sleep()
    const seen = wakes
    const now = await $.clock.now()
    const isClimbing = await climb($, now)
    const running = (await readEffects($)).filter(one => isRunning(one, now))
    if (running.length < (await readEffects($)).length) {
      await changeEffects($, list => list.filter(one => isRunning(one, now)))
    }
    const state = await readActivity($)
    const isBusy = isActive(state, now)
    if (!isBusy && state.phase !== 'idle') await changeActivity($, one => (one.since === state.since ? IDLE : one))
    await changeTick($, n => (n + 1) % 1_000_000)
    // a wake that came meanwhile has something new to play
    const hasAgents = agentsOf(await readWork($)).length > 0
    if (isBusy || (hasAgents && chosen.isAnimated) || isClimbing || running.length > 0 || seen !== wakes) return
    sleep()
    if (hasAgents) attend($)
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
