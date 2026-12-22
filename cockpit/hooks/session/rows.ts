import type { EngineInterface } from 'claude-code'

import type { Detail, Lens } from '../../types'
import { imageExcess, lensOf } from '../lens'
import { doneOf } from '../work'
import { forgetRise, measureSpend, SPEND_MS } from './ledger'
import { PEERS_EVERY, readPeers } from './others'
import { aside, changeDetail, changeTick, gauge, readDetail, readReading, readWork } from './state'
import type { Timer } from './state'

// The rows under the band: opening them, keeping them up with what happens, and closing them.

let detailTimer: Timer | null = null
// counts openings and closings, so a measurement that comes back late changes nothing
let detailTurn = 0
let refreshTurn = 0
let opening: Detail['kind'] | null = null

export async function closeDetail($: EngineInterface, kind?: Detail['kind']): Promise<void> {
  const open = await readDetail($)
  if (kind && open && open.kind !== kind) return
  detailTurn += 1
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
    const open = lensOf((await $.session.usage({ breakdown: 'summary' })).context.breakdown, await measureImages($))
    const data = await readReading($)
    return open && data?.context && gauge.compactions === 0 ? { ...open, compactAt: data.compactAt ?? null } : null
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
  if ((await readDetail($))?.kind === kind) return closeDetail($)
  detailTurn += 1
  // asked for twice before it could open: the second one takes it back
  if (opening === kind) {
    opening = null
    return
  }
  opening = kind
  const turn = detailTurn
  const next = await measureDetail($, kind)
  if (turn !== detailTurn) return
  opening = null
  if (!next) return
  detailTimer?.cancel()
  detailTimer = null
  await changeDetail($, () => next)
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
  }
}

// Rows with nothing left to tell close by themselves, after long enough to read that there is nothing.
const EMPTY_S = 5
let emptyFor = 0
async function followWork($: EngineInterface, isRead: boolean): Promise<void> {
  const open = await readDetail($)
  if (open?.kind !== 'work') return
  const one = await readWork($)
  const isEmpty = one.jobs.length + one.failed.length + doneOf(one, await $.clock.now()).length + open.peers.length === 0
  emptyFor = isEmpty ? emptyFor + 1 : 0
  if (emptyFor >= EMPTY_S) return closeDetail($, 'work')
  await (isRead ? refreshDetail($) : changeTick($, n => (n + 1) % 1_000_000))
}

export async function refreshDetail($: EngineInterface): Promise<void> {
  const kind = (await readDetail($))?.kind
  if (!kind) return
  const turn = detailTurn
  refreshTurn += 1
  const mine = refreshTurn
  const next = await measureDetail($, kind)
  // of two measurements under way, the one asked for last is the one to keep
  if (next && turn === detailTurn && mine === refreshTurn) await changeDetail($, () => next)
}

// The rows of what each model used follow each request as it ends, of the conversation or of an agent.
export function followSpend($: EngineInterface): void {
  aside((async () => {
    if ((await readDetail($))?.kind === 'spend') await refreshDetail($)
  })())
}
