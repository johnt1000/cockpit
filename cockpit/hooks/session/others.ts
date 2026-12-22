import type { EngineInterface, SessionState } from 'claude-code'

import type { Peer } from '../../types'
import { freedLast } from '../band'
import { HEARTBEAT_MS, isSamePeer, livePeers, PEER_PREFIX, readPeer, shortTarget, waitersOf } from '../peers'
import { agentsOf, clean } from '../work'
import { aside, changeWaiters, mainTurn, readIsOff, readReading, readWaiters, readWork } from './state'
import type { Timer } from './state'

// What the sessions of this machine tell each other, through the store: this one writes its line, and reads those of the others.

export const PEERS_EVERY = 3
export const WATCH_MS = 5_000
const ANNOUNCE_MS = 2_000
// what this session says of itself; one with no one at the keyboard says nothing
export let isPresent = false
let presence: { status: 'busy' | 'waiting' | 'idle'; since: number } = { status: 'idle', since: 0 }
// when the last response of the conversation failed, until something new is asked of it
let failedAt: number | null = null
let announced: { key: string; peer: Peer } | null = null
let announceTimer: Timer | null = null

// Someone is at the keyboard of this session.
export function arrive(): void {
  isPresent = true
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
export async function noteFailure($: EngineInterface, hasFailed: boolean): Promise<void> {
  if (!hasFailed && failedAt === null) return
  failedAt = hasFailed ? await $.clock.now() : null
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
    const peer: Peer = {
      at: now,
      name: clean((await $.session.root()).split(/[\\/]/).filter(Boolean).pop() ?? ''),
      model: (await readReading($))?.model ?? null,
      status: status === 'busy' ? 'busy' : 'waiting',
      since: stoppedAt ?? since,
      doing: mainTurn.doing && { tool: mainTurn.doing.tool, target: mainTurn.doing.isPrivate ? '' : shortTarget(mainTurn.doing.target) },
      isInTurn: mainTurn.isOpen,
      agents: agentsOf(await readWork($)).length,
      ...(stoppedAt === null ? {} : { failedAt: stoppedAt }),
    }
    if (announced?.key === key && isSamePeer(announced.peer, peer) && now - announced.peer.at < HEARTBEAT_MS) return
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

export async function readPeers($: EngineInterface): Promise<Peer[]> {
  try {
    const now = await $.clock.now()
    const mine = `${PEER_PREFIX}${await $.session.id()}`
    const names = (await $.store.keys()).filter(one => one.startsWith(PEER_PREFIX) && one !== mine)
    const peers = livePeers(await Promise.all(names.map(async one => readPeer(await $.store.get(one)))), now)
    const waiters = waitersOf(peers, now, freedLast((await readReading($))?.windows ?? []) !== null)
    if (JSON.stringify(await readWaiters($)) !== JSON.stringify(waiters)) await changeWaiters($, () => waiters)
    return peers
  } catch {
    return []
  }
}
