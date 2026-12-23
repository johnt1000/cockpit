import type { EngineInterface, SessionState } from 'claude-code'

import type { Peer } from '../../types'
import { freedLast } from '../band'
import { resetTime } from '../pace'
import { HEARTBEAT_MS, isSamePeer, isSilent, livePeers, neighborsOf, PEER_PREFIX, placeOf, readPeer, shortTarget, waitersOf } from '../peers'
import { agentsOf, clean } from '../work'
import { play } from './clock'
import { aside, changeNeighbors, changeTick, changeWaiters, chosen, mainTurn, readIsOff, readNeighbors, readReading, readWaiters, readWork } from './state'
import type { Timer } from './state'

// What the sessions of this machine tell each other, through the store: this one writes its line, and reads those of the others.

export const PEERS_EVERY = 3
export const WATCH_MS = 5_000
// With no other session about, the store is read this often: a look goes to the disk, and there is most often nobody to find.
const ALONE_MS = 30_000
// How many turns of the timer go by with nobody seen before it slows down. A line is taken away between two turns of its session, and once the
// machine has slept every line is too old to count until its session renews it.
const QUIET_TURNS = 12
let quietTurns = QUIET_TURNS
let lookedAt: number | null = null
const ANNOUNCE_MS = 2_000
// what this session says of itself; one with no one at the keyboard says nothing
export let isPresent = false
let presence: { status: 'busy' | 'waiting' | 'idle'; since: number } = { status: 'idle', since: 0 }
// when the last response of the conversation failed, until something new is asked of it
let failedAt: number | null = null
// with the quota used up it is that, and no error, that stopped it: when it comes back. The reading that says so can come after the failure, as
// in the first turn of a session, so it is looked for as the others are told, and not long after
let freeAt: number | undefined
let mayBeQuota = false
const SETTLED_MS = 10_000
let announced: { key: string; peer: Peer } | null = null
let announceTimer: Timer | null = null

// Someone is at the keyboard of this session.
export function arrive(): void {
  isPresent = true
}

// Loaded again in an open session, the mod finds the line the copy before it left, and nothing told that one to take it away: it is this
// one's from here on. With it come what it alone knew: since when the session is as it is, and a response that failed.
export async function takeUp($: EngineInterface): Promise<void> {
  const key = `${PEER_PREFIX}${await $.session.id()}`
  const peer = readPeer(await $.store.get(key))
  if (peer && !isSilent(peer, await $.clock.now())) {
    announced = { key, peer }
    if (peer.failedAt !== undefined) [failedAt, freeAt] = [peer.failedAt, peer.freeAt]
    else if (peer.status === presence.status) presence = { ...presence, since: peer.since }
  }
  announce($)
}

// Whether a terminal or an app draws this session now. A run of `claude -p` has neither, and an app can leave with the session still at work.
export async function isDrawn($: EngineInterface): Promise<boolean> {
  try {
    return (await $.session.surfaces()).length > 0
  } catch {
    return isPresent
  }
}

// Soon, and once for all that changes meanwhile.
export function announce($: EngineInterface): void {
  if (!isPresent) return
  announceTimer ??= $.clock.after(ANNOUNCE_MS, () => {
    announceTimer = null
    aside(tellOthers($))
  })
}

export async function setPresence($: EngineInterface, status: 'busy' | 'waiting' | 'idle'): Promise<void> {
  if (presence.status === status) return
  presence = { status, since: await $.clock.now() }
  announce($)
}

// A turn that dies on an error rests as one that ended well does, and the only word of it is in its own window: the others are told.
// `isLimit`: with the quota used up too, that is what stopped it. On usage credits work goes on past it, and can fail for any other reason.
export async function noteFailure($: EngineInterface, hasFailed: boolean, isLimit = false): Promise<void> {
  if (!hasFailed && failedAt === null) return
  failedAt = hasFailed ? await $.clock.now() : null
  freeAt = undefined
  mayBeQuota = hasFailed && isLimit
  announce($)
}

