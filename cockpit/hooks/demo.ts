import type { Activity, Detail, Effect, Reading, UsageWindow, Waiter, Work } from '../types'
import { modelName } from './band'
import type { Messages } from './i18n'
import type { Pulse } from './work'

// A minute and a half of made-up figures on the band, to show what it says and when. Nothing here is read from the session,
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
}

const HOUR = 3_600_000

// The scenes in the order they play, and how many seconds each one stands.
const LENGTHS = {
  opening: 4,
  rest: 4,
  response: 6,
  rise: 4,
  pace: 4,
  seventy: 3,
  ninety: 3,
  spent: 4,
  fresh: 4,
  unused: 4,
  cache: 4,
  cold: 3,
  tight: 4,
  compacting: 3,
  compacted: 3,
  agents: 5,
  waiting: 4,
  rows: 7,
  lens: 5,
  spend: 5,
  wake: 4,
  model: 3,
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
const FIVE: Partial<Record<SceneName, number>> = { opening: 34, rest: 34, response: 34, rise: 48, pace: 62, seventy: 72, ninety: 91, spent: 100 }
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
  const isClimbing = is('rise', 'pace', 'seventy', 'ninety', 'spent')
  const five: UsageWindow = from('fresh')
    ? { kind: 'five_hour', percentUsed: percent, resetsAt: iso(at('fresh') + 5 * HOUR) }
    : { kind: 'five_hour', percentUsed: percent, resetsAt: iso(origin + 2.5 * HOUR), ...(isClimbing ? { rise: percent - before, roseAt: began } : {}) }
  // the week is half used; in one scene it is about to reset with much left
  const week: UsageWindow = { kind: 'seven_day', percentUsed: 45, resetsAt: iso(origin + (is('unused') ? 30 : 72) * HOUR) }

  const tokens = from('compacted') ? 56_000 : from('tight') ? 332_000 : from('rise') ? 89_000 : 72_000
  // before its first response a session has no figure of its own
  const isNew = is('opening')
  const data: Reading = {
    windows: isNew ? [] : [five, week],
    lastKnown: isNew ? { at: began, windows: [five, week] } : null,
    model: is('model') ? AFTER : BEFORE,
    effort: 'high',
    locale,
    context: isNew ? null : { tokens, window: WINDOW, percent: Math.round((tokens / WINDOW) * 100), ...(from('compacted') ? { isEstimate: true } : {}) },
    contextLimit: null,
    compactAt: COMPACT_AT,
    endedAt: is('tight') ? tokens : null,
    growth: is('tight') ? 30_000 : null,
    cacheExpiresAt: is('cache', 'cold') ? at('cold') : null,
    recacheTokens: is('cache') ? tokens : null,
    // another model was chosen in the last scene: it has none of the conversation in its cache
    coldTokens: is('cold', 'model') ? tokens : null,
    wakes: is('wake') ? [{ at: origin + 1.5 * HOUR, isRecurring: true }] : [],
  }

  const state: Activity = is('response')
    ? { phase: 'working', since: began }
    : is('rise')
      ? { phase: 'done', since: began }
      : is('compacting')
        ? { phase: 'compacting', since: began }
        : { phase: 'idle', since: origin }

  const effects: Effect[] = []
  if (isClimbing) effects.push({ kind: 'level', id: 'five_hour', startedAt: began, from: before, to: percent })
  if (is('seventy', 'ninety')) effects.push({ kind: 'glint', id: 'five_hour', startedAt: began })
  if (is('fresh')) effects.push({ kind: 'fresh', id: 'five_hour', startedAt: began }, { kind: 'level', id: 'five_hour', startedAt: began, from: before, to: AFTER_RESET })
  if (is('tight')) effects.push({ kind: 'level', id: 'context', startedAt: began, from: 22, to: 83 }, { kind: 'glint', id: 'context', startedAt: began })
  if (is('compacted')) effects.push({ kind: 'level', id: 'context', startedAt: began, from: 83, to: 14 })
  if (is('model')) effects.push({ kind: 'model', id: 'model', startedAt: began, from: modelName(BEFORE, t), to: modelName(AFTER, t) })

  const isAtWork = is('agents', 'rows')
  const since = at('agents')
  const jobs: Work = isAtWork
    ? {
        jobs: [
          { id: 'demo-a', kind: 'agent', label: t.demoJobs[0], startedAt: since - 95_000, model: AFTER },
          { id: 'demo-b', kind: 'agent', label: t.demoJobs[1], startedAt: since - 40_000, model: AFTER },
          // one that has said nothing for a long while
          { id: 'demo-c', kind: 'agent', label: t.demoJobs[2], startedAt: since - 800_000, model: SMALL },
          { id: 'demo-s', kind: 'shell', label: t.demoJobs[5], startedAt: since - 1_320_000 },
        ],
        failed: [{ id: 'demo-d', kind: 'agent', label: t.demoJobs[3], at: since - 30_000, model: SMALL }],
        done: [{ id: 'demo-e', kind: 'agent', label: t.demoJobs[4], at: since - 12_000, model: SMALL, ms: 48_000, tokens: 31_000 }],
        from: null,
        since,
      }
    : { jobs: [], failed: [], from: null, since: 0 }

  const pulse = new Map<string, Pulse>()
  if (isAtWork) {
    const seconds = Math.floor((elapsed + origin - since) / 1_000)
    pulse.set('demo-a', { doing: { tool: 'Read', target: 'checkout.ts' }, since: since + seconds * 1_000, tokens: 48_000 + seconds * 900, out: 0 })
    pulse.set('demo-b', { doing: null, since, tokens: 21_000 + seconds * 400, out: 0 })
    pulse.set('demo-c', { doing: { tool: 'WebFetch', target: 'docs.example.com' }, since: since - 722_000, tokens: 90_000, out: 0 })
  }
  // a wake-up is the first thing a narrow band gives up, and its row shows it on any
  const isWaking = is('wake') && hasRows
  const other = { at: began, model: BEFORE, doing: null, isInTurn: true, agents: 0 }
  const open: Detail | null = is('rows')
    ? {
        kind: 'work',
        peers: [
          { ...other, name: 'storefront', status: 'waiting', since: since - 40_000 },
          { ...other, name: 'tools', model: AFTER, status: 'busy', since: since - 240_000, doing: { tool: 'Edit', target: 'search.ts' }, agents: 2 },
        ],
      }
    : isWaking
      ? { kind: 'work', peers: [] }
    : is('lens')
      ? {
          kind: 'context',
          lens: {
            parts: { fixed: 32_000, attachments: 4_000, messages: 8_000, tools: 12_000 },
            tops: { tools: [{ name: 'Read', tokens: 7_000 }, { name: 'Bash', tokens: 4_000 }], fixed: [{ name: 'System tools', tokens: 14_000 }, { name: 'Memory files', tokens: 9_000 }] },
            window: WINDOW,
            compactAt: COMPACT_AT,
          },
        }
      : is('spend')
        ? {
            kind: 'spend',
            spend: {
              windows: ['five_hour', 'seven_day'],
              from: origin - 96 * HOUR,
              mine: 38,
              models: [
                { name: modelName(BEFORE, t), fresh: [420_000, 6_100_000], share: [83, 85], rise: 12_000, roseAt: began },
                { name: modelName(AFTER, t), fresh: [130_000, 2_400_000], share: [15, 13] },
                { name: modelName(SMALL, t), fresh: [64_000, 900_000], share: [2, 2] },
              ],
            },
          }
        : null

  const share = is('response') ? (elapsed - start) / (end - start) : 0
  const left = Math.max(0, Math.ceil((demoLength(hasRows) - elapsed) / 1_000))
  return {
    data,
    state,
    effects,
    jobs,
    waiters: is('waiting', 'rows') ? [{ name: 'storefront', since: at('waiting') - 40_000 }] : [],
    live: is('response') ? Math.round(72_000 + share * 17_000) : null,
    left: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`,
    caption: `${n + 1}/${list.length} · ${t.demo[name]}`,
    open,
    pulse,
  }
}
