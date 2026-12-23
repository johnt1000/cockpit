import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Activity, Detail, Doing, Effect, Reading, Rhythm, Turns, Waiter, Work } from '../../types'
import { plain } from '../band'
import { MESSAGES } from '../i18n'
import type { Locale, Messages } from '../i18n'
import { NO_TURNS } from '../spend'
import { NONE } from '../work'
import type { Pulse } from '../work'

// What the band holds: the values of $.state it draws from, and what the parts of the mod share in memory.

export const IDLE: Activity = { phase: 'idle', since: 0 }

// The engine follows an atom only inside the file that declares it, so the other files go through the functions below.
const reading = atom({ plugin: 'cockpit', key: 'reading' } as const, null)
const activity = atom({ plugin: 'cockpit', key: 'activity' } as const, IDLE)
const effects = atom({ plugin: 'cockpit', key: 'effects' } as const, [])
const work = atom({ plugin: 'cockpit', key: 'work' } as const, NONE)
const detail = atom({ plugin: 'cockpit', key: 'detail' } as const, null)
const waiters = atom({ plugin: 'cockpit', key: 'waiters' } as const, [])
const neighbors = atom({ plugin: 'cockpit', key: 'neighbors' } as const, 0)
const live = atom({ plugin: 'cockpit', key: 'live' } as const, null)
const rhythm = atom({ plugin: 'cockpit', key: 'rhythm' } as const, null)
const turns = atom({ plugin: 'cockpit', key: 'turns' } as const, NO_TURNS)
const isOff = atom({ plugin: 'cockpit', key: 'isOff' } as const, false)
const tick = atom({ plugin: 'cockpit', key: 'tick' } as const, 0)

export function readReading($: EngineInterface): Promise<Reading | null> {
  return read($, reading)
}

export function changeReading($: EngineInterface, change: (previous: Reading | null) => Reading | null): Promise<unknown> {
  return update($, reading, change)
}

export function readActivity($: EngineInterface): Promise<Activity> {
  return read($, activity)
}

export function changeActivity($: EngineInterface, change: (previous: Activity) => Activity): Promise<unknown> {
  return update($, activity, change)
}

export function readEffects($: EngineInterface): Promise<Effect[]> {
  return read($, effects)
}

export function changeEffects($: EngineInterface, change: (previous: Effect[]) => Effect[]): Promise<unknown> {
  return update($, effects, change)
}

export function readWork($: EngineInterface): Promise<Work> {
  return read($, work)
}

export function changeWork($: EngineInterface, change: (previous: Work) => Work): Promise<unknown> {
  return update($, work, change)
}

export function readDetail($: EngineInterface): Promise<Detail | null> {
  return read($, detail)
}

export function changeDetail($: EngineInterface, change: (previous: Detail | null) => Detail | null): Promise<unknown> {
  return update($, detail, change)
}

export function readWaiters($: EngineInterface): Promise<Waiter[]> {
  return read($, waiters)
}

export function changeWaiters($: EngineInterface, change: (previous: Waiter[]) => Waiter[]): Promise<unknown> {
  return update($, waiters, change)
}

export function readNeighbors($: EngineInterface): Promise<number> {
  return read($, neighbors)
}

export function changeNeighbors($: EngineInterface, change: (previous: number) => number): Promise<unknown> {
  return update($, neighbors, change)
}

export function readLive($: EngineInterface): Promise<number | null> {
  return read($, live)
}

export function changeLive($: EngineInterface, change: (previous: number | null) => number | null): Promise<unknown> {
  return update($, live, change)
}

export function readRhythm($: EngineInterface): Promise<Rhythm | null> {
  return read($, rhythm)
}

export function changeRhythm($: EngineInterface, change: (previous: Rhythm | null) => Rhythm | null): Promise<unknown> {
  return update($, rhythm, change)
}

export function readTurns($: EngineInterface): Promise<Turns> {
  return read($, turns)
}

export function changeTurns($: EngineInterface, change: (previous: Turns) => Turns): Promise<unknown> {
  return update($, turns, change)
}

