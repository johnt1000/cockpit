import type { EngineInterface, MatchedHook } from 'claude-code'

import type { Detail, Reading, Work } from '../../types'
import {
  bar,
  barParts,
  breath,
  CACHE_COUNTDOWN_MS,
  cellWidth,
  COLD_MIN_TOKENS,
  contextCount,
  effortIcon,
  effortLabel,
  FAILED_ICON,
  freedLast,
  cellOf,
  icon,
  isBreathing,
  isActive,
  isBlinkOn,
  isOldReading,
  isRunning,
  levelAt,
  levels,
  liveContext,
  localNumber,
  modelColor,
  modelName,
  morphFrame,
  morphStep,
  pickFit,
  REST_ICON,
  RISE_VISIBLE_MS,
  TICK_MS,
  runsOutLabel,
  shortTokens,
  stillKnown,
  timeLabel,
  topLevel,
  wakeLabel,
  windowName,
} from '../band'
import type { Fit } from '../band'
import type { Messages } from '../i18n'
import { fit, grownLens, HEADED, lensRows, rowGaps } from '../lens'
import type { Span, View } from '../lens'
import { forecast, isOnCourse, unusedShare } from '../pace'
import { isSpendWindow, spendRows } from '../spend'
import { comingWakes } from '../wake'
import { AGENT_ICON, age, agentsOf, clean, crewRise, shownActivity, stuckFor, workRows } from '../work'
import { pulse } from './crew'
import { toggleDetail } from './rows'
import { chosen, gauge, mainTurn, messagesFor, readActivity, readDetail, readEffects, readIsOff, readLive, readReading, readRhythm, readTick, readWaiters, readWork, sight } from './state'
import { demoScene } from './tour'

// The band, and the rows open under it.

// Under the pointer a Button swaps its colors, which garbles a colored item: it keeps them, and its name is underlined.
const CALM = { inverse: false } as const
const DETAIL_ROWS = 7
const WORK_ROWS = 10
// of the name of another session, on the band
const NAME_CELLS = 16

// `isCalm`: a window used no faster than it passes, where a high figure is no warning until it is near the end
const usageColor = (p: number, top = 90, isCalm = false) => (p >= top ? 'error' : p >= 70 && !isCalm ? 'warning' : 'success')

// Claude Code refuses the whole band for one control character in it: a name that holds one is drawn with a blank in its place.
const drawn = (text: string): string => text.replace(/\p{Cc}/gu, ' ')

type Draw = MatchedHook<'ui.render', { component: 'AbovePrompt' }>

// A run of text on the band, in one tone. How wide the band is and how it is drawn both come from these.
type Run = Span & { key: string; isInverse?: boolean }

