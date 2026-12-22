import type { Register } from 'claude-code'

import type { ContextUsage, UsageWindow } from '../types'
import { answeredAt, chosenModel, COLD_MIN_TOKENS, compactedContext, estimateTokens, fullerModel, isOutdated, isPlanRule, lastRead, loadedContext, toContextUsage, toWindows } from './band'
import { MESSAGES } from './i18n'
import type { Locale } from './i18n'
import { leftAfter, wakesOf } from './wake'
import { agentsOf, clean, doingOf, forgiven, limitOf, NONE, noticeEnd, settled, shellLabel } from './work'
import { changeModel, playLevels } from './session/changes'
import { attend, enter, sleep } from './session/clock'
import { detectLocale, fromConfig, isReadAloud, refreshContextLimit } from './session/config'
import { dropContext, measureFixed, measureRequest, saveGrowth, settleLive } from './session/context'
import { agentStarted, begun, carryOver, jobEnded, pulse, restoreCarried, restWork, resumeWork, spawned, SPAWNED_MAX, taskStarted } from './session/crew'
import { drawBand } from './session/draw'
import { followRhythm, recordSpent, saveSpent, tidySpent } from './session/ledger'
import { alertContext, syncAlerts } from './session/notices'
import { announce, isPresent, leaveOthers, noteFailure, setPresence, toStatus, watchPeers } from './session/others'
import { closeDetail, followCompaction, followSpend, lensOnShow, refreshDetail, toggleDetail } from './session/rows'
import { applyOff, followOthers, recallNoQuota, rememberNoQuota, shareQuota, startFollowing, stopFollowing, timed } from './session/share'
import {
  aside,
  back,
  changeActivity,
  changeEffects,
  changeIsOff,
  changeLive,
  changeTick,
  changeWork,
  chosen,
  forgetLive,
  gauge,
  IDLE,
  mainTurn,
  readActivity,
  readIsOff,
  readLive,
  readReading,
  readWork,
  save,
} from './session/state'
import { isDemoOn, startDemo, stopDemo } from './session/tour'
import { armCache, armExpiry, armRise, armWakes, dropCountdown, noteWakes, stopWaits } from './session/waits'

// how much an agent writes between two looks at the clock: a few lines
const HEARD_TOKENS = 200

