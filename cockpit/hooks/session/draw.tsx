import type { EngineInterface, MatchedHook } from 'claude-code'

import type { Detail, Lens, Reading, Work } from '../../types'
import {
  bar,
  barParts,
  breath,
  CACHE_COUNTDOWN_MS,
  CELLS,
  cellWidth,
  COLD_MIN_TOKENS,
  contextCount,
  effortIcon,
  effortLabel,
  icon,
  isActive,
  isBlinkOn,
  isRunning,
  isTipOn,
  levelAt,
  levels,
  liveContext,
  localNumber,
  modelColor,
  modelName,
  morphFrame,
  morphStep,
  paceEta,
  pickFit,
  REST_ICON,
  RISE_VISIBLE_MS,
  runsOutLabel,
  shortTokens,
  squeezedBar,
  timeLabel,
  topLevel,
  unusedShare,
  windowName,
} from '../band'
import type { Messages } from '../i18n'
import { fit, HEADED, lensRows, rowGaps } from '../lens'
import type { View } from '../lens'
import { isSpendWindow, spendRows } from '../spend'
import { AGENT_ICON, agentsOf, crewRise, shownActivity, workRows } from '../work'
import { pulse } from './crew'
import { toggleDetail } from './rows'
import { gauge, mainTurn, messagesFor, readActivity, readDetail, readEffects, readIsOff, readLive, readReading, readTick, readWaiting, readWork } from './state'
import { demoScene } from './tour'

// The band, and the rows open under it.

// Under the pointer a Button swaps its colors, which garbles a colored item: it keeps them, and its name is underlined.
const CALM = { inverse: false } as const
const DETAIL_ROWS = 7
const WORK_ROWS = 10

const usageColor = (p: number, top = 90) => (p >= top ? 'error' : p >= 70 ? 'warning' : 'success')

type Draw = MatchedHook<'ui.render', { component: 'AbovePrompt' }>

// What came in since the rows were measured is conversation: the rows add up to the count on the band.
const aheadLens = (lens: Lens, ahead: number): Lens => (ahead > 0 ? { ...lens, parts: { ...lens.parts, messages: lens.parts.messages + ahead } } : lens)

// The models at work right now: the conversation's while it responds, and those of the agents running.
function workingModels(isAtWork: boolean, jobs: Work, data: Reading, t: Messages): Set<string> {
  const names = new Set(agentsOf(jobs).flatMap(job => (job.model ? [modelName(job.model, t)] : [])))
  if (isAtWork) names.add(modelName(data.model, t))
  return names
}

