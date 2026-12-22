import type { EngineInterface } from 'claude-code'

import type { ModelSpend, Reading, Spend } from '../../types'
import { modelName, RISE_VISIBLE_MS } from '../band'
import { SLOT_MS, WEEK_MS } from '../pace'
import { isSilent, PEER_PREFIX, readPeer } from '../peers'
import { isSpendWindow, readSpent, SPEND_PREFIX, sumSpent, toSpent, windowStart, withSpent } from '../spend'
import type { Spent } from '../spend'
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
    const key = `${SPEND_PREFIX}${await $.session.id()}`
    for (let i = 0; i < SPEND_TRIES; i += 1) {
      const held = await $.store.get(key, { isVersioned: true })
      const { isSet } = await $.store.set(key, withSpent(readSpent(held.value), more, now), { ifVersion: held.version })
      if (isSet) return
    }
  } catch {
    // it goes with the next ones
  }
  unsaved = withSpent(more, unsaved, now)
  spendTimer ??= $.clock.after(SPEND_MS, () => {
    aside(saveSpent($))
  })
}

// What each model gained in the latest burst of work, told beside its figure for a minute after it last grew, as `↑` is on the band:
// the rows are seen to move while work goes on, and to settle once it is over. Counted from the moment the rows were opened.
let spendSeen: Map<string, { total: number; rise: number; roseAt: number }> | null = null
function withRise(models: ModelSpend[], now: number): ModelSpend[] {
  const last = (one: ModelSpend) => one.fresh.at(-1) ?? 0
  const isFirst = spendSeen === null
  const seen = (spendSeen ??= new Map())
  return models.map(one => {
    const total = last(one)
    const before = seen.get(one.name)
    if (!before) {
      // what was there when the rows opened is the ground, not a rise; a model that turns up later rose by all it has
      seen.set(one.name, isFirst ? { total, rise: 0, roseAt: 0 } : { total, rise: total, roseAt: now })
    } else if (total > before.total) {
      const rise = (now - before.roseAt < RISE_VISIBLE_MS ? before.rise : 0) + total - before.total
      seen.set(one.name, { total, rise, roseAt: now })
    }
    const after = seen.get(one.name)
    return after && after.rise > 0 ? { ...one, rise: after.rise, roseAt: after.roseAt } : one
  })
}

// The rows were closed: the next time they open, the count starts over.
export function forgetRise(): void {
  spendSeen = null
}

// What every session of this machine wrote down.
async function readAll($: EngineInterface, now: number): Promise<Spent[]> {
  const names = (await $.store.keys()).filter(one => one.startsWith(SPEND_PREFIX))
  return withSpent((await Promise.all(names.map(async one => readSpent(await $.store.get(one))))).flat(), [], now)
}

// The hours of work of the last week, by which the pace of the weekly window is told. Read again as that window moves, and from the
// first week on: before that they say nothing.
export async function followRhythm($: EngineInterface, before: Reading | null, after: Reading | null): Promise<void> {
  const [was, is] = [before, after].map(one => one?.windows.find(w => w.kind === 'seven_day')?.percentUsed)
  if (is === undefined || (is === was && (await readRhythm($)) !== null)) return
  try {
    const now = await $.clock.now()
    const since = await $.store.get('spendSince')
    if (typeof since !== 'number' || since > now - WEEK_MS) return
    const slots = [...new Set((await readAll($, now)).map(one => one.at / SLOT_MS))].sort((a, b) => a - b)
    await changeRhythm($, () => ({ since, slots }))
  } catch {
    // the plain average stands in for them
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
    const all = await readAll($, now)
    const since = await $.store.get('spendSince')
    const t = messagesFor(data)
    return {
      windows: windows.map(w => w.kind),
      from: Math.max(Math.min(...starts), typeof since === 'number' ? since : 0),
      models: withRise(sumSpent(all, starts, id => modelName(id, t)), now),
    }
  } catch {
    return null
  }
}

// One key for all the sessions that went silent, so that the store does not grow with each one.
const SPEND_PAST = `${SPEND_PREFIX}past`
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
    // the lines of sessions that were killed
    for (const one of (await $.store.keys()).filter(name => name.startsWith(PEER_PREFIX))) {
      const { value, version } = await $.store.get(one, { isVersioned: true })
      if (isSilent(readPeer(value), now)) await $.store.delete(one, { ifVersion: version })
    }
  } catch {
    // another session will
  }
}
