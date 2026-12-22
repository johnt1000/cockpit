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
  ticker?.cancel()
  ticker = null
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
    if (!isBusy && !hasAgents && !isClimbing && running.length === 0 && seen === wakes) sleep()
  } finally {
    isAdvancing = false
  }
}

export async function play($: EngineInterface, effect: Effect): Promise<void> {
  await changeEffects($, list => [...list.filter(one => one.kind !== effect.kind || one.id !== effect.id), effect])
  wake($)
}

// A sign that stays for a few seconds is news, and not a movement: with the animations off one timer takes it away.
export async function show($: EngineInterface, effect: Effect, isAnimated: boolean): Promise<void> {
  if (isAnimated) return play($, effect)
  await changeEffects($, list => [...list.filter(one => one.kind !== effect.kind || one.id !== effect.id), effect])
  $.clock.after(EFFECT_MS[effect.kind], () => {
    aside(dropOver($))
  })
}

async function dropOver($: EngineInterface): Promise<void> {
  const now = await $.clock.now()
  await changeEffects($, list => list.filter(one => isRunning(one, now)))
}

export async function enter($: EngineInterface, phase: Activity['phase']): Promise<void> {
  const since = await $.clock.now()
  await changeActivity($, () => ({ phase, since }))
  if (phase !== 'idle') wake($)
}
