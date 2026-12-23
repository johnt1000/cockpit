import type { EngineInterface, MatchedHook } from 'claude-code'

import type { Detail, Reading, Work } from '../../types'
import {
  bar,
  BREATH,
  breath,
  CACHE_COUNTDOWN_MS,
  CELLS,
  cellWidth,
  clockLeft,
  COLD_MIN_TOKENS,
  contextCount,
  effortIcon,
  freedLast,
  HEAVY_RISE,
  glintAt,
  icon,
  isAtWork,
  isOldReading,
  isRunning,
  levelAt,
  levels,
  limitsOf,
  liveContext,
  localNumber,
  minutesLeft,
  modelColor,
  modelName,
  morphFrame,
  morphStep,
  pickFit,
  resetLabel,
  RISE_VISIBLE_MS,
  TICK_MS,
  runsOutLabel,
  SHORT_CELLS,
  shortTokens,
  stillKnown,
  topLevel,
  wakeLabel,
  windowName,
} from '../band'
import type { BarPart, Fit } from '../band'
import type { Messages } from '../i18n'
import { fit, grownLens, HEADED, lensNotes, lensRows, rowGaps } from '../lens'
import type { Span, View } from '../lens'
import { dueShare, forecast, unusedShare } from '../pace'
import { isSpendWindow, spendRows } from '../spend'
import { quotaRows } from '../quota'
import { CALL_SIGNS } from '../peers'
import { comingWakes, lateBy } from '../wake'
import { AGENT_ICON, age, agentsAge, agentsOf, clean, crewAge, crewRise, hereOf, shownActivity, stuckFor, tasksOf, turnSign, workRows } from '../work'
import { toldAt } from './clock'
import { pulse } from './crew'
import { toggleDetail } from './rows'
import { chosen, gauge, mainTurn, messagesFor, readActivity, readDetail, readEffects, readIsOff, readLive, readNeighbors, readReading, readRhythm, readTick, readTurns, readWaiters, readWork, renewed, sight, signed } from './state'
import { demoScene } from './tour'
import { isPlanLong } from './waits'

// The band, and the rows open under it.

// Under the pointer a Button swaps its colors, which garbles a colored item: it keeps them, and its name is underlined.
const CALM = { inverse: false } as const
const DETAIL_ROWS = 7
const WORK_ROWS = 10
const MISS_MS = 3_600_000
// of the name of another session, on the band
const NAME_CELLS = 16
// and with little room
const NAME_LEAST = 10
// from this much of the context on, the bar shows where it is compacted
const STOP_FROM = 50

// `isCalm`: a window whose pace is known and does not end it early. A high figure asks for nothing there until it is near the end: in color, a point
// or two ahead of the clock, it would take the only one there is from what is alive
const alertOf = (p: number, top = 90, isCalm = false) => (p >= top ? 'error' : p >= 70 && !isCalm ? 'warning' : null)

// Claude Code refuses the whole band for one control character in it: a name that holds one is drawn with a blank in its place.
const drawn = (text: string): string => signed(text.replace(/\p{Cc}/gu, ' '))

type Draw = MatchedHook<'ui.render', { component: 'AbovePrompt' }>

// A run of text on the band, in one tone. How wide the band is and how it is drawn both come from these.
type Run = Span & { key: string }

// What stands for one window of the quota, or for the context.
type Item = {
  id: string
  label: string
  // the level it has reached
  alert: 'warning' | 'error' | null
  bar: { percent: number; from: number; due: number | null; stop?: number | null }
  percent: string
  isRising: boolean
  // read by another session, before this one had anything of its own
  isFaint?: boolean
  rise?: string
  isHeavy?: boolean
  // when it runs out at the current pace
  out?: string
  outAt?: number
  // it runs out within the hour, and `out` says in how long
  isSoon?: boolean
  // nothing was used in it yet, and it has no end until something is
  isUnstarted?: boolean
  // the share that is about to go unused
  unused?: number
  reset?: string
  // the quota is used up until that reset
  isSpent?: boolean
  count?: string
  isTight?: boolean
  // told on any band: with nothing that moves, the word is all there is
  isKept?: boolean
  // the count says so with its ~; with no room for it, the percentage does
  isEstimate?: boolean
}

// Pieces have a space between them, and the runs of one piece none.
const widthOf = (pieces: readonly Run[][]): number => pieces.reduce((n, piece) => piece.reduce((m, run) => m + cellWidth(run.text), n), Math.max(0, pieces.length - 1))

