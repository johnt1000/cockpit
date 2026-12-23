import type { EngineInterface } from 'claude-code'

import { resolveLocale } from '../i18n'
import type { Locale } from '../i18n'
import { save } from './state'

// What the band asks of the session as it stands: its model, the language and the limits of the context.

// In full, whatever the person chose it by: an alias, the default, or a rule such as `opusplan`.
export async function modelNow($: EngineInterface): Promise<string | null> {
  try {
    return (await $.session.model()) || null
  } catch {
    return null
  }
}

async function claudeLanguage($: EngineInterface): Promise<string | null> {
  try {
    const row = (await $.config.list()).find(r => r.key === 'language')
    return typeof row?.value === 'string' && row.value !== '' ? row.value : null
  } catch {
    return null
  }
}

// What stills the band besides its own setting: a screen reader, less motion asked of Claude Code itself, or no terminal to draw it on, where each
// frame is a message to an app, or for no one.
export async function isStilled($: EngineInterface): Promise<boolean> {
  if (await isReadAloud($)) return true
  try {
    if ((await $.config.list()).some(row => row.key === 'reduceMotion' && row.value === true)) return true
    return !(await $.session.surfaces()).includes('terminal')
  } catch {
    return false
  }
}

// Whether Claude Code is at something, as the mod is loaded again in the middle of it.
export async function isInTurn($: EngineInterface): Promise<boolean> {
  try {
    const { state } = await $.session.info()
    return state !== undefined && state.status !== 'idle'
  } catch {
    return false
  }
}

// A screen reader reads every frame out. It can be turned on and off while the session is open.
export async function isReadAloud($: EngineInterface): Promise<boolean> {
  try {
    return (await $.session.info()).isScreenReader === true
  } catch {
    return false
  }
}

// `given`: what was just chosen in the menu of the settings, whose list has it only a moment later. Empty, the language was taken back.
export async function detectLocale($: EngineInterface, option: unknown, given?: string): Promise<Locale> {
  const language = given ?? (await claudeLanguage($))
  let system: string | undefined
  try {
    system = (await $.env.get('LC_ALL')) || (await $.env.get('LC_MESSAGES')) || (await $.env.get('LANG'))
  } catch {
    system = undefined
  }
  return resolveLocale(option, language, system)
}

// A 'summary' breakdown is estimated locally and sends no request.
export async function refreshContextLimit($: EngineInterface): Promise<void> {
  try {
    const { breakdown } = (await $.session.usage({ breakdown: 'summary' })).context
    if (!breakdown) return
    // with this variable set, compaction runs earlier than the figure it reports
    const isOverridden = Boolean(await $.env.get('CLAUDE_AUTOCOMPACT_PCT_OVERRIDE'))
    await save($, previous => ({
      ...previous,
      contextLimit: breakdown.rawMaxTokens ?? previous.contextLimit,
      compactAt: isOverridden ? null : (breakdown.autoCompactThreshold ?? null),
    }))
  } catch {
    // the last limits stand
  }
}

// The level of effort the settings hold for that model, or null: the one thing that is read of them.
export async function effortSet($: EngineInterface, model: string): Promise<string | null> {
  try {
    const all = (await $.settings.read({ key: 'modelSettings' })) as Record<string, { effortLevel?: unknown } | undefined> | undefined
    const level = all?.[model.replace(/\[.*\]$/, '')]?.effortLevel
    return typeof level === 'string' ? level : null
  } catch {
    return null
  }
}
