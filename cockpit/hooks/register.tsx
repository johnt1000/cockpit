import type { Register } from 'claude-code'

import type { ContextUsage, UsageWindow } from '../types'
import { answeredAt, COLD_MIN_TOKENS, compactedContext, estimateTokens, isActive, isAtWork, isOutdated, lastRead, loadedContext, toContextUsage, toWindows } from './band'
import { MESSAGES } from './i18n'
import type { Locale } from './i18n'
import { printOf } from './peers'
import { planOf } from './phases'
import { leftAfter, wakesOf } from './wake'
import { agentsOf, clean, doingOf, forgiven, isOfPrompt, limitOf, NONE, noticeEnd, settled, shellLabel } from './work'
import { changeModel, playLevels } from './session/changes'
import { armRest, attend, enter, followTool, sleep } from './session/clock'
import { detectLocale, effortSet, isInTurn, isReadAloud, isStilled, modelNow, refreshContextLimit } from './session/config'
import { dropContext, measureFixed, measureRequest, saveGrowth, settleLive } from './session/context'
import { agentRunsOn, agentStarted, aliveIds, begun, carryOver, jobEnded, pulse, restoreCarried, restWork, resumeWork, spawned, SPAWNED_MAX, taskStarted } from './session/crew'
import { drawBand } from './session/draw'
import { followRhythm, recordSpent, saveSpent, tidySpent } from './session/ledger'
import { alertContext, syncAlerts } from './session/notices'
import { announce, forgetEnding, isDrawn, isPresent, leaveOthers, noteEnding, noteFailure, noteReturn, setPresence, takeUp, watchPeers } from './session/others'
import { forgetLens, markLens, closeDetail, followCompaction, followSpend, lensOnShow, refreshDetail, toggleDetail } from './session/rows'
import { applyOff, followOthers, recallNoQuota, rememberNoQuota, shareQuota, startFollowing, stopFollowing, timed, welcome } from './session/share'
import {
  answered,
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
  sight,
} from './session/state'
import { isDemoOn, startDemo, stopDemo } from './session/tour'
import { countAgent, countMain, countSummary, dropTurns, forgetHeld, noteAsked, newOf, noteMiss, startOver, takeTurns } from './session/turns'
import { armCache, armExpiry, armRise, armWakes, followModel, hearSwitch, noteWakes, stopWaits } from './session/waits'

// how much an agent writes between two looks at the clock: a few lines
const HEARD_TOKENS = 200
// of the last notices of an end, as many as are told apart
const HEARD_MAX = 100

