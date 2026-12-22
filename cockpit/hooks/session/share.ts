import type { EngineInterface } from 'claude-code'

import type { SharedQuota } from '../../types'
import { isSameAccount, isSameQuota, readShared, toShared, toWindows } from '../band'
import { playLevels, syncAlerts } from './changes'
import { wake } from './clock'
import { arrive, tellOthers, WATCH_MS, watchPeers } from './others'
import { closeDetail } from './rows'
import { aside, changeIsOff, readIsOff, readReading, save } from './state'
import type { Timer } from './state'
import { armExpiry, armRise } from './waits'

// What the sessions of this machine share: the last quota reading, and whether the band is off. Two values in the mod's own store.

const SHARE_MS = 30_000
let shareTimer: Timer | null = null
let watchTimer: Timer | null = null

async function storedQuota($: EngineInterface): Promise<SharedQuota | null> {
  return readShared(await $.store.get('quota'))
}

// This session has a fresh reading: leave it for the others.
export async function shareQuota($: EngineInterface, now: number): Promise<void> {
  try {
    const mine = toShared((await readReading($))?.windows ?? [], now)
    if (mine.windows.length === 0) return
    const held = await $.store.get('quota', { isVersioned: true })
    const stored = readShared(held.value)
    // an older reading never takes the place of a newer one, and neither does one that came while this was read
    if (isSameQuota(stored, mine) || (stored && stored.at >= mine.at)) return
    await $.store.set('quota', mine, { ifVersion: held.version })
  } catch {
    // the others keep what they have
  }
}

// Another session may have read the quota since. The one that read it gave the notice; here it is only recorded.
async function adoptQuota($: EngineInterface, isAnimated: boolean): Promise<void> {
  const shared = await storedQuota($)
  const before = await readReading($)
  if (!shared || !before || shared.at <= (before.readAt ?? 0) || !isSameAccount(before.windows, shared.windows)) return
  const now = await $.clock.now()
  await save($, previous => ({ ...previous, windows: toWindows(shared.windows, previous.windows, now), readAt: shared.at }))
  const after = await readReading($)
  if (!after) return
  if (after.windows.some(w => w.roseAt === now)) armRise($)
  await playLevels($, before, after, now, isAnimated)
  await syncAlerts($, before, after, now, { hasAlerts: false, isAnimated })
  await armExpiry($, isAnimated)
}

export async function applyOff($: EngineInterface, next: boolean, isAnimated: boolean): Promise<void> {
  if ((await readIsOff($)) === next) return
  await closeDetail($)
  await changeIsOff($, () => next)
  if (!next && isAnimated) wake($)
}

export async function followOthers($: EngineInterface, isAnimated: boolean): Promise<void> {
  try {
    await applyOff($, (await $.store.get('isOff')) === true, isAnimated)
    await adoptQuota($, isAnimated)
  } catch {
    // no store to read: this session goes by itself
  }
}

// From here on this session keeps up with the others, and they with it. The animations can be turned off meanwhile.
export function startFollowing($: EngineInterface, isAnimated: () => boolean): void {
  arrive()
  shareTimer?.cancel()
  shareTimer = $.clock.every(SHARE_MS, () => {
    aside(followOthers($, isAnimated()))
    aside(tellOthers($))
  })
  watchTimer?.cancel()
  watchTimer = $.clock.every(WATCH_MS, () => {
    aside(watchPeers($))
  })
}

export function stopFollowing(): void {
  for (const one of [shareTimer, watchTimer]) one?.cancel()
  shareTimer = null
  watchTimer = null
}
