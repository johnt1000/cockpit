import type { EngineInterface } from 'claude-code'

import type { Reading, UsageWindow } from '../../types'
import { alertLevel, isCarriedOn, isExpired, isTold, levels, PACED, quotaLevel, readTold, runsOutLabel, timeLabel, topLevel, windowName, withTold } from '../band'
import type { Messages } from '../i18n'
import { canBurst, forecast } from '../pace'
import { play } from './clock'
import { isDrawn, isPresent } from './others'
import { aside, chosen, gauge, messagesFor, readIsOff, readReading, readRhythm, save } from './state'

// Notices. That of the context is this session's own. A level of the quota belongs to a window of the account, whichever session reads it:
// it is told once, by the session the person is at or, where no terminal says, by the one that read it.

const NOTICE_MS = 8_000
const TOLD_KEY = 'told'
const TOLD_TRIES = 3
// how long a level waits for a session with the person at it: the time the others take to read the quota, and a little more
const PATIENCE_MS = 40_000
let waitingSince: number | null = null

// `opening`: what stands as the session starts is no news. `reader`: this session read the figures; a `follower` took them from another one.
export type Role = 'opening' | 'reader' | 'follower'
type Risen = { id: string; percent: number; window?: UsageWindow }

// One at a time. Outside the full-screen mode a notice takes the place of the one on show, and of two given together only the last is read.
const queue: string[] = []
let isOnShow = false
export function tell($: EngineInterface, text: string): void {
  if (isOnShow) {
    queue.push(text)
    return
  }
  isOnShow = true
  $.ui.toast(text, { timeoutMs: NOTICE_MS })
  $.clock.after(NOTICE_MS, () => {
    isOnShow = false
    aside(tellNext($))
  })
}

// Those that waited their turn are not shown once the person has turned them off.
async function tellNext($: EngineInterface): Promise<void> {
  if (!(await mayTell($))) queue.length = 0
  const next = queue.shift()
  if (next !== undefined) tell($, next)
}

export async function mayTell($: EngineInterface): Promise<boolean> {
  return chosen.hasAlerts && !(await readIsOff($))
}

const wordsOf = (text: string, words: Record<string, string>): string => Object.entries(words).reduce((said, [name, word]) => said.replace(`{${name}}`, word), text)

// Records the level each item stands at, and returns those that rose meanwhile. One seen for the first time did not rise.
async function recordLevels($: EngineInterface, before: Reading | null, after: Reading, now: number): Promise<Risen[]> {
  const known = levels(before)
  const rhythm = await readRhythm($)
  const alerted: Record<string, number> = {}
  const risen: Risen[] = []
  for (const { id, percent, window } of levels(after)) {
    const past = known.find(one => one.id === id)
    const announced = window && !isCarriedOn(past?.window, window) ? 0 : (after.alerted?.[id] ?? 0)
    const reached = window ? Math.max(quotaLevel(window, forecast(window, now, rhythm), now), announced) : alertLevel(percent, announced, topLevel(after))
    alerted[id] = reached
    if (past && reached > announced) risen.push({ id, percent, window })
  }
  await save($, previous => ({ ...previous, alerted: { ...previous.alerted, ...alerted } }))
  return risen
}

async function announceRisen($: EngineInterface, risen: readonly Risen[], now: number, t: Messages): Promise<void> {
  if (!(await mayTell($))) return
  for (const { id, percent, window } of risen) {
    if (!window) tell($, wordsOf(t.alert, { label: t.contextName, percent: String(Math.round(percent)) }))
    if (chosen.isAnimated) await play($, { kind: 'glint', id, startedAt: now })
  }
}

// An item that crosses its first level or its second is lit in every session, and is told once.
export async function syncAlerts($: EngineInterface, before: Reading | null, after: Reading, now: number, role: Role): Promise<void> {
  const risen = await recordLevels($, before, after, now)
  if (role === 'opening') return
  await announceRisen($, risen, now, messagesFor(after))
  await tellQuota($, now, role === 'reader', risen.flatMap(one => (one.window ? [one.window] : [])))
}