export const register: Register = (on, options) => {
  const canMove = options.animations !== false
  // whether something waits for the person's answer
  let isAsking = false
  // whether the conversation about to end goes on in a copy of itself
  let isBranching = false
  // the quota as Claude Code reported it last. It does so again with the same figures, when something else has moved
  let reported: readonly { kind: string; percentUsed: number; resetsAt?: string }[] = []
  // why the turn that is ending failed, where Claude Code tells a mod
  let failure: string | null = null
  // the model the session was on as the turn started
  let startedOn: string | null = null
  chosen.isAnimated = canMove
  chosen.hasAlerts = options.alerts !== false
  chosen.isPlain = options.symbols === 'plain'

  on('session.start', async ($, e, next) => {
    const r = await next(e)
    chosen.isSpoken = await isReadAloud($)
    chosen.isAnimated = canMove && !(await isStilled($))
    // a reload can cut an animation short
    await changeEffects($, () => [])
    await closeDetail($)
    await takeTurns($)
    const model = await modelNow($)
    const locale = await detectLocale($, options.language)
    try {
      await changeIsOff($, () => false)
      if ((await $.store.get('isOff')) === true) await changeIsOff($, () => true)
    } catch {
      // never turned off
    }
    const now = await $.clock.now()
    // how the last response ended is said as before, and one under way goes on. The end of a compaction would be heard by nobody here: with it
    // Claude Code is at work, and that is all that is known
    const isBusy = await isInTurn($)
    await changeActivity($, one => (isAtWork(one) ? (isBusy ? { ...one, phase: 'working' } : IDLE) : isActive(one, now) ? one : IDLE))
    const state = await readActivity($)
    armRest($, state, now)
    if (isAtWork(state)) attend($)
    let held: { windows: UsageWindow[]; readAt?: number } = { windows: [] }
    let context: ContextUsage | null = null
    let isCached = false
    try {
      const u = await $.session.usage()
      isCached = u.promptCache !== undefined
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
      model: model ?? previous.model ?? null,
      // that of a session just opened comes with its first request: no one tells it before
      effort: previous.effort ?? null,
      context: context ?? (previous.context?.isEstimate ? previous.context : null),
      contextLimit: previous.contextLimit ?? null,
      endedAt: previous.endedAt,
      growth: previous.growth,
      hasNoQuota: previous.hasNoQuota ?? (isWithout && held.windows.length === 0),
      cachedBy: previous.cachedBy ?? (isCached ? model : null),
      resumedTokens: previous.resumedTokens ?? back.tokens,
      wakes: previous.wakes ?? [],
      locale,
    }))
    if (!context) await changeLive($, () => null)
    await refreshContextLimit($)
    const loaded = await readReading($)
    // the mod is loaded again between two turns: what the count stands at was measured, by the copy before this one, when it is the total the
    // last turn ended at. One that was stopped left an estimate
    gauge.anchor = await readLive($)
    gauge.isMeasured = gauge.anchor !== null && gauge.anchor === loaded?.endedAt
    await followRhythm($, null, loaded)
    if (loaded) await syncAlerts($, null, loaded, now, 'opening')
    await armExpiry($)
    await armCache($)
    await armWakes($)
    await resumeWork($)
    await followOthers($)
    try {
      // an app that was there before the mod was loaded again does not say so a second time
      if (e.isInteractive || (await isDrawn($))) startFollowing($)
      const { description } = MESSAGES[locale].command
      await $.command.register({ name: 'cockpit', description, argumentHint: '[on|off|demo]', immediate: true })
    } catch {
      // the band does without
    }
    try {
      // a reload can come in the middle of a turn
      if (isPresent) await watchPeers($)
      if (isPresent) await setPresence($, (await $.session.info()).state)
      if (isPresent) await takeUp($)
    } catch {
      // the next change of state tells
    }
    // after many sessions it takes a while: nothing waits for it, and one with nobody at the keyboard, which may be one of hundreds, leaves it
    if (isPresent) aside(tidySpent($))
    return r
  })

  // An app draws the session from outside: it is there from here on, and not as the session starts.
  on('session.attach', async ($, e, next) => {
    const r = await next(e)
    try {
      await welcome($)
    } catch {
      // it goes by itself, as a run of `claude -p` does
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
    // Alone it changes nothing and says how the band stands: it is what Enter runs in the menu of commands, before anyone knows what it does.
    if (word === '') {
      const isOff = await readIsOff($)
      // the shortcuts do nothing with the band off, and an app opens no rows
      let surfaces: readonly string[] = []
      try {
        surfaces = await $.session.surfaces()
      } catch {
        // told as at a terminal
      }
      const hasKeys = !isOff && (surfaces.length === 0 || surfaces.includes('terminal'))
      const lines = [isOff ? t.command.off : t.command.on, t.command.usage, ...(hasKeys ? [t.command.keys] : [])]
      return { text: lines.join('\n'), isTextDisplayOnly: true }
    }
    if (word !== 'on' && word !== 'off') return { text: t.command.usage, isTextDisplayOnly: true }
    const next = word === 'off'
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

  // Each request tells its effort. Until the next one, a level asked for by its name is the one to show, or the one the menu has put in the
  // settings. What any other word made of it nobody says, and the band leaves it out. With this variable set the command changes nothing.
  on('command.run', { command: 'effort' }, async ($, e, next) => {
    const model = (await modelNow($)) ?? ''
    const before = await effortSet($, model)
    const r = await next(e)
    const asked = e.args.trim().toLowerCase()
    // the menu tells nobody what was chosen in it, and keeps it in the settings: one that has changed there is the answer. One for this session
    // alone is not kept, and comes with the next request
    const after = asked ? null : await effortSet($, model)
    const effort = Object.hasOwn(MESSAGES.en.effort, asked) ? asked : after !== before ? after : null
    if (!(await $.env.get('CLAUDE_CODE_EFFORT_LEVEL'))) await save($, previous => ({ ...previous, effort }))
    return r
  })

  // A model picked for this session alone changes no setting. The command that opens the picker is told, and its shortcut only as a switch.
  on('command.run', { command: 'model' }, async ($, e, next) => {
    const was = await modelNow($)
    const r = await next(e)
    // a menu closed with nothing chosen changes nothing
    if ((await modelNow($)) !== was) await followModel($)
    return r
  })
  on('classic.PostModelSwitch', async ($, e, next) => {
    try {
      await hearSwitch($, e)
      if (e.source === 'picker') await followModel($)
    } catch {
      // the next request tells
    }
    return next(e)
  })

  // An agent starts, from the Agent tool or a workflow. Its id comes with the answer.
  on('agent.spawn', async ($, e, next) => {
    const r = await next(e)
    if (r.agentId) {
      const label = clean(e.description) || e.subagentType
      // the agent of a workflow with no name of its own, and one forked off what the person typed, go by the words they were asked with
      const isPrivate = (e.workflow !== undefined || !e.tool_use_id) && isOfPrompt(label, e.prompt ?? '')
      // sent back to work, it keeps its name
      // an agent that is over can be woken again, so its name is kept: the oldest go once there are many
      if (spawned.size >= SPAWNED_MAX && !spawned.has(r.agentId)) for (const old of [...spawned.keys()].slice(0, spawned.size - SPAWNED_MAX + 1)) if (!begun.has(old)) spawned.delete(old)
      if (!e.resume || !spawned.has(r.agentId)) spawned.set(r.agentId, { label, model: r.model, runId: e.workflow?.runId, parentId: e.parentAgentId, ...(isPrivate ? { isPrivate } : {}) })
      await agentStarted($, r.agentId)
    }
    return r
  })

  // At rest, the session has no turn and no background agent left.
  on('session.state', async ($, e, next) => {
    // answered: what the person took to do it is no time of the tool
    if (isAsking && e.status !== 'waiting' && mainTurn.toolAt !== null) {
      mainTurn.toolAt = await $.clock.now()
      await changeTick($, n => (n + 1) % 1_000_000)
      await followTool($)
    }
    isAsking = e.status === 'waiting'
    if (e.status === 'idle') {
      await restWork($)
      // a response that went on over a reload can end with nobody here to hear it
      if (!mainTurn.isOpen) await changeActivity($, one => (one.phase === 'working' ? IDLE : one))
    }
    await setPresence($, e)
    return next(e)
  })

  // A shell, a monitor or a workflow goes to the background, or Claude stops one. Only these tools: a hook on every tool changes how some behave.
  // PowerShell is what Claude runs commands with on Windows, and the types Claude Code writes elsewhere do not name it: hence the pattern.
  on('tool.run', { tool: /^(?:Bash|PowerShell|Monitor|TaskStop|Workflow)$/ }, async ($, e, next) => {
    const r = await next(e)
    try {
      const result = (r as { result?: unknown }).result as { backgroundTaskId?: string; taskId?: string; task_id?: string; workflowName?: string; runId?: string } | undefined
      const { description, command } = e as { description?: string; command?: string }
      // of what runs in the background a shell gives one id, a monitor another, and what stops one a third
      if (result?.backgroundTaskId) await taskStarted($, result.backgroundTaskId, 'shell', shellLabel(description, command), e.agentId)
      if (e.tool === 'Monitor' && result?.taskId) await taskStarted($, result.taskId, 'monitor', shellLabel(description, command), e.agentId)
      // the types Claude Code writes for a mod do not name this tool everywhere
      if ((e.tool as string) === 'Workflow' && result?.taskId) {
        const { script, resumeFromRunId } = e as { script?: unknown; resumeFromRunId?: unknown }
        // one taken up again does not tell of the agents it had: its phases would lack them
        await taskStarted($, result.taskId, 'workflow', result.workflowName ?? '', e.agentId, result.runId, resumeFromRunId ? null : planOf(script, clean))
      }
      if (e.tool === 'TaskStop' && result?.task_id) await jobEnded($, result.task_id, 'stopped')
    } catch {
      // the list of background tasks puts it right
    }
    return r
  })

  // The notice that a background task is over passes here. So do the person's queued messages: nothing of them is kept.
  // With a turn open a notice passes twice, as it comes in and as it goes into the turn, and an agent can have been woken in between: the second
  // time it is no news. Of each one only a number is kept.
  const heard = new Set<string>()
  on('session.append', { door: 'queue' }, async ($, e, next) => {
    try {
      const text = e.message.content.map(block => ('text' in block && typeof block.text === 'string' ? block.text : '')).join('')
      const end = noticeEnd(text)
      const print = end && printOf(text)
      if (end && print && !heard.has(print)) {
        heard.add(print)
        if (heard.size > HEARD_MAX) heard.delete(heard.values().next().value as string)
        await jobEnded($, end.id, end.outcome)
      }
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
        const alive = await aliveIds($)
        await changeWork($, one => settled(one, tasks, now, alive))
        announce($)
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
    if (['composer', 'bridge', 'sdk'].includes(e.origin.kind)) {
      await noteReturn($)
      await changeWork($, forgiven)
      await noteAsked($, e.text, e.turnId !== undefined)
    }
    // the person is back at work: the band is theirs again
    if (!e.text.startsWith('/')) await stopDemo($)
    return next(e)
  })

  on('classic.StopFailure', (_$, e, next) => {
    if (!e.agent_id) failure = e.error
    return next(e)
  })

  // A turn of the main conversation starts: the icon comes alive, and the count knows where it climbs from.
  on('turn.start', async ($, e, next) => {
    if (!e.agentId) {
      await stopDemo($)
      const startedAt = await $.clock.now()
      await startOver($, e.text)
      Object.assign(mainTurn, { isOpen: true, startedAt, heardAt: startedAt, isStreaming: false, toolAt: null })
      startedOn = await modelNow($)
      mainTurn.doing = null
      announce($)
      gauge.isMeasured = false
      aside(markLens($))
      back.tokens = null
      const held = await readReading($)
      // with a message sent, what a choice of model would have it send again is said no more
      if (held?.coldTokens || held?.resumedTokens || held?.switchedTo) await save($, previous => ({ ...previous, coldTokens: null, resumedTokens: null, switchedTo: null }))
      if (gauge.anchor === null) {
        const tokens = Math.max((await readLive($)) ?? 0, (await readReading($))?.context?.tokens ?? 0)
        if (tokens > 0) gauge.anchor = tokens
      }
      chosen.isSpoken = await isReadAloud($)
      chosen.isAnimated = canMove && !(await isStilled($))
      if (!chosen.isAnimated) sleep()
      await enter($, 'working')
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
      aside(agentRunsOn($, agentId, e.model))
      const since = await $.clock.now()
      const open = { doing: null, since, out: 0 }
      pulse.set(agentId, { ...open, tokens: newOf(agentId) })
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
        if (written >= 1 && begun.has(agentId)) pulse.set(agentId, { ...open, tokens: newOf(agentId) + Math.round(written), heardAt })
        yield chunk
      }
      const r = await stream.result
      try {
        await recordSpent($, r.usage, e.model)
        followSpend($)
        if (r.usage) await countAgent($, agentId, r.usage, id => begun.has(id), spawned.has(agentId))
        // one stopped meanwhile has no turn left
        if (begun.has(agentId)) pulse.set(agentId, { doing: doingOf(r.toolUses), since: await $.clock.now(), tokens: newOf(agentId), out: 0, limit: limitOf(r.toolUses) })
      } catch {
        // the step is worth more than its row
      }
      return r
    }
    const effort = typeof e.effort === 'string' ? e.effort : typeof e.effort === 'number' ? String(e.effort) : null
    if (e.model) await changeModel($, e.model)
    // a model without effort levels sends none
    const held = await readReading($)
    if (held?.effort !== effort || held.cachedBy !== e.model) await save($, previous => ({ ...previous, effort, cachedBy: e.model || previous.cachedBy }))
    answered.requests += 1
    if (e.model) answered.last.set(e.model, { at: await $.clock.now(), n: answered.requests })

    const askedAt = await $.clock.now()
    // loaded again in the middle of a turn, the mod did not see it start: this is the first word of it
    if (!mainTurn.isOpen) Object.assign(mainTurn, { isOpen: true, startedAt: askedAt })
    Object.assign(mainTurn, { doing: null, heardAt: askedAt, isStreaming: true, toolAt: null })
    announce($)
    await followTool($)
    const stream = next(e)
    const { said } = gauge
    let calls = 0
    let again = 0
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
        again = (await countMain($, chunk.usage)).again
        await measureRequest($, chunk.usage, { said, calls, isFirst: e.index === 0 })
        await alertContext($)
        await recordSpent($, chunk.usage, e.model)
        followSpend($)
      }
      yield chunk
    }
    const r = await stream.result.finally(() => {
      mainTurn.isStreaming = false
    })
    // Claude Code tells why once the response is over
    aside(noteMiss($, again))
    mainTurn.doing = doingOf(r?.toolUses ?? [])
    mainTurn.toolAt = mainTurn.doing ? await $.clock.now() : null
    mainTurn.tools = (r?.toolUses ?? []).map(use => use.name)
    announce($)
    await followTool($)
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
    // the summary is a request of its own, and no turn tells of it. One made ahead says what it took then, and not again as it is put in place
    const count = async (usage: Parameters<typeof recordSpent>[1], isPlaced: boolean) => {
      await countSummary($, usage, e.agentId, isPlaced)
      const model = e.agentId ? spawned.get(e.agentId)?.model : (await readReading($))?.model
      if (usage && model) await recordSpent($, usage, model)
    }
    // a precompute installs nothing, and a subagent's transcript is not on the band
    if (e.agentId || e.trigger === 'precompute') {
      const r = await next(e)
      aside(count(r.skip === undefined ? r.usage : null, r.skip === undefined && e.trigger !== 'precompute'))
      return r
    }
    const onShow = await lensOnShow($)
    const resumed = await readActivity($)
    const before = (await readReading($))?.context ?? null
    const fixed = await measureFixed($)
    gauge.compactions += 1
    try {
      await enter($, 'compacting')
      const r = await next(e)
      aside(count(r.skip === undefined ? r.usage : null, r.skip === undefined))
      try {
        if (r.skip === undefined) {
          // what each model cached of the conversation is of no use to the one that takes its place
          answered.last.clear()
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
      Object.assign(mainTurn, { isOpen: false, doing: null, isStreaming: false, toolAt: null })
      const endedAt = await $.clock.now()
      await noteWakes($, wakes => leftAfter(wakes, endedAt, e.reason === 'aborted'))
      await settleLive($)
      await saveGrowth($)
      aside(refreshDetail($))
      const hasFailed = e.reason === 'error' || e.reason === 'refusal'
      await noteFailure($, hasFailed, e.reason === 'error' && (failure ?? 'rate_limit') === 'rate_limit')
      noteEnding($, e.reason === 'answer')
      failure = null
      // one the person stopped is no news to them
      await enter($, hasFailed ? 'failed' : e.reason === 'aborted' ? 'idle' : 'done')
      // one chosen while the response came in is the session's from here on, whichever model answered. With nothing chosen meanwhile the one that
      // answered stands: in plan mode `opusplan` and `haiku` send their requests to another model than the one the session says it is on
      if ((await modelNow($)) !== startedOn) await followModel($, e.usage?.model ?? null)
      else await changeModel($, e.usage?.model ?? null)
      // one chosen in the middle of the turn: what the next message sends is told once the turn is over
      if ((await readReading($))?.switchedTo) await armCache($)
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
    await forgetHeld($)
    await restoreCarried($)
    await closeDetail($)
    forgetLens()
    forgetLive()
    let context: ContextUsage | null = null
    try {
      // neither an id nor messages: a new, empty conversation
      if (e.id !== undefined || e.messages) context = loadedContext((await $.session.usage({ breakdown: 'summary' })).context)
    } catch {
      context = null
    }
    await changeLive($, () => null)
    await save($, previous => ({ ...previous, growth: null, growths: [], endedAt: null, cached: null, context, resumedTokens: back.tokens }))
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
    const isSwapped = e.reason === 'clear' || e.reason === 'resume'
    forgetEnding()
    await leaveOthers($)
    mainTurn.doing = null
    await closeDetail($)
    forgetLens()
    forgetLive()
    gauge.compactions = 0
    back.tokens = null
    mainTurn.isOpen = false
    if (e.reason === 'unload') stopFollowing()
    if (e.reason !== 'unload') {
      await changeEffects($, () => [])
      await changeActivity($, () => IDLE)
      await changeLive($, () => null)
      await dropTurns($, new Set(isSwapped ? begun.keys() : []))
      if (isSwapped) {
        // what runs in the background outlives the conversation that started it, whichever takes its place
        await changeWork($, forgiven)
        if (agentsOf(await readWork($)).length) attend($)
      } else {
        for (const one of [spawned, begun, pulse]) one.clear()
        await changeWork($, () => NONE)
      }
      await save($, previous => ({ ...previous, growth: null, growths: [], endedAt: null, cached: null, context: null, cacheExpiresAt: null, recacheTokens: null, coldTokens: null, cachedBy: null, switchedTo: null, resumedTokens: null, wakes: e.reason === 'clear' || isBranching ? previous.wakes : [] }))
      if (isSwapped) {
        await armWakes($)
        await armExpiry($)
        armRise($)
        await carryOver($)
        // what goes on is told under the new id
        announce($)
      }
    }
    return next(e)
  })

  // A change through /model, its menu or the settings, before the next response.
  on('config.set', async ($, e, next) => {
    const r = await next(e)
    if (e.key === 'model') {
      await followModel($)
      // the menu of the models changes the effort as well, of the same model too: the next request tells it
      await save($, previous => ({ ...previous, effort: null }))
    }
    if (e.key === 'language') {
      const locale = await detectLocale($, options.language, typeof e.value === 'string' ? e.value : '')
      await save($, previous => ({ ...previous, locale }))
    }
    // whoever asks for less motion in the middle of a response gets it there and then. The list of settings has the old answer at this moment
    if (e.key === 'reduceMotion' && r.value === true) {
      chosen.isAnimated = false
      sleep()
      if (mainTurn.isOpen || agentsOf(await readWork($)).length) attend($)
      await changeTick($, n => (n + 1) % 1_000_000)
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
      aside(noteReturn($))
      if (!mainTurn.isOpen && e.action === 'chat:cancel') aside(noteWakes($, wakes => wakes.filter(one => !one.isLoop)))
      return next(e)
    }
    await stopDemo($)
    return {}
  })

  // The terminal could not draw the icon that moves: it draws the band again by itself, with one that stands still.
  on('ui.fault', (_$, e, next) => {
    if (e.element === 'icon') sight.hasIcon = false
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, ($, e, next) => drawBand($, e, next))
}