export async function tellOthers($: EngineInterface): Promise<void> {
  if (!isPresent) return
  const { status, since } = presence
  // one that failed rests, and tells of it as of a wait: an older version of the mod knows no other word, and it is stopped as well
  const stoppedAt = status === 'idle' ? failedAt : null
  if (status === 'idle' && stoppedAt === null) return leaveOthers($)
  try {
    const now = await $.clock.now()
    const key = `${PEER_PREFIX}${await $.session.id()}`
    if (mayBeQuota && stoppedAt !== null && now - stoppedAt < SETTLED_MS) {
      const full = freedLast((await readReading($))?.windows ?? [])
      freeAt = full ? resetTime(full) : undefined
    }
    const root = await $.session.root()
    const peer: Peer = {
      at: now,
      name: clean(root.split(/[\\/]/).filter(Boolean).pop() ?? ''),
      place: placeOf(root),
      model: (await readReading($))?.model ?? null,
      status: status === 'busy' ? 'busy' : 'waiting',
      since: stoppedAt ?? since,
      doing: mainTurn.doing && { tool: mainTurn.doing.tool, target: mainTurn.doing.isPrivate ? '' : shortTarget(mainTurn.doing.target) },
      isInTurn: mainTurn.isOpen,
      agents: agentsOf(await readWork($)).length,
      ...(stoppedAt === null ? {} : { failedAt: stoppedAt, ...(freeAt === undefined ? {} : { freeAt }) }),
    }
    if (announced?.key === key && isSamePeer(announced.peer, peer) && Math.abs(now - announced.peer.at) < HEARTBEAT_MS) return
    if (announced && announced.key !== key) await $.store.delete(announced.key)
    announced = { key, peer }
    await $.store.set(key, peer)
    // it left while this was on its way
    if (announced === null) await $.store.delete(key)
  } catch {
    // the others do without
  }
}

export async function leaveOthers($: EngineInterface): Promise<void> {
  failedAt = null
  announceTimer?.cancel()
  announceTimer = null
  if (!announced) return
  const { key } = announced
  announced = null
  try {
    await $.store.delete(key)
  } catch {
    // it goes silent, and they drop it
  }
}

// A menu the person opened waits for no answer.
export const toStatus = (state: SessionState | undefined): SessionState['status'] =>
  state?.status === 'waiting' && state.waitingFor === 'dialog open' ? (mainTurn.isOpen ? 'busy' : 'idle') : (state?.status ?? 'idle')

// The band tells which of the others wait for the person, with no rows open.
export async function watchPeers($: EngineInterface): Promise<void> {
  if (!(await readIsOff($))) await readPeers($)
}

// At each turn of the timer: a look at the others, or none while there is nobody to look at.
export async function keepWatch($: EngineInterface): Promise<void> {
  // by the time gone since, and not by the turns: a machine that slept looks as soon as it wakes. Half a turn is for a timer that comes early
  const isRecent = lookedAt !== null && Math.abs((await $.clock.now()) - lookedAt) < ALONE_MS - WATCH_MS / 2
  if (quietTurns >= QUIET_TURNS && isRecent) return
  quietTurns += 1
  await watchPeers($)
}

let waitedFor = 0
async function placeHere($: EngineInterface): Promise<string | null> {
  try {
    return placeOf(await $.session.root())
  } catch {
    return null
  }
}

export async function readPeers($: EngineInterface): Promise<Peer[]> {
  try {
    const now = await $.clock.now()
    const mine = `${PEER_PREFIX}${await $.session.id()}`
    const names = (await $.store.keys()).filter(one => one.startsWith(PEER_PREFIX) && one !== mine)
    const peers = livePeers(await Promise.all(names.map(async one => readPeer(await $.store.get(one)))), now)
    lookedAt = now
    if (peers.length > 0) quietTurns = 0
    const waiters = waitersOf(peers, now, freedLast((await readReading($))?.windows ?? []) !== null)
    const before = await readWaiters($)
    if (JSON.stringify(before) !== JSON.stringify(waiters)) await changeWaiters($, () => waiters)
    if (chosen.isAnimated && waiters.length > before.length) await play($, { kind: 'glint', id: 'waiting', startedAt: now })
    const near = neighborsOf(peers, await placeHere($))
    if ((await readNeighbors($)) !== near) await changeNeighbors($, () => near)
    // how long they have waited moves by the minute, and nothing else draws a band at rest
    const minute = Math.floor(Math.max(0, ...waiters.map(one => now - one.since)) / 60_000)
    if (minute !== waitedFor) await changeTick($, n => (n + 1) % 1_000_000)
    waitedFor = minute
    return peers
  } catch {
    return []
  }
}
