import type { Peer } from '../types'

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
    (one.doing === null || (typeof one.doing?.tool === 'string' && typeof one.doing.target === 'string'))
  return isWhole ? (one as Peer) : null
}

export const isSilent = (peer: Peer | null, now: number): boolean => peer === null || now - peer.at > SILENT_MS

// The same news, whenever it was written.
export const isSamePeer = (a: Peer, b: Peer): boolean => JSON.stringify({ ...a, at: 0 }) === JSON.stringify({ ...b, at: 0 })

// The sessions stopped until the person acts, for the band. With the quota used up a failure is no news: the band says until when.
export const waitersOf = (peers: readonly Peer[], now: number, isSpent: boolean): string[] =>
  peers.filter(one => one.status === 'waiting' && (one.failedAt === undefined || (!isSpent && now - one.failedAt < FAILED_MS))).map(one => one.name)

// Those that wait for the person first, then the ones that failed; the rest by how long they have been at it.
export function livePeers(all: readonly (Peer | null)[], now: number): Peer[] {
  const rank = (one: Peer) => (one.status !== 'waiting' ? 2 : one.failedAt === undefined ? 0 : 1)
  return all.filter((one): one is Peer => one !== null && !isSilent(one, now)).sort((a, b) => rank(a) - rank(b) || a.since - b.since)
}
