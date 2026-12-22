import type { EngineInterface } from 'claude-code'

import type { Reading } from '../../types'
import { isPlanRule, isSameModel, isSameWindow, levels, modelName } from '../band'
import { play, show } from './clock'
import { chosen, messagesFor, readReading, save } from './state'

// Changes worth showing: another model, a level that moved.

// Records the model and, when it is a different one, plays the change and says so to the caller.
export async function changeModel($: EngineInterface, model: string | null): Promise<boolean> {
  const before = await readReading($)
  if (isPlanRule(model) && before?.model) return false
  if (before?.model !== model) await save($, previous => ({ ...previous, model }))
  if (!before?.model || isPlanRule(before.model)) return false
  const t = messagesFor(before)
  const from = modelName(before.model, t)
  const to = modelName(model, t)
  if (isSameModel(from, to)) return false
  if (chosen.isAnimated) await play($, { kind: 'model', id: 'model', startedAt: await $.clock.now(), from, to })
  return true
}

// A percentage that went up counts up with its bar; a window that has reset drains and says so, with the animations off as well.
export async function playLevels($: EngineInterface, before: Reading | null, after: Reading, now: number): Promise<void> {
  const old = levels(before)
  for (const { id, percent, window } of levels(after)) {
    if (!window) continue
    const past = old.find(one => one.id === id)
    if (past?.window && percent < past.percent && !isSameWindow(past.window, window)) {
      if (chosen.isAnimated) await play($, { kind: 'level', id, startedAt: now, from: past.percent, to: percent })
      await show($, { kind: 'fresh', id, startedAt: now })
    } else if (chosen.isAnimated && Math.round(percent) > Math.round(past?.percent ?? 0)) {
      await play($, { kind: 'level', id, startedAt: now, from: past?.percent ?? 0, to: percent })
    }
  }
}