// In the middle of a turn the context goes by the exact total of the request just made: the reading comes once the turn is over. The quota
// is left to the readings.
export async function alertContext($: EngineInterface): Promise<void> {
  const all = await readReading($)
  const tokens = gauge.anchor
  if (!all?.context || tokens === null) return
  const data = { ...all, windows: [] }
  const { window } = all.context
  const context = { tokens, window, percent: Math.round((tokens / window) * 100) }
  const now = await $.clock.now()
  await announceRisen($, await recordLevels($, data, { ...data, context }, now), now, messagesFor(data))
}

// Whether the person is at this terminal. Not every one says.
async function focusOf($: EngineInterface): Promise<'focused' | 'blurred' | 'unknown'> {
  try {
    return (await $.state.get({ plugin: 'engine', key: 'focus' })).value ?? 'unknown'
  } catch {
    return 'unknown'
  }
}

// The levels of the quota no session has told yet. `risen` are those this one saw rise, for when there is no store to ask.
async function tellQuota($: EngineInterface, now: number, isReader: boolean, risen: readonly UsageWindow[]): Promise<void> {
  const data = await readReading($)
  if (!data) return
  const t = messagesFor(data)
  const isLoud = await mayTell($)
  const rhythm = await readRhythm($)
  // where it stands now, and not what it has reached: one that waited to be told may have cooled down, and is left for when it is news
  const levelOf = (w: UsageWindow): number => quotaLevel(w, forecast(w, now, rhythm), now)
  const say = async (w: UsageWindow): Promise<void> => {
    if (!isLoud) return
    const words = { label: windowName(w.kind, t), percent: String(Math.round(w.percentUsed)), time: w.resetsAt ? timeLabel(Date.parse(w.resetsAt), now, t) : '' }
    const { out } = forecast(w, now, rhythm)
    // on course to run out: when, and the reset it does not reach. For a week that hour is a guess, and the band alone has it
    const isRunningOut = out !== null && canBurst(w.kind)
    const text = !isRunningOut
      ? wordsOf(words.time ? t.alertReset : t.alert, words)
      : wordsOf(!words.time ? t.alertPace : levelOf(w) === PACED ? t.alertPaceReset : t.alertOut, { ...words, out: runsOutLabel(out, now, t) })
    tell($, text)
    if (chosen.isAnimated) await play($, { kind: 'glint', id: w.kind, startedAt: now })
  }
  const sayAlone = async (list: readonly UsageWindow[]): Promise<void> => {
    if (isReader) for (const w of list) await say(w)
  }
  // with no one at the keyboard, or once the app it was drawn in has left, it speaks for itself and leaves the word to those that have someone
  if (!isPresent || !(await isDrawn($))) return sayAlone(risen)
  // with no reset there is nothing to know the window by in another session
  await sayAlone(risen.filter(w => !w.resetsAt))
  try {
    for (let i = 0; i < TOLD_TRIES; i += 1) {
      const held = await $.store.get(TOLD_KEY, { isVersioned: true })
      const told = readTold(held.value, now)
      // the first time there is no word of what was told before: it is written down in silence
      const isFirst = held.value === undefined
      // a window that is over may stand for a moment, until its timer: what was told of it has been forgotten
      const news = data.windows.filter(w => levelOf(w) > 0 && w.resetsAt && !isExpired(w, now) && !isTold(told, w, levelOf(w)))
      if (!isFirst && news.length === 0) {
        waitingSince = null
        return
      }
      if (!isFirst && isLoud) {
        const focus = await focusOf($)
        waitingSince ??= now
        // the person may be at another session: that one gets the first word, and after a while this one says it rather than no one
        if (focus !== 'focused' && !(focus === 'unknown' && isReader) && now - waitingSince < PATIENCE_MS) return
      }
      const { isSet } = await $.store.set(TOLD_KEY, withTold(told, news, levelOf), { ifVersion: held.version })
      if (!isSet) continue
      waitingSince = null
      if (!isFirst) for (const w of news) await say(w)
      return
    }
  } catch {
    await sayAlone(risen.filter(w => w.resetsAt))
  }
}

// A level that waits for a session with the person at it is looked at again, until some session has told it.
export async function tellLate($: EngineInterface): Promise<void> {
  if (waitingSince !== null) await tellQuota($, await $.clock.now(), false, [])
}
