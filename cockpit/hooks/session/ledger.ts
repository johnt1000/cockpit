import type { EngineInterface } from 'claude-code'

import type { Part, Reading, Seen, Spend, UsageWindow } from '../../types'
import { isAhead, modelName } from '../band'
import { resetTime, SLOT_MS, WEEK_MS, withStep } from '../pace'
import { isSilent, PEER_PREFIX, readPeer } from '../peers'
import { FOLDER_PREFIX, isSpendWindow, mostNow, partsOf, PAST, readFolder, readSpent, SPEND_PREFIX, sumSpent, toSpent, windowStart, withSpent } from '../spend'
import type { Session, Spent } from '../spend'
import { clean } from '../work'
import { isPresent } from './others'
import { aside, changeRhythm, messagesFor, readReading, readRhythm } from './state'
import type { Timer } from './state'

// What each model used. Every session writes to a key of its own, so two of them never add to the same value.

export const SPEND_MS = 10_000
const SPEND_TRIES = 3
let unsaved: Spent[] = []
let spendTimer: Timer | null = null

export async function recordSpent($: EngineInterface, usage: Parameters<typeof toSpent>[0], model: string): Promise<void> {
  const now = await $.clock.now()
  const one = toSpent(usage, model, now)
  if (!one) return
  unsaved = withSpent(unsaved, [one], now)
  spendTimer ??= $.clock.after(SPEND_MS, () => {
    aside(saveSpent($))
  })
}

// Adds what is not written yet. Where another process has the same session open, it starts over from what that one wrote.
export async function saveSpent($: EngineInterface): Promise<void> {
  spendTimer?.cancel()
  spendTimer = null
  const more = unsaved
  if (more.length === 0) return
  unsaved = []
  const now = await $.clock.now()
  try {
    // a script can run hundreds of sessions in a day, each over in a moment: one with nobody at the keyboard adds to the entry of the silent
    // ones, and has one of its own only when that one is taken
    if (!isPresent) {
      // where nothing is put in order, nothing else says since when they are counted
      await $.store.set('spendSince', now, { ifVersion: 0 })
      if (await keepPast($, more, now)) return
    }
    const id = await $.session.id()
    const key = `${SPEND_PREFIX}${id}`
    for (let i = 0; i < SPEND_TRIES; i += 1) {
      const held = await $.store.get(key, { isVersioned: true })
      const { isSet } = await $.store.set(key, withSpent(readSpent(held.value), more, now), { ifVersion: held.version })
      if (!isSet) continue
      // what is written down stands without its name as well
      if (held.value === undefined || named !== id) await noteFolder($, id).catch(() => undefined)
      return
    }
  } catch {
    // it goes with the next ones
  }
  unsaved = withSpent(more, unsaved, now)
  spendTimer ??= $.clock.after(SPEND_MS, () => {
    aside(saveSpent($))
  })
}

// The folder of the project, by its name alone, so that the others can tell whose it is what this session wrote down. It takes a line away
// when it rests, and what it spent stays: hence a key of its own.
let named: string | null = null
// the ids this session has had, and the last of them that wrote something down
const been = new Set<string>()
let goesOnFrom: string | undefined

async function folderHere($: EngineInterface): Promise<string> {
  return clean((await $.session.root()).split(/[\\/]/).filter(Boolean).pop() ?? '')
}

async function noteFolder($: EngineInterface, id: string): Promise<void> {
  const from = goesOnFrom
  const name = await folderHere($)
  const key = `${FOLDER_PREFIX}${id}`
  const of = readFolder(await $.store.get(key))?.of ?? from
  await $.store.set(key, { name, ...(of === undefined ? {} : { of }) })
  named = id
}

// The conversation is about to change its id. After a /clear or a /branch it is the same session that goes on, for the others as well; after a
// /resume it is another one, and only this terminal knows that it was in both.
export async function changeId($: EngineInterface, isSame: boolean): Promise<void> {
  try {
    if (!isSame) {
      been.clear()
      goesOnFrom = undefined
      return
    }
    const id = await $.session.id()
    been.add(id)
    if (readFolder(await $.store.get(`${FOLDER_PREFIX}${id}`))) goesOnFrom = id
  } catch {
    // it is told as two
  }
}