export function readIsOff($: EngineInterface): Promise<boolean> {
  return read($, isOff)
}

export function changeIsOff($: EngineInterface, change: (previous: boolean) => boolean): Promise<unknown> {
  return update($, isOff, change)
}

export function readTick($: EngineInterface): Promise<number> {
  return read($, tick)
}

export function changeTick($: EngineInterface, change: (previous: number) => number): Promise<unknown> {
  return update($, tick, change)
}

// What the person chose. A screen reader stills the band with the session open, so this is looked up at each use and handed to no timer.
export const chosen: { hasAlerts: boolean; isAnimated: boolean; isPlain: boolean; isSpoken: boolean } = { hasAlerts: true, isAnimated: true, isPlain: false, isSpoken: false }
// what is written, in the signs the person chose
export const signed = (text: string): string => (chosen.isPlain ? plain(text) : text)

// What the band has on the screen of what the clock alone changes: as it was last written, whether it had room for the count of the context and
// for the tool in use, and whether the terminal draws the icon that moves.
export const sight: { told: string; hasCount: boolean; hasTool: boolean; hasIcon: boolean } = { told: '', hasCount: true, hasTool: true, hasIcon: true }

// For a screen reader, which hears no light cross the item: when each window was seen to reset.
export const renewed = new Map<string, number>()

export type Timer = { cancel: () => void }

// Work nothing waits for: when it fails the band stays as it was, and no error is left loose in the session.
export function aside(work: Promise<unknown>): void {
  work.catch(() => undefined)
}

export function messagesFor(data: Reading): Messages {
  return MESSAGES[(data.locale ?? 'en') as Locale] ?? MESSAGES.en
}

export async function save($: EngineInterface, change: (previous: Reading) => Reading): Promise<void> {
  await update($, reading, previous => change(previous ?? { windows: [], model: null, effort: null }))
}

// What each agent is doing. It changes at every step, and so stays out of $.state.
export const pulse = new Map<string, Pulse>()

// The turn of the main conversation: whether one is open (its requests keep the cache warm), and what it is doing.
// `startedAt`: when it began. `heardAt`: when the model was last heard, while a request is `isStreaming`. `toolAt`: since when it waits for a tool.
export const mainTurn: { isOpen: boolean; doing: Doing | null; startedAt: number; heardAt: number; isStreaming: boolean; toolAt: number | null; tools: string[] } = { isOpen: false, doing: null, startedAt: 0, heardAt: 0, isStreaming: false, toolAt: null, tools: [] }

// The tokens a conversation brought back sends again, as told before the band had a reading to keep them in.
export const back: { tokens: number | null } = { tokens: null }

// ---------- the context count, live ----------
// The exact figure comes at the end of each model request. Until then the text streaming in is counted roughly.

export const gauge: { compactions: number; anchor: number | null; streamed: number; isMeasured: boolean; said: number; answerAt: number | null } = {
  // compactions under way
  compactions: 0,
  // the last exact total, and the tokens that came in since
  anchor: null,
  streamed: 0,
  // whether the anchor was measured during this turn
  isMeasured: false,
  // of all that came in since the mod began, what the person and the model wrote. The rest came from the tools.
  said: 0,
  // when the last response began, of the conversation or of an agent, until the quota it brought is read
  answerAt: null,
}

// Of each model that answered in this conversation, when it did last and at which request: what it cached then is there for as long as a
// cache lasts, and is found again while little was added since.
export const answered: { requests: number; last: Map<string, { at: number; n: number }> } = { requests: 0, last: new Map() }

// Whether Claude Code tells this mod of the switches of model: with some logins it keeps them from the mods a person installs.
export const switches: { isHeard: boolean } = { isHeard: false }

export function liveTarget(): number | null {
  return gauge.anchor === null ? null : Math.round(gauge.anchor + gauge.streamed)
}

export function forgetLive(): void {
  answered.last.clear()
  gauge.anchor = null
  gauge.streamed = 0
  gauge.isMeasured = false
}
