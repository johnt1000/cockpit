import type { EngineInterface } from 'claude-code'

import type { Reading, Rhythm } from '../../types'
import { contextCount, freedLast } from '../band'
import type { SceneName } from '../demo'
import type { Messages } from '../i18n'
import { dueShare, forecast, unusedShare } from '../pace'
import { comingWakes } from '../wake'
import { isPresent } from './others'
import { mayTell, tell } from './notices'
import { mainTurn, messagesFor, readNeighbors, readReading, readRhythm, readWaiters } from './state'
import { isDemoOn } from './tour'

// Each sign says once what it means, the first time it is on the band of anybody at this machine: in a notice, with the words of the demo, and
// while nothing is being answered.

const EXPLAINED_KEY = 'explained'
// what this session knows to have been said, so that the store is asked only for a sign it has not seen
const known = new Set<string>()

export function signsOn(data: Reading, rhythm: Rhythm | null, others: number, now: number, t: Messages): SceneName[] {
  const signs: SceneName[] = []
  const add = (name: SceneName, isOn: boolean): void => {
    if (isOn) signs.push(name)
  }
  const last = freedLast(data.windows)
  const isRunningOut = data.windows.some(w => forecast(w, now, rhythm).out !== null)
  // what asks for something to be done comes first
  add('spent', last !== null)
  add('pace', isRunningOut)
  add('waiting', others > 0)
  add('tight', data.context != null && contextCount(data.context, data, t).text.includes('↓'))
  add('cold', Boolean(data.coldTokens ?? data.resumedTokens))
  add('unused', data.windows.some(w => unusedShare(w, now, rhythm) !== null))
  add('wake', comingWakes(data.wakes, now).length > 0)
  add('rest', data.windows.some(w => dueShare(w, now, rhythm) !== null))
  return signs
}

export async function explain($: EngineInterface): Promise<void> {
  if (!isPresent || mainTurn.isOpen || isDemoOn()) return
  const data = await readReading($)
  if (!data) return
  const t = messagesFor(data)
  const others = (await readWaiters($)).filter(one => one.call === 'waiting').length + (await readNeighbors($))
  const left = signsOn(data, await readRhythm($), others, await $.clock.now(), t).filter(name => !known.has(name))
  if (left.length === 0 || !(await mayTell($))) return
  try {
    const held = await $.store.get(EXPLAINED_KEY, { isVersioned: true })
    const said = Array.isArray(held.value) ? held.value.filter((one): one is string => typeof one === 'string') : []
    for (const one of said) known.add(one)
    const next = left.find(name => !known.has(name))
    if (!next) return
    // two sessions at once: only the one that wrote it says it
    const { isSet } = await $.store.set(EXPLAINED_KEY, [...said, next], { ifVersion: held.version })
    if (!isSet) return
    known.add(next)
    tell($, t.demo[next])
  } catch {
    // another time
  }
}
