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
  // what the week is on course to leave unused at its reset
  unused: string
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
  // the rows of what is at work
  work: { empty: string; failed: string; thinking: string; shell: string; monitor: string; done: string; waiting: string; others: string }
  // one, and more than one
  counts: { agent: [string, string]; shell: [string, string]; monitor: [string, string] }
  // the rows of what each model used
  spend: { since: string; empty: string }
  // /cockpit, and what it answers
  command: { description: string; on: string; off: string; usage: string; demo: string; demoOver: string }
}

export const MESSAGES: Record<Locale, Messages> = {
  en: {
    defaultModel: 'Default',
    context: 'Ctx',
    contextName: 'Context',
    alert: '{label} at {percent}%',
    alertReset: '{label} at {percent}%, resets {time}',
    runsOut: 'out',
    unused: '~{n}% will go unused',
    compacting: 'compacting',
    cache: 'cache',
    quotaPending: 'Quota: shows up after the first response',
    decimal: '.',
    days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    effort: { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Very high', max: 'Max' },
    lens: { tools: 'tools', messages: 'messages', attachments: 'attachments', fixed: 'fixed' },
    work: { empty: 'nothing running', failed: 'failed', thinking: 'thinking', shell: 'shell', monitor: 'monitor', done: 'finished', waiting: 'waiting for you', others: 'other sessions' },
    counts: { agent: ['{n} agent', '{n} agents'], shell: ['{n} shell', '{n} shells'], monitor: ['{n} monitor', '{n} monitors'] },
    spend: { since: 'tokens by model since {time}, on this machine', empty: 'nothing recorded yet' },
    command: { description: 'Turn the cockpit band on or off', on: 'Band on.', off: 'Band off. To bring it back: /cockpit on', usage: 'Usage: /cockpit [on|off|demo]', demo: 'Made-up figures for a minute, to show what the band says. Esc ends it.', demoOver: 'Demo over: the band shows this session again.' },
  },
  'pt-BR': {
    defaultModel: 'Padrão',
    context: 'Ctx',
    contextName: 'Contexto',
    alert: '{label} em {percent}%',
    alertReset: '{label} em {percent}%, renova {time}',
    runsOut: 'acaba',
    unused: 'vão sobrar ~{n}%',
    compacting: 'compactando',
    cache: 'cache',
    quotaPending: 'Cota: aparece depois da primeira resposta',
    decimal: ',',
    days: ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'],
    effort: { low: 'Baixo', medium: 'Médio', high: 'Alto', xhigh: 'Muito alto', max: 'Máximo' },
    lens: { tools: 'ferramentas', messages: 'mensagens', attachments: 'anexos', fixed: 'fixo' },
    work: { empty: 'nada rodando', failed: 'falhou', thinking: 'pensando', shell: 'shell', monitor: 'monitor', done: 'terminou', waiting: 'esperando você', others: 'outras sessões' },
    counts: { agent: ['{n} agente', '{n} agentes'], shell: ['{n} shell', '{n} shells'], monitor: ['{n} monitor', '{n} monitores'] },
    spend: { since: 'tokens por modelo desde {time}, nesta máquina', empty: 'nada registrado ainda' },
    command: { description: 'Liga ou desliga a faixa do cockpit', on: 'Faixa ligada.', off: 'Faixa desligada. Para voltar: /cockpit on', usage: 'Uso: /cockpit [on|off|demo]', demo: 'Números de exemplo por um minuto, para mostrar o que a faixa diz. Esc encerra.', demoOver: 'Demo encerrado: a faixa voltou a mostrar esta sessão.' },
  },
  es: {
    defaultModel: 'Predeterminado',
    context: 'Ctx',
    contextName: 'Contexto',
    alert: '{label} al {percent}%',
    alertReset: '{label} al {percent}%, se renueva {time}',
    runsOut: 'se agota',
    unused: 'sobrarán ~{n}%',
    compacting: 'compactando',
    cache: 'caché',
    quotaPending: 'Cuota: aparece tras la primera respuesta',
    decimal: ',',
    days: ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'],
    effort: { low: 'Bajo', medium: 'Medio', high: 'Alto', xhigh: 'Muy alto', max: 'Máximo' },
    lens: { tools: 'herramientas', messages: 'mensajes', attachments: 'adjuntos', fixed: 'fijo' },
    work: { empty: 'nada en curso', failed: 'falló', thinking: 'pensando', shell: 'shell', monitor: 'monitor', done: 'terminó', waiting: 'te espera', others: 'otras sesiones' },
    counts: { agent: ['{n} agente', '{n} agentes'], shell: ['{n} shell', '{n} shells'], monitor: ['{n} monitor', '{n} monitores'] },
    spend: { since: 'tokens por modelo desde {time}, en este equipo', empty: 'nada registrado aún' },
    command: { description: 'Activa o desactiva la banda de cockpit', on: 'Banda activada.', off: 'Banda desactivada. Para volver a mostrarla: /cockpit on', usage: 'Uso: /cockpit [on|off|demo]', demo: 'Cifras de ejemplo durante un minuto, para mostrar lo que dice la banda. Esc la termina.', demoOver: 'Demo terminada: la banda vuelve a mostrar esta sesión.' },
  },
  fr: {
    defaultModel: 'Par défaut',
    context: 'Ctx',
    contextName: 'Contexte',
    alert: '{label} à {percent} %',
    alertReset: '{label} à {percent} %, réinitialisation {time}',
    runsOut: 'épuisé',
    unused: 'restera ~{n}%',
    compacting: 'compactage',
    cache: 'cache',
    quotaPending: 'Quota : s’affiche après la première réponse',
    decimal: ',',
    days: ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'],
    effort: { low: 'Faible', medium: 'Moyen', high: 'Élevé', xhigh: 'Très élevé', max: 'Maximal' },
    lens: { tools: 'outils', messages: 'messages', attachments: 'pièces jointes', fixed: 'fixe' },
    work: { empty: 'rien en cours', failed: 'échec', thinking: 'réfléchit', shell: 'shell', monitor: 'moniteur', done: 'terminé', waiting: 'vous attend', others: 'autres sessions' },
    counts: { agent: ['{n} agent', '{n} agents'], shell: ['{n} shell', '{n} shells'], monitor: ['{n} moniteur', '{n} moniteurs'] },
    spend: { since: 'tokens par modèle depuis {time}, sur cet ordinateur', empty: 'rien d’enregistré' },
    command: { description: 'Active ou désactive le bandeau cockpit', on: 'Bandeau activé.', off: 'Bandeau désactivé. Pour le rétablir : /cockpit on', usage: 'Utilisation : /cockpit [on|off|demo]', demo: 'Des chiffres d’exemple pendant une minute, pour montrer ce que dit le bandeau. Échap l’arrête.', demoOver: 'Démo terminée : le bandeau affiche de nouveau cette session.' },
  },
  de: {
    defaultModel: 'Standard',
    context: 'Ctx',
    contextName: 'Kontext',
    alert: '{label} bei {percent} %',
    alertReset: '{label} bei {percent} %, Zurücksetzung {time}',
    runsOut: 'leer',
    unused: 'bleiben ~{n}%',
    compacting: 'komprimiert',
    cache: 'Cache',
    quotaPending: 'Kontingent: erscheint nach der ersten Antwort',
    decimal: ',',
    days: ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'],
    effort: { low: 'Niedrig', medium: 'Mittel', high: 'Hoch', xhigh: 'Sehr hoch', max: 'Maximal' },
    lens: { tools: 'Werkzeuge', messages: 'Nachrichten', attachments: 'Anhänge', fixed: 'fest' },
    work: { empty: 'nichts läuft', failed: 'fehlgeschlagen', thinking: 'denkt nach', shell: 'Shell', monitor: 'Monitor', done: 'fertig', waiting: 'wartet auf dich', others: 'andere Sitzungen' },
    counts: { agent: ['{n} Agent', '{n} Agenten'], shell: ['{n} Shell', '{n} Shells'], monitor: ['{n} Monitor', '{n} Monitore'] },
    spend: { since: 'Tokens je Modell seit {time}, auf diesem Gerät', empty: 'noch nichts erfasst' },
    command: { description: 'Schaltet die cockpit-Leiste ein oder aus', on: 'Leiste eingeschaltet.', off: 'Leiste ausgeschaltet. Wieder einschalten: /cockpit on', usage: 'Verwendung: /cockpit [on|off|demo]', demo: 'Eine Minute lang Beispielwerte, die zeigen, was die Leiste anzeigt. Esc beendet die Demo.', demoOver: 'Demo beendet: Die Leiste zeigt wieder diese Sitzung.' },
  },
  ja: {
    defaultModel: 'デフォルト',
    context: 'コンテキスト',
    contextName: 'コンテキスト',
    alert: '{label} が {percent}% に到達',
    alertReset: '{label} が {percent}% に到達、リセット {time}',
    runsOut: '枯渇',
    unused: '余る見込み ~{n}%',
    compacting: '圧縮中',
    cache: 'キャッシュ',
    quotaPending: '使用量：最初の応答後に表示されます',
    decimal: '.',
    days: ['日', '月', '火', '水', '木', '金', '土'],
    effort: { low: '低', medium: '中', high: '高', xhigh: '非常に高', max: '最大' },
    lens: { tools: 'ツール', messages: 'メッセージ', attachments: '添付', fixed: '固定' },
    work: { empty: '実行中なし', failed: '失敗', thinking: '思考中', shell: 'シェル', monitor: 'モニター', done: '完了', waiting: '入力待ち', others: '他のセッション' },
    counts: { agent: ['エージェント {n}', 'エージェント {n}'], shell: ['シェル {n}', 'シェル {n}'], monitor: ['モニター {n}', 'モニター {n}'] },
    spend: { since: 'モデル別トークン、{time} から、このマシンのみ', empty: 'まだ記録なし' },
    command: { description: 'cockpit バーの表示を切り替えます', on: 'バーを表示しました。', off: 'バーを非表示にしました。戻すには /cockpit on', usage: '使い方: /cockpit [on|off|demo]', demo: 'バーの表示内容を、サンプルの数値で1分間お見せします。Esc で終了します。', demoOver: 'デモを終了しました。バーはこのセッションの表示に戻りました。' },
  },
  'zh-CN': {
    defaultModel: '默认',
    context: '上下文',
    contextName: '上下文',
    alert: '{label} 已达 {percent}%',
    alertReset: '{label} 已达 {percent}%，{time} 重置',
    runsOut: '耗尽',
    unused: '预计剩余 ~{n}%',
    compacting: '压缩中',
    cache: '缓存',
    quotaPending: '配额：首次回复后显示',
    decimal: '.',
    days: ['周日', '周一', '周二', '周三', '周四', '周五', '周六'],
    effort: { low: '低', medium: '中', high: '高', xhigh: '很高', max: '最高' },
    lens: { tools: '工具', messages: '消息', attachments: '附件', fixed: '固定' },
    work: { empty: '没有运行中的任务', failed: '失败', thinking: '思考中', shell: 'shell', monitor: '监视器', done: '已完成', waiting: '等待你', others: '其他会话' },
    counts: { agent: ['{n} 个代理', '{n} 个代理'], shell: ['{n} 个 shell', '{n} 个 shell'], monitor: ['{n} 个监视器', '{n} 个监视器'] },
    spend: { since: '各模型 token，自 {time} 起，仅本机', empty: '暂无记录' },
    command: { description: '开启或关闭 cockpit 状态栏', on: '状态栏已开启。', off: '状态栏已关闭。恢复显示：/cockpit on', usage: '用法：/cockpit [on|off|demo]', demo: '用示例数字演示一分钟，展示状态栏显示的内容。按 Esc 结束。', demoOver: '演示结束：状态栏已恢复显示本会话。' },
  },
  ko: {
    defaultModel: '기본값',
    context: '컨텍스트',
    contextName: '컨텍스트',
    alert: '{label} {percent}% 도달',
    alertReset: '{label} {percent}% 도달, 초기화 {time}',
    runsOut: '소진',
    unused: '남을 예상 ~{n}%',
    compacting: '압축 중',
    cache: '캐시',
    quotaPending: '사용량: 첫 응답 후 표시됩니다',
    decimal: '.',
    days: ['일', '월', '화', '수', '목', '금', '토'],
    effort: { low: '낮음', medium: '보통', high: '높음', xhigh: '매우 높음', max: '최대' },
    lens: { tools: '도구', messages: '메시지', attachments: '첨부', fixed: '고정' },
    work: { empty: '실행 중 없음', failed: '실패', thinking: '생각 중', shell: '셸', monitor: '모니터', done: '완료', waiting: '입력 대기', others: '다른 세션' },
    counts: { agent: ['에이전트 {n}', '에이전트 {n}'], shell: ['셸 {n}', '셸 {n}'], monitor: ['모니터 {n}', '모니터 {n}'] },
    spend: { since: '모델별 토큰, {time}부터, 이 기기만', empty: '아직 기록 없음' },
    command: { description: 'cockpit 밴드를 켜거나 끕니다', on: '밴드를 켰습니다.', off: '밴드를 껐습니다. 다시 켜기: /cockpit on', usage: '사용법: /cockpit [on|off|demo]', demo: '밴드가 무엇을 알려 주는지 예시 수치로 1분간 보여 줍니다. Esc로 끝냅니다.', demoOver: '데모가 끝났습니다. 밴드가 다시 이 세션을 보여 줍니다.' },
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
