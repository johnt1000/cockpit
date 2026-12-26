import type { EngineInterface } from 'claude-code'

import type { Detail, Lens } from '../../types'
import { isCut, limitsOf } from '../band'
import { grownLens, grownSince, imageExcess, lensOf, lensTotal, NO_LENS, toolsSince } from '../lens'
import { comingWakes } from '../wake'
import { isSamePeer } from '../peers'
import { doneOf, overOf } from '../work'
import { isAwake } from './clock'
import { syncAgents } from './crew'
import { forgetRise, measureSpend, SPEND_MS } from './ledger'
import { isPresent, noteReturn, PEERS_EVERY, readPeers } from './others'
import { aside, changeDetail, changeTick, gauge, liveTarget, mainTurn, readDetail, readIsOff, readReading, readTurns, readWork } from './state'
import type { Timer } from './state'

// The rows under the band: opening them, keeping them up with what happens, and closing them.

const MINUTE_MS = 60_000
let detailTimer: Timer | null = null
// counts openings and closings, so a measurement that comes back late changes nothing
let detailTurn = 0
let refreshTurn = 0
let opening: Detail['kind'] | null = null

// the parts of the context as the last response began
let base: Lens | null = null
let baseTurn = 0
export function forgetLens(): void {
  baseTurn += 1
  base = null
}

// A response begins: what its rows tell to have grown is counted from here, whether they are open or not.
export async function markLens($: EngineInterface): Promise<void> {
  forgetLens()
  if (!isPresent || (await readIsOff($))) return
  const turn = baseTurn
  const target = liveTarget()
  const { said } = gauge
  const isFirst = target === null && !(await readReading($))?.context
  const lens = isFirst ? NO_LENS : await measureLens($)
  if (lens && turn === baseTurn) base = isFirst ? lens : grownLens(lens, target ?? lensTotal(lens), said)
}

export async function closeDetail($: EngineInterface, kind?: Detail['kind']): Promise<void> {
  const open = await readDetail($)
  if (kind && open && open.kind !== kind) return
  detailTurn += 1
  opening = null
  detailTimer?.cancel()
  detailTimer = null
  forgetRise()
  if (open) await changeDetail($, () => null)
}

// Goes over the conversation for the length of its images, and keeps nothing else.
async function measureImages($: EngineInterface): Promise<Map<string, number>> {
  try {
    const messages = await $.session.messages({ as: 'api' })
    return imageExcess(Array.isArray(messages) ? messages : [])
  } catch {
    return new Map()
  }
}

async function measureLens($: EngineInterface): Promise<Lens | null> {
  try {
    const lens = lensOf((await $.session.usage({ breakdown: 'summary' })).context.breakdown, await measureImages($))
    const data = await readReading($)
    if (!lens || !data?.context || gauge.compactions > 0) return null
    // what the band counts and the breakdown does not have yet is the last reply
    const missing = Math.max(0, (liveTarget() ?? data.context.tokens) - lensTotal(lens))
    // the rows are of the window in force, as the count on the band
    const { contextLimit, compactAt } = limitsOf(data)
    if (base && lensTotal(lens) < lensTotal(base)) base = null
    return { ...lens, ...(base ? { grew: grownSince(lens, base), tops: { ...lens.tops, tools: toolsSince(lens, base) } } : {}), window: contextLimit ? lens.window : data.context.window, compactAt: compactAt ?? null, said: gauge.said - missing }
  } catch {
    return null
  }
}

async function measureDetail($: EngineInterface, kind: Detail['kind']): Promise<Detail | null> {
  if (kind === 'work') return { kind, peers: await readPeers($) }
  if (kind === 'context') {
    const lens = await measureLens($)
    return lens && { kind, lens }
  }
  const spend = await measureSpend($)
  return spend && { kind, spend }
}

