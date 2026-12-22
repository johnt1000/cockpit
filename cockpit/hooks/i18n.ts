import type { SceneName } from './demo'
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
  work: { empty: string; failed: string; thinking: string; shell: string; monitor: string; workflow: string; done: string; waiting: string; others: string }
  // one, and more than one
  counts: { agent: [string, string]; shell: [string, string]; monitor: [string, string]; workflow: [string, string] }
  // the rows of what each model used
  spend: { since: string; empty: string }
  // /cockpit, and what it answers
  command: { description: string; on: string; off: string; usage: string; demo: string; demoOver: string }
  // one line for each scene of the demo
  demo: Record<SceneName, string>
  // what the made-up agents of the demo are asked to do: reviewing, testing, searching, one that failed, one that is done
  demoJobs: readonly [string, string, string, string, string]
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
    work: { empty: 'nothing running', failed: 'failed', thinking: 'thinking', shell: 'shell', monitor: 'monitor', workflow: 'workflow', done: 'finished', waiting: 'waiting for you', others: 'other sessions' },
    counts: { agent: ['{n} agent', '{n} agents'], shell: ['{n} shell', '{n} shells'], monitor: ['{n} monitor', '{n} monitors'], workflow: ['{n} workflow', '{n} workflows'] },
    spend: { since: 'tokens by model since {time}, on this machine', empty: 'nothing recorded yet' },
    command: { description: 'Turn the cockpit band on or off, or play its demo', on: 'Band on.', off: 'Band off. To bring it back: /cockpit on', usage: 'Usage: /cockpit [on|off|demo]', demo: 'Made-up figures for a minute, to show what the band says. Esc ends it.', demoOver: 'Demo over: the band shows this session again.' },
    demo: {
      rest: 'The band at rest: model, effort, the 5-hour and weekly quota, the context',
      response: 'A response is coming in: the icon breathes and the context count climbs',
      rise: 'The response is over: the quota went up, and ↑ says by how much',
      pace: '⚠ at this pace the quota runs out before it resets',
      seventy: 'Past 70% an item turns yellow and blinks',
      ninety: 'Past 90% it turns red',
      fresh: '✦ the window has reset: the quota is whole again',
      unused: '◌ the week is about to reset, and what is left does not carry over',
      cache: '◷ the prompt cache is about to expire: the next message would cost more',
      cold: '❄ the cache has expired: the next message sends all of this again',
      tight: '↓ little room left before the context is compacted by itself',
      compacting: 'The conversation is being compacted',
      compacted: 'After a compaction the count is an estimate (~) until the next response',
      agents: '×3 agents at work, ✗1 failed, ◆1 other session waits for you · ctrl+x j opens these rows',
      lens: 'ctrl+x l, or a click on Ctx: what fills the context',
      spend: 'ctrl+x u, or a click on the quota: the tokens each model used',
      model: 'A change of model shows as it happens',
    },
    demoJobs: ['Review the change', 'Write the tests', 'Search the docs', 'Update the changelog', 'Map the modules'],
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
    work: { empty: 'nada rodando', failed: 'falhou', thinking: 'pensando', shell: 'shell', monitor: 'monitor', workflow: 'workflow', done: 'terminou', waiting: 'esperando você', others: 'outras sessões' },
    counts: { agent: ['{n} agente', '{n} agentes'], shell: ['{n} shell', '{n} shells'], monitor: ['{n} monitor', '{n} monitores'], workflow: ['{n} workflow', '{n} workflows'] },
    spend: { since: 'tokens por modelo desde {time}, nesta máquina', empty: 'nada registrado ainda' },
    command: { description: 'Liga ou desliga a faixa do cockpit, ou mostra o demo', on: 'Faixa ligada.', off: 'Faixa desligada. Para voltar: /cockpit on', usage: 'Uso: /cockpit [on|off|demo]', demo: 'Números de exemplo por um minuto, para mostrar o que a faixa diz. Esc encerra.', demoOver: 'Demo encerrado: a faixa voltou a mostrar esta sessão.' },
    demo: {
      rest: 'A faixa em repouso: modelo, esforço, cota de 5 horas e da semana, contexto',
      response: 'Uma resposta está chegando: o ícone respira e a contagem do contexto sobe',
      rise: 'A resposta terminou: a cota subiu, e o ↑ diz quanto',
      pace: '⚠ neste ritmo a cota acaba antes de renovar',
      seventy: 'Acima de 70% o item fica amarelo e pisca',
      ninety: 'Acima de 90% fica vermelho',
      fresh: '✦ a janela renovou: a cota está inteira de novo',
      unused: '◌ a semana está para renovar, e o que sobrar não acumula',
      cache: '◷ o cache do prompt está para expirar: a próxima mensagem custaria mais',
      cold: '❄ o cache expirou: a próxima mensagem envia tudo isso de novo',
      tight: '↓ pouco espaço antes de o contexto ser compactado sozinho',
      compacting: 'A conversa está sendo compactada',
      compacted: 'Depois de compactar, a contagem é estimativa (~) até a próxima resposta',
      agents: '×3 agentes trabalhando, ✗1 falhou, ◆1 outra sessão espera por você · ctrl+x j abre estas linhas',
      lens: 'ctrl+x l, ou um clique em Ctx: o que enche o contexto',
      spend: 'ctrl+x u, ou um clique na cota: os tokens que cada modelo usou',
      model: 'A troca de modelo aparece na hora',
    },
    demoJobs: ['Revisar a mudança', 'Escrever os testes', 'Pesquisar a documentação', 'Atualizar o changelog', 'Mapear os módulos'],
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
    work: { empty: 'nada en curso', failed: 'falló', thinking: 'pensando', shell: 'shell', monitor: 'monitor', workflow: 'workflow', done: 'terminó', waiting: 'te espera', others: 'otras sesiones' },
    counts: { agent: ['{n} agente', '{n} agentes'], shell: ['{n} shell', '{n} shells'], monitor: ['{n} monitor', '{n} monitores'], workflow: ['{n} workflow', '{n} workflows'] },
    spend: { since: 'tokens por modelo desde {time}, en este equipo', empty: 'nada registrado aún' },
    command: { description: 'Activa o desactiva la banda de cockpit, o muestra la demo', on: 'Banda activada.', off: 'Banda desactivada. Para volver a mostrarla: /cockpit on', usage: 'Uso: /cockpit [on|off|demo]', demo: 'Cifras de ejemplo durante un minuto, para mostrar lo que dice la banda. Esc la termina.', demoOver: 'Demo terminada: la banda vuelve a mostrar esta sesión.' },
    demo: {
      rest: 'La banda en reposo: modelo, esfuerzo, cuota de 5 horas y semanal, contexto',
      response: 'Está llegando una respuesta: el icono respira y el recuento del contexto sube',
      rise: 'La respuesta terminó: la cuota subió, y ↑ dice cuánto',
      pace: '⚠ a este ritmo la cuota se agota antes de renovarse',
      seventy: 'Por encima del 70 % el elemento se pone amarillo y parpadea',
      ninety: 'Por encima del 90 % se pone rojo',
      fresh: '✦ la ventana se renovó: la cuota vuelve a estar completa',
      unused: '◌ la semana está por renovarse, y lo que sobre no se acumula',
      cache: '◷ la caché del prompt está por caducar: el próximo mensaje costaría más',
      cold: '❄ la caché caducó: el próximo mensaje envía todo esto otra vez',
      tight: '↓ queda poco espacio antes de que el contexto se compacte solo',
      compacting: 'La conversación se está compactando',
      compacted: 'Tras compactar, el recuento es una estimación (~) hasta la próxima respuesta',
      agents: '×3 agentes trabajando, ✗1 falló, ◆1 otra sesión te espera · ctrl+x j abre estas filas',
      lens: 'ctrl+x l, o un clic en Ctx: qué llena el contexto',
      spend: 'ctrl+x u, o un clic en la cuota: los tokens que usó cada modelo',
      model: 'El cambio de modelo se muestra al momento',
    },
    demoJobs: ['Revisar el cambio', 'Escribir las pruebas', 'Buscar en la documentación', 'Actualizar el changelog', 'Mapear los módulos'],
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
    work: { empty: 'rien en cours', failed: 'échec', thinking: 'réfléchit', shell: 'shell', monitor: 'moniteur', workflow: 'workflow', done: 'terminé', waiting: 'vous attend', others: 'autres sessions' },
    counts: { agent: ['{n} agent', '{n} agents'], shell: ['{n} shell', '{n} shells'], monitor: ['{n} moniteur', '{n} moniteurs'], workflow: ['{n} workflow', '{n} workflows'] },
    spend: { since: 'tokens par modèle depuis {time}, sur cet ordinateur', empty: 'rien d’enregistré' },
    command: { description: 'Active ou désactive le bandeau cockpit, ou lance sa démo', on: 'Bandeau activé.', off: 'Bandeau désactivé. Pour le rétablir : /cockpit on', usage: 'Utilisation : /cockpit [on|off|demo]', demo: 'Des chiffres d’exemple pendant une minute, pour montrer ce que dit le bandeau. Échap l’arrête.', demoOver: 'Démo terminée : le bandeau affiche de nouveau cette session.' },
    demo: {
      rest: 'Le bandeau au repos : modèle, effort, quota de 5 heures et de la semaine, contexte',
      response: 'Une réponse arrive : l’icône respire et le compteur du contexte monte',
      rise: 'La réponse est terminée : le quota a monté, et ↑ dit de combien',
      pace: '⚠ à ce rythme, le quota sera épuisé avant son renouvellement',
      seventy: 'Au-delà de 70 %, l’élément passe au jaune et clignote',
      ninety: 'Au-delà de 90 %, il passe au rouge',
      fresh: '✦ la fenêtre s’est renouvelée : le quota est de nouveau entier',
      unused: '◌ la semaine va se renouveler, et ce qui reste n’est pas reporté',
      cache: '◷ le cache du prompt va expirer : le prochain message coûterait plus cher',
      cold: '❄ le cache a expiré : le prochain message renvoie tout cela',
      tight: '↓ peu de place avant que le contexte soit compacté de lui-même',
      compacting: 'La conversation est en cours de compactage',
      compacted: 'Après un compactage, le compteur est une estimation (~) jusqu’à la prochaine réponse',
      agents: '×3 agents au travail, ✗1 en échec, ◆1 autre session vous attend · ctrl+x j ouvre ces lignes',
      lens: 'ctrl+x l, ou un clic sur Ctx : ce qui remplit le contexte',
      spend: 'ctrl+x u, ou un clic sur le quota : les tokens utilisés par chaque modèle',
      model: 'Un changement de modèle s’affiche aussitôt',
    },
    demoJobs: ['Relire la modification', 'Écrire les tests', 'Chercher dans la documentation', 'Mettre à jour le changelog', 'Cartographier les modules'],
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
    work: { empty: 'nichts läuft', failed: 'fehlgeschlagen', thinking: 'denkt nach', shell: 'Shell', monitor: 'Monitor', workflow: 'Workflow', done: 'fertig', waiting: 'wartet auf dich', others: 'andere Sitzungen' },
    counts: { agent: ['{n} Agent', '{n} Agenten'], shell: ['{n} Shell', '{n} Shells'], monitor: ['{n} Monitor', '{n} Monitore'], workflow: ['{n} Workflow', '{n} Workflows'] },
    spend: { since: 'Tokens je Modell seit {time}, auf diesem Gerät', empty: 'noch nichts erfasst' },
    command: { description: 'Schaltet die cockpit-Leiste ein oder aus oder startet die Demo', on: 'Leiste eingeschaltet.', off: 'Leiste ausgeschaltet. Wieder einschalten: /cockpit on', usage: 'Verwendung: /cockpit [on|off|demo]', demo: 'Eine Minute lang Beispielwerte, die zeigen, was die Leiste anzeigt. Esc beendet die Demo.', demoOver: 'Demo beendet: Die Leiste zeigt wieder diese Sitzung.' },
    demo: {
      rest: 'Die Leiste in Ruhe: Modell, Aufwand, 5-Stunden- und Wochenkontingent, Kontext',
      response: 'Eine Antwort trifft ein: Das Symbol atmet und der Kontextzähler steigt',
      rise: 'Die Antwort ist fertig: Das Kontingent ist gestiegen, ↑ zeigt, um wie viel',
      pace: '⚠ bei diesem Tempo ist das Kontingent vor der Erneuerung aufgebraucht',
      seventy: 'Über 70 % wird ein Eintrag gelb und blinkt',
      ninety: 'Über 90 % wird er rot',
      fresh: '✦ das Fenster wurde erneuert: Das Kontingent ist wieder voll',
      unused: '◌ die Woche wird bald erneuert, und der Rest verfällt',
      cache: '◷ der Prompt-Cache läuft gleich ab: Die nächste Nachricht würde mehr kosten',
      cold: '❄ der Cache ist abgelaufen: Die nächste Nachricht sendet all das erneut',
      tight: '↓ wenig Platz, bevor der Kontext von selbst komprimiert wird',
      compacting: 'Die Unterhaltung wird komprimiert',
      compacted: 'Nach dem Komprimieren ist der Zähler bis zur nächsten Antwort eine Schätzung (~)',
      agents: '×3 Agenten arbeiten, ✗1 fehlgeschlagen, ◆1 Sitzung wartet auf dich · ctrl+x j öffnet die Zeilen',
      lens: 'ctrl+x l oder ein Klick auf Ctx: was den Kontext füllt',
      spend: 'ctrl+x u oder ein Klick auf das Kontingent: die Tokens je Modell',
      model: 'Ein Modellwechsel wird sofort angezeigt',
    },
    demoJobs: ['Änderung prüfen', 'Tests schreiben', 'Dokumentation durchsuchen', 'Changelog aktualisieren', 'Module erfassen'],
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
    work: { empty: '実行中なし', failed: '失敗', thinking: '思考中', shell: 'シェル', monitor: 'モニター', workflow: 'ワークフロー', done: '完了', waiting: '入力待ち', others: '他のセッション' },
    counts: { agent: ['エージェント {n}', 'エージェント {n}'], shell: ['シェル {n}', 'シェル {n}'], monitor: ['モニター {n}', 'モニター {n}'], workflow: ['ワークフロー {n}', 'ワークフロー {n}'] },
    spend: { since: 'モデル別トークン、{time} から、このマシンのみ', empty: 'まだ記録なし' },
    command: { description: 'cockpit バーの表示を切り替え、またはデモを再生します', on: 'バーを表示しました。', off: 'バーを非表示にしました。戻すには /cockpit on', usage: '使い方: /cockpit [on|off|demo]', demo: 'バーの表示内容を、サンプルの数値で1分間お見せします。Esc で終了します。', demoOver: 'デモを終了しました。バーはこのセッションの表示に戻りました。' },
    demo: {
      rest: '待機中のバー：モデル、effort、5時間と週間の使用枠、コンテキスト',
      response: '応答を受信中：アイコンが動き、コンテキストのトークン数が増えていきます',
      rise: '応答が完了：使用枠が増え、↑ が増えた分を示します',
      pace: '⚠ このペースではリセット前に使用枠がなくなります',
      seventy: '70% を超えると項目が黄色になり、点滅します',
      ninety: '90% を超えると赤になります',
      fresh: '✦ ウィンドウがリセットされ、使用枠が元に戻りました',
      unused: '◌ まもなく週がリセットされます。残りは繰り越されません',
      cache: '◷ プロンプトキャッシュがまもなく切れます。次のメッセージは割高になります',
      cold: '❄ キャッシュが切れました。次のメッセージでこれをすべて送り直します',
      tight: '↓ 自動コンパクションまでの余裕がわずかです',
      compacting: '会話をコンパクション中です',
      compacted: 'コンパクション後は、次の応答までトークン数は概算（~）です',
      agents: '×3 エージェントが作業中、✗1 失敗、◆1 別のセッションが入力待ち · ctrl+x j でこの行を開きます',
      lens: 'ctrl+x l、または「コンテキスト」をクリック：その内訳',
      spend: 'ctrl+x u、または使用枠をクリック：モデルごとのトークン使用量',
      model: 'モデルの切り替えはすぐに表示されます',
    },
    demoJobs: ['変更をレビュー', 'テストを作成', 'ドキュメントを検索', '変更履歴を更新', 'モジュールを整理'],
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
    work: { empty: '没有运行中的任务', failed: '失败', thinking: '思考中', shell: 'shell', monitor: '监视器', workflow: '工作流', done: '已完成', waiting: '等待你', others: '其他会话' },
    counts: { agent: ['{n} 个代理', '{n} 个代理'], shell: ['{n} 个 shell', '{n} 个 shell'], monitor: ['{n} 个监视器', '{n} 个监视器'], workflow: ['{n} 个工作流', '{n} 个工作流'] },
    spend: { since: '各模型 token，自 {time} 起，仅本机', empty: '暂无记录' },
    command: { description: '开启或关闭 cockpit 状态栏，或播放演示', on: '状态栏已开启。', off: '状态栏已关闭。恢复显示：/cockpit on', usage: '用法：/cockpit [on|off|demo]', demo: '用示例数字演示一分钟，展示状态栏显示的内容。按 Esc 结束。', demoOver: '演示结束：状态栏已恢复显示本会话。' },
    demo: {
      rest: '静止时的状态栏：模型、effort、5 小时和每周额度、上下文',
      response: '正在接收回复：图标呼吸闪动，上下文计数上升',
      rise: '回复结束：额度上升，↑ 显示上升了多少',
      pace: '⚠ 按当前速度，额度会在重置前用完',
      seventy: '超过 70% 时该项变黄并闪烁',
      ninety: '超过 90% 时变红',
      fresh: '✦ 窗口已重置：额度恢复为满额',
      unused: '◌ 本周即将重置，剩余额度不会累积',
      cache: '◷ 提示缓存即将过期：下一条消息的开销会更大',
      cold: '❄ 缓存已过期：下一条消息会重新发送这些内容',
      tight: '↓ 距离上下文自动压缩只剩很少空间',
      compacting: '正在压缩对话',
      compacted: '压缩之后，计数为估算值（~），直到下一次回复',
      agents: '×3 个代理在工作，✗1 个失败，◆1 个其他会话在等你 · ctrl+x j 打开这些行',
      lens: 'ctrl+x l，或点击“上下文”：由什么占用',
      spend: 'ctrl+x u，或点击额度：各模型用掉的 token',
      model: '切换模型时会即时显示',
    },
    demoJobs: ['审查这次改动', '编写测试', '搜索文档', '更新变更日志', '梳理各模块'],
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
    work: { empty: '실행 중 없음', failed: '실패', thinking: '생각 중', shell: '셸', monitor: '모니터', workflow: '워크플로', done: '완료', waiting: '입력 대기', others: '다른 세션' },
    counts: { agent: ['에이전트 {n}', '에이전트 {n}'], shell: ['셸 {n}', '셸 {n}'], monitor: ['모니터 {n}', '모니터 {n}'], workflow: ['워크플로 {n}', '워크플로 {n}'] },
    spend: { since: '모델별 토큰, {time}부터, 이 기기만', empty: '아직 기록 없음' },
    command: { description: 'cockpit 밴드를 켜거나 끄거나 데모를 보여 줍니다', on: '밴드를 켰습니다.', off: '밴드를 껐습니다. 다시 켜기: /cockpit on', usage: '사용법: /cockpit [on|off|demo]', demo: '밴드가 무엇을 알려 주는지 예시 수치로 1분간 보여 줍니다. Esc로 끝냅니다.', demoOver: '데모가 끝났습니다. 밴드가 다시 이 세션을 보여 줍니다.' },
    demo: {
      rest: '대기 중인 밴드: 모델, effort, 5시간 및 주간 한도, 컨텍스트',
      response: '응답이 들어오는 중: 아이콘이 움직이고 컨텍스트 토큰 수가 올라갑니다',
      rise: '응답 완료: 한도 사용량이 올랐고, ↑가 얼마나 올랐는지 알려 줍니다',
      pace: '⚠ 이 속도라면 재설정 전에 한도가 소진됩니다',
      seventy: '70%를 넘으면 항목이 노란색으로 바뀌고 깜박입니다',
      ninety: '90%를 넘으면 빨간색으로 바뀝니다',
      fresh: '✦ 기간이 재설정되어 한도가 다시 채워졌습니다',
      unused: '◌ 주간 한도가 곧 재설정되며, 남은 양은 이월되지 않습니다',
      cache: '◷ 프롬프트 캐시가 곧 만료됩니다. 다음 메시지는 비용이 더 듭니다',
      cold: '❄ 캐시가 만료되었습니다. 다음 메시지에서 이 내용을 모두 다시 보냅니다',
      tight: '↓ 컨텍스트가 자동 압축되기까지 여유가 얼마 없습니다',
      compacting: '대화를 압축하는 중입니다',
      compacted: '압축 후에는 다음 응답 전까지 토큰 수가 추정값(~)입니다',
      agents: '×3 에이전트 작업 중, ✗1 실패, ◆1 다른 세션이 입력을 기다림 · ctrl+x j로 이 행을 엽니다',
      lens: 'ctrl+x l 또는 ‘컨텍스트’ 클릭: 무엇이 채우는지',
      spend: 'ctrl+x u 또는 한도 클릭: 모델별 토큰 사용량',
      model: '모델 변경은 바로 표시됩니다',
    },
    demoJobs: ['변경 사항 검토', '테스트 작성', '문서 검색', '변경 로그 업데이트', '모듈 구조 파악'],
  },
}

