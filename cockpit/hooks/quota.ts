import type { Rhythm, UsageWindow } from '../types'
import { bar, cellWidth, localNumber, runsOutLabel, timeLabel, windowName } from './band'
import type { Messages } from './i18n'
import { fit, spanWidth } from './lens'
import type { Span } from './lens'
import { dueShare, forecast, isSpent, resetTime } from './pace'
import { age } from './work'

// The rows of the quota: how much of each window is used, against how much would be by now at an even pace, where it is heading and when it resets.

// with less than this of a window gone by, one response is a pace of its own
const DUE_MIN = 5
// longer than on the band: here the stroke of the pace is read closely
const BAR_CELLS = 12

// How many times faster than an even pace a window is being used, or null where it says nothing.
export function paceOf(w: UsageWindow, now: number, rhythm: Rhythm | null): number | null {
  const due = dueShare(w, now, rhythm)
  return due === null || due < DUE_MIN || w.percentUsed <= 0 || isSpent(w) ? null : w.percentUsed / due
}

// `mine`: the part of this session in what this machine used of the 5-hour window, from 0 to 100, or null. `isGuess`: nobody read these figures
// in the last hour.
export function quotaRows(windows: readonly UsageWindow[], rhythm: Rhythm | null, t: Messages, now: number, columns: number, mine: number | null, isGuess = false): Span[][] {
  const all = windows.map(w => {
    const { out, end, isDayOnly } = forecast(w, now, rhythm)
    const pace = paceOf(w, now, rhythm)
    const reset = resetTime(w)
    const isAhead = reset > now
    return {
      label: windowName(w.kind, t),
      bar: bar(w.percentUsed, { due: dueShare(w, now, rhythm), cells: BAR_CELLS }),
      percent: `${isGuess || w.isAssumed ? '~' : ''}${Math.round(w.percentUsed)}%`,
      pace: pace === null ? '' : `${localNumber(pace.toFixed(1), t)}×`,
      end: out !== null ? `⚠ ${t.runsOut} ${runsOutLabel(out, now, t, isDayOnly)}` : end === null || pace === null || isSpent(w) ? '' : t.quota.ends.replace('{n}', String(Math.min(100, Math.round(end)))),
      isWarned: out !== null,
      reset: isAhead ? t.quota.resets.replace('{time}', timeLabel(reset, now, t)) : '',
      left: isAhead ? ` · ${age(reset - now)}` : '',
    }
  })
  type Column = 'label' | 'percent' | 'pace' | 'end' | 'reset'
  const widest = (name: Column) => Math.max(0, ...all.map(one => cellWidth(one[name])))
  const line = (one: (typeof all)[number], hasBar: boolean, hasPace: boolean, hasLeft: boolean): Span[] => {
    const cell = (name: Column, isRight = false): string => {
      const blank = ' '.repeat(widest(name) - cellWidth(one[name]))
      return isRight ? blank + one[name] : one[name] + blank
    }
    return [
      { text: `  ${cell('label')}  `, isDim: true },
      ...(hasBar ? [...one.bar.map(({ text, tone }): Span => (tone === 'empty' ? { text, color: 'subtle' } : tone === 'due' ? { text, isDim: true } : one.isWarned ? { text, color: 'warning' } : { text, isDim: true })), { text: '  ' }] : []),
      { text: cell('percent', true), color: 'text', isBold: true },
      ...(hasPace && widest('pace') > 0 ? [{ text: `  ${cell('pace', true)}`, isDim: true }] : []),
      ...(widest('end') > 0 ? [{ text: `  ${cell('end')}`, ...(one.isWarned ? { color: 'warning' as const } : { color: 'text' as const }) }] : []),
      { text: `  ${one.reset}${hasLeft ? one.left : ''}`, isDim: true },
    ]
  }
  // what is left before the reset goes first, then the bars, then the pace: cut, a figure would say another one
  const tries = [[true, true, true], [true, true, false], [false, true, false], [false, false, false]] as const
  const [hasBar, hasPace, hasLeft] = tries.find(([bars, pace, left]) => all.every(one => spanWidth(line(one, bars, pace, left)) <= columns)) ?? [false, false, false]
  const rows = all.map(one => fit(line(one, hasBar, hasPace, hasLeft), columns))
  return mine === null ? rows : [...rows, fit([{ text: `  ${t.quota.mine.replace('{n}', String(Math.round(mine)))}`, isDim: true }], columns)]
}
