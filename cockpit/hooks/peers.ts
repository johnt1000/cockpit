import type { Peer, Waiter } from '../types'
import { isAhead } from './band'

// Pure logic of what the open sessions of this machine tell each other. Claude Code gives a mod no list of them,
// so each one writes a line about itself while it works, waits or stands stopped by a response that failed, and takes it away when it
// rests or ends.

export const PEER_PREFIX = 'live:'
export const HEARTBEAT_MS = 25_000
// a session that was killed cannot take its line away: with no word for this long, it does not count
const SILENT_MS = 75_000
const TARGET_MAX = 60

export const shortTarget = (text: string): string => [...text].slice(0, TARGET_MAX).join('')

// A session that failed counts on the band for this long. After that it was left so, and only its row tells of it.
const FAILED_MS = 30 * 60_000

// What the store holds was written by some version of this mod, not necessarily this one.
export function readPeer(value: unknown): Peer | null {
  const one = value as Partial<Peer> | null | undefined
  if (typeof one !== 'object' || one === null) return null
  const isWhole =
    typeof one.at === 'number' &&
    typeof one.since === 'number' &&
    typeof one.name === 'string' &&
    typeof one.agents === 'number' &&
    (one.model === null || typeof one.model === 'string') &&
    (one.status === 'busy' || one.status === 'waiting') &&
    (one.failedAt === undefined || typeof one.failedAt === 'number') &&
    (one.place === undefined || typeof one.place === 'string') &&
    (one.freeAt === undefined || typeof one.freeAt === 'number') &&
    (one.doing === null || (typeof one.doing?.tool === 'string' && typeof one.doing.target === 'string'))
  return isWhole ? (one as Peer) : null
}

export const isSilent = (peer: Peer | null, now: number): boolean => peer === null || now - peer.at > SILENT_MS || isAhead(peer.at, now)

// The same news, whenever it was written.
export const isSamePeer = (a: Peer, b: Peer): boolean => JSON.stringify({ ...a, at: 0 }) === JSON.stringify({ ...b, at: 0 })

// One the quota stopped waits for nobody until that is back, and then Claude Code goes on by itself, within a minute or two. Still stopped some
// time after that, it waits for the person as any other: that was turned off or cancelled, or the machine slept over it.
const GOES_ON_MS = 5 * 60_000
export const isHeld = (one: Peer, now: number): boolean => one.freeAt !== undefined && now < one.freeAt + GOES_ON_MS

// The sessions stopped until the person acts, for the band. With the quota used up a failure is no news: the band says until when.
export const waitersOf = (peers: readonly Peer[], now: number, isSpent: boolean): Waiter[] =>
  peers
    .filter(one => {
      const since = one.freeAt === undefined ? one.failedAt : one.freeAt + GOES_ON_MS
      return one.status === 'waiting' && (since === undefined || (!isSpent && !isHeld(one, now) && now - since < FAILED_MS))
    })
    .map(({ name, since }) => ({ name, since }))

// A folder by a number made of its path: two sessions in one have the same, and it says nothing else of it.
export function placeOf(root: string): string {
  let hash = 0x811c9dc5
  for (const c of root.replace(/[\\/]+$/, '')) hash = Math.imul(hash ^ (c.codePointAt(0) ?? 0), 0x01000193) >>> 0
  return hash.toString(36)
}

// How many others are at work in that very folder.
export const neighborsOf = (peers: readonly Peer[], place: string | null): number => peers.filter(one => place !== null && one.place === place && one.status === 'busy').length

// Those that wait for the person first, then the ones that failed; the rest by how long they have been at it.
export function livePeers(all: readonly (Peer | null)[], now: number): Peer[] {
  const rank = (one: Peer) => (one.status !== 'waiting' ? 2 : one.failedAt === undefined ? 0 : 1)
  return all.filter((one): one is Peer => one !== null && !isSilent(one, now)).sort((a, b) => rank(a) - rank(b) || a.since - b.since)
}
