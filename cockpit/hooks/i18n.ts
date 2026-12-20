export const LOCALES = ['en', 'pt-BR', 'es', 'fr', 'de', 'ja', 'zh-CN', 'ko'] as const

export type Locale = (typeof LOCALES)[number]

export type Messages = {
  defaultModel: string
  context: string
  // the full word, for alerts
  contextName: string
  alert: string
  alertReset: string
  // before the moment a window runs out at the current pace
  runsOut: string
  // in place of the token count while the conversation is compacted
  compacting: string
  // the prompt cache countdown
  cache: string
  quotaPending: string
  decimal: string
  // Sunday first, as Date.getDay() counts.
  days: readonly [string, string, string, string, string, string, string]
  effort: { low: string; medium: string; high: string; xhigh: string; max: string }
  // what fills the context; "fixed" is there before the conversation starts
  lens: { tools: string; messages: string; attachments: string; fixed: string }
}

export const MESSAGES: Record<Locale, Messages> = {
  en: {
    defaultModel: 'Default',
    context: 'Ctx',
    contextName: 'Context',
    alert: '{label} at {percent}%',
    alertReset: '{label} at {percent}%, resets {time}',
    runsOut: 'out',
    compacting: 'compacting',
    cache: 'cache',
    quotaPending: 'Quota: shows up after the first response',
    decimal: '.',
    days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    effort: { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Very high', max: 'Max' },
    lens: { tools: 'tools', messages: 'messages', attachments: 'attachments', fixed: 'fixed' },
  },
  'pt-BR': {
    defaultModel: 'Padrão',
    context: 'Ctx',
    contextName: 'Contexto',
    alert: '{label} em {percent}%',
    alertReset: '{label} em {percent}%, renova {time}',
    runsOut: 'acaba',
    compacting: 'compactando',
    cache: 'cache',
    quotaPending: 'Cota: aparece depois da primeira resposta',
    decimal: ',',
    days: ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'],
    effort: { low: 'Baixo', medium: 'Médio', high: 'Alto', xhigh: 'Muito alto', max: 'Máximo' },
    lens: { tools: 'ferramentas', messages: 'mensagens', attachments: 'anexos', fixed: 'fixo' },
  },
  es: {
    defaultModel: 'Predeterminado',
    context: 'Ctx',
    contextName: 'Contexto',
    alert: '{label} al {percent}%',
    alertReset: '{label} al {percent}%, se renueva {time}',
    runsOut: 'se agota',
    compacting: 'compactando',
    cache: 'caché',
    quotaPending: 'Cuota: aparece tras la primera respuesta',
    decimal: ',',
    days: ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'],
    effort: { low: 'Bajo', medium: 'Medio', high: 'Alto', xhigh: 'Muy alto', max: 'Máximo' },
    lens: { tools: 'herramientas', messages: 'mensajes', attachments: 'adjuntos', fixed: 'fijo' },
  },
  fr: {
    defaultModel: 'Par défaut',
    context: 'Ctx',
    contextName: 'Contexte',
    alert: '{label} à {percent} %',
    alertReset: '{label} à {percent} %, réinitialisation {time}',
    runsOut: 'épuisé',
    compacting: 'compactage',
    cache: 'cache',
    quotaPending: 'Quota : s’affiche après la première réponse',
    decimal: ',',
    days: ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'],
    effort: { low: 'Faible', medium: 'Moyen', high: 'Élevé', xhigh: 'Très élevé', max: 'Maximal' },
    lens: { tools: 'outils', messages: 'messages', attachments: 'pièces jointes', fixed: 'fixe' },
  },
  de: {
    defaultModel: 'Standard',
    context: 'Ctx',
    contextName: 'Kontext',
    alert: '{label} bei {percent} %',
    alertReset: '{label} bei {percent} %, Zurücksetzung {time}',
    runsOut: 'leer',
    compacting: 'komprimiert',
    cache: 'Cache',
    quotaPending: 'Kontingent: erscheint nach der ersten Antwort',
    decimal: ',',
    days: ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'],
    effort: { low: 'Niedrig', medium: 'Mittel', high: 'Hoch', xhigh: 'Sehr hoch', max: 'Maximal' },
    lens: { tools: 'Werkzeuge', messages: 'Nachrichten', attachments: 'Anhänge', fixed: 'fest' },
  },
  ja: {
    defaultModel: 'デフォルト',
    context: 'コンテキスト',
    contextName: 'コンテキスト',
    alert: '{label} が {percent}% に到達',
    alertReset: '{label} が {percent}% に到達、リセット {time}',
    runsOut: '枯渇',
    compacting: '圧縮中',
    cache: 'キャッシュ',
    quotaPending: '使用量：最初の応答後に表示されます',
    decimal: '.',
    days: ['日', '月', '火', '水', '木', '金', '土'],
    effort: { low: '低', medium: '中', high: '高', xhigh: '非常に高', max: '最大' },
    lens: { tools: 'ツール', messages: 'メッセージ', attachments: '添付', fixed: '固定' },
  },
  'zh-CN': {
    defaultModel: '默认',
    context: '上下文',
    contextName: '上下文',
    alert: '{label} 已达 {percent}%',
    alertReset: '{label} 已达 {percent}%，{time} 重置',
    runsOut: '耗尽',
    compacting: '压缩中',
    cache: '缓存',
    quotaPending: '配额：首次回复后显示',
    decimal: '.',
    days: ['周日', '周一', '周二', '周三', '周四', '周五', '周六'],
    effort: { low: '低', medium: '中', high: '高', xhigh: '很高', max: '最高' },
    lens: { tools: '工具', messages: '消息', attachments: '附件', fixed: '固定' },
  },
  ko: {
    defaultModel: '기본값',
    context: '컨텍스트',
    contextName: '컨텍스트',
    alert: '{label} {percent}% 도달',
    alertReset: '{label} {percent}% 도달, 초기화 {time}',
    runsOut: '소진',
    compacting: '압축 중',
    cache: '캐시',
    quotaPending: '사용량: 첫 응답 후 표시됩니다',
    decimal: '.',
    days: ['일', '월', '화', '수', '목', '금', '토'],
    effort: { low: '낮음', medium: '보통', high: '높음', xhigh: '매우 높음', max: '최대' },
    lens: { tools: '도구', messages: '메시지', attachments: '첨부', fixed: '고정' },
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
