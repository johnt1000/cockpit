import type { EngineInterface } from 'claude-code'

import type { Reading, UsageWindow } from '../../types'
import { alertLevel, isSameWindow, isTold, levels, PACED, quotaLevel, readTold, runsOutLabel, timeLabel, topLevel, windowName, withTold } from '../band'
import type { Messages } from '../i18n'
import { forecast } from '../pace'
import { play } from './clock'
import { isPresent } from './others'
import { chosen, gauge, messagesFor, readIsOff, readReading, readRhythm, save } from './state'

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

async function mayTell($: EngineInterface): Promise<boolean> {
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
    const isRenewed = Boolean(past?.window && window && !isSameWindow(past.window, window))
    const announced = isRenewed ? 0 : (after.alerted?.[id] ?? 0)
    const reached = window ? quotaLevel(window, forecast(window, now, rhythm), announced) : alertLevel(percent, announced, topLevel(after))
    alerted[id] = reached
    if (past && reached > announced) risen.push({ id, percent, window })
  }
  await save($, previous => ({ ...previous, alerted }))
  return risen
}

async function announceRisen($: EngineInterface, risen: readonly Risen[], now: number, t: Messages): Promise<void> {
  if (!(await mayTell($))) return
  for (const { id, percent, window } of risen) {
    if (!window) $.ui.toast(wordsOf(t.alert, { label: t.contextName, percent: String(Math.round(percent)) }), { timeoutMs: NOTICE_MS })
    if (chosen.isAnimated) await play($, { kind: 'blink', id, startedAt: now })
  }
}

// An item that crosses its first level or its second blinks in every session, and is told once.
export async function syncAlerts($: EngineInterface, before: Reading | null, after: Reading, now: number, role: Role): Promise<void> {
  const risen = await recordLevels($, before, after, now)
  if (role === 'opening') return
  await announceRisen($, risen, now, messagesFor(after))
  await tellQuota($, now, role === 'reader', risen.flatMap(one => (one.window ? [one.window] : [])))
}

// In the middle of a turn the context goes by the exact total of the request just made: the reading comes once the turn is over.
export async function alertContext($: EngineInterface): Promise<void> {
  const data = await readReading($)
  const tokens = gauge.anchor
  if (!data?.context || tokens === null) return
  const { window } = data.context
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
  // one that waited to be told may have cooled down meanwhile: it is no news then, and is left for when it is
  const levelOf = (w: UsageWindow): number => {
    const level = data.alerted?.[w.kind] ?? 0
    return level === PACED && forecast(w, now, rhythm).out === null ? 0 : level
  }
  const say = async (w: UsageWindow): Promise<void> => {
    if (!isLoud) return
    const words = { label: windowName(w.kind, t), percent: String(Math.round(w.percentUsed)), time: w.resetsAt ? timeLabel(Date.parse(w.resetsAt), now, t) : '' }
    const { out } = forecast(w, now, rhythm)
    // on course to run out: when, and the reset it does not reach
    const text =
      levelOf(w) === PACED && out !== null
        ? wordsOf(words.time ? t.alertPaceReset : t.alertPace, { ...words, out: runsOutLabel(out, now, t) })
        : wordsOf(words.time ? t.alertReset : t.alert, words)
    $.ui.toast(text, { timeoutMs: NOTICE_MS })
    if (chosen.isAnimated) await play($, { kind: 'blink', id: w.kind, startedAt: now })
  }
  const sayAlone = async (list: readonly UsageWindow[]): Promise<void> => {
    if (isReader) for (const w of list) await say(w)
  }
  // with no one at the keyboard it speaks for itself, and leaves the word to those that have someone
  if (!isPresent) return sayAlone(risen)
  // with no reset there is nothing to know the window by in another session
  await sayAlone(risen.filter(w => !w.resetsAt))
  try {
    for (let i = 0; i < TOLD_TRIES; i += 1) {
      const held = await $.store.get(TOLD_KEY, { isVersioned: true })
      const told = readTold(held.value, now)
      // the first time there is no word of what was told before: it is written down in silence
      const isFirst = held.value === undefined
      const news = data.windows.filter(w => levelOf(w) > 0 && w.resetsAt && !isTold(told, w, levelOf(w)))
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