// What every session of this machine wrote down.
async function readSessions($: EngineInterface): Promise<Session[]> {
  const names = (await $.store.keys()).filter(one => one.startsWith(SPEND_PREFIX))
  return Promise.all(
    names.map(async one => {
      const id = one.slice(SPEND_PREFIX.length)
      return { id, spent: readSpent(await $.store.get(one)), folder: readFolder(await $.store.get(`${FOLDER_PREFIX}${id}`)) }
    }),
  )
}
const allOf = (sessions: readonly Session[], now: number): Spent[] => withSpent(sessions.flatMap(one => one.spent), [], now)

// What the week stood at over the last day, in a key of its own: a day outlasts most sessions. Two accounts on one machine reset at
// different times, and each has its own.
const TRAIL_KEY = 'trail'
const SAME_RESET_MS = 5 * 60_000
type Step = Seen & { resetsAt: string }

// What is over, what cannot be read, and what a clock set back since has dated ahead are left out.
function readSteps(value: unknown, now: number): Step[] {
  if (!Array.isArray(value)) return []
  return (value as (Partial<Step> | null)[]).flatMap(one =>
    typeof one?.at === 'number' && typeof one.percent === 'number' && typeof one.resetsAt === 'string' && Date.parse(one.resetsAt) > now && !isAhead(one.at, now)
      ? [{ at: one.at, percent: one.percent, resetsAt: one.resetsAt }]
      : [],
  )
}

// Adds what was read to what the others wrote, and returns what is known of this window. A figure with no date of its own is not added: it
// may be of any time before.
async function keepTrail($: EngineInterface, w: UsageWindow, readAt: number | undefined, now: number): Promise<Seen[]> {
  const { resetsAt } = w
  if (!resetsAt || w.isAssumed) return []
  const isMine = (one: Step): boolean => Math.abs(Date.parse(one.resetsAt) - resetTime(w)) < SAME_RESET_MS
  let mine: Seen[] = []
  for (let i = 0; i < SPEND_TRIES; i += 1) {
    const held = await $.store.get(TRAIL_KEY, { isVersioned: true })
    const all = readSteps(held.value, now)
    const past = all.filter(isMine).map(({ at, percent }) => ({ at, percent }))
    mine = readAt === undefined ? past : withStep(past, { at: readAt, percent: w.percentUsed })
    if (mine === past) break
    const { isSet } = await $.store.set(TRAIL_KEY, [...all.filter(one => !isMine(one)), ...mine.map(one => ({ ...one, resetsAt }))], { ifVersion: held.version })
    if (isSet) break
  }
  return mine
}

// What the pace of the weekly window is told by: the hours of work of the last week, from the first whole week on, and what the window stood
// at over the last day. Read again as that window moves.
export async function followRhythm($: EngineInterface, before: Reading | null, after: Reading | null): Promise<void> {
  const [was, is] = [before, after].map(one => one?.windows.find(w => w.kind === 'seven_day'))
  if (!is || (is.percentUsed === was?.percentUsed && (await readRhythm($)) !== null)) return
  try {
    const now = await $.clock.now()
    const trail = await keepTrail($, is, after?.readAt, now)
    const since = await $.store.get('spendSince')
    const isWhole = typeof since === 'number' && since <= now - WEEK_MS
    const slots = isWhole ? [...new Set(allOf(await readSessions($), now).map(one => one.at / SLOT_MS))].sort((a, b) => a - b) : []
    await changeRhythm($, () => ({ since: typeof since === 'number' ? since : now, slots, trail }))
  } catch {
    // the plain average stands in for them
  }
}

// The ids this session is known by. The rows open without them as well.
async function idsHere($: EngineInterface): Promise<Set<string> | null> {
  try {
    return new Set([await $.session.id(), ...been])
  } catch {
    return null
  }
}

