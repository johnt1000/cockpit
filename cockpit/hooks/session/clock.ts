import type { EngineInterface } from 'claude-code'

import type { Activity, Effect, Work } from '../../types'
import { contextCount, DONE_MS, isAtWork, isRunning, liveContext, TICK_MS } from '../band'
import { age, agentsAge, agentsOf, crewAge, shownActivity, stuckFor, tasksOf, TOOL_SHOWN_MS, turnSign } from '../work'
import type { Sign } from '../work'
import {
  aside,
  changeActivity,
  changeEffects,
  changeLive,
  changeTick,
  chosen,
  gauge,
  IDLE,
  liveTarget,
  mainTurn,
  messagesFor,
  pulse,
  readActivity,
  readDetail,
  readEffects,
  readIsOff,
  readLive,
  readReading,
  readWork,
  sight,
} from './state'
import type { Timer } from './state'

// One clock for all that moves by itself. While an effect plays it takes a step for each frame; otherwise, with something at work, one a second,
// and the band is drawn again only for what has changed on it. At rest it stands still. The icon at work has a clock of its own (icon.tsx).

const BEAT_MS = 1_000
let ticker: Timer | null = null
let stepMs = 0
// with the animations off, the band is drawn once a minute while agents work or a turn is open
let slowTicker: Timer | null = null
const SLOW_MS = 60_000
let wakes = 0
let isAdvancing = false
let heardCount = 0
let beatAt = 0

function run($: EngineInterface, ms: number): void {
  if (ticker !== null && stepMs === ms) return
  ticker?.cancel()
  stepMs = ms
  ticker = $.clock.every(ms, () => {
    aside(advance($))
  })
}

export function wake($: EngineInterface): void {
  wakes += 1
  if (ticker === null) run($, BEAT_MS)
}

// Whether it runs: what is drawn once a second is then drawn by it.
export const isAwake = (): boolean => ticker !== null

export function sleep(): void {
  for (const one of [ticker, slowTicker]) one?.cancel()
  ticker = null
  slowTicker = null
}

// While something is at work the band has something to tell by itself: for how long and, of an agent, that it has stopped.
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
  // what came since the last look was heard by now, at the latest
  if (heardCount !== gauge.streamed) mainTurn.heardAt = await $.clock.now()
  heardCount = gauge.streamed
  await changeTick($, n => (n + 1) % 1_000_000)
}

// What the band tells by the clock alone, as it would be written now. The minute is for whatever else goes by it. With no room for the tool in
// use its seconds are nothing to draw for, and its name still is: another may fit.
export function toldAt(state: Activity, jobs: Work, now: number, sign: Sign | null): string {
  const said = !sign ? '' : sign.isQuiet || sight.hasTool ? sign.text : (sign.text.split(' ')[0] ?? '')
  const stuck = stuckFor(jobs, pulse, now)
  const took = state.phase === 'compacting' && now - state.since >= 10_000 ? age(now - state.since) : ''
  return [said, gauge.isMeasured && gauge.streamed === 0, agentsAge(jobs, now), crewAge(tasksOf(jobs, now), now), stuck === null ? '' : age(stuck), took, Math.floor(now / 60_000)].join('|')
}

async function toldNow($: EngineInterface, now: number): Promise<string> {
  const data = await readReading($)
  const sign = data && turnSign(mainTurn, now, messagesFor(data), !chosen.isAnimated)
  return toldAt(await readActivity($), await readWork($), now, sign)
}

// Whether that is something else than what stands on the screen. A band that is not on it is not drawn, and is asked for once.
async function hasNews($: EngineInterface, now: number): Promise<boolean> {
  const told = await toldNow($, now)
  if (told === sight.told) return false
  sight.told = told
  return true
}

// The tool in use begins or is over: the band says so there and then. With the animations off nothing else would draw it while it runs.
export async function followTool($: EngineInterface): Promise<void> {
  if (await readIsOff($)) return
  if (await hasNews($, await $.clock.now())) await changeTick($, n => (n + 1) % 1_000_000)
  if (chosen.isAnimated || mainTurn.toolAt === null) return
  const { toolAt } = mainTurn
  $.clock.after(TOOL_SHOWN_MS, () => {
    if (mainTurn.toolAt === toolAt) aside(changeTick($, n => (n + 1) % 1_000_000))
  })
}

// The count goes up to what has come in, where that would be seen. It never goes back during a request: its end brings the exact figure.
async function climb($: EngineInterface): Promise<boolean> {
  const target = liveTarget()
  const data = await readReading($)
  if (target === null || !data?.context) return false
  const from = await readLive($)
  if (target <= (from ?? data.context.tokens)) return false
  const t = messagesFor(data)
  const written = (live: number | null): string => {
    const context = liveContext(data, live)
    return context ? `${context.percent}${sight.hasCount ? contextCount(context, data, t).text : ''}` : ''
  }
  if (written(target) === written(from)) return false
  // a count taken back meanwhile, as by a /clear, stays as it is
  await changeLive($, was => (was === from ? target : was))
  return true
}

async function advance($: EngineInterface): Promise<void> {
  if (isAdvancing) return
  isAdvancing = true
  try {
    // nothing is drawn: turning the band on starts the clock again
    if (await readIsOff($)) return sleep()
    // less motion was asked for meanwhile
    if (!chosen.isAnimated) {
      sleep()
      return attend($)
    }
    const seen = wakes
    const now = await $.clock.now()
    // the text coming in is counted as it comes: a count that moved is the model being heard
    if (heardCount !== gauge.streamed) mainTurn.heardAt = now
    heardCount = gauge.streamed
    const all = await readEffects($)
    const running = all.filter(one => isRunning(one, now))
    const isOver = running.length < all.length
    if (isOver) await changeEffects($, list => list.filter(one => isRunning(one, now)))
    // half a step early is for a timer that comes early
    const isBeat = now - beatAt >= BEAT_MS - TICK_MS / 2
    const hasClimbed = isBeat && (await climb($))
    if (isBeat) beatAt = now
    // one write for each drawing
    if (!isOver && !hasClimbed && (running.length > 0 || (await readDetail($)) !== null || (await hasNews($, now)))) await changeTick($, n => (n + 1) % 1_000_000)
    // a wake that came meanwhile has something new to play
    if (seen !== wakes) return
    if (running.length > 0) return run($, TICK_MS)
    const jobs = await readWork($)
    if (isAtWork(shownActivity(await readActivity($), jobs, now)) || agentsOf(jobs).length > 0) return run($, BEAT_MS)
    sleep()
    if (mainTurn.isOpen) attend($)
  } finally {
    isAdvancing = false
  }
}

export async function play($: EngineInterface, effect: Effect): Promise<void> {
  await changeEffects($, list => [...list.filter(one => one.kind !== effect.kind || one.id !== effect.id), effect])
  wakes += 1
  run($, TICK_MS)
}

// That a response ended well is said until the next message, or for as long as somebody may still come back to it.
let restTimer: Timer | null = null
export function armRest($: EngineInterface, { phase, since }: Activity, now: number): void {
  restTimer?.cancel()
  restTimer = null
  if (phase !== 'done') return
  restTimer = $.clock.after(Math.max(0, since + DONE_MS - now), () => {
    aside(changeActivity($, one => (one.phase === 'done' && one.since === since ? IDLE : one)))
  })
}

export async function enter($: EngineInterface, phase: Activity['phase']): Promise<void> {
  const since = await $.clock.now()
  const next: Activity = { phase, since }
  await changeActivity($, () => next)
  armRest($, next, since)
  if (isAtWork(next)) attend($)
}
