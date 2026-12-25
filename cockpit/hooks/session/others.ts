import type { EngineInterface, SessionState } from 'claude-code'

import type { Peer } from '../../types'
import { freedLast } from '../band'
import { resetTime } from '../pace'
import { asksOf, callOf, FINISHED_MS, GUESSED_MS, HEARTBEAT_MS, isSamePeer, isSilent, livePeers, neighborsOf, PEER_PREFIX, placeOf, readPeer, shortTarget, waitersOf } from '../peers'
import { comingWakes } from '../wake'
import { agentsOf, clean, publishedWork, runningSince } from '../work'
import { play } from './clock'
import { focusOf } from './focus'
import { aside, changeNeighbors, changeTick, changeWaiters, chosen, mainTurn, readIsOff, readNeighbors, readReading, readWaiters, readWork } from './state'
import type { Timer } from './state'

// What the sessions of this machine tell each other, through the store: this one writes its line, and reads those of the others.

export const PEERS_EVERY = 3
export const WATCH_MS = 5_000
// With no other session about, the store is read this often: a look goes to the disk, and there is most often nobody to find.
const ALONE_MS = 10_000
// How many turns of the timer go by with nobody seen before it slows down. A line is taken away between two turns of its session, and once the
// machine has slept every line is too old to count until its session renews it.
const QUIET_TURNS = 12
let quietTurns = QUIET_TURNS
let lookedAt: number | null = null
const ANNOUNCE_MS = 2_000
// what this session says of itself; one with no one at the keyboard says nothing
export let isPresent = false
let presence: { status: 'busy' | 'waiting' | 'idle'; since: number; asks?: Peer['asks'] } = { status: 'idle', since: 0 }
// when the last response of the conversation failed, until something new is asked of it
let failedAt: number | null = null
// with the quota used up it is that, and no error, that stopped it: when it comes back. The reading that says so can come after the failure, as
// in the first turn of a session, so it is looked for as the others are told, and not long after
let freeAt: number | undefined
let mayBeQuota = false
const SETTLED_MS = 10_000
// a response that ended well, until it is known whether the person saw it end: since when the session was at work on it
let ending: { from: number } | null = null
// when that was with the person elsewhere, until they are back
let finishedAt: number | null = null
// whether that they were elsewhere is a guess, where the terminal does not say
let isGuessed = false
// when they were last known to be here: they wrote, answered a question or opened the rows
let seenAt = 0
// where the terminal does not say whether the person is at it, one that took less than this was most likely waited for
const LONG_MS = 60_000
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
    else if (peer.status === 'finished') [finishedAt, isGuessed] = [peer.since, (await focusOf($)) === 'unknown']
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