// The drawing, from what the session holds or from a scene of the demo. It changes nothing.
export async function drawBand($: EngineInterface, e: Parameters<Draw>[1], next: Parameters<Draw>[2], isAnimated: boolean): Promise<Awaited<ReturnType<Draw>>> {
  const held = await readReading($)
  // read before anything can leave: a demo starts on a band that is off as well, and this is what draws it
  await readTick($)
  // a demo draws its scene in place of what the session holds, off or not, and leaves all of it as it is
  const scene = e.props.hasSurvey ? null : await demoScene($, held)
  const data = scene ? scene.data : held
  if (e.props.hasSurvey || data === null || (!scene && (await readIsOff($)))) return next(e)

  const { Box, Button, Text } = $.ui.resolve(e)
  // elsewhere a Button is drawn as a native one; in a demo nothing opens
  const isClickable = e.surface === 'terminal' && !scene
  const now = await $.clock.now()
  const state = scene ? scene.state : await readActivity($)
  // with the animations off a demo keeps the ✦, which is a sign and not a movement
  const running = (scene ? scene.effects.filter(one => isAnimated || one.kind === 'fresh') : await readEffects($)).filter(one => isRunning(one, now))
  const t = messagesFor(data)
  const isWorking = state.phase === 'working'
  const isCompacting = state.phase === 'compacting'
  const jobs: Work = scene ? scene.jobs : await readWork($)
  const open = scene ? (e.surface === 'terminal' ? scene.open : null) : isClickable ? await readDetail($) : null
  const caption = scene ? scene.caption : ''
  const shownState = shownActivity(state, jobs, now)
  const atWork = agentsOf(jobs).length
  const failures = jobs.failed.filter(one => one.kind === 'agent').length
  const failCount = failures ? `✗${failures}` : ''
  const agentCount = atWork ? `×${atWork}` : ''
  const waitingNow = scene ? scene.waiting : await readWaiting($)
  const waitCount = waitingNow ? `◆${waitingNow}` : ''
  const mark = scene ? scene.mark : ''
  const marks = [agentCount, failCount, waitCount].filter(Boolean).join(' ')
  // agents spend the quota, not this conversation's context
  const hasTip = (id: string) => isAnimated && isTipOn(id === 'context' ? state : shownState, now)
  const hasFailed = state.phase === 'failed' && isActive(state, now)

  const change = running.find(one => one.kind === 'model')
  const nameParts =
    change?.kind === 'model'
      ? morphFrame({ from: change.from, to: change.to, step: morphStep(change, now) })
      : [{ text: modelName(data.model, t), isParticle: false }]
  const effort = effortLabel(data.effort, t)
  // the model of the conversation, in the color of its family
  const tone = modelColor(data.model)

  const item = (id: string, label: string, percent: number, isLive = false) => {
    const move = running.find(one => one.kind === 'level' && one.id === id)
    const from = move?.kind === 'level' ? move.from : percent
    const isRising = move?.kind === 'level' && move.to > move.from
    // the live count already climbs by itself; only its fall is played
    const shown = move?.kind === 'level' && (!isLive || !isRising) ? levelAt(move, now) : percent
    const blink = running.find(one => one.kind === 'blink' && one.id === id)
    return {
      id,
      label,
      color: usageColor(Math.round(shown), id === 'context' ? topLevel(data) : 90),
      bar: bar(shown, isRising ? from : shown),
      // as wide as the figure it is going to, so nothing shifts on the way from 9 to 10
      percent: `${String(Math.round(shown)).padStart(String(Math.round(percent)).length, '\u00a0')}%`,
      isRising,
      isBlinking: blink !== undefined && isBlinkOn(blink, now),
      rise: '',
      warning: '',
      warningWord: '',
      unused: '',
      reset: '',
      isFresh: running.some(one => one.kind === 'fresh' && one.id === id),
      tokens: '',
      isTight: false,
    }
  }

  const items = levels(data)
    .filter(level => level.window)
    .map(({ id, percent, window: w }) => {
      const base = item(id, windowName(id, t), percent)
      if (!w) return base
      const eta = paceEta(w, now)
      const unused = unusedShare(w, now)
      // while agents work, all they added; otherwise the last step, for a minute
      const rise = crewRise(jobs, w) || (w.roseAt !== undefined && now - w.roseAt < RISE_VISIBLE_MS ? (w.rise ?? 0) : 0)
      const resetAt = w.resetsAt ? timeLabel(Date.parse(w.resetsAt), now, t) : ''
      return {
        ...base,
        rise: rise > 0 ? `↑${localNumber(rise, t)}` : '',
        // on pace to run out before the reset: say when, in place of the reset
        warning: eta !== null ? runsOutLabel(eta, now, t) : '',
        warningWord: t.runsOut,
        unused: unused !== null ? `◌ ${t.unused.replace('{n}', String(unused))}` : '',
        reset: eta === null && resetAt ? `↺ ${resetAt}` : '',
      }
    })
  const shownLive = scene ? scene.live : await readLive($)
  // the total a request reported is exact; what is counted from the text coming in is not
  const context = liveContext(data, shownLive, !scene && gauge.isMeasured && gauge.streamed === 0 && shownLive === gauge.anchor)
  if (context) {
    const count = contextCount(context, data, t)
    const base = item('context', t.context, context.percent, true)
    items.push(isCompacting ? { ...base, bar: isAnimated ? squeezedBar(context.percent, state, now) : base.bar, tokens: t.compacting } : { ...base, tokens: count.text, isTight: count.isWarning })
  } else if (running.some(one => one.kind === 'level' && one.id === 'context')) {
    // draining after a compaction
    items.push(item('context', t.context, 0))
  }

  const isPending = data.windows.length === 0 && !data.hasNoQuota
  const cacheLeft = data.cacheExpiresAt ? data.cacheExpiresAt - now : 0
  // with the animations off the activity stays idle, and the turn tells by itself
  const isResting = !isWorking && !isCompacting && (scene !== null || !mainTurn.isOpen)
  const isCounting = isResting && cacheLeft > 0 && cacheLeft <= CACHE_COUNTDOWN_MS
  const cacheText = (hasTokens: boolean) => {
    if (isCounting) {
      const left = `${Math.floor(cacheLeft / 60_000)}:${String(Math.floor((cacheLeft % 60_000) / 1_000)).padStart(2, '0')}`
      const weight = hasTokens && (data.recacheTokens ?? 0) >= COLD_MIN_TOKENS ? ` · ${shortTokens(data.recacheTokens ?? 0, t)}` : ''
      return `◷ ${t.cache} ${left}${weight}`
    }
    return isResting && hasTokens && cacheLeft <= 0 && data.coldTokens ? `❄ ${t.cache} ${shortTokens(data.coldTokens, t)}` : ''
  }

  const warningText = (one: { warning: string; warningWord: string }, hasWord: boolean) =>
    one.warning ? `⚠ ${hasWord ? `${one.warningWord} ` : ''}${one.warning}` : ''

  // 2 cells between groups, 1 inside a group
  const shape = pickFit(e.props.bodyColumns, d => {
    const head = (mark ? cellWidth(mark) + 2 : 0) + 2 + cellWidth(nameParts.map(p => p.text).join('')) + (marks ? 1 + cellWidth(marks) : 0) + (effort ? 4 + cellWidth(effort) : 0)
    const pending = isPending ? 2 + cellWidth(t.quotaPending) : 0
    const cache = cacheText(d.tokens)
    const tail = cache ? 2 + cellWidth(cache) : 0
    return items.reduce((n, one) => {
      const time = one.isFresh ? '✦' : d.resets ? one.reset : ''
      const parts = [one.label, one.percent, one.rise, warningText(one, d.tokens), d.resets ? one.unused : '', time, d.tokens || one.isTight ? one.tokens : '']
      return n + 1 + (d.bars ? CELLS + 1 : 0) + parts.reduce((m, part) => m + (part ? cellWidth(part) + 1 : 0), 0)
    }, head + pending + tail)
  })

  const cache = cacheText(shape.tokens)
  // the rows an item opens; both quota windows open the same ones
  const opens = (id: string): Detail['kind'] | null => (!isClickable ? null : id === 'context' ? 'context' : isSpendWindow(id) ? 'spend' : null)

  // An item as runs of text with a space between them. A Button lays out only text inline, so the bar stays a run of its own.
  const pieces = (one: (typeof items)[number]) =>
    [
      [
        <Text key="label" color={one.color} inverse={one.isBlinking} underline={open !== null && open.kind === opens(one.id)} hover={opens(one.id) ? { underline: true } : undefined}>
          {one.label}
        </Text>,
      ],
      shape.bars
        ? barParts(one.bar, hasTip(one.id)).map(part =>
            part.tone === 'empty' ? (
              <Text key={part.tone} dimColor>
                {part.text}
              </Text>
            ) : (
              <Text key={part.tone} color={part.tone === 'filled' ? one.color : 'claude'} dimColor={part.tone === 'tip'}>
                {part.text}
              </Text>
            ),
          )
        : [],
      [
        <Text key="percent" color={one.isRising ? 'claude' : one.color} bold>
          {one.percent}
        </Text>,
      ],
      one.rise ? [one.warning ? <Text key="rise" color="warning">{one.rise}</Text> : <Text key="rise" dimColor>{one.rise}</Text>] : [],
      one.warning ? [<Text key="warning" color="warning">{warningText(one, shape.tokens)}</Text>] : [],
      shape.resets && one.unused ? [<Text key="unused" color="suggestion">{one.unused}</Text>] : [],
      one.isFresh ? [<Text key="fresh" color="success">✦</Text>] : [],
      !one.isFresh && shape.resets && one.reset ? [<Text key="reset" dimColor>{one.reset}</Text>] : [],
      one.isTight
        ? [<Text key="tokens" color="warning">{one.tokens}</Text>]
        : shape.tokens && one.tokens
          ? [<Text key="tokens" dimColor>{one.tokens}</Text>]
          : [],
    ].filter(piece => piece.length > 0)

  const isWorkOpen = open?.kind === 'work'
  const onHover = isClickable ? { underline: true } : undefined
  // the name opens the rows of what is at work, with anything at work or not
  const name = [
    ...nameParts.map((part, i) => (
      <Text key={`name-${i}`} color={part.isParticle ? 'warning' : tone} bold={!part.isParticle} underline={isWorkOpen} hover={onHover}>
        {part.text}
      </Text>
    )),
    ...(marks ? [<Text key="marks" dimColor>{' '}</Text>] : []),
    agentCount ? [<Text key="count" color={tone} underline={isWorkOpen} hover={onHover}>{agentCount}</Text>] : [],
    agentCount && failCount ? [<Text key="space" dimColor>{' '}</Text>] : [],
    failCount ? [<Text key="failed" color="error" underline={isWorkOpen} hover={onHover}>{failCount}</Text>] : [],
    (agentCount || failCount) && waitCount ? [<Text key="space-2" dimColor>{' '}</Text>] : [],
    waitCount ? [<Text key="waiting" color="warning" underline={isWorkOpen} hover={onHover}>{waitCount}</Text>] : [],
  ].flat()

  // the band keeps its row, so the rest never scrolls; on a short terminal the rows take the margin too
  const maxRows = (e.props.maxRows ?? 24) - (caption ? 1 : 0)
  const room = Math.min(open?.kind === 'work' ? WORK_ROWS : DETAIL_ROWS, maxRows - 1)
  const columns = e.props.bodyColumns ?? 80
  const under = (): View => {
    if (open?.kind === 'work') return workRows(jobs, scene ? scene.pulse : pulse, open.peers, t, now, columns, room, isAnimated ? breath(now) : AGENT_ICON)
    if (open?.kind === 'spend') return { rows: spendRows(open.spend, t, now, columns, room, modelName(data.model, t), workingModels(!isResting, jobs, data, t), isAnimated ? breath(now) : AGENT_ICON), breaks: HEADED }
    return { rows: open?.kind === 'context' && context ? lensRows(aheadLens(open.lens, context.tokens - (data.context?.tokens ?? context.tokens)), t, columns, room) : [], breaks: HEADED }
  }
  const view = under()
  const { rows } = view

  const gaps = rowGaps(view, maxRows - 2 - rows.length)

  return (
    <Box flexDirection="column" marginTop={rows.length > 0 && rows.length + 2 > maxRows ? 0 : 1}>
      <Box gap="md">
        {mark ? <Text color="suggestion">{mark}</Text> : null}
        <Box gap="xs">
          <Text color={hasFailed ? 'error' : tone} bold>
            {isAnimated ? icon(shownState, now) : REST_ICON}
          </Text>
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
            {effortIcon(data.effort)} {effort}
          </Text>
        ) : null}
        {isPending ? <Text dimColor>{t.quotaPending}</Text> : null}
        {items.map(one => {
          const kind = opens(one.id)
          return kind ? (
            <Box key={`${one.id}-hover`}>
              <Button key={one.id} plain hover={CALM} onPress={() => toggleDetail($, kind)}>
                {pieces(one).flatMap((piece, i) => (i === 0 ? piece : [<Text key={`space-${i}`} dimColor>{' '}</Text>, ...piece]))}
              </Button>
            </Box>
          ) : (
            <Box key={one.id} gap="xs">
              {pieces(one).map((piece, i) => (piece.length === 1 ? piece[0] : <Box key={`piece-${i}`}>{piece}</Box>))}
            </Box>
          )
        })}
        {cache ? isCounting ? <Text color="warning">{cache}</Text> : <Text dimColor>{cache}</Text> : null}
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
                {one.text}
              </Text>
            ) : (
              <Text key={`part-${k}`} color={one.color ?? 'text'} bold={one.isBold}>
                {one.text}
              </Text>
            ),
          )}
        </Box>
      ))}
    </Box>
  )
}
