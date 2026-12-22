import type { EngineInterface } from 'claude-code'

import { resolveLocale } from '../i18n'
import type { Locale } from '../i18n'
import { save } from './state'

// What the band reads of the settings: the model, the effort, the language and the limits of the context.

export async function fromConfig($: EngineInterface, keys: string[]): Promise<string | null> {
  try {
    const row = (await $.config.list()).find(r => keys.includes(r.key))
    return typeof row?.value === 'string' && row.value !== '' ? row.value : null
  } catch {
    return null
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

export async function detectLocale($: EngineInterface, option: unknown): Promise<Locale> {
  const claudeLanguage = await fromConfig($, ['language'])
  let system: string | undefined
  try {
    system = (await $.env.get('LC_ALL')) || (await $.env.get('LC_MESSAGES')) || (await $.env.get('LANG'))
  } catch {
    system = undefined
  }
  return resolveLocale(option, claudeLanguage, system)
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
