import type { Call, JobKind, Peer, PeerJob, Waiter } from '../types'
import { isAhead } from './band'

// Pure logic of what the open sessions of this machine tell each other. Claude Code gives a mod no list of them,
// so each one writes a line about itself while it works, waits, stands stopped by a response that failed or has one the person has not seen, and
// takes it away when it rests or ends.

export const PEER_PREFIX = 'live:'
export const HEARTBEAT_MS = 25_000
// a session that was killed cannot take its line away: with no word for this long, it does not count
const SILENT_MS = 75_000
const TARGET_MAX = 60
const KINDS: readonly JobKind[] = ['agent', 'shell', 'monitor', 'workflow', 'task']

export const shortTarget = (text: string): string => [...text].slice(0, TARGET_MAX).join('')

// A session that failed counts on the band for this long. After that it was left so, and only its row tells of it.
const FAILED_MS = 30 * 60_000
// One that finished says so for as long, or until the person is back at it.
export const FINISHED_MS = 30 * 60_000
// and for less where the terminal does not say whether the person is there: they may have been back, with nothing to tell of it
export const GUESSED_MS = 10 * 60_000

// What it has at work, or undefined with any of it not whole: its entries point at one another by where they stand. A kind a later version
// may have is a task.
function readJobs(value: unknown): PeerJob[] | undefined {
  if (!Array.isArray(value)) return undefined
  const isNumber = (one: unknown) => one === undefined || typeof one === 'number'
  const isWhole = value.every((one: Partial<PeerJob> | null) =>
    typeof one === 'object' && one !== null && typeof one.kind === 'string' && typeof one.label === 'string' && (one.model === undefined || typeof one.model === 'string') && [one.since, one.over, one.begun, one.flow].every(isNumber))
  return isWhole ? (value as PeerJob[]).map(one => (KINDS.includes(one.kind) ? one : { ...one, kind: 'task' })) : undefined
}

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
    (one.status === 'busy' || one.status === 'waiting' || one.status === 'finished') &&
    (one.failedAt === undefined || typeof one.failedAt === 'number') &&
    (one.place === undefined || typeof one.place === 'string') &&
    (one.freeAt === undefined || typeof one.freeAt === 'number') &&
    (one.doing === null || (typeof one.doing?.tool === 'string' && typeof one.doing.target === 'string'))
  if (!isWhole) return null
  // what a later version may call it says nothing here, and the session waits all the same
  const { asks, work, ...rest } = one as Peer
  const jobs = readJobs(work)
  return { ...rest, ...(asks === 'permission' || asks === 'answer' ? { asks } : {}), ...(jobs ? { work: jobs } : {}) }
}

// What a session waits for, as Claude Code names it. The names it has are for its own screen: the others get one of two words, or none.
const ASKS: Partial<Record<string, Peer['asks']>> = { 'permission prompt': 'permission', 'sandbox request': 'permission', 'input needed': 'answer', 'goal proposal': 'answer' }
export const asksOf = (waitingFor: string | undefined): Peer['asks'] => (waitingFor === undefined ? undefined : ASKS[waitingFor])

export const isSilent = (peer: Peer | null, now: number): boolean => peer === null || now - peer.at > SILENT_MS || isAhead(peer.at, now)

// The same news, whenever it was written.
export const isSamePeer = (a: Peer, b: Peer): boolean => JSON.stringify({ ...a, at: 0 }) === JSON.stringify({ ...b, at: 0 })

// One the quota stopped waits for nobody until that is back, and then Claude Code goes on by itself, within a minute or two. Still stopped some
// time after that, it waits for the person as any other: that was turned off or cancelled, or the machine slept over it.
const GOES_ON_MS = 5 * 60_000
export const isHeld = (one: Peer, now: number): boolean => one.freeAt !== undefined && now < one.freeAt + GOES_ON_MS

// What a session has for the person, or null for nothing. One held by the quota has nothing until that is back, and then waits as any other.
export const callOf = (one: Peer, now: number): Call | null =>
  one.status === 'finished' ? 'finished' : one.status !== 'waiting' || isHeld(one, now) ? null : one.failedAt !== undefined && one.freeAt === undefined ? 'failed' : 'waiting'

// The most pressing first.
export const CALLS: readonly Call[] = ['waiting', 'failed', 'finished']
export const CALL_SIGNS: Record<Call, string> = { waiting: '◆', failed: '✗', finished: '✓' }

// Those with something for the person, for the band, which has room for one kind: the most pressing there is. The others are in the rows. With the
// quota used up a failure is no news: the band says until when.
export function waitersOf(peers: readonly Peer[], now: number, isSpent: boolean): Waiter[] {
  const all = peers.flatMap((one): Waiter[] => {
    const call = callOf(one, now)
    if (call === null) return []
    const stoppedAt = one.freeAt === undefined ? one.failedAt : one.freeAt + GOES_ON_MS
    const isOld = call === 'finished' ? now - one.since >= FINISHED_MS : stoppedAt !== undefined && (isSpent || now - stoppedAt >= FAILED_MS)
    return isOld ? [] : [{ name: one.name, since: one.since, call }]
  })
  const first = CALLS.find(call => all.some(one => one.call === call))
  return all.filter(one => one.call === first)
}

// A number made of a text: the same for the same one, and it says nothing else of it.
export function printOf(text: string): string {
  let hash = 0x811c9dc5
  for (const c of text) hash = Math.imul(hash ^ (c.codePointAt(0) ?? 0), 0x01000193) >>> 0
  return hash.toString(36)
}

// Claude Code makes its worktrees inside the project they are of, and the name of one says nothing of which project that is: both are told.
const WORKTREE = /([^\\/]+)[\\/]\.claude[\\/]worktrees[\\/]([^\\/]+)[\\/]*$/

// What a session goes by: the folder of its project and, in a worktree, `project/worktree`.
export function sessionName(root: string): string {
  const made = WORKTREE.exec(root)
  return made ? `${made[1]}/${made[2]}` : (root.split(/[\\/]/).filter(Boolean).pop() ?? '')
}

// With no room for both, the worktree tells where to look.
export const shortName = (name: string): string => name.slice(name.lastIndexOf('/') + 1)

// A folder by the number of its path: two sessions in one have the same.
export const placeOf = (root: string): string => printOf(root.replace(/[\\/]+$/, ''))

// One with only something left running, as a server: it changes no file of its folder.
const isOnlyLeft = (one: Peer): boolean => !one.isInTurn && one.agents === 0 && (one.work?.length ?? 0) > 0 && (one.work ?? []).every(job => job.kind !== 'workflow' || job.isPaused === true)

// How many others are at work in that very folder.
export const neighborsOf = (peers: readonly Peer[], place: string | null): number => peers.filter(one => place !== null && one.place === place && one.status === 'busy' && !isOnlyLeft(one)).length

// Those that wait for the person first, then the ones that failed and those that finished; the rest by how long they have been at it.
export function livePeers(all: readonly (Peer | null)[], now: number): Peer[] {
  const rank = (one: Peer): number => {
    const call = callOf(one, now)
    return call !== null ? CALLS.indexOf(call) : one.status === 'waiting' ? 3 : 4
  }
  return all.filter((one): one is Peer => one !== null && !isSilent(one, now)).sort((a, b) => rank(a) - rank(b) || a.since - b.since)
}