// Opens the rows of one item in place of another's, or closes them. What cannot be measured stays closed.
export async function toggleDetail($: EngineInterface, kind: Detail['kind']): Promise<void> {
  // whoever opens them is at this session
  aside(noteReturn($))
  if ((await readDetail($))?.kind === kind) return closeDetail($)
  detailTurn += 1
  // asked for twice before it could open: the second one takes it back
  if (opening === kind) {
    opening = null
    return
  }
  opening = kind
  const turn = detailTurn
  // whoever opens the rows of what is at work finds all of it there
  if (kind === 'work') await syncAgents($)
  const next = await measureDetail($, kind)
  if (turn !== detailTurn) return
  opening = null
  if (!next) return
  detailTimer?.cancel()
  detailTimer = null
  await changeDetail($, held => (turn === detailTurn ? next : held))
  // closed again while they were put in place, when there was nothing yet to close
  if (turn !== detailTurn) return void (await changeDetail($, held => (held?.kind === kind ? null : held)))
  // the times of the agents move by themselves, with the animations off too; other sessions write when they please
  if (kind === 'work') {
    emptyFor = 0
    let seconds = 0
    detailTimer = $.clock.every(1_000, () => {
      seconds += 1
      aside(followWork($, seconds % PEERS_EVERY === 0))
    })
  } else if (kind === 'spend') {
    detailTimer = $.clock.every(SPEND_MS, () => {
      aside(refreshDetail($))
    })
  } else {
    // how long ago the cache was written again is told by the minute, and nothing else draws a band at rest
    detailTimer = $.clock.every(MINUTE_MS, () => {
      aside(changeTick($, n => (n + 1) % 1_000_000))
    })
  }
}

// Rows with nothing left to tell close by themselves, after long enough to read that there is nothing. What the agents of the last message took
// is still to be read, however long they have been over: the next message takes it along.
const EMPTY_S = 5
let emptyFor = 0
async function followWork($: EngineInterface, isRead: boolean): Promise<void> {
  const open = await readDetail($)
  if (open?.kind !== 'work') return
  const one = await readWork($)
  const now = await $.clock.now()
  const isEmpty = !mainTurn.isOpen && one.jobs.length + one.failed.length + doneOf(one, now).length + comingWakes((await readReading($))?.wakes, now).length + open.peers.length + (one.watches ?? 0) === 0 && !overOf(one, await readTurns($), now)
  emptyFor = isEmpty ? emptyFor + 1 : 0
  if (emptyFor >= EMPTY_S) return closeDetail($, 'work')
  // one drawing a second: with the animations on, their clock has it, and the others are drawn here only as they change
  if (!isAwake()) return isRead ? refreshDetail($) : void (await changeTick($, n => (n + 1) % 1_000_000))
  if (!isRead) return
  const peers = await readPeers($)
  const isSame = peers.length === open.peers.length && peers.every((one, i) => isSamePeer(one, open.peers[i] ?? one))
  if (!isSame) await changeDetail($, held => (held?.kind === 'work' ? { ...held, peers } : held))
}

export async function refreshDetail($: EngineInterface): Promise<void> {
  const kind = (await readDetail($))?.kind
  if (!kind) return
  const turn = detailTurn
  refreshTurn += 1
  const mine = refreshTurn
  const next = await measureDetail($, kind)
  // of two measurements under way, the one asked for last is the one to keep
  // closed by the person in the meantime, up to the very moment it is written, they stay closed
  if (next && mine === refreshTurn) await changeDetail($, held => (turn === detailTurn && held?.kind === kind ? next : held))
}

// The tokens the open rows add up to, or null with those of the context closed.
export async function lensOnShow($: EngineInterface): Promise<number | null> {
  const open = await readDetail($)
  return open?.kind === 'context' ? lensTotal(open.lens) : null
}

// After a compaction the rows stay open, on what is left. Claude Code puts the shorter conversation in place once the hook has returned,
// so a measurement that still finds the one of `before` is tried again.
const SHORTER_MS = 500
const SHORTER_TRIES = 10
export function followCompaction($: EngineInterface, before: number, tries = 1): void {
  $.clock.after(SHORTER_MS, () => {
    aside((async () => {
      const open = await readDetail($)
      // closed by the person, or measured by the reading that came meanwhile
      if (open?.kind !== 'context' || gauge.compactions > 0 || isCut(lensTotal(open.lens), before)) return
      const turn = detailTurn
      const lens = await measureLens($)
      if (turn !== detailTurn) return
      const isLast = tries >= SHORTER_TRIES
      if (lens && (isLast || isCut(lensTotal(lens), before))) await changeDetail($, held => (turn === detailTurn && held?.kind === 'context' ? { kind: 'context', lens } : held))
      else if (!isLast) followCompaction($, before, tries + 1)
      // with no figure on the band the rows wait for one, as it does
      else if ((await readReading($))?.context) await closeDetail($, 'context')
    })())
  })
}

// The rows of what each model used follow each request as it ends, of the conversation or of an agent.
export function followSpend($: EngineInterface): void {
  aside((async () => {
    if ((await readDetail($))?.kind === 'spend') await refreshDetail($)
  })())
}