export async function setPresence($: EngineInterface, state: SessionState | undefined): Promise<void> {
  const status = toStatus(state)
  const asks = status === 'waiting' ? asksOf(state?.waitingFor) : undefined
  if (presence.status === status && presence.asks === asks) return
  const was = presence
  const now = await $.clock.now()
  presence = { status, since: was.status === status ? was.since : now, asks }
  announce($)
  // only the person answers
  if (was.status === 'waiting' && status !== 'waiting') await noteReturn($)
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

// A turn is over. One that ended well may have done so with nobody there to see it.
export function noteEnding($: EngineInterface, isWell: boolean): void {
  // with agents, a workflow or a monitor left at work it goes on with what they bring, and all of it is one
  ending = isWell ? { from: ending?.from ?? mainTurn.startedAt } : null
  if (!isWell) finishedAt = null
  announce($)
}

// The person is at this session.
export async function noteReturn($: EngineInterface): Promise<void> {
  seenAt = await $.clock.now()
  if (ending === null && finishedAt === null) return
  ending = null
  finishedAt = null
  announce($)
}

// The conversation gives way to another one: how it ended is no news of that.
export function forgetEnding(): void {
  ending = null
}

// Whether the person was elsewhere as the session came to rest. One already told as finished, which a wake-up or a notice had go on, still is.
// One that goes on by itself has not finished: it waits for what it started, or comes back round after round. A command left running, such as a
// server, is no such thing, and neither is a wake-up that comes once.
async function judgeEnding($: EngineInterface, now: number): Promise<void> {
  const mine = ending
  if (mine === null) return
  if ((await readWork($)).jobs.some(job => job.kind !== 'shell') || comingWakes((await readReading($))?.wakes, now).some(one => one.isRecurring || one.isLoop)) {
    finishedAt = null
    return
  }
  const focus = await focusOf($)
  // the person wrote meanwhile
  if (ending !== mine) return
  ending = null
  const isSeen = focus === 'focused' || (focus === 'unknown' && finishedAt === null && now - Math.max(mine.from, seenAt) < LONG_MS)
  finishedAt = isSeen ? null : now
  isGuessed = focus === 'unknown'
}

export async function tellOthers($: EngineInterface): Promise<void> {
  if (!isPresent) return
  const { status, since, asks } = presence
  // one that failed rests, and tells of it as of a wait: an older version of the mod knows no other word, and it is stopped as well
  const stoppedAt = status === 'idle' ? failedAt : null
  // since when something has been left running, as a server, where that is all there is to tell: it is at work all the same
  let leftSince: number | null = null
  if (status === 'idle' && stoppedAt === null) {
    try {
      const now = await $.clock.now()
      await judgeEnding($, now)
      if (finishedAt !== null && now - finishedAt >= (isGuessed ? GUESSED_MS : FINISHED_MS)) finishedAt = null
    } catch {
      finishedAt = null
    }
    if (finishedAt === null) {
      try {
        leftSince = runningSince(await readWork($), await $.clock.now())
      } catch {
        leftSince = null
      }
    }
    // at work again meanwhile: what tells of that is on its way
    if (presence.status !== status) return
    if (finishedAt === null && leftSince === null) return leaveOthers($)
  }
  const overAt = status === 'idle' && stoppedAt === null ? finishedAt : null
  try {
    const now = await $.clock.now()
    const key = `${PEER_PREFIX}${await $.session.id()}`
    if (mayBeQuota && stoppedAt !== null && now - stoppedAt < SETTLED_MS) {
      const full = freedLast((await readReading($))?.windows ?? [])
      freeAt = full ? resetTime(full) : undefined
    }
    const root = await $.session.root()
    const work = await readWork($)
    const beside = publishedWork(work, now)
    const peer: Peer = {
      at: now,
      name: clean(root.split(/[\\/]/).filter(Boolean).pop() ?? ''),
      place: placeOf(root),
      model: (await readReading($))?.model ?? null,
      status: overAt !== null ? 'finished' : status === 'busy' || leftSince !== null ? 'busy' : 'waiting',
      since: stoppedAt ?? overAt ?? leftSince ?? since,
      doing: mainTurn.doing && { tool: mainTurn.doing.tool, target: mainTurn.doing.isPrivate ? '' : shortTarget(mainTurn.doing.target) },
      isInTurn: mainTurn.isOpen,
      agents: agentsOf(work).length,
      ...(beside.length ? { work: beside } : {}),
      ...(status === 'waiting' && asks ? { asks } : {}),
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
  finishedAt = null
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
const toStatus = (state: SessionState | undefined): SessionState['status'] =>
  state?.status === 'waiting' && state.waitingFor === 'dialog open' ? (mainTurn.isOpen ? 'busy' : 'idle') : (state?.status ?? 'idle')

// The band tells which of the others wait for the person, with no rows open.
export async function watchPeers($: EngineInterface): Promise<void> {
  if (!(await readIsOff($))) await readPeers($)
}

// At each turn of the timer: a look at the others, or none while there is nobody to look at.
export async function keepWatch($: EngineInterface): Promise<void> {
  if (finishedAt !== null && (await focusOf($)) === 'focused') await noteReturn($)
  // by the time gone since, and not by the turns: a machine that slept looks as soon as it wakes. Half a turn is for a timer that comes early
  const isRecent = lookedAt !== null && Math.abs((await $.clock.now()) - lookedAt) < ALONE_MS - WATCH_MS / 2
  if (quietTurns >= QUIET_TURNS && isRecent) return
  quietTurns += 1
  await watchPeers($)
}

let waitedFor = 0
// those a light has crossed the band for
let lit = new Set<string>()
// and when it last did for each that finished
const litAt = new Map<string, number>()
const CALM_MS = 10 * 60_000
const nameOf = ({ name, since, call }: { name: string; since: number; call: string | null }): string => `${call} ${since} ${name}`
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
    // one uncovered as a more pressing one leaves has had its light, unless it came meanwhile
    // a session that ends round after round is one piece of news, and not one at each of them
    const isAgain = ({ name, call }: { name: string; call: string | null }): boolean => call === 'finished' && now - (litAt.get(name) ?? Number.NEGATIVE_INFINITY) < CALM_MS
    const isNew = waiters.some(one => !lit.has(nameOf(one)) && !isAgain(one))
    for (const one of waiters) if (one.call === 'finished' && !lit.has(nameOf(one))) litAt.set(one.name, now)
    lit = new Set([...waiters.map(nameOf), ...peers.map(one => nameOf({ ...one, call: callOf(one, now) })).filter(one => lit.has(one))])
    if (chosen.isAnimated && isNew) await play($, { kind: 'glint', id: 'waiting', startedAt: now })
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
