import type { EngineInterface } from 'claude-code'

import type { Reading } from '../../types'
import { isSameWindow, levels, modelName, RISE_VISIBLE_MS } from '../band'
import { play } from './clock'
import { aside, changeTick, chosen, messagesFor, readReading, renewed, save } from './state'

// Changes worth showing: another model, a level that moved.

// Records the model and, when it is a different one, plays the change and says so to the caller.
export async function changeModel($: EngineInterface, model: string | null): Promise<boolean> {
  const before = await readReading($)
  if (!model || before?.model === model) return false
  await save($, previous => ({ ...previous, model }))
  if (!before?.model) return false
  const t = messagesFor(before)
  const from = modelName(before.model, t)
  const to = modelName(model, t)
  // one model by two ids, with its date or the size of its window in one of them
  if (from === to) return false
  if (chosen.isAnimated) await play($, { kind: 'model', id: 'model', startedAt: await $.clock.now(), from, to })
  return true
}

// The bar goes to where the percentage already stands; that of a window that has reset drains, and a light crosses it.
export async function playLevels($: EngineInterface, before: Reading | null, after: Reading, now: number): Promise<void> {
  const old = levels(before)
  for (const { id, percent, window } of levels(after)) {
    if (!window) continue
    const past = old.find(one => one.id === id)
    if (past?.window && percent < past.percent && !isSameWindow(past.window, window)) {
      if (chosen.isSpoken) {
        renewed.set(id, now)
        // it is news for as long as a rise is
        $.clock.after(RISE_VISIBLE_MS, () => aside(changeTick($, n => (n + 1) % 1_000_000)))
      }
      if (!chosen.isAnimated) continue
      await play($, { kind: 'level', id, startedAt: now, from: past.percent, to: percent })
      await play($, { kind: 'glint', id, startedAt: now })
    } else if (chosen.isAnimated && Math.round(percent) > Math.round(past?.percent ?? 0)) {
      await play($, { kind: 'level', id, startedAt: now, from: past?.percent ?? 0, to: percent })
    }
  }
}
