import type { EngineInterface } from 'claude-code'

import type { Reading } from '../../types'
import { TICK_MS } from '../band'
import { demoFrame, demoLength } from '../demo'
import type { Scene } from '../demo'
import { MESSAGES } from '../i18n'
import type { Locale } from '../i18n'
import { aside, changeTick, chosen } from './state'

// A minute and a half of made-up figures, kept apart from everything the session holds: nothing of it is saved or told to others.
let demoSince: number | null = null
let demoTimer: { cancel(): void } | null = null

// The scenes about the rows are for the terminal, which alone has them.
async function hasTerminal($: EngineInterface): Promise<boolean> {
  try {
    return (await $.session.surfaces()).includes('terminal')
  } catch {
    return true
  }
}

export async function startDemo($: EngineInterface): Promise<void> {
  const length = demoLength(await hasTerminal($))
  demoSince = await $.clock.now()
  demoTimer?.cancel()
  // with animations off the scenes still follow one another, a second at a time
  demoTimer = $.clock.every(chosen.isAnimated ? TICK_MS : 1_000, () => {
    aside((async () => {
      if (demoSince !== null && (await $.clock.now()) - demoSince >= length) await stopDemo($)
      else await changeTick($, n => n + 1)
    })())
  })
  await changeTick($, n => n + 1)
}

export async function stopDemo($: EngineInterface): Promise<void> {
  if (demoSince === null) return
  demoSince = null
  demoTimer?.cancel()
  demoTimer = null
  await changeTick($, n => n + 1)
}

export const isDemoOn = (): boolean => demoSince !== null

export async function demoScene($: EngineInterface, held: Reading | null, hasRows: boolean): Promise<Scene | null> {
  if (demoSince === null) return null
  const elapsed = (await $.clock.now()) - demoSince
  if (elapsed < 0 || elapsed >= demoLength(hasRows)) return null
  const locale = held?.locale ?? 'en'
  return demoFrame(elapsed, demoSince, MESSAGES[locale as Locale] ?? MESSAGES.en, locale, hasRows)
}