// What stands for one window of the quota, or for the context.
type Item = {
  id: string
  label: string
  color: 'success' | 'warning' | 'error'
  bar: { filled: string; gained: string; empty: string }
  percent: string
  isRising: boolean
  isBlinking: boolean
  // the window has just reset
  isFresh: boolean
  // read by another session, before this one had anything of its own
  isFaint?: boolean
  rise?: string
  // when it runs out at the current pace
  out?: string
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
  // on the screen, so the clock keeps its pace
  if (e.surface === 'terminal' && !e.props.isCollapsed) sight.isRefused = false

  const { Box, Button, Text } = $.ui.resolve(e)
  // only a terminal has the cell that is painted over, and a demo draws its own frames
  const { Raster } = e.surface === 'terminal' ? $.ui.resolve(e) : { Raster: null }
  // elsewhere a Button is drawn as a native one; in a demo nothing opens
  const isClickable = e.surface === 'terminal' && !scene
  const now = await $.clock.now()
  const state = scene ? scene.state : await readActivity($)
  // with the animations off the ✦ stays, which is a sign and not a movement
  const running = (scene ? scene.effects.filter(one => chosen.isAnimated || one.kind === 'fresh') : await readEffects($)).filter(one => isRunning(one, now))
  const t = messagesFor(data)
  const isWorking = state.phase === 'working'
  const isCompacting = state.phase === 'compacting'
  const jobs: Work = scene ? scene.jobs : await readWork($)
  const open = scene ? scene.open : isClickable ? await readDetail($) : null
  const caption = scene ? scene.caption : ''
  const shownState = shownActivity(state, jobs, now)
  const hasFailed = state.phase === 'failed' && isActive(state, now)
  // the model of the conversation, in the color of its family
  const tone = modelColor(data.model)

  // ---------- the model, and what is at work ----------
  const atWork = agentsOf(jobs).length
  const stuck = stuckFor(jobs, scene ? scene.pulse : pulse, now)
  const failures = jobs.failed.filter(one => one.kind === 'agent').length
  const waiters = scene ? scene.waiters : await readWaiters($)
  const change = running.find(one => one.kind === 'model')
  const nameParts =
    change?.kind === 'model'
      ? morphFrame({ from: change.from, to: change.to, step: morphStep(change, now) })
      : [{ text: modelName(data.model, t), isParticle: false }]
  // one other session alone goes by its name, which tells where to look
  const waiter = waiters.length === 1 ? fit([{ text: clean(waiters[0] ?? '') }], NAME_CELLS).map(one => one.text).join('') : ''
  const headOf = (d: Fit): Run[][] => {
    const pieces: Run[][] = [nameParts.map((part, i): Run => ({ key: `name-${i}`, text: part.text, color: part.isParticle ? 'warning' : tone, isBold: !part.isParticle }))]
    const count: Run = { key: 'count', text: `×${atWork}`, color: tone }
    // the count keeps its color: the time is that of one agent, and not of the crew
    if (atWork) pieces.push(stuck === null ? [count] : [count, { key: 'stuck', text: ` ⚠ ${age(stuck)}`, color: 'warning' }])
    if (failures) pieces.push([{ key: 'failed', text: `✗${failures}`, color: 'error' }])
    if (waiters.length) pieces.push([{ key: 'waiting', text: waiter && d.names ? `◆ ${waiter}` : `◆${waiters.length}`, color: 'warning' }])
    return pieces
  }
  const effort = effortLabel(data.effort, t)

  // ---------- the quota and the context ----------
  const item = (id: string, label: string, percent: number, { isLive = false, isCalm = false, isGuess = false } = {}): Item => {
    const move = running.find(one => one.kind === 'level' && one.id === id)
    const from = move?.kind === 'level' ? move.from : percent
    const isRising = move?.kind === 'level' && move.to > move.from
    // the live count already climbs by itself; only its fall is played
    const shown = move?.kind === 'level' && (!isLive || !isRising) ? levelAt(move, now) : percent
    const blink = running.find(one => one.kind === 'blink' && one.id === id)
    return {
      id,
      label,
      color: usageColor(Math.round(shown), id === 'context' ? topLevel(data) : 90, isCalm),
      bar: bar(shown, isRising ? from : shown),
      // as wide as the figure it is going to, so nothing shifts on the way from 9 to 10
      percent: `${isGuess ? '~' : ''}${String(Math.round(shown)).padStart(String(Math.round(percent)).length, '\u00a0')}%`,
      isRising,
      isBlinking: blink !== undefined && isBlinkOn(blink, now),
      isFresh: running.some(one => one.kind === 'fresh' && one.id === id),
    }
  }

  // of the windows used up, the one that keeps the person waiting
  const lastFull = freedLast(data.windows)
  const rhythm = scene ? null : await readRhythm($)
  const isOld = isOldReading(data, now)
  // with no reading yet, what another session read last: as an estimate, with no level and no warning, since it may be of another account
  const known = data.windows.length === 0 && !data.hasNoQuota ? stillKnown(data.lastKnown, now) : []
  const resetOf = (w: { resetsAt?: string }): string => (w.resetsAt ? timeLabel(Date.parse(w.resetsAt), now, t) : '')
  const items: Item[] = known.map(w => ({ ...item(w.kind, windowName(w.kind, t), w.percentUsed, { isGuess: true }), isFaint: true, reset: resetOf(w) }))
  for (const { id, percent, window: w } of levels(data)) {
    if (!w) continue
    const ahead = forecast(w, now, rhythm)
    // a figure only rises within its window: one nobody has read for long can be too low, and what it promises to leave too much
    const isGuess = isOld || w.isAssumed === true
    // while agents work, all they added; otherwise the last step, for a minute
    const rise = crewRise(jobs, w) || (w.roseAt !== undefined && now - w.roseAt < RISE_VISIBLE_MS ? (w.rise ?? 0) : 0)
    items.push({
      ...item(id, windowName(id, t), percent, { isCalm: isOnCourse(ahead), isGuess }),
      rise: rise > 0 ? `↑${localNumber(rise, t)}` : '',
      out: ahead.out !== null ? runsOutLabel(ahead.out, now, t, ahead.isDayOnly) : '',
      unused: isGuess ? 0 : (unusedShare(w, now, rhythm) ?? 0),
      reset: resetOf(w),
      isSpent: w === lastFull,
    })
  }
  const shownLive = scene ? scene.live : await readLive($)
  // the total a request reported is exact; what is counted from the text coming in is not
  const context = liveContext(data, shownLive, !scene && gauge.isMeasured && gauge.streamed === 0 && shownLive === gauge.anchor)
  if (context) {
    const count = contextCount(context, data, t)
    const base = item('context', t.context, context.percent, { isLive: true })
    items.push(isCompacting ? { ...base, count: t.compacting, isKept: true } : { ...base, count: count.text, isTight: count.isWarning, isEstimate: data.context?.isEstimate })
  } else if (running.some(one => one.kind === 'level' && one.id === 'context')) {
    // draining after a compaction
    items.push(item('context', t.context, 0))
  }

  // What an item says, in as many words as there is room for. What warns stays on the narrowest band.
  const piecesOf = (one: Item, d: Fit): Run[][] => {
    if (one.isFaint) {
      // the reset it was read with says whether to wait for it; that of the week can wait
      const reset: Run[][] = one.reset && (one.id !== 'seven_day' || d.weekResets) ? [[{ key: 'reset', text: `↺ ${one.reset}`, isDim: true }]] : []
      return [[{ key: 'label', text: one.label, isDim: true }], [{ key: 'percent', text: one.percent, isDim: true }], ...reset]
    }
    const pieces: Run[][] = [
      [{ key: 'label', text: one.label, color: one.color, isInverse: one.isBlinking }],
      d.bars
        ? barParts(one.bar).map(({ text, tone: part }): Run => (part === 'empty' ? { key: part, text, isDim: true } : { key: part, text, color: part === 'filled' ? one.color : tone }))
        : [],
      [{ key: 'percent', text: one.isEstimate && !d.words && !one.isTight ? `~${one.percent}` : one.percent, color: one.isRising ? tone : one.color, isBold: true }],
    ]
    if (one.rise && d.rises) pieces.push([one.out ? { key: 'rise', text: one.rise, color: 'warning' } : { key: 'rise', text: one.rise, isDim: true }])
    if (one.out) pieces.push([{ key: 'warning', text: `⚠ ${d.words ? `${t.runsOut} ` : ''}${one.out}`, color: 'warning' }])
    if (one.unused) pieces.push([{ key: 'unused', text: `◌ ${d.words ? t.unused.replace('{n}', String(one.unused)) : `~${one.unused}%`}`, color: 'suggestion' }])
    if (one.isFresh) pieces.push([{ key: 'fresh', text: '✦', color: 'success' }])
    else if (one.reset && one.isSpent) pieces.push([{ key: 'reset', text: `↺ ${one.reset}`, color: 'error' }])
    // beside a ⚠ it says for how long there would be no quota
    else if (one.reset && (one.id.startsWith('seven_day') ? (one.out ? d.weekOutReset : d.weekResets) : one.out ? d.outReset : d.resets)) pieces.push([{ key: 'reset', text: `↺ ${one.reset}`, isDim: true }])
    if (one.count && one.isTight) pieces.push([{ key: 'tokens', text: one.count, color: 'warning' }])
    else if (one.count && (d.words || one.isKept)) pieces.push([{ key: 'tokens', text: one.count, isDim: true }])
    return pieces.filter(piece => piece.length > 0)
  }

  // ---------- the prompt cache ----------
  const isPending = data.windows.length === 0 && !data.hasNoQuota && known.length === 0
  const cacheLeft = data.cacheExpiresAt ? data.cacheExpiresAt - now : 0
  // with the animations off the activity stays idle, and the turn tells by itself
  const isResting = !isWorking && !isCompacting && (scene !== null || !mainTurn.isOpen)
  const isCounting = isResting && cacheLeft > 0 && cacheLeft <= CACHE_COUNTDOWN_MS && (data.recacheTokens ?? 0) >= COLD_MIN_TOKENS
  const cacheText = (d: Fit): string => {
    const word = d.words ? `${t.cache} ` : ''
    if (isCounting) {
      const left = `${Math.floor(cacheLeft / 60_000)}:${String(Math.floor((cacheLeft % 60_000) / 1_000)).padStart(2, '0')}`
      const weight = d.words ? ` · ${shortTokens(data.recacheTokens ?? 0, t)}` : ''
      return `◷ ${word}${left}${weight}`
    }
    // of a session left open, or of a conversation brought back
    const cold = data.coldTokens ?? data.resumedTokens
    return isResting && cacheLeft <= 0 && cold ? `❄ ${word}${shortTokens(cold, t)}` : ''
  }

  // ---------- the next wake-up ----------
  const wakes = comingWakes(data.wakes, now)
  const [nextWake] = wakes
  // one that repeats can start late
  const wakeText = (d: Fit): string => (nextWake && isResting && d.wake ? `☾ ${nextWake.isRecurring ? '~' : ''}${wakeLabel(nextWake.at, now, t)}` : '')

  // ---------- what fits ----------
  const markOf = (d: Fit): string => (scene ? `▶ ${d.words ? 'demo ' : ''}${scene.left}` : '')
  // two cells between the groups; the icon comes with a space after it
  const shape = pickFit(e.props.bodyColumns, d => {
    const groups = [
      cellWidth(markOf(d)),
      2 + widthOf(headOf(d)),
      effort ? cellWidth(effortIcon(data.effort)) + (d.effort ? 1 + cellWidth(effort) : 0) : 0,
      isPending && d.words ? cellWidth(t.quotaPending) : 0,
      ...items.map(one => widthOf(piecesOf(one, d))),
      cellWidth(cacheText(d)),
      cellWidth(wakeText(d)),
    ].filter(cells => cells > 0)
    return groups.reduce((n, cells) => n + cells, 2 * (groups.length - 1))
  })
  const isMoving = !scene && !hasFailed && chosen.isAnimated && isBreathing(shownState, now)
  // a drawing for an app, beside the terminal's, leaves the terminal's icon to be painted
  if (e.surface === 'terminal') sight.site = isMoving && Raster ? e.requestId : null
  const cache = cacheText(shape)
  const wake = wakeText(shape)
  const mark = markOf(shape)

  // the rows an item opens; both quota windows open the same ones
  const opens = (id: string): Detail['kind'] | null => (!isClickable ? null : id === 'context' ? 'context' : isSpendWindow(id) ? 'spend' : null)
  const written = (run: Run, link: { isOpen?: boolean; hasHover?: boolean } = {}) => (
    <Text key={run.key} color={run.color} dimColor={run.isDim} bold={run.isBold} inverse={run.isInverse} underline={link.isOpen} hover={link.hasHover ? { underline: true } : undefined}>
      {drawn(run.text)}
    </Text>
  )
  // pieces in one line of a Button, which lays out only text: the spaces between them are text too
  const spaced = (pieces: ReturnType<typeof written>[][]) =>
    pieces.flatMap((piece, i) => (i === 0 ? piece : [<Text key={`space-${i}`} dimColor>{' '}</Text>, ...piece]))

  // the name opens the rows of what is at work, with anything at work or not
  const name = spaced(headOf(shape).map(piece => piece.map(run => written(run, { isOpen: open?.kind === 'work', hasHover: isClickable }))))

  // ---------- the rows ----------
  // the band keeps its row, so the rest never scrolls; on a short terminal the rows take the margin too
  const maxRows = (e.props.maxRows ?? 24) - (caption ? 1 : 0)
  const room = Math.min(open?.kind === 'work' ? WORK_ROWS : DETAIL_ROWS, maxRows - 1)
  const columns = e.props.bodyColumns ?? 80
  // rows are drawn again once a second: a frame for each, in place of whichever the clock happens to be on
  const beat = chosen.isAnimated ? breath(Math.floor(now / 1_000) * TICK_MS) : AGENT_ICON
  const under = (): View => {
    if (open?.kind === 'work') return workRows(jobs, scene ? scene.pulse : pulse, open.peers, t, now, columns, room, beat, wakes)
    if (open?.kind === 'spend') return { rows: spendRows(open.spend, t, now, columns, room, modelName(data.model, t), workingModels(!isResting, jobs, data, t), beat), breaks: HEADED }
    return { rows: open?.kind === 'context' && context ? lensRows(grownLens(open.lens, context.tokens, gauge.said), t, columns, room) : [], breaks: HEADED }
  }
  const view = under()
  const { rows } = view

  const gaps = rowGaps(view, maxRows - 2 - rows.length)

  return (
    <Box flexDirection="column" marginTop={rows.length + 2 > maxRows ? 0 : 1}>
      {/* where not even the least fits, whole items go to a second row: left to shrink, they would break in the middle of their words */}
      <Box columnGap="md" flexWrap="wrap">
        {mark ? <Text color="suggestion">{mark}</Text> : null}
        <Box gap="xs">
          {isMoving && Raster ? (
            <Raster key="icon" columns={1} rows={1} cells={cellOf(icon(shownState, now))} />
          ) : (
            <Text color={hasFailed ? 'error' : tone} bold>
              {hasFailed ? FAILED_ICON : chosen.isAnimated ? icon(shownState, now) : REST_ICON}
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
        </Box>
        {effort ? (
          <Text color="suggestion">
            {effortIcon(data.effort)}
            {shape.effort ? ` ${effort}` : ''}
          </Text>
        ) : null}
        {isPending && shape.words ? <Text dimColor>{t.quotaPending}</Text> : null}
        {items.map(one => {
          const kind = one.isFaint ? null : opens(one.id)
          // the label stands for the whole item: it is underlined while the rows are open, and under the pointer
          const pieces = piecesOf(one, shape).map(piece => piece.map(run => written(run, run.key === 'label' ? { isOpen: open !== null && open.kind === kind, hasHover: kind !== null } : {})))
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
        {cache ? isCounting ? <Text color="warning">{cache}</Text> : <Text dimColor>{cache}</Text> : null}
        {wake ? <Text dimColor>{wake}</Text> : null}
      </Box>
      {caption ? (
        <Box key="caption">
          <Text color="suggestion">{fit([{ text: `  ${caption}` }], columns).map(one => one.text).join('')}</Text>
        </Box>
      ) : null}
      {rows.map((row, i) => (
        <Box key={`row-${i}`} marginTop={gaps[i] ?? 0}>
          {row.map((one, k) =>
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