export const register: Register = (on, options) => {
  const canMove = options.animations !== false
  // whether the conversation about to end goes on in a copy of itself
  let isBranching = false
  // the quota as Claude Code reported it last. It does so again with the same figures, when something else has moved
  let reported: readonly { kind: string; percentUsed: number; resetsAt?: string }[] = []
  chosen.isAnimated = canMove
  chosen.hasAlerts = options.alerts !== false

  on('session.start', async ($, e, next) => {
    const r = await next(e)
    chosen.isAnimated = canMove && !(await isReadAloud($))
    // a reload can cut an animation short
    await changeEffects($, () => [])
    await changeActivity($, () => IDLE)
    await closeDetail($)
    const model = chosenModel(await fromConfig($, ['model']))
    const effort = await fromConfig($, ['effortLevel', 'effort'])
    const locale = await detectLocale($, options.language)
    try {
      await changeIsOff($, () => false)
      if ((await $.store.get('isOff')) === true) await changeIsOff($, () => true)
    } catch {
      // never turned off
    }
    const now = await $.clock.now()
    let held: { windows: UsageWindow[]; readAt?: number } = { windows: [] }
    let context: ContextUsage | null = null
    try {
      const u = await $.session.usage()
      reported = u.rateLimits
      // one reading tells nothing of the last minutes
      held = { windows: toWindows(u.rateLimits, [], now).map(w => ({ ...w, recent: undefined })), readAt: answeredAt(u.promptCache, now) }
      context = toContextUsage(u.context)
    } catch {
      // as the mod had it
    }
    const isWithout = await recallNoQuota($)
    await save($, previous => ({
      ...lastRead(held, previous),
      model: isPlanRule(model) ? (previous.model ?? model) : fullerModel(model, previous.model),
      effort: effort ?? previous.effort ?? null,
      context: context ?? (previous.context?.isEstimate ? previous.context : null),
      contextLimit: previous.contextLimit ?? null,
      endedAt: previous.endedAt,
      growth: previous.growth,
      hasNoQuota: previous.hasNoQuota ?? (isWithout && held.windows.length === 0),
      resumedTokens: previous.resumedTokens ?? back.tokens,
      wakes: previous.wakes ?? [],
      locale,
    }))
    if (!context) await changeLive($, () => null)
    await refreshContextLimit($)
    const loaded = await readReading($)
    await followRhythm($, null, loaded)
    if (loaded) await syncAlerts($, null, loaded, now, 'opening')
    await armExpiry($)
    await armCache($)
    await armWakes($)
    await resumeWork($)
    await followOthers($)
    await tidySpent($)
    try {
      if (e.isInteractive) startFollowing($)
      const { description } = MESSAGES[locale].command
      await $.command.register({ name: 'cockpit', description, argumentHint: '[on|off|demo]', immediate: true })
    } catch {
      // the band does without
    }
    try {
      // a reload can come in the middle of a turn
      if (isPresent) await watchPeers($)
      if (isPresent) await setPresence($, toStatus((await $.session.info()).state))
    } catch {
      // the next change of state tells
    }
    return r
  })

  // A conversation brought back after its cache expired sends all of it again with the first message. Nothing else says so before that:
  // the figures of the cache come with the first response.
  on('classic.SessionStart', async ($, e, next) => {
    try {
      const isBack = e.source === 'resume' || e.source === 'fork'
      const tokens = isBack && e.prompt_cache_likely_expired ? (e.context_tokens ?? 0) : 0
      if (!e.agent_id) back.tokens = tokens >= COLD_MIN_TOKENS ? tokens : null
      if (!e.agent_id && (await readReading($))) await save($, previous => ({ ...previous, resumedTokens: back.tokens }))
    } catch {
      // the band does without
    }
    return next(e)
  })

  // The choice is kept for the next sessions, and the open ones follow it.
  on('command.run', { command: 'cockpit' }, async ($, e) => {
    const t = MESSAGES[((await readReading($))?.locale ?? 'en') as Locale] ?? MESSAGES.en
    const word = e.args.trim().toLowerCase()
    if (word === 'demo') {
      const wasOn = isDemoOn()
      await (wasOn ? stopDemo($) : startDemo($))
      return { text: wasOn ? t.command.demoOver : t.command.demo, isTextDisplayOnly: true }
    }
    if (word !== '' && word !== 'on' && word !== 'off') return { text: t.command.usage, isTextDisplayOnly: true }
    let current = await readIsOff($)
    try {
      const stored = await $.store.get('isOff')
      if (typeof stored === 'boolean') current = stored
    } catch {
      // as this session has it
    }
    const next = word === '' ? !current : word === 'off'
    // a demo plays with the band off as well, but not past the moment it is turned off
    if (next) await stopDemo($)
    await applyOff($, next)
    try {
      await $.store.set('isOff', next)
    } catch {
      // it holds for this session
    }
    return { text: next ? t.command.off : t.command.on, isTextDisplayOnly: true }
  })

  // An agent starts, from the Agent tool or a workflow. Its id comes with the answer.
  on('agent.spawn', async ($, e, next) => {
    const r = await next(e)
    if (r.agentId) {
      const label = clean(e.description) || e.subagentType
      // sent back to work, it keeps its name
      // an agent that is over can be woken again, so its name is kept: the oldest go once there are many
      if (spawned.size >= SPAWNED_MAX && !spawned.has(r.agentId)) for (const old of [...spawned.keys()].slice(0, spawned.size - SPAWNED_MAX + 1)) if (!begun.has(old)) spawned.delete(old)
      if (!e.resume || !spawned.has(r.agentId)) spawned.set(r.agentId, { label, model: r.model, runId: e.workflow?.runId, parentId: e.parentAgentId })
      await agentStarted($, r.agentId)
    }
    return r
  })

  // At rest, the session has no turn and no background agent left.
  on('session.state', async ($, e, next) => {
    if (e.status === 'idle') await restWork($)
    await setPresence($, toStatus(e))
    return next(e)
  })

  // A shell or a monitor goes to the background, or Claude stops one. Only these tools: a hook on every tool changes how some behave.
  on('tool.run', { tool: ['Bash', 'Monitor', 'TaskStop'] }, async ($, e, next) => {
    const r = await next(e)
    try {
      const result = (r as { result?: unknown }).result as { backgroundTaskId?: string; taskId?: string; task_id?: string } | undefined
      const label = e.tool === 'TaskStop' ? '' : shellLabel(e.description, e.command)
      if (e.tool === 'Bash' && result?.backgroundTaskId) await taskStarted($, result.backgroundTaskId, 'shell', label, e.agentId)
      if (e.tool === 'Monitor' && result?.taskId) await taskStarted($, result.taskId, 'monitor', label, e.agentId)
      if (e.tool === 'TaskStop' && result?.task_id) await jobEnded($, result.task_id, 'stopped')
    } catch {
      // the list of background tasks puts it right
    }
    return r
  })

  // The notice that a background task is over passes here. So do the person's queued messages: nothing of them is kept.
  on('session.append', { door: 'queue' }, async ($, e, next) => {
    try {
      const end = noticeEnd(e.message.content.map(block => ('text' in block && typeof block.text === 'string' ? block.text : '')).join(''))
      if (end) await jobEnded($, end.id, end.outcome)
    } catch {
      // the list of background tasks puts it right
    }
    return next(e)
  })

  // As a turn ends, Claude Code lists what still runs in the background, and when the session will wake by itself.
  on('classic.Stop', async ($, e, next) => {
    try {
      const tasks = e.background_tasks
      if (!e.agent_id && Array.isArray(tasks)) {
        const now = await $.clock.now()
        await changeWork($, one => settled(one, tasks, now))
      }
      const crons = e.session_crons
      if (!e.agent_id && Array.isArray(crons)) {
        const wakes = wakesOf(crons, await $.clock.now())
        await noteWakes($, () => wakes)
      }
    } catch {
      // what was counted stands
    }
    return next(e)
  })

  // The person writes: what failed has been seen. A notice, an agent's report or a schedule is not the person.
  on('prompt.submit', async ($, e, next) => {
    if (['composer', 'bridge', 'sdk'].includes(e.origin.kind)) await changeWork($, forgiven)
    // the person is back at work: the band is theirs again
    if (!e.text.startsWith('/')) await stopDemo($)
    return next(e)
  })

  // A turn of the main conversation starts: the icon comes alive, and the count knows where it climbs from.
  on('turn.start', async ($, e, next) => {
    if (!e.agentId) {
      await stopDemo($)
      mainTurn.isOpen = true
      mainTurn.doing = null
      announce($)
      gauge.isMeasured = false
      back.tokens = null
      const held = await readReading($)
      if (held?.coldTokens || held?.resumedTokens) await save($, previous => ({ ...previous, coldTokens: null, resumedTokens: null }))
      if (gauge.anchor === null) {
        const tokens = Math.max((await readLive($)) ?? 0, (await readReading($))?.context?.tokens ?? 0)
        if (tokens > 0) gauge.anchor = tokens
      }
      chosen.isAnimated = canMove && !(await isReadAloud($))
      if (chosen.isAnimated) await enter($, 'working')
      else {
        sleep()
        if (agentsOf(await readWork($)).length) attend($)
        await changeTick($, n => (n + 1) % 1_000_000)
      }
    } else {
      // one that had ended its turn can be sent back to work
      begun.set(e.agentId, await $.clock.now())
      await agentStarted($, e.agentId)
    }
    return next(e)
  })

  // Each model request carries the model and effort actually sent (after any adjustment).
  // turn.step streams the response: the hook only observes, and passes every chunk on as it came.
  on('turn.step', async function* ($, e, next) {
    if (e.agentId) {
      const { agentId } = e
      const past = pulse.get(agentId) ?? { tokens: 0, out: 0 }
      const since = await $.clock.now()
      const open = { doing: null, since, tokens: past.tokens, out: past.out }
      pulse.set(agentId, open)
      const stream = next(e)
      let written = 0
      let heard = 0
      let heardAt = since
      for await (const chunk of timed($, stream)) {
        // only what the model writes is a sign of life: the engine's own chunks come while nothing arrives, too
        if (chunk.kind === 'text' || chunk.kind === 'thinking') written += estimateTokens(chunk.text)
        else if (chunk.kind === 'input') written += estimateTokens(chunk.json)
        if (written - heard >= HEARD_TOKENS) {
          heard = written
          try {
            heardAt = await $.clock.now()
          } catch {
            // the last time it was heard stands
          }
        }
        if (written >= 1 && begun.has(agentId)) pulse.set(agentId, { ...open, tokens: past.tokens + Math.round(written), heardAt })
        yield chunk
      }
      const r = await stream.result
      try {
        await recordSpent($, r.usage, e.model)
        followSpend($)
        const out = past.out + (r.usage?.output_tokens ?? 0)
        const tokens = r.usage ? r.usage.input_tokens + r.usage.cache_read_input_tokens + r.usage.cache_creation_input_tokens + out : past.tokens
        // one stopped meanwhile has no turn left
        if (begun.has(agentId)) pulse.set(agentId, { doing: doingOf(r.toolUses), since: await $.clock.now(), tokens, out, limit: limitOf(r.toolUses) })
      } catch {
        // the step is worth more than its row
      }
      return r
    }
    const effort = typeof e.effort === 'string' ? e.effort : typeof e.effort === 'number' ? String(e.effort) : null
    if (e.model) await changeModel($, e.model)
    // a model without effort levels sends none
    if ((await readReading($))?.effort !== effort) await save($, previous => ({ ...previous, effort }))

    mainTurn.doing = null
    announce($)
    const stream = next(e)
    const { said } = gauge
    let calls = 0
    for await (const chunk of timed($, stream)) {
      if (chunk.kind === 'text' || chunk.kind === 'thinking') {
        const tokens = estimateTokens(chunk.text)
        gauge.streamed += tokens
        gauge.said += tokens
      } else if (chunk.kind === 'input') {
        const tokens = estimateTokens(chunk.json)
        gauge.streamed += tokens
        calls += tokens
      } else if (chunk.kind === 'stop' && chunk.usage) {
        await measureRequest($, chunk.usage, { said, calls, isFirst: e.index === 0 })
        await alertContext($)
        await recordSpent($, chunk.usage, e.model)
        followSpend($)
      }
      yield chunk
    }
    const r = await stream.result
    mainTurn.doing = doingOf(r?.toolUses ?? [])
    announce($)
    return r
  })

  // Quota windows arrive with the API responses and when one of them moves a whole point.
  // Context usage comes in the same event; it is missing right after a compaction, until the next response:
  // the estimate stands in for it meanwhile, and the old figure while the compaction runs.
  on('session.measure', async ($, e, next) => {
    const r = await next(e)
    const now = await $.clock.now()
    const before = await readReading($)
    const context = toContextUsage(e.context)
    // with no response since, they are those of an older one, which says nothing new. One that nobody saw come moves a figure: a window that
    // has only left the list says nothing of the others.
    const isMoved = e.rateLimits.some(w => !reported.some(one => one.kind === w.kind && one.percentUsed === w.percentUsed && one.resetsAt === w.resetsAt))
    const isNews = gauge.answerAt !== null || (isMoved && e.changed?.includes('rateLimits') === true)
    reported = e.rateLimits
    // the word of a response can come long after it, once a command of the turn is over, and another may have been read since
    const readAt = gauge.answerAt ?? now
    const isRead = e.rateLimits.length > 0 && isNews && !isOutdated(readAt, before?.readAt, now)
    // a response that brings no window: the account has no plan quota
    const hasNone = gauge.answerAt !== null && e.rateLimits.length === 0 && (before?.windows.length ?? 0) === 0
    gauge.answerAt = null
    await save($, previous => ({
      ...previous,
      windows: isRead ? toWindows(e.rateLimits, previous.windows, now, readAt) : previous.windows,
      readAt: isRead ? readAt : previous.readAt,
      lastKnown: isRead ? null : previous.lastKnown,
      hasNoQuota: isRead ? false : hasNone || previous.hasNoQuota,
      context: context ?? (gauge.compactions > 0 || previous.context?.isEstimate ? previous.context : null),
    }))
    // a figure is back: stop the fall to the estimate
    if (context) await changeEffects($, list => list.filter(one => one.kind !== 'level' || one.id !== 'context' || one.to > one.from))
    const after = await readReading($)
    if (after) {
      if (after.windows.some(w => w.roseAt === now)) armRise($)
      await playLevels($, before, after, now)
      await followRhythm($, before, after)
      await syncAlerts($, before, after, now, 'reader')
      await armExpiry($)
    }
    if (e.changed?.includes('promptCache')) await armCache($)
    if (isRead) await shareQuota($, now)
    if (isRead || hasNone) await rememberNoQuota($, hasNone)
    await refreshDetail($)
    return r
  })

  on('session.compact', async ($, e, next) => {
    // a precompute installs nothing, and a subagent's transcript is not on the band
    if (e.agentId || e.trigger === 'precompute') return next(e)
    const onShow = await lensOnShow($)
    const resumed = await readActivity($)
    const before = (await readReading($))?.context ?? null
    const fixed = await measureFixed($)
    gauge.compactions += 1
    try {
      await enter($, 'compacting')
      const r = await next(e)
      try {
        if (r.skip === undefined) {
          await dropContext($, before, before && compactedContext(before, fixed, r.tokensAfter))
          if (onShow !== null) followCompaction($, onShow)
        }
      } catch {
        // the band is not worth failing a compaction for
      }
      return r
    } finally {
      gauge.compactions = Math.max(0, gauge.compactions - 1)
      // one that ran in the middle of a turn goes back to it
      await changeActivity($, one => (one.phase !== 'compacting' ? one : resumed.phase === 'working' ? resumed : IDLE))
    }
  })

  on('turn.complete', async ($, e, next) => {
    const r = await next(e)
    if (e.agentId) {
      begun.delete(e.agentId)
      await jobEnded($, e.agentId, e.reason === 'answer' ? 'done' : e.reason === 'error' || e.reason === 'refusal' ? 'failed' : 'stopped')
      pulse.delete(e.agentId)
    } else {
      mainTurn.isOpen = false
      mainTurn.doing = null
      announce($)
      const endedAt = await $.clock.now()
      await noteWakes($, wakes => leftAfter(wakes, endedAt, e.reason === 'aborted'))
      await settleLive($)
      await saveGrowth($)
      aside(refreshDetail($))
      const hasFailed = e.reason === 'error' || e.reason === 'refusal'
      await noteFailure($, hasFailed)
      if (hasFailed) await enter($, 'failed')
      else if (chosen.isAnimated) await enter($, e.reason === 'aborted' ? 'idle' : 'done')
      const model = e.usage?.model
      if (model) await changeModel($, model)
      await refreshContextLimit($)
    }
    return r
  })

  // A rewind, a resume or a branch swaps the conversation: the count starts again from a local estimate of the new one.
  on('session.load', async ($, e, next) => {
    // the one it takes the place of ends meanwhile
    isBranching = e.id === undefined && (e.messages?.length ?? 0) > 0
    const r = await next(e).finally(() => {
      isBranching = false
    })
    if (r.skip !== undefined) return r
    await restoreCarried($)
    await closeDetail($)
    forgetLive()
    let context: ContextUsage | null = null
    try {
      // neither an id nor messages: a new, empty conversation
      if (e.id !== undefined || e.messages) context = loadedContext((await $.session.usage({ breakdown: 'summary' })).context)
    } catch {
      context = null
    }
    await changeLive($, () => null)
    await save($, previous => ({ ...previous, growth: null, endedAt: null, context, resumedTokens: back.tokens }))
    await armExpiry($)
    await armCache($)
    return r
  })

  // A /clear, a /resume or a /branch ends the conversation and no session.start follows it: forget what belonged to it, keep the quota.
  on('session.end', async ($, e, next) => {
    await stopDemo($)
    sleep()
    stopWaits()
    await saveSpent($)
    await leaveOthers($)
    mainTurn.doing = null
    await closeDetail($)
    forgetLive()
    gauge.compactions = 0
    back.tokens = null
    mainTurn.isOpen = false
    if (e.reason === 'unload') stopFollowing()
    const isSwapped = e.reason === 'clear' || e.reason === 'resume'
    if (e.reason !== 'unload') {
      await changeEffects($, () => [])
      await changeActivity($, () => IDLE)
      await changeLive($, () => null)
      if (isSwapped) {
        // what runs in the background outlives the conversation that started it, whichever takes its place
        await changeWork($, forgiven)
        if (agentsOf(await readWork($)).length) attend($)
      } else {
        for (const one of [spawned, begun, pulse]) one.clear()
        await changeWork($, () => NONE)
      }
      await save($, previous => ({ ...previous, growth: null, endedAt: null, context: null, cacheExpiresAt: null, recacheTokens: null, coldTokens: null, resumedTokens: null, wakes: e.reason === 'clear' || isBranching ? previous.wakes : [] }))
      if (isSwapped) {
        await armWakes($)
        await armExpiry($)
        armRise($)
        await carryOver($)
      }
    }
    return next(e)
  })

  // A change through /model, /effort or the settings, before the next response.
  on('config.set', async ($, e, next) => {
    const r = await next(e)
    const value = typeof e.value === 'string' && e.value !== '' ? e.value : null
    if (e.key === 'model' && (await changeModel($, chosenModel(value)))) await dropCountdown($)
    if (e.key === 'effortLevel' || e.key === 'effort') await save($, previous => ({ ...previous, effort: value }))
    if (e.key === 'language') {
      const locale = await detectLocale($, options.language)
      await save($, previous => ({ ...previous, locale }))
    }
    // the model and the compaction settings both move the context limit
    await refreshContextLimit($)
    return r
  })

  // Open and close the rows under the band, with a draft in the box or not. The key does not wait for the measurement.
  on('ui.key', { component: 'Prompt', key: 'ctrl+x l' }, async ($, e, next) => {
    if (await readIsOff($)) return next(e)
    aside(toggleDetail($, 'context'))
    return {}
  })
  on('ui.key', { component: 'Prompt', key: 'ctrl+x j' }, async ($, e, next) => {
    if (await readIsOff($)) return next(e)
    aside(toggleDetail($, 'work'))
    return {}
  })
  on('ui.key', { component: 'Prompt', key: 'ctrl+x u' }, async ($, e, next) => {
    if (await readIsOff($)) return next(e)
    aside(toggleDetail($, 'spend'))
    return {}
  })

  // Esc ends the demo, and does what it always does otherwise. At rest it cancels the next turn of a loop that paces itself, unless there is
  // something in the prompt box, which is not looked at. No event tells of it, and a ☾ that is missing says nothing false.
  on('ui.key', { component: 'Prompt', key: 'escape' }, async ($, e, next) => {
    if (!isDemoOn()) {
      if (!mainTurn.isOpen && e.action === 'chat:cancel') aside(noteWakes($, wakes => wakes.filter(one => !one.isLoop)))
      return next(e)
    }
    await stopDemo($)
    return {}
  })

  on('ui.render', { component: 'AbovePrompt' }, ($, e, next) => drawBand($, e, next))
}
