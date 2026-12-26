import type { Activity, Detail, Effect, Reading, Turns, UsageWindow, Waiter, Work } from '../types'
import { modelName } from './band'
import type { Messages } from './i18n'
import type { Here, Message, Pulse, Turn } from './work'

// Three quarters of a minute of made-up figures on the band, to show what it says and when. Nothing here is read from the session,
// and nothing is written anywhere: the band draws a scene in place of what it holds, and goes back to it.
export type Scene = {
  data: Reading
  state: Activity
  effects: Effect[]
  jobs: Work
  waiters: Waiter[]
  live: number | null
  // the time left of the demo
  left: string
  // the line under the band that says what the scene shows
  caption: string
  // the rows open under it, and what the agents in them are at
  open: Detail | null
  pulse: Map<string, Pulse>
  // the row of the conversation, and what the last message took
  here: Here | null
  message: Message | null
  // what the response says of itself, and whether another session works in this folder
  turn: Turn | null
  hasNeighbor: boolean
}

const HOUR = 3_600_000

// The scenes in the order they play, and how many seconds each one stands.
const LENGTHS = {
  rest: 2.5,
  response: 4.5,
  pace: 3,
  spent: 2.5,
  fresh: 3,
  unused: 2.5,
  cache: 2.5,
  cold: 2.5,
  tight: 2.5,
  waiting: 4,
  rows: 4.5,
  lens: 3.5,
  spend: 3,
  wake: 2,
  model: 2.5,
} as const
export type SceneName = keyof typeof LENGTHS
export const SCENES = Object.keys(LENGTHS) as readonly SceneName[]
// these open rows, and only a terminal has them
const WITH_ROWS: readonly SceneName[] = ['rows', 'lens', 'spend']

type Play = { name: SceneName; start: number; end: number }
const listOf = (names: readonly SceneName[]): readonly Play[] => {
  let at = 0
  return names.map(name => {
    const start = at
    at += LENGTHS[name] * 1_000
    return { name, start, end: at }
  })
}
const EVERY = listOf(SCENES)
const NO_ROWS = listOf(SCENES.filter(name => !WITH_ROWS.includes(name)))
export const playlist = (hasRows = true): readonly Play[] => (hasRows ? EVERY : NO_ROWS)
export const demoLength = (hasRows = true): number => playlist(hasRows).at(-1)?.end ?? 0

export function sceneAt(elapsed: number, hasRows = true): number {
  const list = playlist(hasRows)
  const n = list.findIndex(one => elapsed < one.end)
  return n === -1 ? list.length - 1 : n
}
// the middle of a scene, for whoever wants to look at one
export function sceneTime(name: SceneName, hasRows = true): number {
  const one = playlist(hasRows).find(it => it.name === name)
  return one ? (one.start + one.end) / 2 : -1
}

// the 5-hour window climbs through its levels, then resets
const FIVE: Partial<Record<SceneName, number>> = { rest: 34, response: 34, pace: 72, spent: 100 }
const AFTER_RESET = 3
const WINDOW = 400_000
const COMPACT_AT = 340_000
const BEFORE = 'claude-opus-5-5'
const AFTER = 'claude-sonnet-5-5'
const SMALL = 'claude-haiku-5-5'