// Those pieces with the light that crosses an item on some of their cells.
function lit(pieces: Run[][], [from, to]: [number, number]): Run[][] {
  let at = 0
  return pieces.map((piece, i) => {
    if (i > 0) at += 1
    return piece.flatMap(run => {
      const cut = { before: '', on: '', after: '' }
      for (const c of run.text) {
        cut[at < from ? 'before' : at < to ? 'on' : 'after'] += c
        at += cellWidth(c)
      }
      const parts: Run[] = [
        { ...run, text: cut.before },
        { key: `${run.key}-on`, text: cut.on, color: 'text', isBold: true },
        { ...run, key: `${run.key}-after`, text: cut.after },
      ]
      return parts.filter(part => part.text !== '')
    })
  })
}

// The models at work right now: the conversation's while it responds, and those of the agents running.
function workingModels(isAtWork: boolean, jobs: Work, data: Reading, t: Messages): Set<string> {
  const names = new Set(agentsOf(jobs).flatMap(job => (job.model ? [modelName(job.model, t)] : [])))
  if (isAtWork) names.add(modelName(data.model, t))
  return names
}

// The drawing, from what the session holds or from a scene of the demo. It changes nothing.
export async function drawBand($: EngineInterface, e: Parameters<Draw>[1], next: Parameters<Draw>[2]): Promise<Awaited<ReturnType<Draw>>> {
  const held = await readReading($)
  // read before anything can leave: a demo starts on a band that is off as well, and this is what draws it
  await readTick($)
  // a demo draws its scene in place of what the session holds, off or not, and leaves all of it as it is
  const scene = e.props.hasSurvey ? null : await demoScene($, held, e.surface === 'terminal')
  const data = scene ? scene.data : held
  if (e.props.hasSurvey || data === null || (!scene && (await readIsOff($)))) return next(e)
  const { Box, Button, Text } = $.ui.resolve(e)
  // only a terminal has the icon that draws itself, and a demo draws its own frames
  const { Client } = e.surface === 'terminal' && !scene && chosen.isAnimated && sight.hasIcon ? $.ui.resolve(e) : { Client: null }
  // elsewhere a Button is drawn as a native one; in a demo nothing opens
  const isClickable = e.surface === 'terminal' && !scene
  const now = await $.clock.now()
  const state = scene ? scene.state : await readActivity($)
  const running = (scene ? scene.effects.filter(() => chosen.isAnimated) : await readEffects($)).filter(one => isRunning(one, now))
  const t = messagesFor(data)
  const isWorking = state.phase === 'working'
  const isCompacting = state.phase === 'compacting'
  const jobs: Work = scene ? scene.jobs : await readWork($)
  const open = scene ? scene.open : isClickable ? await readDetail($) : null
  const caption = scene ? scene.caption : ''
  const shownState = shownActivity(state, jobs, now)
  const hasFailed = shownState.phase === 'failed'
  // the model of the conversation, in the color of its family
  const tone = modelColor(data.model)

  // ---------- the model, and what is at work ----------
  const atWork = agentsOf(jobs).length
  const stuck = stuckFor(jobs, scene ? scene.pulse : pulse, now)
  const tasks = tasksOf(jobs)
  const tasksFor = crewAge(tasks, now)
  const failures = jobs.failed.filter(one => one.kind === 'agent').length
  // of what needs the person the band has the most pressing: with an agent of this session failed, only another one that waits stands beside it
  const waiters = (scene ? scene.waiters : await readWaiters($)).filter(one => failures === 0 || one.call === 'waiting')
  const hasNeighbor = scene ? scene.hasNeighbor : (await readNeighbors($)) > 0
  // the tool in use, or that the model has gone quiet
  const turn = isCompacting ? null : turnSign(scene ? (scene.turn ?? { ...mainTurn, isOpen: false }) : mainTurn, now, t, !chosen.isAnimated)
  const change = running.find(one => one.kind === 'model')
  const nameParts =
    change?.kind === 'model'
      ? morphFrame({ from: change.from, to: change.to, step: morphStep(change, now) })
      : [{ text: modelName(data.model, t), isParticle: false }]
  // one other session alone goes by its name, which tells where to look
  // one that failed always does, on any band: a ✗ with a number is that of the agents of this session
  const first = waiters[0]
  const isFailed = first?.call === 'failed'
  const waiterIn = (d: Fit): string => {
    if (!first || !(isFailed || (waiters.length === 1 && d.names))) return ''
    return fit([{ text: clean(first.name) || (isFailed ? t.needs.elsewhere : '') }], d.names ? NAME_CELLS : NAME_LEAST).map(one => one.text).join('')
  }
  // all of one kind, the most pressing there is
  const call = waiters[0]?.call ?? 'waiting'
  const waitedFor = Math.max(0, ...waiters.map(one => now - one.since))
  const waited = waitedFor >= 60_000 ? ` ${age(waitedFor)}` : ''
  // What is alive has one place, right after the model, and is lit: the agents or, with none, the tool in use, and what runs in the background.
  // One time is enough there: that of the agents, or of the tool, or of the command. The rows have the others.
  // `hasRoom`: for the tool or for how long the agents have been at it, which take the place of nothing else.
  const headOf = (d: Fit, hasRoom: boolean): Run[][] => {
    const pieces: Run[][] = [nameParts.map((part, i): Run => ({ key: `name-${i}`, text: part.text, color: part.isParticle ? 'warning' : change ? tone : 'text', isBold: !part.isParticle }))]
    if (turn && (turn.isQuiet || ((hasRoom || scene !== null) && !atWork))) pieces.push([{ key: 'turn', text: turn.text, ...(turn.isLong ? toneOf('turn', 'warning') : { color: 'text' as const }) }])
    const count: Run = { key: 'count', text: `×${atWork}`, color: 'text' }
    // of one that has stopped the ⚠ says for how long, and that alone: the count stays out of its color
    if (atWork) pieces.push([count, stuck === null ? { key: 'crew', text: hasRoom ? agentsAge(jobs, now) : '', color: 'text' as const } : { key: 'stuck', text: ` ⚠ ${age(stuck)}`, ...toneOf('stuck', 'warning') }].filter(run => run.text !== ''))
    // a command left running: with the rest of the band still, it is what says that something is going on
    if (tasks.count) pieces.push([{ key: 'tasks', text: `▪${tasks.count}${d.longBars && !atWork ? tasksFor : ''}`, color: 'text' }])
    if (failures) pieces.push([{ key: 'failed', text: `✗${failures}`, ...toneOf('failed', 'error') }])
    if (hasNeighbor) pieces.push([{ key: 'neighbor', text: '⇄', color: 'text' }])
    const waiter = waiterIn(d)
    const more = waiters.length > 1 ? ` +${waiters.length - 1}` : ''
    if (waiters.length) pieces.push([{ key: 'waiting', text: `${CALL_SIGNS[call]}${waiter ? ` ${waiter}${more}` : waiters.length}${d.longBars ? waited : ''}`, ...toneOf('waiting', call === 'failed' ? 'error' : 'warning') }])
    return pieces
  }

  // ---------- the prompt cache at rest ----------
  const cacheLeft = data.cacheExpiresAt ? data.cacheExpiresAt - now : 0
  // with the animations off the activity stays idle, and the turn tells by itself
  const isResting = !isWorking && !isCompacting && (scene !== null || !mainTurn.isOpen)
  const isCounting = isResting && cacheLeft > 0 && cacheLeft <= (data.cacheCountMs ?? CACHE_COUNTDOWN_MS) && (data.recacheTokens ?? 0) >= COLD_MIN_TOKENS
  // of a session left open, or of a conversation brought back
  const cold = data.coldTokens ?? data.resumedTokens
  const isCold = isResting && cacheLeft <= 0 && Boolean(cold)

  // ---------- the quota and the context ----------
  const item = (id: string, label: string, percent: number, { isLive = false, isCalm = false, isGuess = false, due = null as number | null } = {}): Item => {
    const move = running.find(one => one.kind === 'level' && one.id === id)
    const from = move?.kind === 'level' ? move.from : percent
    const isRising = move?.kind === 'level' && move.to > move.from
    // the figure is the one that was read, from the first moment: only the bar takes its time. That of the live count already climbs by itself
    const shown = move?.kind === 'level' && (!isLive || !isRising) ? levelAt(move, now) : percent
    const said = `${isGuess ? '~' : ''}${Math.round(percent)}`
    return {
      id,
      label,
      alert: alertOf(Math.round(percent), id === 'context' ? topLevel(data) : 90, isCalm),
      bar: { percent: shown, from: isRising ? from : shown, due },
      // two figures wide from the start, so nothing shifts from 9 to 10
      percent: `${said.padStart(2, '\u00a0')}%`,
      isRising,
    }
  }

  // of the windows used up, the one that keeps the person waiting
  const lastFull = freedLast(data.windows)
  const rhythm = scene ? null : await readRhythm($)
  const isOld = isOldReading(data, now)
  // with no reading yet, what another session read last: as an estimate, with no level and no warning, since it may be of another account
  const known = data.windows.length === 0 && !data.hasNoQuota ? stillKnown(data.lastKnown, now) : []
  const resetOf = (w: { resetsAt?: string }, isWhole = false): string => (w.resetsAt ? resetLabel(Date.parse(w.resetsAt), now, t, isWhole) : '')
  const items: Item[] = known.map(w => ({ ...item(w.kind, windowName(w.kind, t), w.percentUsed, { isGuess: true }), isFaint: true, reset: resetOf(w) }))
  for (const { id, percent, window: w } of levels(data)) {
    if (!w) continue
    const ahead = forecast(w, now, rhythm)
    // a figure only rises within its window: one nobody has read for long can be too low, and what it promises to leave too much
    const isGuess = isOld || w.isAssumed === true
    // while agents work, all they added; otherwise the last step, for a minute
    const rise = crewRise(jobs, w) || (w.roseAt !== undefined && now - w.roseAt < RISE_VISIBLE_MS ? (w.rise ?? 0) : 0)
    const isSoon = ahead.out !== null && ahead.out > now && ahead.out - now <= 3_600_000
    const out = ahead.out === null ? '' : isSoon ? minutesLeft(ahead.out, now, t) : runsOutLabel(ahead.out, now, t, ahead.isDayOnly)
    const base = item(id, windowName(id, t), percent, { isCalm: ahead.out === null && ahead.end !== null, isGuess, due: dueShare(w, now, rhythm) })
    items.push({
      ...base,
      rise: rise > 0 ? `↑${localNumber(rise, t)}` : '',
      isHeavy: w.kind === 'five_hour' && rise >= HEAVY_RISE,
      out,
      isSoon,
      isUnstarted: w.kind === 'five_hour' && !w.resetsAt && Math.round(percent) === 0,
      outAt: ahead.out ?? undefined,
      unused: isGuess ? 0 : (unusedShare(w, now, rhythm) ?? 0),
      // two moments of the same day are told by the hour
      reset: resetOf(w, w === lastFull || (!isSoon && out !== '' && out === resetOf(w))),
      isSpent: w === lastFull,
    })
  }
  const shownLive = scene ? scene.live : await readLive($)
  // the total a request reported is exact; what is counted from the text coming in is not
  const context = liveContext(data, shownLive, !scene && gauge.isMeasured && gauge.streamed === 0 && shownLive === gauge.anchor)
  if (context) {
    const count = contextCount(context, data, t)
    const base = item('context', t.context, context.percent, { isLive: true })
    const took = now - state.since
    const { compactAt } = limitsOf(data)
    const line = { ...base.bar, stop: compactAt && context.percent >= STOP_FROM ? (compactAt / context.window) * 100 : null }
    items.push(isCompacting ? { ...base, bar: line, count: `${t.compacting}${took >= 10_000 && !scene ? ` ${age(took)}` : ''}`, isKept: true } : { ...base, bar: line, count: count.text, isTight: count.isWarning, isEstimate: data.context?.isEstimate })
  } else if (running.some(one => one.kind === 'level' && one.id === 'context')) {
    // draining after a compaction
    items.push(item('context', t.context, 0))
  }

  // ---------- the one that stands out ----------
  // The band is grey: a color says there is something to do, and only one thing at a time has it. What else warns keeps its sign and stands in
  // the text's own color.
  const isWarned = (one: Item): boolean => !one.isFaint && !one.isSpent && (one.alert === 'error' || Boolean(one.out))
  const inContext = items.find(one => one.id === 'context')
  const hot: string | undefined = [
    items.find(one => one.isSpent)?.id,
    // of this very conversation
    hasFailed ? 'over' : undefined,
    // what is finished is lit, and asks for nothing
    waiters.length && call !== 'finished' ? 'waiting' : undefined,
    inContext && (inContext.alert === 'error' || inContext.isTight) ? 'context' : undefined,
    // of two windows, the one that runs out first
    items.filter(one => one.id !== 'context' && isWarned(one)).sort((a, b) => (a.outAt ?? now) - (b.outAt ?? now))[0]?.id,
    stuck === null ? undefined : 'stuck',
    turn?.isLong ? 'turn' : undefined,
    failures ? 'failed' : undefined,
    items.find(one => one.alert && !one.isFaint)?.id,
    isCounting && cacheLeft <= CACHE_COUNTDOWN_MS ? 'cache' : undefined,
    items.find(one => one.unused)?.id,
    isCold ? 'cache' : undefined,
  ].find(one => one !== undefined)
  function toneOf(id: string, color: NonNullable<Span['color']>): Pick<Span, 'color'> {
    return { color: hot === id ? color : 'text' }
  }

  // What an item says, in as many words as there is room for. What warns stays on the narrowest band.
  const piecesOf = (one: Item, d: Fit): Run[][] => {
    if (one.isFaint) {
      // the reset it was read with says whether to wait for it; that of the week can wait
      const reset: Run[][] = one.reset && (one.id !== 'seven_day' || d.weekResets) ? [[{ key: 'reset', text: one.reset, isDim: true }]] : []
      return [[{ key: 'label', text: one.label, isDim: true }], [{ key: 'percent', text: one.percent, isDim: true }], ...reset]
    }
    const isHot = hot === one.id
    const color = one.alert === 'error' || one.isSpent ? 'error' : one.alert || one.out || one.isTight ? 'warning' : 'suggestion'
    const quiet: Pick<Span, 'color' | 'isDim'> = isHot ? { color } : { isDim: true }
    // what is used and the stroke of the pace are values, and the line under them is a label: the fainter gray of a theme is lost on many a background
    const inBar = (part: BarPart['tone']): Pick<Span, 'color' | 'isDim' | 'isBold'> => (part === 'empty' ? { isDim: true } : { color: isHot && part !== 'due' ? color : 'text', ...(part === 'gained' ? { isBold: true } : {}) })
    const pieces: Run[][] = [
      [{ key: 'label', text: one.label, ...quiet }],
      d.bars ? bar(one.bar.percent, { ...one.bar, cells: d.longBars ? CELLS : SHORT_CELLS }).map(({ text, tone: part }, i): Run => ({ key: `${part}-${i}`, text, ...inBar(part) })) : [],
      [{ key: 'percent', text: one.isEstimate && !d.words && !one.isTight ? `~${one.percent.trim()}` : one.percent, color: isHot ? color : 'text', isBold: isHot || one.alert !== null || one.isRising }],
    ]
    if (one.rise && d.rises) pieces.push([{ key: 'rise', text: one.rise, ...(one.out && isHot ? { color } : one.isHeavy ? { color: 'text', isBold: true } : { isDim: true }) }])
    if (one.out) pieces.push([{ key: 'warning', text: `⚠ ${d.words && !one.isSoon ? `${t.runsOut} ` : ''}${one.out}`, color: isHot ? color : 'text', isBold: isHot }])
    if (one.unused) pieces.push([{ key: 'unused', text: `◌ ${d.words ? t.unused.replace('{n}', String(one.unused)) : `~${one.unused}%`}`, color: isHot ? color : 'text' }])
    if (one.isUnstarted && d.words) pieces.push([{ key: 'unstarted', text: t.unstarted, isDim: true }])
    if (one.reset && one.isSpent) pieces.push([{ key: 'reset', text: `↺ ${one.reset}`, color: isHot ? color : 'text' }])
    // beside a ⚠ it says for how long there would be no quota, and needs its sign to be told from it
    else if (one.reset && (one.id.startsWith('seven_day') ? (one.out ? d.weekOutReset : d.weekResets) : one.out ? d.outReset : d.resets)) pieces.push([{ key: 'reset', text: one.out ? `↺ ${one.reset}` : one.reset, isDim: true }])
    if (one.count && one.isTight) pieces.push([{ key: 'tokens', text: one.count, color: isHot ? color : 'text' }])
    else if (one.count && (d.words || one.isKept)) pieces.push([{ key: 'tokens', text: one.count, isDim: true }])
    return pieces.filter(piece => piece.length > 0)
  }

  // ---------- the prompt cache ----------
  const isPending = data.windows.length === 0 && !data.hasNoQuota && known.length === 0
  const cacheText = (d: Fit): string => {
    const word = d.words ? `${t.cache} ` : ''
    if (isCounting) {
      const left = cacheLeft > CACHE_COUNTDOWN_MS ? minutesLeft(now + cacheLeft, now, t) : clockLeft(now + cacheLeft, now)
      const weight = d.words ? ` · ${shortTokens(data.recacheTokens ?? 0, t)}` : ''
      return `◷ ${word}${left}${weight}`
    }
    return isCold && cold ? `❄ ${word}${shortTokens(cold, t)}` : ''
  }

  // ---------- the next wake-up ----------
  const wakes = comingWakes(data.wakes, now)
  const [nextWake] = wakes
  // one that repeats can start late, and says by how much; one that comes once the cache has expired has all of the conversation to send again
  const late = nextWake ? lateBy(nextWake, now) : 0
  const isWakeCold = nextWake !== undefined && !isCold && Boolean(data.cacheExpiresAt) && nextWake.at > (data.cacheExpiresAt ?? 0) && (data.recacheTokens ?? 0) >= COLD_MIN_TOKENS
  const wakeText = (d: Fit): string => (nextWake && isResting && d.wake ? `☾ ${nextWake.isRecurring ? '~' : ''}${wakeLabel(nextWake.at, now, t)}${late ? ` +${age(late)}` : ''}${isWakeCold ? ' ❄' : ''}` : '')

  // ---------- what fits ----------
  const markOf = (d: Fit): string => (scene ? `▶ ${d.words ? 'demo ' : ''}${scene.left}` : '')
  // between the groups; the icon comes with a space after it
  const gapOf = (d: Fit): number => (d.air ? 4 : 2)
  const widthAt = (d: Fit, hasRoom: boolean): number => {
    const groups = [
      cellWidth(markOf(d)),
      2 + widthOf(headOf(d, hasRoom)) + (data.effort ? 2 : 0),
      isPending && d.words ? cellWidth(t.quotaPending) : 0,
      ...items.map(one => widthOf(piecesOf(one, d))),
      cellWidth(cacheText(d)),
      cellWidth(wakeText(d)),
    ].filter(cells => cells > 0)
    return groups.reduce((n, cells) => n + cells, gapOf(d) * (groups.length - 1))
  }
  const { bodyColumns = Number.POSITIVE_INFINITY } = e.props
  const least = pickFit(e.props.bodyColumns, d => widthAt(d, false))
  // the tool in use comes and goes, and what stands on the band stays as it is: nothing leaves for it but the wider space
  const roomy = [least, { ...least, air: false }].find(d => widthAt(d, true) <= bodyColumns)
  const shape = roomy ?? least
  const isWorkingNow = isAtWork(shownState)
  if (e.surface === 'terminal' && !scene) {
    sight.hasTool = roomy !== undefined && atWork === 0
    sight.hasCount = items.some(one => one.id === 'context' && Boolean(one.count) && (shape.words || one.isTight === true))
    sight.told = toldAt(state, jobs, now, turn)
  }
  // in color while it works, and that color is given up to whatever calls for the person
  const iconColor = hasFailed ? toneOf('over', 'error').color : isWorkingNow && hot === undefined ? 'suggestion' : 'text'
  const cache = cacheText(shape)
  const wake = wakeText(shape)
  const mark = markOf(shape)

  // the rows an item opens; both quota windows open the same ones
  const opens = (id: string): Detail['kind'] | null => (!isClickable ? null : id === 'context' ? 'context' : isSpendWindow(id) ? 'spend' : null)
  const written = (run: Run, link: { isOpen?: boolean; hasHover?: boolean } = {}) => (
    <Text key={run.key} color={run.color} dimColor={run.isDim} bold={run.isBold} underline={link.isOpen} hover={link.hasHover ? { underline: true } : undefined}>
      {drawn(run.text)}
    </Text>
  )
  // pieces in one line of a Button, which lays out only text: the spaces between them are text too
  const spaced = (pieces: ReturnType<typeof written>[][]) =>
    pieces.flatMap((piece, i) => (i === 0 ? piece : [<Text key={`space-${i}`} dimColor>{' '}</Text>, ...piece]))

  // one light at a time, on the most pressing of the items that call for it
  const glints = running.filter(it => it.kind === 'glint')
  const glint = glints.find(it => it.id === hot) ?? glints.at(-1)
  // the name opens the rows of what is at work, with anything at work or not
  const shone = (id: string, pieces: Run[][]): Run[][] => {
    const one = glint?.id === id ? glint : undefined
    return one ? lit(pieces, glintAt(one, now, widthOf(pieces))) : pieces
  }
  const head = headOf(shape, roomy !== undefined)
  const name = spaced((waiters.length ? [...head.slice(0, -1), ...shone('waiting', head.slice(-1))] : head).map(piece => piece.map(run => written(run, { isOpen: open?.kind === 'work', hasHover: isClickable }))))

  const opener = (key: string, kind: Detail['kind'], inside: ReturnType<typeof written>) =>
    isClickable ? (
      <Box key={`${key}-hover`}>
        <Button key={key} plain hover={CALM} onPress={() => toggleDetail($, kind)}>
          {inside}
        </Button>
      </Box>
    ) : (
      <Box key={key}>{inside}</Box>
    )

  // ---------- for a screen reader ----------
  // The same band in words, with no line and no sign to be read out.
  const spokenLines = (): string[] => {
    const say = (text: string, words: Record<string, string>): string => Object.entries(words).reduce((said, [name, word]) => said.replace(`{${name}}`, word), text)
    const head = [
      modelName(data.model, t),
      data.effort ? say(t.spoken.effort, { level: (t.effort[data.effort as keyof Messages['effort']] ?? data.effort).toLocaleLowerCase() }) : '',
      isCompacting ? t.compacting : isWorking || mainTurn.isOpen ? [t.spoken.responding, turn?.text].filter(Boolean).join(', ') : '',
      hasFailed ? t.work.failed : shownState.phase === 'done' ? t.work.done : '',
      atWork ? say(t.counts.agent[atWork === 1 ? 0 : 1], { n: String(atWork) }) : '',
      stuck === null ? '' : say(t.spoken.silent, { time: age(stuck) }),
      tasks.count ? `${say(t.counts.shell[tasks.count === 1 ? 0 : 1], { n: String(tasks.count) })}${tasksFor}` : '',
      failures ? `${say(t.counts.agent[failures === 1 ? 0 : 1], { n: String(failures) })}: ${t.work.failed}` : '',
      hasNeighbor ? t.spoken.neighbor : '',
      ...waiters.map(one => `${clean(one.name)}: ${{ waiting: t.work.waiting, failed: t.work.failed, finished: t.work.done }[one.call]}`),
    ]
    const each = items.map(one =>
      [
        `${one.label} ${one.percent.trim()}`,
        now - (renewed.get(one.id) ?? Number.NEGATIVE_INFINITY) < RISE_VISIBLE_MS ? t.spoken.fresh : '',
        one.rise ? say(t.spoken.rise, { n: one.rise.slice(1) }) : '',
        one.out ? `${t.runsOut} ${one.out}` : '',
        one.unused ? t.unused.replace('{n}', String(one.unused)) : '',
        one.reset ? say(t.quota.resets, { time: one.reset }) : '',
        one.count ? (one.count.includes('↓') ? say(t.spoken.left, { n: one.count.replace(/^[^↓]*↓/, '') }) : one.count) : '',
        one.isTight ? t.spoken.tight : '',
      ],
    )
    const cacheSaid = isCounting ? cacheText(shape).replace(/^◷ /, '') : isCold && cold ? say(t.spoken.cold, { n: shortTokens(cold, t) }) : ''
    const wakeSaid = nextWake && isResting ? `${t.work.wake}: ${wakeLabel(nextWake.at, now, t)}${late ? `, ${say(t.spoken.late, { time: age(late) })}` : ''}` : ''
    return [head, [isPending ? t.quotaPending : ''], ...each, [cacheSaid], [wakeSaid]].map(parts => parts.filter(Boolean).join(', ')).filter(Boolean)
  }

  // ---------- the rows ----------
  // the band keeps its row, so the rest never scrolls; on a short terminal the rows take the margin too
  const maxRows = (e.props.maxRows ?? 24) - (caption ? 1 : 0)
  const room = Math.min(open?.kind === 'context' ? DETAIL_ROWS : WORK_ROWS, maxRows - 1)
  const columns = e.props.bodyColumns ?? 80
  // rows are drawn again once a second: a frame for each, in place of whichever the clock happens to be on
  const beat = chosen.isAnimated ? breath(Math.floor(now / 1_000) * TICK_MS) : AGENT_ICON
  const message = scene ? scene.message : !open ? null : { turns: await readTurns($), isOver: !mainTurn.isOpen && atWork === 0 }
  const under = (): View => {
    if (open?.kind === 'work') return workRows(jobs, scene ? scene.pulse : pulse, open.peers, t, now, columns, room, beat, wakes, scene ? scene.here : hereOf(mainTurn, data.model), message)
    if (open?.kind === 'spend') {
      // where each window stands, and under it what was used of them
      // on a short terminal the models have their rows first: the band has the windows as well, and the part of this session goes before them
      const forUsed = Math.min(DETAIL_ROWS, maxRows - 1, Math.max(2, open.spend.models.length + 2))
      const quota = quotaRows(data.windows, rhythm, t, now, columns, open.spend.mine ?? null, isOld, { most: open.spend.most, latest: open.spend.now, readAt: data.readAt }).slice(0, Math.max(0, maxRows - 1 - forUsed))
      const used = spendRows(open.spend, t, now, columns, forUsed, modelName(data.model, t), workingModels(!isResting, jobs, data, t), beat)
      return { rows: [...quota, ...used], breaks: [0, quota.length, quota.length + 1] }
    }
    // of a message that is over it is news for an hour
    const last = message?.turns.miss
    const miss = last && message.isOver && now - last.at >= MISS_MS ? null : last
    const notes = lensNotes(miss, age(now - (miss?.at ?? now)), isPlanLong(data), t, columns)
    return { rows: open?.kind === 'context' && context ? lensRows(grownLens(open.lens, context.tokens, gauge.said), t, columns, room, notes) : [], breaks: HEADED }
  }
  const view = under()
  const { rows } = view

  const gaps = rowGaps(view, maxRows - 2 - rows.length)
  const isSpoken = chosen.isSpoken && !scene
  // a run of a bar is drawn, and says nothing read out
  const isLine = (text: string): boolean => isSpoken && /^[━╾─┿┽┼┤┥░▒▓█·┆]+$/u.test(text)

  return (
    <Box flexDirection="column" marginTop={rows.length + 2 > maxRows ? 0 : 1}>
      {/* where not even the least fits, whole items go to a second row: left to shrink, they would break in the middle of their words */}
      {isSpoken ? (
        <Box columnGap={1} flexWrap="wrap">
          {spokenLines().map((said, i) => (
            <Text key={`said-${i}`}>{`${drawn(said)}.`}</Text>
          ))}
        </Box>
      ) : (
      <Box columnGap={gapOf(shape)} flexWrap="wrap">
        {mark ? <Text color="suggestion">{drawn(mark)}</Text> : null}
        <Box gap="xs">
          {isWorkingNow && Client ? (
            <Client key="icon" module="./icon.tsx" width={1} height={1} props={{ signs: BREATH.map(signed), still: signed(AGENT_ICON), beat: TICK_MS, color: iconColor }} />
          ) : (
            <Text color={shownState.phase === 'idle' ? undefined : iconColor} dimColor={shownState.phase === 'idle'} bold={isWorkingNow || hasFailed}>
              {drawn(icon(shownState, now, !scene || !chosen.isAnimated))}
            </Text>
          )}
          {isClickable ? (
            <Box key="work-hover">
              <Button key="work" plain hover={CALM} onPress={() => toggleDetail($, 'work')}>
                {name}
              </Button>
            </Box>
          ) : (
            <Box>{name}</Box>
          )}
          {data.effort ? <Text dimColor>{drawn(effortIcon(data.effort))}</Text> : null}
        </Box>
        {isPending && shape.words ? <Text dimColor>{t.quotaPending}</Text> : null}
        {items.map(one => {
          const kind = one.isFaint ? null : opens(one.id)
          // the label stands for the whole item: it is underlined while the rows are open, and under the pointer
          const pieces = shone(one.id, piecesOf(one, shape)).map(piece => piece.map(run => written(run, run.key.startsWith('label') ? { isOpen: open !== null && open.kind === kind, hasHover: kind !== null } : {})))
          return kind ? (
            <Box key={`${one.id}-hover`}>
              <Button key={one.id} plain hover={CALM} onPress={() => toggleDetail($, kind)}>
                {spaced(pieces)}
              </Button>
            </Box>
          ) : (
            <Box key={one.id} gap="xs">
              {pieces.map((piece, i) => (piece.length === 1 ? piece[0] : <Box key={`piece-${i}`}>{piece}</Box>))}
            </Box>
          )
        })}
        {/* what the cache holds is the context, and a wake-up has its row among what is at work */}
        {cache ? opener('cache', 'context', <Text color={hot !== 'cache' ? undefined : isCounting ? 'warning' : 'suggestion'} dimColor={hot !== 'cache'}>{drawn(cache)}</Text>) : null}
        {wake ? opener('wake', 'work', <Text color={late ? 'text' : undefined} dimColor={!late}>{drawn(wake)}</Text>) : null}
      </Box>
      )}
      {caption ? (
        <Box key="caption">
          <Text color="suggestion">{drawn(fit([{ text: `  ${caption}` }], columns).map(one => one.text).join(''))}</Text>
        </Box>
      ) : null}
      {rows.map((row, i) => (
        <Box key={`row-${i}`} marginTop={gaps[i] ?? 0}>
          {row.filter(one => !isLine(one.text)).map((one, k) =>
            one.isDim ? (
              <Text key={`part-${k}`} dimColor>
                {drawn(one.text)}
              </Text>
            ) : (
              <Text key={`part-${k}`} color={one.color ?? 'text'} bold={one.isBold}>
                {drawn(one.text)}
              </Text>
            ),
          )}
        </Box>
      ))}
    </Box>
  )
}
