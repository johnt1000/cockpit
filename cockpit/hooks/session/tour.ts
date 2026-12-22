import type { EngineInterface } from 'claude-code'

import type { Reading } from '../../types'
import { TICK_MS } from '../band'
import { DEMO_MS, demoFrame } from '../demo'
import type { Scene } from '../demo'
import { MESSAGES } from '../i18n'
import type { Locale } from '../i18n'
import { aside, changeTick } from './state'

// A minute of made-up figures, kept apart from everything the session holds: nothing of it is saved or told to others.
let demoSince: number | null = null
let demoTimer: { cancel(): void } | null = null

export async function startDemo($: EngineInterface, isAnimated: boolean): Promise<void> {
  demoSince = await $.clock.now()
  demoTimer?.cancel()
  // with animations off the scenes still follow one another, a second at a time
  demoTimer = $.clock.every(isAnimated ? TICK_MS : 1_000, () => {
    aside((async () => {
      if (demoSince !== null && (await $.clock.now()) - demoSince >= DEMO_MS) await stopDemo($)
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

export async function demoScene($: EngineInterface, held: Reading | null): Promise<Scene | null> {
  if (demoSince === null) return null
  const elapsed = (await $.clock.now()) - demoSince
  if (elapsed < 0 || elapsed >= DEMO_MS) return null
  const locale = held?.locale ?? 'en'
  return demoFrame(elapsed, demoSince, MESSAGES[locale as Locale] ?? MESSAGES.en, locale)
}