export function demoFrame(elapsed: number, origin: number, t: Messages, locale?: string, hasRows = true): Scene {
  const list = playlist(hasRows)
  const n = sceneAt(elapsed, hasRows)
  const { name, start, end } = list[n] ?? { name: 'rest', start: 0, end: 0 }
  const is = (...names: SceneName[]) => names.includes(name)
  // from one scene on, whether it plays here or not
  const from = (one: SceneName) => SCENES.indexOf(name) >= SCENES.indexOf(one)
  const at = (one: SceneName) => origin + (list.find(it => it.name === one)?.start ?? 0)
  const began = origin + start
  const iso = (ms: number) => new Date(ms).toISOString()

  const percent = FIVE[name] ?? AFTER_RESET
  const before = FIVE[list[n - 1]?.name ?? name] ?? percent
  const isClimbing = is('pace', 'spent')
  const five: UsageWindow = from('fresh')
    // the rows of the quota are of a window that has been open for a while: their figures are not of this minute
    ? { kind: 'five_hour', percentUsed: percent, resetsAt: iso(at('fresh') + (is('spend') ? 3 : 5) * HOUR) }
    : { kind: 'five_hour', percentUsed: percent, resetsAt: iso(origin + 2.5 * HOUR), ...(isClimbing ? { rise: percent - before, roseAt: began } : {}) }
  // the week is half used; in one scene it is about to reset with much left
  const week: UsageWindow = { kind: 'seven_day', percentUsed: 45, resetsAt: iso(origin + (is('unused') ? 30 : 72) * HOUR) }

  const share = (elapsed - start) / Math.max(1, end - start)
  // the rows of the context are of a long conversation, with plan mode gone to another model
  const tokens = is('lens', 'rows') ? 248_000 : from('waiting') ? 56_000 : from('tight') ? 332_000 : from('pace') ? 89_000 : 72_000
  const data: Reading = {
    windows: [five, week],
    lastKnown: null,
    model: is('model') ? AFTER : BEFORE,
    effort: 'high',
    locale,
    context: { tokens, window: WINDOW, percent: Math.round((tokens / WINDOW) * 100), ...(from('waiting') ? { isEstimate: true } : {}) },
    contextLimit: null,
    compactAt: COMPACT_AT,
    endedAt: is('tight') ? tokens : null,
    growth: is('tight') ? 30_000 : null,
    cacheExpiresAt: is('cache', 'cold') ? at('cold') : null,
    recacheTokens: is('cache') ? tokens : null,
    // another model has none of the conversation in its cache
    coldTokens: is('cold', 'model') ? tokens : null,
    wakes: is('wake') ? [{ at: origin + 1.5 * HOUR, isRecurring: true }] : [],
    isPlanOn: is('lens'),
  }

  // the response: a model that has gone quiet, then a tool, then it is over
  const isQuiet = is('response') && share < 1 / 3
  const isOver = is('response') && share >= 2 / 3
  const state: Activity = is('response')
    ? { phase: isOver ? 'done' : 'working', since: began }
    : { phase: 'idle', since: origin }

  const effects: Effect[] = []
  if (isClimbing) effects.push({ kind: 'level', id: 'five_hour', startedAt: began, from: before, to: percent })
  if (is('pace')) effects.push({ kind: 'glint', id: 'five_hour', startedAt: began })
  if (is('fresh')) effects.push({ kind: 'glint', id: 'five_hour', startedAt: began }, { kind: 'level', id: 'five_hour', startedAt: began, from: before, to: AFTER_RESET })
  if (is('tight')) effects.push({ kind: 'level', id: 'context', startedAt: began, from: 22, to: 83 }, { kind: 'glint', id: 'context', startedAt: began })

  if (is('model')) effects.push({ kind: 'model', id: 'model', startedAt: began, from: modelName(BEFORE, t), to: modelName(AFTER, t) })

  const isAtWork = is('rows')
  const since = at('rows')
  const [review, search, failed, done, server] = t.demoJobs
  const jobs: Work = isAtWork
    ? {
        jobs: [
          // a workflow by its phases: one over, the one it is at, and one to come
          {
            id: 'demo-w',
            kind: 'workflow',
            label: 'review-loop',
            startedAt: since - 340_000,
            runId: 'demo',
            plan: { titles: ['Look', 'Check', 'Sum up'], names: [{ pieces: [review], phase: 1 }] },
            run: { begun: 5, over: 4, phases: [{ begun: 4, over: 4, tokens: 212_000, since: since - 340_000, endedAt: since - 100_000 }, { begun: 1, over: 0, tokens: 0, since: since - 95_000 }, { begun: 0, over: 0, tokens: 0 }] },
          },
          { id: 'demo-a', kind: 'agent', label: review, startedAt: since - 95_000, model: AFTER, runId: 'demo' },
          // one that has said nothing for a long while
          { id: 'demo-c', kind: 'agent', label: search, startedAt: since - 800_000, model: SMALL },
        ],
        failed: [{ id: 'demo-d', kind: 'agent', label: failed, at: since - 30_000, model: SMALL }],
        done: [{ id: 'demo-e', kind: 'agent', label: done, at: since - 12_000, model: SMALL, ms: 48_000, tokens: 31_000 }],
        from: null,
        since,
      }
    : // a command left running, with the rest at rest
      { jobs: is('fresh') ? [{ id: 'demo-s', kind: 'shell', label: server, startedAt: at('fresh') - 7 * 60_000 }] : [], failed: [], from: null, since: 0 }

  const pulse = new Map<string, Pulse>()
  if (isAtWork) {
    const seconds = Math.floor((elapsed + origin - since) / 1_000)
    pulse.set('demo-a', { doing: { tool: 'Read', target: 'checkout.ts' }, since: since + seconds * 1_000, tokens: 48_000 + seconds * 900, out: 0 })
    pulse.set('demo-c', { doing: { tool: 'WebFetch', target: 'docs.example.com' }, since: since - 722_000, tokens: 90_000, out: 0 })
  }
  // a wake-up is the first thing a narrow band gives up, and its row shows it on any
  const isWaking = is('wake') && hasRows
  const other = { at: began, model: BEFORE, doing: null, isInTurn: true, agents: 0 }
  // the other sessions that have something for the person, one kind after the other on the band
  const [asking, broke, ended] = [at('waiting') - 4 * 60_000, at('waiting') - 2 * 60_000, at('waiting') - 7 * 60_000]
  const calls: Waiter[] = [
    { name: 'storefront', since: asking, call: 'waiting' },
    { name: 'api', since: broke, call: 'failed' },
    { name: 'docs', since: ended, call: 'finished' },
  ]
  const call = calls[Math.min(calls.length - 1, Math.floor(share * calls.length))]
  // what the last message took
  const took = (fresh: number, again: number, reread: number) => ({ fresh, again, reread })
  const turns: Turns | null = isAtWork
    ? { loops: { main: took(96_000, 150_000, 1_900_000), 'demo-a': took(48_000, 0, 300_000), 'demo-c': took(90_000, 0, 500_000) } }
    : is('lens')
      ? { loops: {}, miss: { at: began - 2 * 60_000, tokens: 238_000, causes: ['effort_changed'] } }
      : isWaking
        // the agents of the message before have left their rows: one row has all of them
        ? { loops: { main: took(96_000, 0, 900_000), 'demo-over': { ...took(212_000, 0, 600_000), agents: 4 } } }
        : null
  const open: Detail | null = is('rows')
    ? {
        kind: 'work',
        peers: [
          { ...other, name: 'storefront', status: 'waiting', asks: 'permission', since: asking },
          { ...other, name: 'docs', status: 'finished', since: ended },
          {
            ...other,
            name: 'tools',
            model: AFTER,
            status: 'busy',
            since: since - 240_000,
            doing: { tool: 'Edit', target: 'search.ts' },
            agents: 2,
            // what it has at work beside its conversation, under its row
            work: [
              { kind: 'workflow', label: 'review-loop', since: since - 200_000, over: 1, begun: 3 },
              { kind: 'agent', label: failed, since: since - 180_000, model: AFTER, flow: 0 },
              { kind: 'agent', label: done, since: since - 70_000, model: SMALL, flow: 0 },
            ],
          },
        ],
      }
    : isWaking
      ? { kind: 'work', peers: [] }
    : is('lens')
      ? {
          kind: 'context',
          lens: {
            parts: { fixed: 32_000, attachments: 20_000, messages: 46_000, tools: 150_000 },
            tops: { tools: [{ name: 'Read', tokens: 96_000, grew: 31_000 }, { name: 'Bash', tokens: 31_000 }], fixed: [{ name: 'System tools', tokens: 14_000 }, { name: 'Memory files', tokens: 9_000 }] },
            window: WINDOW,
            compactAt: COMPACT_AT,
            grew: { fixed: 0, attachments: 0, messages: 4_000, tools: 38_000 },
          },
        }
      : is('spend')
        ? {
            kind: 'spend',
            spend: {
              windows: ['five_hour', 'seven_day'],
              from: origin - 96 * HOUR,
              models: [
                { name: modelName(BEFORE, t), fresh: [420_000, 6_100_000], share: [83, 85], rise: 12_000, roseAt: began },
                { name: modelName(AFTER, t), fresh: [130_000, 2_400_000], share: [15, 13] },
                { name: modelName(SMALL, t), fresh: [64_000, 900_000], share: [2, 2] },
              ],
            },
          }
        : null

  const left = Math.max(0, Math.ceil((demoLength(hasRows) - elapsed) / 1_000))
  return {
    data,
    state,
    effects,
    jobs,
    waiters: is('waiting') && call ? [call] : is('rows') ? calls.slice(0, 1) : [],
    live: is('response') ? Math.round(72_000 + share * 17_000) : null,
    left: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`,
    caption: `${n + 1}/${list.length} · ${t.demo[name]}`,
    open,
    pulse,
    here: isAtWork ? { model: BEFORE, startedAt: since - 540_000, pulse: { doing: null, since, tokens: 0, out: 0 } } : null,
    message: turns && { turns, isOver: isWaking },
    turn:
      !is('response') || isOver
        ? null
        : isQuiet
          ? { isOpen: true, doing: null, startedAt: began - 60_000, heardAt: began - 45_000, isStreaming: true, toolAt: null }
          : { isOpen: true, doing: { tool: 'Read', target: '' }, startedAt: began - 60_000, heardAt: began, isStreaming: false, toolAt: began - 10_000 },
    hasNeighbor: is('waiting'),
  }
}
