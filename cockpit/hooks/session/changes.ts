import type { EngineInterface } from 'claude-code'

import type { Reading } from '../../types'
import { alertLevel, isPlanRule, isSameModel, isSameWindow, levels, modelName, timeLabel, topLevel, windowName } from '../band'
import { play, show } from './clock'
import { gauge, messagesFor, readReading, save } from './state'

// Changes worth showing: another model, a level that moved, an alert.

// Records the model and, when it is a different one, plays the change and says so to the caller.
export async function changeModel($: EngineInterface, model: string | null, isAnimated: boolean): Promise<boolean> {
  const before = await readReading($)
  if (isPlanRule(model) && before?.model) return false
  if (before?.model !== model) await save($, previous => ({ ...previous, model }))
  if (!before?.model || isPlanRule(before.model)) return false
  const t = messagesFor(before)
  const from = modelName(before.model, t)
  const to = modelName(model, t)
  if (isSameModel(from, to)) return false
  if (isAnimated) await play($, { kind: 'model', id: 'model', startedAt: await $.clock.now(), from, to })
  return true
}

// A percentage that went up counts up with its bar; a window that has reset drains and says so, with the animations off as well.
export async function playLevels($: EngineInterface, before: Reading | null, after: Reading, now: number, isAnimated: boolean): Promise<void> {
  const old = levels(before)
  for (const { id, percent, window } of levels(after)) {
    if (!window) continue
    const past = old.find(one => one.id === id)
    if (past?.window && percent < past.percent && !isSameWindow(past.window, window)) {
      if (isAnimated) await play($, { kind: 'level', id, startedAt: now, from: past.percent, to: percent })
      await show($, { kind: 'fresh', id, startedAt: now }, isAnimated)
    } else if (isAnimated && Math.round(percent) > Math.round(past?.percent ?? 0)) {
      await play($, { kind: 'level', id, startedAt: now, from: past?.percent ?? 0, to: percent })
    }
  }
}

// Announces an item crossing 70% or 90%, once per level. One seen for the first time is only recorded.
export async function syncAlerts(
  $: EngineInterface,
  before: Reading | null,
  after: Reading,
  now: number,
  flags: { hasAlerts: boolean; isAnimated: boolean },
): Promise<void> {
  const t = messagesFor(after)
  const known = levels(before)
  const alerted: Record<string, number> = {}
  for (const { id, percent, window } of levels(after)) {
    const past = known.find(one => one.id === id)
    const isRenewed = Boolean(past?.window && window && !isSameWindow(past.window, window))
    const announced = isRenewed ? 0 : (after.alerted?.[id] ?? 0)
    const reached = alertLevel(percent, announced, window ? 90 : topLevel(after))
    alerted[id] = reached
    if (!flags.hasAlerts || !past || reached <= announced) continue
    const label = window ? windowName(window.kind, t) : t.contextName
    const reset = window?.resetsAt ? timeLabel(Date.parse(window.resetsAt), now, t) : ''
    const text = (reset ? t.alertReset : t.alert)
      .replace('{label}', label)
      .replace('{percent}', String(Math.round(percent)))
      .replace('{time}', reset)
    $.ui.toast(text, { timeoutMs: 8_000 })
    if (flags.isAnimated) await play($, { kind: 'blink', id, startedAt: now })
  }
  await save($, previous => ({ ...previous, alerted }))
}

// In the middle of a turn the context goes by the exact total of the request just made: the reading comes once the turn is over.
export async function alertContext($: EngineInterface, flags: { hasAlerts: boolean; isAnimated: boolean }): Promise<void> {
  const data = await readReading($)
  const tokens = gauge.anchor
  if (!data?.context || tokens === null) return
  const { window } = data.context
  const context = { tokens, window, percent: Math.round((tokens / window) * 100) }
  await syncAlerts($, data, { ...data, context }, await $.clock.now(), flags)
}