// The Claude Code "language" setting is free text ("portuguese", "Brazilian Portuguese", "Português (Brasil)", "ja"...),
// and a system locale looks like "pt_BR.UTF-8". A code counts at the start alone, a name wherever it stands.
const NAMES: readonly (readonly [code: RegExp, name: RegExp, locale: Locale])[] = [
  [/^en(?![a-z])/i, /english|ingl[eê]s/i, 'en'],
  [/^pt(?![a-z])/i, /portugu/i, 'pt-BR'],
  [/^es(?![a-z])/i, /spanish|espa[nñ]ol|castellano/i, 'es'],
  [/^fr(?![a-z])/i, /french|fran[cç]ais/i, 'fr'],
  [/^de(?![a-z])/i, /german|deutsch/i, 'de'],
  [/^ja(?![a-z])/i, /japanese|日本語/i, 'ja'],
  [/^zh(?![a-z])/i, /chinese|mandarin|中文/i, 'zh-CN'],
  [/^ko(?![a-z])/i, /korean|한국어/i, 'ko'],
]

export function matchLocale(text: string | null | undefined): Locale | null {
  if (!text) return null
  const clean = text.trim()
  const byCode = NAMES.find(([code]) => code.test(clean))?.[2]
  if (byCode) return byCode
  // of two names, the first one: "Portuguese, with the technical terms in English"
  const named = NAMES.map(([, name, locale]) => ({ locale, at: clean.search(name) })).filter(one => one.at >= 0)
  return named.sort((a, b) => a.at - b.at)[0]?.locale ?? null
}

// An explicit choice wins, then the Claude Code language, then the system locale, then English.
export function resolveLocale(option: unknown, claudeLanguage: string | null, systemLocale: string | undefined): Locale {
  const chosen = LOCALES.find(l => l === option)
  return chosen ?? matchLocale(claudeLanguage) ?? matchLocale(systemLocale) ?? 'en'
}
