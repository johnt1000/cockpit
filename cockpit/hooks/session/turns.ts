import type { EngineInterface } from 'claude-code'

import type { Loop, Turns } from '../../types'
import { AGAIN_MIN, NO_TURNS, OTHER, restarted, splitUsage, unheld, withLoop, withStopped } from '../spend'
import { changeTurns, gauge, readTurns } from './state'

// The tokens since the person's last message, of the conversation and of each agent, and those of an agent since it began. In memory, where a
// row finds them at once, and in the state, which a reload leaves as it is.

type Usage = Parameters<typeof splitUsage>[0]

let turns: Turns = NO_TURNS
async function keep($: EngineInterface, next: Turns): Promise<void> {
  turns = next
  await changeTurns($, () => next)
}

// The mod is loaded, maybe in the middle of a message.
export async function takeTurns($: EngineInterface): Promise<void> {
  turns = await readTurns($)
}

// The conversation ends. `atWork`: the agents that go on beside the next one. What they took until now is no part of its message.
export async function dropTurns($: EngineInterface, atWork: ReadonlySet<string>): Promise<void> {
  await keep($, restarted(turns, id => atWork.has(id)))
}

// What an agent took that was new, since it began.
export const newOf = (id: string): number => turns.loops[id]?.all ?? 0

// The person's message opens a turn, and the count starts over with it: a command that opens none leaves it alone. One typed over a turn goes
// into it, and its tokens with those of that turn, or it waits and opens the next one, which has its lines. They are kept until that one starts.
const OPENS_MS = 60_000
let askedAt: number | null = null
let waiting: string[] = []
export async function noteAsked($: EngineInterface, text: string, isOverTurn: boolean): Promise<void> {
  if (isOverTurn) waiting.push(text.trim())
  else askedAt = await $.clock.now()
}
export async function startOver($: EngineInterface, text: string): Promise<void> {
  const isAsked = (askedAt !== null && (await $.clock.now()) - askedAt < OPENS_MS) || waiting.some(one => one !== '' && `\n${text}\n`.includes(`\n${one}\n`))
  askedAt = null
  waiting = []
  if (isAsked) await keep($, restarted(turns))
}

// Where nobody counted the request before, as in a conversation brought back, the size on the band stands for it.
function splitMain(usage: Usage): Loop {
  const held = turns.loops.main?.held
  return splitUsage(usage, held ?? gauge.anchor ?? undefined, held === undefined)
}

// A request of the conversation is over: called before the gauge takes its total.
export async function countMain($: EngineInterface, usage: Usage): Promise<Loop> {
  const one = splitMain(usage)
  await keep($, withLoop(turns, 'main', one))
  return one
}

// The cache of the conversation had to be written again. Why is only what Claude Code guesses.
export async function noteMiss($: EngineInterface, tokens: number): Promise<void> {
  if (tokens < AGAIN_MIN) return
  const at = await $.clock.now()
  let causes: string[] = []
  try {
    causes = (await $.session.usage()).promptCache?.lastMissCauses ?? []
  } catch {
    // told without a cause
  }
  await keep($, { ...turns, miss: { at, tokens, causes } })
}

// One of an agent, or of a loop the engine opened for itself: the total has both, and only an agent has a row.
export async function countAgent($: EngineInterface, id: string, usage: Usage, isAtWork: (id: string) => boolean, isAgent: boolean): Promise<void> {
  await keep($, withLoop(turns, id, splitUsage(usage, turns.loops[id]?.held), isAtWork, isAgent))
}

export async function noteStopped($: EngineInterface, id: string): Promise<void> {
  await keep($, withStopped(turns, id))
}

// A summary reads the whole conversation it is made of. `isPlaced`: it takes the place of it, and is itself in no cache yet.
export async function countSummary($: EngineInterface, usage: Usage | null | undefined, agentId: string | undefined, isPlaced: boolean): Promise<void> {
  const from = agentId ?? 'main'
  const held = turns.loops[from]?.held
  let next = turns
  if (usage) next = agentId === undefined ? withLoop(turns, OTHER, { ...splitMain(usage), held: undefined }) : withLoop(turns, agentId, { ...splitUsage(usage, held), held })
  if (isPlaced) next = { ...next, loops: { ...next.loops, [from]: { fresh: 0, again: 0, reread: 0, ...next.loops[from], held: 0 } } }
  await keep($, next)
}

// Another conversation is in place: what it holds is estimated, and the next request goes by that.
export async function forgetHeld($: EngineInterface): Promise<void> {
  // kept in any case: under another id the state has nothing of the agents that went on
  await keep($, unheld(turns))
}