export async function measureSpend($: EngineInterface): Promise<Spend | null> {
  const data = await readReading($)
  const windows = data?.windows.filter(w => isSpendWindow(w.kind)) ?? []
  if (!data || windows.length === 0) return null
  await saveSpent($)
  try {
    const now = await $.clock.now()
    const starts = windows.map(w => windowStart(w, now))
    const sessions = await readSessions($)
    const all = allOf(sessions, now)
    const since = await $.store.get('spendSince')
    const t = messagesFor(data)
    const five = windows.findIndex(w => w.kind === 'five_hour')
    const ids = five < 0 ? null : await idsHere($)
    const parts = ids && partsOf(sessions, ids, starts[five] ?? now, now)
    const here = await folderHere($).catch(() => null)
    const placed = (one: Part | null | undefined): Part | null => (one ? { ...one, isNamesake: !one.isMine && one.name === here } : null)
    return {
      mine: parts?.mine ?? null,
      most: placed(parts?.most),
      now: placed(ids && mostNow(sessions, ids, now)),
      windows: windows.map(w => w.kind),
      from: Math.max(Math.min(...starts), typeof since === 'number' ? since : 0),
      models: sumSpent(all, starts, id => modelName(id, t)),
    }
  } catch {
    return null
  }
}

// One key for all the sessions that went silent, so that the store does not grow with each one.
const SPEND_PAST = `${SPEND_PREFIX}${PAST}`
const SPEND_QUIET_MS = 6 * 3_600_000
async function keepPast($: EngineInterface, more: Spent[], now: number): Promise<boolean> {
  for (let i = 0; i < SPEND_TRIES * 2; i += 1) {
    const held = await $.store.get(SPEND_PAST, { isVersioned: true })
    const { isSet } = await $.store.set(SPEND_PAST, withSpent(readSpent(held.value), more, now), { ifVersion: held.version })
    if (isSet) return true
  }
  return false
}

// Remembers when the writing began, gathers the sessions long silent, and drops what no window reaches any more.
export async function tidySpent($: EngineInterface): Promise<void> {
  try {
    const now = await $.clock.now()
    await $.store.set('spendSince', now, { ifVersion: 0 })
    const mine = `${SPEND_PREFIX}${await $.session.id()}`
    for (const one of (await $.store.keys()).filter(name => name.startsWith(SPEND_PREFIX) && name !== mine && name !== SPEND_PAST)) {
      const { value, version } = await $.store.get(one, { isVersioned: true })
      const kept = withSpent(readSpent(value), [], now)
      if (kept.some(it => now - it.at < SPEND_QUIET_MS)) continue
      // taken away first, so that two sessions tidying at once never count it twice
      const { isDeleted } = await $.store.delete(one, { ifVersion: version })
      if (!isDeleted || kept.length === 0) continue
      // what could not be gathered goes back where it was
      const isKept = await keepPast($, kept, now).catch(() => false)
      if (!isKept) await $.store.set(one, kept, { ifVersion: 0 })
    }
    // and from the entry they were gathered in
    const past = readSpent(await $.store.get(SPEND_PAST))
    if (withSpent(past, [], now).length < past.length) await keepPast($, [], now)
    // a name with nothing written down beside it any more. It is written after that, so one that has just come is not taken for such
    const keys = await $.store.keys()
    for (const one of keys.filter(name => name.startsWith(FOLDER_PREFIX))) if (!keys.includes(`${SPEND_PREFIX}${one.slice(FOLDER_PREFIX.length)}`)) await $.store.delete(one)
    // the lines of sessions that were killed
    for (const one of (await $.store.keys()).filter(name => name.startsWith(PEER_PREFIX))) {
      const { value, version } = await $.store.get(one, { isVersioned: true })
      if (isSilent(readPeer(value), now)) await $.store.delete(one, { ifVersion: version })
    }
  } catch {
    // another session will
  }
}
