export const LOCALES = ['en', 'pt-BR', 'es', 'fr', 'de', 'ja', 'zh-CN', 'ko'] as const

export type Locale = (typeof LOCALES)[number]

export type Messages = {
  defaultModel: string
  week: string
  context: string
  quotaPending: string
  decimal: string
  // Sunday first, as Date.getDay() counts.
  days: readonly [string, string, string, string, string, string, string]
  effort: { low: string; medium: string; high: string; xhigh: string; max: string }
}

export const MESSAGES: Record<Locale, Messages> = {
  en: {
    defaultModel: 'default',
    week: 'week',
    context: 'context',
    quotaPending: 'quota: shows up after the first response',
    decimal: '.',
    days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    effort: { low: 'low', medium: 'medium', high: 'high', xhigh: 'very high', max: 'max' },
  },
  'pt-BR': {
    defaultModel: 'padrão',
    week: 'semana',
    context: 'contexto',
    quotaPending: 'cota: aparece depois da primeira resposta',
    decimal: ',',
    days: ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'],
    effort: { low: 'baixo', medium: 'médio', high: 'alto', xhigh: 'muito alto', max: 'máximo' },
  },
  es: {
    defaultModel: 'predeterminado',
    week: 'semana',
    context: 'contexto',
    quotaPending: 'cuota: aparece tras la primera respuesta',
    decimal: ',',
    days: ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'],
    effort: { low: 'bajo', medium: 'medio', high: 'alto', xhigh: 'muy alto', max: 'máximo' },
  },
  fr: {
    defaultModel: 'par défaut',
    week: 'semaine',
    context: 'contexte',
    quotaPending: 'quota : s’affiche après la première réponse',
    decimal: ',',
    days: ['dim', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam'],
    effort: { low: 'faible', medium: 'moyen', high: 'élevé', xhigh: 'très élevé', max: 'maximal' },
  },
  de: {
    defaultModel: 'Standard',
    week: 'Woche',
    context: 'Kontext',
    quotaPending: 'Kontingent: erscheint nach der ersten Antwort',
    decimal: ',',
    days: ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'],
    effort: { low: 'niedrig', medium: 'mittel', high: 'hoch', xhigh: 'sehr hoch', max: 'maximal' },
  },
  ja: {
    defaultModel: 'デフォルト',
    week: '週',
    context: 'コンテキスト',
    quotaPending: '使用量：最初の応答後に表示されます',
    decimal: '.',
    days: ['日', '月', '火', '水', '木', '金', '土'],
    effort: { low: '低', medium: '中', high: '高', xhigh: '非常に高', max: '最大' },
  },
  'zh-CN': {
    defaultModel: '默认',
    week: '本周',
    context: '上下文',
    quotaPending: '配额：首次回复后显示',
    decimal: '.',
    days: ['周日', '周一', '周二', '周三', '周四', '周五', '周六'],
    effort: { low: '低', medium: '中', high: '高', xhigh: '很高', max: '最高' },
  },
  ko: {
    defaultModel: '기본값',
    week: '주간',
    context: '컨텍스트',
    quotaPending: '사용량: 첫 응답 후 표시됩니다',
    decimal: '.',
    days: ['일', '월', '화', '수', '목', '금', '토'],
    effort: { low: '낮음', medium: '보통', high: '높음', xhigh: '매우 높음', max: '최대' },
  },
}

// The Claude Code "language" setting is free text ("portuguese", "Português (Brasil)", "ja"...),
// and a system locale looks like "pt_BR.UTF-8".
const NAMES: readonly (readonly [RegExp, Locale])[] = [
  [/^(en(?![a-z])|english|ingl[eê]s)/i, 'en'],
  [/^(pt(?![a-z])|portugu)/i, 'pt-BR'],
  [/^(es(?![a-z])|spanish|espa[nñ]ol|castellano)/i, 'es'],
  [/^(fr(?![a-z])|french|fran[cç]ais)/i, 'fr'],
  [/^(de(?![a-z])|german|deutsch)/i, 'de'],
  [/^(ja(?![a-z])|japanese|日本語)/i, 'ja'],
  [/^(zh(?![a-z])|chinese|mandarin|中文|简体中文)/i, 'zh-CN'],
  [/^(ko(?![a-z])|korean|한국어)/i, 'ko'],
]

export function matchLocale(text: string | null | undefined): Locale | null {
  if (!text) return null
  const clean = text.trim()
  return NAMES.find(([pattern]) => pattern.test(clean))?.[1] ?? null
}

// An explicit choice wins, then the Claude Code language, then the system locale, then English.
export function resolveLocale(option: unknown, claudeLanguage: string | null, systemLocale: string | undefined): Locale {
  const chosen = LOCALES.find(l => l === option)
  return chosen ?? matchLocale(claudeLanguage) ?? matchLocale(systemLocale) ?? 'en'
}
