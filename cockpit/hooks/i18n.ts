export const LOCALES = ['en', 'pt-BR', 'es', 'fr', 'de', 'ja', 'zh-CN', 'ko'] as const

export type Locale = (typeof LOCALES)[number]

export type Messages = {
  defaultModel: string
  context: string
  quotaPending: string
  decimal: string
  // Sunday first, as Date.getDay() counts.
  days: readonly [string, string, string, string, string, string, string]
  effort: { low: string; medium: string; high: string; xhigh: string; max: string }
}

export const MESSAGES: Record<Locale, Messages> = {
  en: {
    defaultModel: 'Default',
    context: 'Ctx',
    quotaPending: 'Quota: shows up after the first response',
    decimal: '.',
    days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    effort: { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Very high', max: 'Max' },
  },
  'pt-BR': {
    defaultModel: 'Padrão',
    context: 'Ctx',
    quotaPending: 'Cota: aparece depois da primeira resposta',
    decimal: ',',
    days: ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'],
    effort: { low: 'Baixo', medium: 'Médio', high: 'Alto', xhigh: 'Muito alto', max: 'Máximo' },
  },
  es: {
    defaultModel: 'Predeterminado',
    context: 'Ctx',
    quotaPending: 'Cuota: aparece tras la primera respuesta',
    decimal: ',',
    days: ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'],
    effort: { low: 'Bajo', medium: 'Medio', high: 'Alto', xhigh: 'Muy alto', max: 'Máximo' },
  },
  fr: {
    defaultModel: 'Par défaut',
    context: 'Ctx',
    quotaPending: 'Quota : s’affiche après la première réponse',
    decimal: ',',
    days: ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'],
    effort: { low: 'Faible', medium: 'Moyen', high: 'Élevé', xhigh: 'Très élevé', max: 'Maximal' },
  },
  de: {
    defaultModel: 'Standard',
    context: 'Ctx',
    quotaPending: 'Kontingent: erscheint nach der ersten Antwort',
    decimal: ',',
    days: ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'],
    effort: { low: 'Niedrig', medium: 'Mittel', high: 'Hoch', xhigh: 'Sehr hoch', max: 'Maximal' },
  },
  ja: {
    defaultModel: 'デフォルト',
    context: 'コンテキスト',
    quotaPending: '使用量：最初の応答後に表示されます',
    decimal: '.',
    days: ['日', '月', '火', '水', '木', '金', '土'],
    effort: { low: '低', medium: '中', high: '高', xhigh: '非常に高', max: '最大' },
  },
  'zh-CN': {
    defaultModel: '默认',
    context: '上下文',
    quotaPending: '配额：首次回复后显示',
    decimal: '.',
    days: ['周日', '周一', '周二', '周三', '周四', '周五', '周六'],
    effort: { low: '低', medium: '中', high: '高', xhigh: '很高', max: '最高' },
  },
  ko: {
    defaultModel: '기본값',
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
