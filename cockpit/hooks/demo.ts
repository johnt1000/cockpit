import type { Activity, Effect, Reading, UsageWindow, Work } from '../types'
import { modelName } from './band'
import type { Messages } from './i18n'

// A minute of made-up figures on the band, to show what it says and when. Nothing here is read from the session,
// and nothing is written anywhere: the band draws a scene in place of what it holds, and goes back to it.
export type Scene = {
  data: Reading
  state: Activity
  effects: Effect[]
  jobs: Work
  waiting: number
  live: number | null
  mark: string
}

const HOUR = 3_600_000
// when each scene begins, in seconds; the last figure is the end
const STARTS = [0, 4, 10, 14, 18, 21, 24, 28, 32, 36, 39, 43, 46, 48, 53, 56].map(s => s * 1_000)
export const DEMO_MS = STARTS[STARTS.length - 1] ?? 0
export const SCENES = [
  'rest',
  'response',
  'rise',
  'pace',
  'seventy',
  'ninety',
  'fresh',
  'unused',
  'cache',
  'cold',
  'tight',
  'compacting',
  'compacted',
  'agents',
  'model',
] as const
export type SceneName = (typeof SCENES)[number]

export function sceneAt(elapsed: number): number {
  const next = STARTS.findIndex(start => start > elapsed)
  return Math.max(0, Math.min(SCENES.length - 1, (next === -1 ? STARTS.length : next) - 1))
}
// the middle of a scene, for whoever wants to look at one
export function sceneTime(name: SceneName): number {
  const i = SCENES.indexOf(name)
  return ((STARTS[i] ?? 0) + (STARTS[i + 1] ?? 0)) / 2
}

const FIVE = [34, 34, 48, 62, 72, 91]
const WINDOW = 400_000
const COMPACT_AT = 340_000
const BEFORE = 'claude-opus-5-5'
const AFTER = 'claude-sonnet-5-5'

export function demoFrame(elapsed: number, origin: number, t: Messages, locale?: string): Scene {
  const n = sceneAt(elapsed)
  const is = (name: SceneName) => SCENES[n] === name
  const from = (name: SceneName) => n >= SCENES.indexOf(name)
  const at = (name: SceneName) => origin + (STARTS[SCENES.indexOf(name)] ?? 0)
  const began = origin + (STARTS[n] ?? 0)
  const iso = (ms: number) => new Date(ms).toISOString()

  // the 5-hour window climbs through its levels, then resets
  const percent = FIVE[n] ?? 3
  const before = FIVE[n - 1] ?? percent
  const five: UsageWindow = from('fresh')
    ? { kind: 'five_hour', percentUsed: 3, resetsAt: iso(at('fresh') + 5 * HOUR) }
    : { kind: 'five_hour', percentUsed: percent, resetsAt: iso(origin + 2.5 * HOUR), ...(n >= 2 ? { rise: percent - (FIVE[n - 1] ?? percent), roseAt: began } : {}) }
  // the week is half used; in one scene it is about to reset with much left
  const week: UsageWindow = { kind: 'seven_day', percentUsed: 45, resetsAt: iso(origin + (is('unused') ? 30 : 72) * HOUR) }

  const tokens = from('compacted') ? 56_000 : from('tight') ? 332_000 : from('rise') ? 89_000 : 72_000
  const data: Reading = {
    windows: [five, week],
    model: is('model') ? AFTER : BEFORE,
    effort: 'high',
    locale,
    context: { tokens, window: WINDOW, percent: Math.round((tokens / WINDOW) * 100), ...(from('compacted') ? { isEstimate: true } : {}) },
    contextLimit: null,
    compactAt: COMPACT_AT,
    endedAt: is('tight') ? tokens : null,
    growth: is('tight') ? 30_000 : null,
    cacheExpiresAt: is('cache') || is('cold') ? at('cold') : null,
    recacheTokens: is('cache') ? 152_000 : null,
    coldTokens: is('cold') ? 152_000 : null,
  }

  const state: Activity = is('response')
    ? { phase: 'working', since: began }
    : is('rise')
      ? { phase: 'done', since: began }
      : is('compacting')
        ? { phase: 'compacting', since: began }
        : { phase: 'idle', since: origin }

  const effects: Effect[] = []
  if (n >= 2 && n <= 5) effects.push({ kind: 'level', id: 'five_hour', startedAt: began, from: before, to: percent })
  if (is('seventy') || is('ninety')) effects.push({ kind: 'blink', id: 'five_hour', startedAt: began })
  if (is('fresh')) effects.push({ kind: 'fresh', id: 'five_hour', startedAt: began }, { kind: 'level', id: 'five_hour', startedAt: began, from: 91, to: 3 })
  if (is('tight')) effects.push({ kind: 'level', id: 'context', startedAt: began, from: 22, to: 83 }, { kind: 'blink', id: 'context', startedAt: began })
  if (is('compacted')) effects.push({ kind: 'level', id: 'context', startedAt: began, from: 83, to: 14 })
  if (is('model')) effects.push({ kind: 'model', id: 'model', startedAt: began, from: modelName(BEFORE, t), to: modelName(AFTER, t) })

  const jobs: Work = is('agents')
    ? {
        jobs: ['a', 'b', 'c'].map(id => ({ id: `demo-${id}`, kind: 'agent' as const, label: `demo ${id}`, startedAt: began })),
        failed: [{ id: 'demo-d', kind: 'agent', label: 'demo d', at: began }],
        from: null,
        since: began,
      }
    : { jobs: [], failed: [], from: null, since: 0 }

  const share = is('response') ? (elapsed - (STARTS[n] ?? 0)) / ((STARTS[n + 1] ?? 0) - (STARTS[n] ?? 0)) : 0
  const left = Math.max(0, Math.ceil((DEMO_MS - elapsed) / 1_000))
  return {
    data,
    state,
    effects,
    jobs,
    waiting: is('agents') ? 1 : 0,
    live: is('response') ? Math.round(72_000 + share * 17_000) : null,
    mark: `▶ demo ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`,
  }
}
