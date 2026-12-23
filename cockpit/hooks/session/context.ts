import type { EngineInterface, ModelUsage } from 'claude-code'

import type { ContextUsage } from '../../types'
import { fixedTokens, GROWTHS_KEPT, isCut, liveContext, withLimit } from '../band'
import { play, wake } from './clock'
import { refreshContextLimit } from './config'
import { back, changeLive, chosen, forgetLive, gauge, liveTarget, readLive, readReading, save } from './state'

// What happens to the context figure: a request or a turn that ends, a conversation that was cut, a compaction.

// A request is over, and the total it reports is exact. `one` is what the text coming in was counted as: what had been said before it,
// and how much of it went into the tools it calls. What opens a turn is the person's message.
export async function measureRequest($: EngineInterface, usage: ModelUsage, one: { said: number; calls: number; isFirst: boolean }): Promise<void> {
  const before = gauge.anchor
  const total = usage.input_tokens + usage.cache_read_input_tokens + usage.cache_creation_input_tokens + usage.output_tokens
  gauge.anchor = total
  gauge.streamed = 0
  gauge.isMeasured = true
  // a request that names none says nothing of what is there
  const cached = usage.cache_read_input_tokens + usage.cache_creation_input_tokens || null
  // Claude Code settles the window it compacts at while the first turn starts, and tells that of the model until then
  if (one.isFirst) await refreshContextLimit($)
  if (!(await readReading($))?.context) await openContext($, total)
  const opened = one.isFirst && before !== null ? Math.max(0, total - before - usage.output_tokens) : 0
  gauge.said = one.said + opened + Math.max(0, usage.output_tokens - one.calls)
  if ((await readReading($))?.cached !== cached) await save($, previous => ({ ...previous, cached }))
  if (isCut(total, before)) await correctContext($, total)
  // nothing climbs with the animations off: the figure moves once for each request
  else if (!chosen.isAnimated) await changeLive($, () => total)
}

// No reading comes before the first turn is over, however long it is: until then its requests tell.
async function openContext($: EngineInterface, tokens: number): Promise<void> {
  try {
    const { window } = (await $.session.usage()).context
    if (window) await save($, previous => (previous.context ? previous : { ...previous, context: { tokens, window, percent: Math.round((tokens / window) * 100) } }))
  } catch {
    // it comes with the reading
  }
}

// The response is over: what is left to climb still climbs, and an estimate that ran high is corrected.
export async function settleLive($: EngineInterface): Promise<void> {
  const target = liveTarget()
  if (target === null) return
  const shown = await readLive($)
  if (!chosen.isAnimated || shown === null || shown > target) await changeLive($, () => target)
  else if (shown < target) wake($)
}

// What the turn added: the difference between two exact totals, or nothing.
export async function saveGrowth($: EngineInterface): Promise<void> {
  const total = gauge.isMeasured && gauge.streamed === 0 ? gauge.anchor : null
  await save($, previous => {
    const growth = total !== null && previous.endedAt != null ? Math.max(0, total - previous.endedAt) : null
    return { ...previous, endedAt: total, growth, growths: growth === null ? previous.growths : [...(previous.growths ?? []), growth].slice(-GROWTHS_KEPT) }
  })
}

// The size of what a compaction leaves alone, estimated locally.
export async function measureFixed($: EngineInterface): Promise<number | null> {
  try {
    return fixedTokens((await $.session.usage({ breakdown: 'summary' })).context.breakdown)
  } catch {
    return null
  }
}

// The conversation turned out shorter than the band shows: take the exact figure at once.
export async function correctContext($: EngineInterface, tokens: number): Promise<void> {
  await changeLive($, () => null)
  await save($, previous => {
    if (!previous.context) return previous
    const { window } = previous.context
    return { ...previous, growth: null, endedAt: null, context: { tokens, window, percent: Math.round((tokens / window) * 100) } }
  })
}

// After a compaction the bar falls to the estimated new level. With no estimate it drains, and the item leaves until the next response.
export async function dropContext($: EngineInterface, before: ContextUsage | null, after: ContextUsage | null): Promise<void> {
  const data = await readReading($)
  const shown = data ? liveContext({ ...data, context: before }, await readLive($)) : null
  forgetLive()
  back.tokens = null
  gauge.anchor = after?.tokens ?? null
  await changeLive($, () => null)
  await save($, previous => ({ ...previous, growth: null, endedAt: null, cached: null, context: after, recacheTokens: null, coldTokens: null, resumedTokens: null }))
  if (!shown || !chosen.isAnimated) return
  const to = after ? withLimit(after, data?.contextLimit).percent : 0
  await play($, { kind: 'level', id: 'context', startedAt: await $.clock.now(), from: shown.percent, to })
}
