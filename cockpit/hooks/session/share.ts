import type { EngineInterface, HookStream, TurnStepChunk, TurnStepResult } from 'claude-code'

import type { SharedQuota } from '../../types'
import { hasLater, isOutdated, isSameAccount, isSameQuota, isTrusted, laterOf, readShared, stillKnown, toShared, toWindows } from '../band'
import { playLevels } from './changes'
import { wake } from './clock'
import { restWork, syncAgents } from './crew'
import { explain } from './explain'
import { followRhythm, tidySpent } from './ledger'
import { syncAlerts, tellLate } from './notices'
import { arrive, isPresent, keepWatch, takeUp, tellOthers, WATCH_MS, watchPeers } from './others'
import { closeDetail } from './rows'
import { aside, changeIsOff, changeTick, chosen, gauge, mainTurn, readIsOff, readReading, readWork, save } from './state'
import type { Timer } from './state'
import { armExpiry, armPace, armRise, catchUp } from './waits'

// What the sessions of this machine share: the last quota reading, whether the band is off, and whether the account has no plan quota.
// Three values in the mod's own store.

const SHARE_MS = 30_000
// the same figures read again are news after this long: the others cannot tell that they still stand
const RENEWED_MS = 10 * 60_000
let shareTimer: Timer | null = null
let watchTimer: Timer | null = null

async function storedQuota($: EngineInterface): Promise<SharedQuota | null> {
  return readShared(await $.store.get('quota'), await $.clock.now())
}

// A response as it comes, noting when it began: the quota it brings is that of then, and Claude Code tells it only once it is over. Of two
// at a time, here or in another session, the one that ends last may be the one that began first.
export async function* timed($: EngineInterface, response: HookStream<TurnStepChunk, TurnStepResult>): AsyncGenerator<TurnStepChunk> {
  let began: number | null = null
  let isOver = false
  for await (const piece of response) {
    began ??= await $.clock.now()
    if (piece.kind === 'stop') {
      isOver = true
      gauge.answerAt = began
    }
    yield piece
  }
  // one that did not come in pieces has no last one
  if (!isOver && (await response.result)?.stopReason) gauge.answerAt = began ?? (await $.clock.now())
}

// This session has a fresh reading: leave it for the others.
export async function shareQuota($: EngineInterface, now: number): Promise<void> {
  try {
    const one = await readReading($)
    const mine = toShared(one?.windows ?? [], one?.readAt ?? now)
    if (mine.windows.length === 0) return
    const held = await $.store.get('quota', { isVersioned: true })
    const stored = readShared(held.value, now)
    // an older reading never takes the place of a newer one, and neither does one that came while this was read
    if (stored && ((stored.at >= mine.at && isTrusted(stored, mine.windows, now)) || (isSameQuota(stored, mine) && mine.at - stored.at < RENEWED_MS))) return
    await $.store.set('quota', mine, { ifVersion: held.version })
  } catch {
    // the others keep what they have
  }
}

// Another session may have read the quota since. One with no reading of its own cannot tell the account by it: it only shows the figures,
// as the last ones known.
async function adoptQuota($: EngineInterface): Promise<void> {
  const shared = await storedQuota($)
  const before = await readReading($)
  if (!shared || !before) return
  if (before.windows.length === 0) {
    if (before.lastKnown?.at === shared.at) return
    await save($, previous => ({ ...previous, lastKnown: shared }))
    return armPace($)
  }
  const now = await $.clock.now()
  // what this one holds may have no date, as the mod is loaded into an open session
  const isDated = before.readAt !== undefined
  const isNewer = isDated ? shared.at !== before.readAt && !isOutdated(shared.at, before.readAt, now) && isTrusted(shared, before.windows, now) : hasLater(shared.windows, before.windows, now)
  if (!isNewer || !isSameAccount(before.windows, shared.windows)) return
  await save($, previous => {
    const windows = toWindows(shared.windows, previous.windows, now, shared.at)
    return { ...previous, windows: isDated ? windows : laterOf(windows, previous.windows), readAt: shared.at }
  })
  const after = await readReading($)
  if (!after) return
  if (after.windows.some(w => w.roseAt === now)) armRise($)
  await playLevels($, before, after, now)
  await followRhythm($, before, after)
  await syncAlerts($, before, after, now, 'follower')
  await armExpiry($)
}

// An account with no plan quota has none to promise: remembered for the next sessions, until a reading says otherwise. On a machine with an
// account of each kind, one that was read not long ago speaks louder.
const NO_QUOTA_KEY = 'hasNoQuota'

export async function recallNoQuota($: EngineInterface): Promise<boolean> {
  try {
    return (await $.store.get(NO_QUOTA_KEY)) === true && stillKnown(await storedQuota($), await $.clock.now()).length === 0
  } catch {
    return false
  }
}

export async function rememberNoQuota($: EngineInterface, hasNone: boolean): Promise<void> {
  try {
    if (((await $.store.get(NO_QUOTA_KEY)) === true) === hasNone) return
    await (hasNone ? $.store.set(NO_QUOTA_KEY, true) : $.store.delete(NO_QUOTA_KEY))
  } catch {
    // the next session finds out by itself
  }
}

export async function applyOff($: EngineInterface, next: boolean): Promise<void> {
  if ((await readIsOff($)) === next) return
  await closeDetail($)
  await changeIsOff($, () => next)
  if (!next && chosen.isAnimated) wake($)
}

export async function followOthers($: EngineInterface): Promise<void> {
  try {
    await applyOff($, (await $.store.get('isOff')) === true)
    await adoptQuota($)
    await tellLate($)
  } catch {
    // no store to read: this session goes by itself
  }
}

// From here on this session keeps up with the others, and they with it.
async function followTasks($: EngineInterface): Promise<void> {
  // a workflow that was paused as well, which leaves the band then
  if ((await readWork($)).jobs.some(job => job.kind === 'shell' || job.kind === 'workflow')) await changeTick($, n => (n + 1) % 1_000_000)
}

// The last of them can end with the session at rest: what the quota went up by with them is over then too.
async function followAgents($: EngineInterface): Promise<void> {
  if ((await syncAgents($)) === false && !mainTurn.isOpen && (await readWork($)).from) await restWork($)
}

export function startFollowing($: EngineInterface): void {
  arrive()
  shareTimer?.cancel()
  shareTimer = $.clock.every(SHARE_MS, () => {
    aside(explain($))
    // whatever was missed of the agents: one that was stopped, or that is at work with nothing here to tell of it
    aside(followAgents($))
    // how long a command has been running moves by the minute, and nothing else draws a band at rest
    aside(followTasks($))
    aside(followOthers($))
    aside(tellOthers($))
  })
  watchTimer?.cancel()
  watchTimer = $.clock.every(WATCH_MS, () => {
    aside(catchUp($))
    aside(keepWatch($))
  })
}

// An app draws the session from outside, and says so once it is there: as the session starts nobody is.
export async function welcome($: EngineInterface): Promise<void> {
  if (isPresent) return
  startFollowing($)
  await followOthers($)
  await watchPeers($)
  aside(tidySpent($))
  // what it was at until then was told to no one
  await takeUp($)
}

export function stopFollowing(): void {
  for (const one of [shareTimer, watchTimer]) one?.cancel()
  shareTimer = null
  watchTimer = null
}
