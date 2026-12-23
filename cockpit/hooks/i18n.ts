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
  // a window on course to run out, and before which reset when that is known
  alertPace: string
  alertPaceReset: string
  // one nearly used up: when it runs out, and when it comes back
  alertOut: string
  // the limit a Claude gateway sets on an account. It is an estimate of its own, and no amount of money is told.
  spendLimit: string
  // before the moment a window runs out at the current pace
  runsOut: string
  // what the week is on course to leave unused at its reset
  unused: string
  // a 5-hour window nobody has used yet has no end: it begins with a message
  unstarted: string
  // in place of the token count while the conversation is compacted
  compacting: string
  // the prompt cache countdown
  cache: string
  quotaPending: string
  decimal: string
  // what is left before a reset, in its last hour
  minutes: string
  // how many more turns fit before the conversation is compacted: one, and more than one
  turns: [string, string]
  // Sunday first, as Date.getDay() counts.
  days: readonly [string, string, string, string, string, string, string]
  effort: { low: string; medium: string; high: string; xhigh: string; max: string }
  // what fills the context; "fixed" is there before the conversation starts
  lens: { tools: string; messages: string; attachments: string; fixed: string }
  // the rows of what is at work
  work: { empty: string; failed: string; thinking: string; shell: string; monitor: string; workflow: string; done: string; waiting: string; others: string; wake: string; repeats: string }
  // one, and more than one
  counts: { agent: [string, string]; shell: [string, string]; monitor: [string, string]; workflow: [string, string] }
  // the rows of what each model used
  spend: { since: string; empty: string }
  // the rows of the quota, above them
  quota: { ends: string; resets: string; mine: string }
  // for a screen reader, in place of the signs
  spoken: { effort: string; left: string; cold: string; silent: string; neighbor: string }
  // /cockpit, and what it answers
  command: { description: string; on: string; off: string; usage: string; keys: string; demo: string; demoOver: string }
  // one line for each scene of the demo
  demo: Record<SceneName, string>
  // what the made-up agents of the demo are asked to do: reviewing, testing, searching, one that failed, one that is done; and a shell
  demoJobs: readonly [string, string, string, string, string, string]
}

export const MESSAGES: Record<Locale, Messages> = {
  en: {
    defaultModel: 'Default',
    context: 'Ctx',
    contextName: 'Context',
    alert: '{label} at {percent}%',
    alertReset: '{label} at {percent}%, resets {time}',
    alertPace: '{label} runs out {out} at this pace',
    alertPaceReset: '{label} runs out {out} at this pace, before it resets {time}',
    alertOut: '{label} at {percent}%, runs out {out}, resets {time}',
    spendLimit: 'Limit',
    runsOut: 'out',
    unused: '~{n}% will go unused',
    unstarted: 'starts with your next message',
    compacting: 'compacting',
    cache: 'cache',
    quotaPending: 'Quota: shows up after the first response',
    decimal: '.',
    minutes: '{n} min',
    turns: ['~1 turn', '~{n} turns'],
    days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    effort: { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Very high', max: 'Max' },
    lens: { tools: 'tools', messages: 'messages', attachments: 'attachments', fixed: 'fixed' },
    work: { empty: 'nothing running', failed: 'failed', thinking: 'thinking', shell: 'shell', monitor: 'monitor', workflow: 'workflow', done: 'finished', waiting: 'waiting for you', others: 'other sessions', wake: 'wakes by itself', repeats: 'repeats' },
    counts: { agent: ['{n} agent', '{n} agents'], shell: ['{n} shell', '{n} shells'], monitor: ['{n} monitor', '{n} monitors'], workflow: ['{n} workflow', '{n} workflows'] },
    spend: { since: 'tokens by model since {time}, on this machine', empty: 'nothing recorded yet' },
    quota: { ends: 'ends at ~{n}%', resets: 'resets {time}', mine: 'this session: ~{n}% of what this machine used in the 5 hours' },
    spoken: { effort: 'effort {level}', left: '{n} left before compaction', cold: 'cache expired, {n}', silent: 'one silent for {time}', neighbor: 'another session at work in this folder' },
    command: { description: 'Turn the cockpit band on or off, or play its demo', on: 'Band on.', off: 'Band off. To bring it back: /cockpit on', usage: 'Usage: /cockpit [on|off|demo]', keys: 'Rows under the band: ctrl+x, then j (what is at work), l (what fills the context) or u (what each model used). Claude Code 2.1.337 or later.', demo: 'Made-up figures for 45 seconds, to show what the band says. Esc ends it.', demoOver: 'Demo over: the band shows this session again.' },
    demo: {
      rest: 'Grey at rest. ┼ is where the quota would be at an even pace',
      response: 'A response comes in: the icon breathes; past a minute, its time',
      pace: '⚠ at this pace the quota runs out before it resets',
      spent: 'The quota is used up: ↺ in red says when it comes back',
      fresh: '✦ the window has reset: the quota is whole again',
      unused: '◌ the week is about to reset, and the rest does not carry over',
      cache: '◷ the prompt cache is about to expire: after that it costs more',
      cold: '❄ the cache has expired: the next message sends all of it again',
      tight: '⚠ ↓ little room left before the context is compacted by itself',
      waiting: '◆ another session waits for you; ⇄ one works in this folder',
      rows: 'ctrl+x j: ⚠ stuck, ▪ in the background, ◆ ▸ other sessions',
      lens: 'ctrl+x l, or a click on Ctx: what fills it; it compacts at ┆',
      spend: 'ctrl+x u, or click the quota: tokens by model, bars by weight',
      wake: '☾ this session wakes by itself at that time; ~ if it repeats',
    },
    demoJobs: ['Review the change', 'Write the tests', 'Search the docs', 'Update the changelog', 'Map the modules', 'Dev server'],
  },
  'pt-BR': {
    defaultModel: 'Padrão',
    context: 'Ctx',
    contextName: 'Contexto',
    alert: '{label} em {percent}%',
    alertReset: '{label} em {percent}%, renova {time}',
    alertPace: '{label} acaba {out} neste ritmo',
    alertPaceReset: '{label} acaba {out} neste ritmo, antes de renovar {time}',
    alertOut: '{label} em {percent}%, acaba {out}, renova {time}',
    spendLimit: 'Limite',
    runsOut: 'acaba',
    unused: 'vão sobrar ~{n}%',
    unstarted: 'começa na próxima mensagem',
    compacting: 'compactando',
    cache: 'cache',
    quotaPending: 'Cota: aparece depois da primeira resposta',
    decimal: ',',
    minutes: '{n} min',
    turns: ['~1 turno', '~{n} turnos'],
    days: ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'],
    effort: { low: 'Baixo', medium: 'Médio', high: 'Alto', xhigh: 'Muito alto', max: 'Máximo' },
    lens: { tools: 'ferramentas', messages: 'mensagens', attachments: 'anexos', fixed: 'fixo' },
    work: { empty: 'nada rodando', failed: 'falhou', thinking: 'pensando', shell: 'shell', monitor: 'monitor', workflow: 'workflow', done: 'terminou', waiting: 'esperando você', others: 'outras sessões', wake: 'acorda sozinha', repeats: 'se repete' },
    counts: { agent: ['{n} agente', '{n} agentes'], shell: ['{n} shell', '{n} shells'], monitor: ['{n} monitor', '{n} monitores'], workflow: ['{n} workflow', '{n} workflows'] },
    spend: { since: 'tokens por modelo desde {time}, nesta máquina', empty: 'nada registrado ainda' },
    quota: { ends: 'termina em ~{n}%', resets: 'renova {time}', mine: 'esta sessão: ~{n}% do que esta máquina usou nas 5 horas' },
    spoken: { effort: 'esforço {level}', left: 'faltam {n} para compactar', cold: 'cache expirado, {n}', silent: 'um parado há {time}', neighbor: 'outra sessão trabalhando nesta pasta' },
    command: { description: 'Liga ou desliga a faixa do cockpit, ou mostra a demo', on: 'Faixa ligada.', off: 'Faixa desligada. Para voltar: /cockpit on', usage: 'Uso: /cockpit [on|off|demo]', keys: 'Linhas embaixo da faixa: ctrl+x, depois j (o que está rodando), l (o que enche o contexto) ou u (o que cada modelo usou). Claude Code 2.1.337 ou mais novo.', demo: 'Números de exemplo por 45 segundos, para mostrar o que a faixa diz. Esc encerra.', demoOver: 'Demo encerrada: a faixa voltou a mostrar esta sessão.' },
    demo: {
      rest: 'Cinza em repouso. ┼ é onde a cota estaria em ritmo constante',
      response: 'Uma resposta chega: o ícone respira; após um minuto, o tempo dela',
      pace: '⚠ neste ritmo a cota acaba antes de renovar',
      spent: 'A cota acabou: o ↺ em vermelho diz quando ela volta',
      fresh: '✦ a janela renovou: a cota está inteira de novo',
      unused: '◌ a semana está para renovar, e o que sobrar não acumula',
      cache: '◷ o cache do prompt está para expirar: depois disso custa mais',
      cold: '❄ o cache expirou: a próxima mensagem envia tudo isso de novo',
      tight: '⚠ ↓ pouco espaço antes de o contexto ser compactado sozinho',
      waiting: '◆ outra sessão espera por você; ⇄ uma trabalha nesta pasta',
      rows: 'ctrl+x j: ⚠ travado, ▪ em segundo plano, ◆ ▸ outras sessões',
      lens: 'ctrl+x l, ou um clique em Ctx: o que o enche; compacta em ┆',
      spend: 'ctrl+x u, ou clique na cota: tokens por modelo, barras por peso',
      wake: '☾ esta sessão acorda sozinha nesse horário; ~ se isso se repete',
    },
    demoJobs: ['Revisar a mudança', 'Escrever os testes', 'Pesquisar a documentação', 'Atualizar o changelog', 'Mapear os módulos', 'Servidor local'],
  },
  es: {
    defaultModel: 'Predeterminado',
    context: 'Ctx',
    contextName: 'Contexto',
    alert: '{label} al {percent}%',
    alertReset: '{label} al {percent}%, se renueva {time}',
    alertPace: '{label} se agota {out} a este ritmo',
    alertPaceReset: '{label} se agota {out} a este ritmo, antes de renovarse {time}',
    alertOut: '{label} al {percent}%, se agota {out}, se renueva {time}',
    spendLimit: 'Límite',
    runsOut: 'se agota',
    unused: 'sobrarán ~{n}%',
    unstarted: 'empieza con tu próximo mensaje',
    compacting: 'compactando',
    cache: 'caché',
    quotaPending: 'Cuota: aparece tras la primera respuesta',
    decimal: ',',
    minutes: '{n} min',
    turns: ['~1 turno', '~{n} turnos'],
    days: ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'],
    effort: { low: 'Bajo', medium: 'Medio', high: 'Alto', xhigh: 'Muy alto', max: 'Máximo' },
    lens: { tools: 'herramientas', messages: 'mensajes', attachments: 'adjuntos', fixed: 'fijo' },
    work: { empty: 'nada en curso', failed: 'falló', thinking: 'pensando', shell: 'shell', monitor: 'monitor', workflow: 'workflow', done: 'terminó', waiting: 'te espera', others: 'otras sesiones', wake: 'despierta sola', repeats: 'se repite' },
    counts: { agent: ['{n} agente', '{n} agentes'], shell: ['{n} shell', '{n} shells'], monitor: ['{n} monitor', '{n} monitores'], workflow: ['{n} workflow', '{n} workflows'] },
    spend: { since: 'tokens por modelo desde {time}, en esta máquina', empty: 'nada registrado aún' },
    quota: { ends: 'termina en ~{n}%', resets: 'se renueva {time}', mine: 'esta sesión: ~{n}% de lo que esta máquina usó en las 5 horas' },
    spoken: { effort: 'esfuerzo {level}', left: 'faltan {n} para compactar', cold: 'caché caducada, {n}', silent: 'uno parado desde hace {time}', neighbor: 'otra sesión trabajando en esta carpeta' },
    command: { description: 'Activa o desactiva la banda de cockpit, o muestra la demo', on: 'Banda activada.', off: 'Banda desactivada. Para volver a mostrarla: /cockpit on', usage: 'Uso: /cockpit [on|off|demo]', keys: 'Filas bajo la banda: ctrl+x, y luego j (lo que está en curso), l (lo que llena el contexto) o u (lo que usó cada modelo). Claude Code 2.1.337 o posterior.', demo: 'Cifras de ejemplo durante 45 segundos, para mostrar lo que dice la banda. Esc la termina.', demoOver: 'Demo terminada: la banda vuelve a mostrar esta sesión.' },
    demo: {
      rest: 'Gris en reposo. ┼ es donde estaría la cuota a ritmo constante',
      response: 'Llega una respuesta: el icono respira; tras un minuto, su tiempo',
      pace: '⚠ a este ritmo la cuota se agota antes de renovarse',
      spent: 'La cuota se agotó: ↺ en rojo dice cuándo vuelve',
      fresh: '✦ la ventana se renovó: la cuota vuelve a estar completa',
      unused: '◌ la semana está por renovarse, y lo que sobre no se acumula',
      cache: '◷ la caché del prompt está por caducar: después cuesta más',
      cold: '❄ la caché caducó: el próximo mensaje envía todo esto otra vez',
      tight: '⚠ ↓ queda poco espacio antes de que el contexto se compacte solo',
      waiting: '◆ otra sesión te espera; ⇄ una trabaja en esta carpeta',
      rows: 'ctrl+x j: ⚠ atascado, ▪ en segundo plano, ◆ ▸ otras sesiones',
      lens: 'ctrl+x l, o un clic en Ctx: qué lo llena; se compacta en ┆',
      spend: 'ctrl+x u o clic en la cuota: tokens por modelo, barras por peso',
      wake: '☾ esta sesión despierta sola a esa hora; ~ si se repite',
    },
    demoJobs: ['Revisar el cambio', 'Escribir las pruebas', 'Buscar en la documentación', 'Actualizar el changelog', 'Mapear los módulos', 'Servidor local'],
  },
  fr: {
    defaultModel: 'Par défaut',
    context: 'Ctx',
    contextName: 'Contexte',
    alert: '{label} à {percent} %',
    alertReset: '{label} à {percent} %, réinitialisation {time}',
    alertPace: '{label} épuisé {out} à ce rythme',
    alertOut: '{label} à {percent} %, épuisé {out}, réinitialisation {time}',
    alertPaceReset: '{label} épuisé {out} à ce rythme, réinitialisation {time}',
    spendLimit: 'Plafond',
    runsOut: 'épuisé',
    unused: 'restera ~{n}%',
    unstarted: 'démarre au prochain message',
    compacting: 'compactage',
    cache: 'cache',
    quotaPending: 'Quota : s’affiche après la première réponse',
    decimal: ',',
    minutes: '{n} min',
    turns: ['~1 tour', '~{n} tours'],
    days: ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'],
    effort: { low: 'Faible', medium: 'Moyen', high: 'Élevé', xhigh: 'Très élevé', max: 'Maximal' },
    lens: { tools: 'outils', messages: 'messages', attachments: 'pièces jointes', fixed: 'fixe' },
    work: { empty: 'rien en cours', failed: 'échec', thinking: 'réfléchit', shell: 'shell', monitor: 'moniteur', workflow: 'workflow', done: 'terminé', waiting: 'vous attend', others: 'autres sessions', wake: 'se réveille seule', repeats: 'se répète' },
    counts: { agent: ['{n} agent', '{n} agents'], shell: ['{n} shell', '{n} shells'], monitor: ['{n} moniteur', '{n} moniteurs'], workflow: ['{n} workflow', '{n} workflows'] },
    spend: { since: 'tokens par modèle depuis {time}, sur cet ordinateur', empty: 'rien d’enregistré' },
    quota: { ends: 'finit à ~{n}%', resets: 'réinitialisation {time}', mine: 'cette session : ~{n}% de ce que cet ordinateur a utilisé sur 5 heures' },
    spoken: { effort: 'effort {level}', left: 'encore {n} avant le compactage', cold: 'cache expiré, {n}', silent: 'un muet depuis {time}', neighbor: 'une autre session travaille dans ce dossier' },
    command: { description: 'Active ou désactive le bandeau cockpit, ou lance sa démo', on: 'Bandeau activé.', off: 'Bandeau désactivé. Pour le rétablir : /cockpit on', usage: 'Utilisation : /cockpit [on|off|demo]', keys: 'Lignes sous le bandeau : ctrl+x, puis j (ce qui est en cours), l (ce qui remplit le contexte) ou u (ce que chaque modèle a utilisé). Claude Code 2.1.337 ou plus récent.', demo: 'Des chiffres d’exemple pendant 45 secondes, pour montrer ce que dit le bandeau. Échap l’arrête.', demoOver: 'Démo terminée : le bandeau affiche de nouveau cette session.' },
    demo: {
      rest: 'Gris au repos. ┼ : où serait le quota à un rythme régulier',
      response: 'Une réponse arrive : l’icône respire ; après une minute, sa durée',
      pace: '⚠ à ce rythme, le quota sera épuisé avant sa réinitialisation',
      spent: 'Le quota est épuisé : ↺ en rouge dit quand il revient',
      fresh: '✦ la fenêtre est réinitialisée : le quota est de nouveau entier',
      unused: '◌ la semaine va être réinitialisée, et le reste n’est pas reporté',
      cache: '◷ le cache du prompt va expirer : après, cela coûte plus cher',
      cold: '❄ le cache a expiré : le prochain message renvoie tout cela',
      tight: '⚠ ↓ peu de place avant que le contexte soit compacté de lui-même',
      waiting: '◆ une autre session vous attend ; ⇄ une travaille dans ce dossier',
      rows: 'ctrl+x j : ⚠ bloqué, ▪ en arrière-plan, ◆ ▸ autres sessions',
      lens: 'ctrl+x l, ou un clic sur Ctx : son contenu ; compactage à ┆',
      spend: 'ctrl+x u, ou clic sur le quota : tokens, barres selon le poids',
      wake: '☾ cette session se réveille seule à cette heure ; ~ : se répète',
    },
    demoJobs: ['Relire la modification', 'Écrire les tests', 'Fouiller la documentation', 'Mettre à jour le changelog', 'Cartographier les modules', 'Serveur local'],
  },
  de: {
    defaultModel: 'Standard',
    context: 'Ctx',
    contextName: 'Kontext',
    alert: '{label} bei {percent} %',
    alertReset: '{label} bei {percent} %, Zurücksetzung {time}',
    alertPace: '{label} bei diesem Tempo leer {out}',
    alertPaceReset: '{label} bei diesem Tempo leer {out}, vor der Zurücksetzung {time}',
    alertOut: '{label} bei {percent} %, leer {out}, Zurücksetzung {time}',
    spendLimit: 'Limit',
    runsOut: 'leer',
    unused: 'bleiben ~{n}%',
    unstarted: 'beginnt mit der nächsten Nachricht',
    compacting: 'wird komprimiert',
    cache: 'Cache',
    quotaPending: 'Kontingent: erscheint nach der ersten Antwort',
    decimal: ',',
    minutes: '{n} min',
    turns: ['~1 Runde', '~{n} Runden'],
    days: ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'],
    effort: { low: 'Niedrig', medium: 'Mittel', high: 'Hoch', xhigh: 'Sehr hoch', max: 'Maximal' },
    lens: { tools: 'Werkzeuge', messages: 'Nachrichten', attachments: 'Anhänge', fixed: 'fest' },
    work: { empty: 'nichts läuft', failed: 'fehlgeschlagen', thinking: 'denkt nach', shell: 'Shell', monitor: 'Monitor', workflow: 'Workflow', done: 'fertig', waiting: 'wartet auf dich', others: 'andere Sitzungen', wake: 'wacht von selbst auf', repeats: 'wiederholt sich' },
    counts: { agent: ['{n} Agent', '{n} Agenten'], shell: ['{n} Shell', '{n} Shells'], monitor: ['{n} Monitor', '{n} Monitore'], workflow: ['{n} Workflow', '{n} Workflows'] },
    spend: { since: 'Tokens je Modell seit {time}, auf diesem Gerät', empty: 'noch nichts erfasst' },
    quota: { ends: 'endet bei ~{n}%', resets: 'Zurücksetzung {time}', mine: 'diese Sitzung: ~{n}% der Nutzung dieses Geräts in den 5 Stunden' },
    spoken: { effort: 'Effort {level}', left: 'noch {n} bis zur Komprimierung', cold: 'Cache abgelaufen, {n}', silent: 'einer seit {time} still', neighbor: 'eine andere Sitzung arbeitet in diesem Ordner' },
    command: { description: 'Schaltet die cockpit-Leiste ein oder aus oder startet die Demo', on: 'Leiste eingeschaltet.', off: 'Leiste ausgeschaltet. Wieder einschalten: /cockpit on', usage: 'Verwendung: /cockpit [on|off|demo]', keys: 'Zeilen unter der Leiste: ctrl+x, dann j (was gerade läuft), l (was den Kontext füllt) oder u (was jedes Modell verbraucht hat). Ab Claude Code 2.1.337.', demo: '45 Sekunden lang Beispielwerte, die zeigen, was die Leiste anzeigt. Esc beendet die Demo.', demoOver: 'Demo beendet: Die Leiste zeigt wieder diese Sitzung.' },
    demo: {
      rest: 'Grau im Leerlauf. ┼: Stand bei gleichmäßigem Verbrauch',
      response: 'Eine Antwort trifft ein: Symbol atmet; ab 1 Minute die Dauer',
      pace: '⚠ dieses Tempo leert das Kontingent vor der Zurücksetzung',
      spent: 'Das Kontingent ist aufgebraucht: ↺ in Rot sagt, bis wann',
      fresh: '✦ das Fenster wurde zurückgesetzt: Das Kontingent ist wieder voll',
      unused: '◌ die Woche wird bald zurückgesetzt, und der Rest verfällt',
      cache: '◷ der Prompt-Cache läuft gleich ab: Danach kostet es mehr',
      cold: '❄ Cache abgelaufen: Die nächste Nachricht sendet alles erneut',
      tight: '⚠ ↓ wenig Platz, bevor der Kontext von selbst komprimiert wird',
      waiting: '◆ eine andere Sitzung wartet; ⇄ eine arbeitet in diesem Ordner',
      rows: 'ctrl+x j: ⚠ hängt, ▪ im Hintergrund, ◆ ▸ andere Sitzungen',
      lens: 'ctrl+x l oder ein Klick auf Ctx: Inhalt; ab ┆ wird komprimiert',
      spend: 'ctrl+x u oder Klick aufs Kontingent: Tokens, Balken nach Gewicht',
      wake: '☾ diese Sitzung wacht dann von selbst auf; ~ bei Wiederholung',
    },
    demoJobs: ['Änderung prüfen', 'Tests schreiben', 'Dokumentation durchsuchen', 'Changelog aktualisieren', 'Module erfassen', 'Dev-Server'],
  },
  ja: {
    defaultModel: 'デフォルト',
    context: 'コンテキスト',
    contextName: 'コンテキスト',
    alert: '{label} {percent}% に到達',
    alertReset: '{label} {percent}% に到達、リセット {time}',
    alertPace: '{label} はこのペースで {out} に枯渇',
    alertPaceReset: '{label} はこのペースで {out} に枯渇、リセットは {time}',
    alertOut: '{label} {percent}% に到達、{out} に枯渇、リセット {time}',
    spendLimit: '支出枠',
    runsOut: '枯渇',
    unused: '余る見込み ~{n}%',
    unstarted: '次のメッセージで開始',
    compacting: '圧縮中',
    cache: 'キャッシュ',
    quotaPending: '使用量：最初の応答後に表示されます',
    decimal: '.',
    minutes: '{n}分',
    turns: ['~1ターン', '~{n}ターン'],
    days: ['日曜', '月曜', '火曜', '水曜', '木曜', '金曜', '土曜'],
    effort: { low: '低', medium: '中', high: '高', xhigh: '非常に高い', max: '最大' },
    lens: { tools: 'ツール', messages: 'メッセージ', attachments: '添付', fixed: '固定' },
    work: { empty: '実行中なし', failed: '失敗', thinking: '思考中', shell: 'シェル', monitor: 'モニター', workflow: 'ワークフロー', done: '完了', waiting: '入力待ち', others: '他のセッション', wake: '自動で再開', repeats: '繰り返し' },
    counts: { agent: ['エージェント {n}', 'エージェント {n}'], shell: ['シェル {n}', 'シェル {n}'], monitor: ['モニター {n}', 'モニター {n}'], workflow: ['ワークフロー {n}', 'ワークフロー {n}'] },
    spend: { since: 'モデル別トークン、{time} から、このマシンのみ', empty: 'まだ記録なし' },
    quota: { ends: '最終見込み ~{n}%', resets: 'リセット {time}', mine: 'このセッション：このマシンの5時間の使用量の ~{n}%' },
    spoken: { effort: 'effort {level}', left: '圧縮まで残り {n}', cold: 'キャッシュ切れ、{n}', silent: '1 つは {time} 無反応', neighbor: 'このフォルダーで別のセッションが作業中' },
    command: { description: 'cockpit バーの表示を切り替え、またはデモを再生します', on: 'バーを表示しました。', off: 'バーを非表示にしました。戻すには /cockpit on', usage: '使い方: /cockpit [on|off|demo]', keys: 'バーの下の行：ctrl+x のあと j（実行中のもの）、l（コンテキストの内訳）、u（モデル別の使用量）。Claude Code 2.1.337 以降。', demo: 'バーの表示内容を、サンプルの数値で45秒間お見せします。Esc で終了します。', demoOver: 'デモを終了しました。バーはこのセッションの表示に戻りました。' },
    demo: {
      rest: '待機中は灰色です。┼ は一定のペースなら達している位置です',
      response: '応答を受信中：アイコンが動き、1分を過ぎると経過時間が出ます',
      pace: '⚠ このペースではリセット前に使用枠がなくなります',
      spent: '使用枠を使い切りました：赤い ↺ が戻る時刻です',
      fresh: '✦ ウィンドウがリセットされ、使用枠が元に戻りました',
      unused: '◌ まもなく週がリセットされます。残りは繰り越されません',
      cache: '◷ プロンプトキャッシュがまもなく切れ、その後は割高です',
      cold: '❄ キャッシュが切れました。次のメッセージですべて送り直します',
      tight: '⚠ ↓ 自動圧縮までの余裕がわずかです',
      waiting: '◆ 別のセッションが入力待ち、⇄ このフォルダーで別の作業中',
      rows: 'ctrl+x j：⚠ 停滞気味、▪ バックグラウンド、◆ ▸ 他のセッション',
      lens: 'ctrl+x l、または「コンテキスト」をクリック：内訳。┆ で圧縮',
      spend: 'ctrl+x u または使用枠をクリック：モデル別トークン、バーは重み',
      wake: '☾ この時刻にセッションが自動で再開します。~ は繰り返しです',
    },
    demoJobs: ['変更をレビュー', 'テストを作成', 'ドキュメントを検索', '変更履歴を更新', 'モジュールを整理', '開発サーバー'],
  },
  'zh-CN': {
    defaultModel: '默认',
    context: '上下文',
    contextName: '上下文',
    alert: '{label}：已达 {percent}%',
    alertReset: '{label}：已达 {percent}%，{time} 重置',
    alertPace: '{label} 按当前速度 {out} 耗尽',
    alertPaceReset: '{label} 按当前速度 {out} 耗尽，{time} 才重置',
    alertOut: '{label}：已达 {percent}%，{out} 耗尽，{time} 重置',
    spendLimit: '限额',
    runsOut: '耗尽',
    unused: '预计剩余 ~{n}%',
    unstarted: '从下一条消息开始',
    compacting: '压缩中',
    cache: '缓存',
    quotaPending: '额度：首次回复后显示',
    decimal: '.',
    minutes: '{n}分钟',
    turns: ['~1 轮', '~{n} 轮'],
    days: ['周日', '周一', '周二', '周三', '周四', '周五', '周六'],
    effort: { low: '低', medium: '中', high: '高', xhigh: '很高', max: '最高' },
    lens: { tools: '工具', messages: '消息', attachments: '附件', fixed: '固定' },
    work: { empty: '没有运行中的任务', failed: '失败', thinking: '思考中', shell: 'shell', monitor: '监视器', workflow: '工作流', done: '已完成', waiting: '等待你', others: '其他会话', wake: '自动唤醒', repeats: '重复' },
    counts: { agent: ['{n} 个代理', '{n} 个代理'], shell: ['{n} 个 shell', '{n} 个 shell'], monitor: ['{n} 个监视器', '{n} 个监视器'], workflow: ['{n} 个工作流', '{n} 个工作流'] },
    spend: { since: '各模型 token，{time} 起，仅本机', empty: '暂无记录' },
    quota: { ends: '预计用到 ~{n}%', resets: '{time} 重置', mine: '本会话：占本机 5 小时用量的 ~{n}%' },
    spoken: { effort: 'effort {level}', left: '距离压缩还剩 {n}', cold: '缓存已过期，{n}', silent: '其中一个 {time} 没有动静', neighbor: '另一个会话正在此文件夹中工作' },
    command: { description: '开启或关闭 cockpit 条带，或播放演示', on: '条带已开启。', off: '条带已关闭。恢复显示：/cockpit on', usage: '用法：/cockpit [on|off|demo]', keys: '条带下方的行：按 ctrl+x，再按 j（运行中的任务）、l（上下文的内容）或 u（各模型用量）。需要 Claude Code 2.1.337 或更高版本。', demo: '用示例数字演示 45 秒，展示条带显示的内容。按 Esc 结束。', demoOver: '演示结束：条带已恢复显示本会话。' },
    demo: {
      rest: '空闲时为灰色。┼ 是匀速使用时应处的位置',
      response: '正在接收回复：图标呼吸闪动；超过一分钟后显示用时',
      pace: '⚠ 按当前速度，额度会在重置前用完',
      spent: '额度已用完：红色的 ↺ 表示何时恢复',
      fresh: '✦ 窗口已重置：额度恢复为满额',
      unused: '◌ 本周即将重置，剩余额度不会累积',
      cache: '◷ 提示缓存即将过期：之后的消息开销会更大',
      cold: '❄ 缓存已过期：下一条消息会重新发送这些内容',
      tight: '⚠ ↓ 距离上下文自动压缩只剩很少空间',
      waiting: '◆ 另一个会话在等你；⇄ 有会话在此文件夹中工作',
      rows: 'ctrl+x j：⚠ 可能卡住，▪ 后台任务，◆ ▸ 其他会话',
      lens: 'ctrl+x l，或点击“上下文”：由什么占用，到 ┆ 时自动压缩',
      spend: 'ctrl+x u，或点击额度：各模型的 token，进度条按权重',
      wake: '☾ 本会话届时会自动唤醒；~ 表示会重复',
    },
    demoJobs: ['审查这次改动', '编写测试', '搜索文档', '更新变更日志', '梳理各模块', '开发服务器'],
  },
  ko: {
    defaultModel: '기본값',
    context: '컨텍스트',
    contextName: '컨텍스트',
    alert: '{label} {percent}% 도달',
    alertReset: '{label} {percent}% 도달, 초기화 {time}',
    alertPace: '{label} 이 속도라면 {out} 소진',
    alertPaceReset: '{label} 이 속도라면 {out} 소진, 초기화 {time}',
    alertOut: '{label} {percent}% 도달, {out} 소진, 초기화 {time}',
    spendLimit: '지출 한도',
    runsOut: '소진',
    unused: '미사용 예상 ~{n}%',
    unstarted: '다음 메시지부터 시작',
    compacting: '압축 중',
    cache: '캐시',
    quotaPending: '사용량: 첫 응답 후 표시됩니다',
    decimal: '.',
    minutes: '{n}분',
    turns: ['~1턴', '~{n}턴'],
    days: ['(일)', '(월)', '(화)', '(수)', '(목)', '(금)', '(토)'],
    effort: { low: '낮음', medium: '보통', high: '높음', xhigh: '매우 높음', max: '최대' },
    lens: { tools: '도구', messages: '메시지', attachments: '첨부', fixed: '고정' },
    work: { empty: '실행 중인 작업 없음', failed: '실패', thinking: '생각 중', shell: '셸', monitor: '모니터', workflow: '워크플로', done: '완료', waiting: '입력 대기', others: '다른 세션', wake: '스스로 깨어남', repeats: '반복' },
    counts: { agent: ['에이전트 {n}', '에이전트 {n}'], shell: ['셸 {n}', '셸 {n}'], monitor: ['모니터 {n}', '모니터 {n}'], workflow: ['워크플로 {n}', '워크플로 {n}'] },
    spend: { since: '모델별 토큰, {time}부터, 이 기기만', empty: '아직 기록 없음' },
    quota: { ends: '예상 종료 ~{n}%', resets: '{time} 초기화', mine: '이 세션: 이 기기가 5시간 동안 쓴 양의 ~{n}%' },
    spoken: { effort: 'effort {level}', left: '압축까지 {n} 남음', cold: '캐시 만료, {n}', silent: '하나는 {time}째 조용함', neighbor: '다른 세션이 이 폴더에서 작업 중' },
    command: { description: 'cockpit 밴드를 켜거나 끄거나 데모를 보여 줍니다', on: '밴드를 켰습니다.', off: '밴드를 껐습니다. 다시 켜기: /cockpit on', usage: '사용법: /cockpit [on|off|demo]', keys: '밴드 아래의 행: ctrl+x 다음에 j(실행 중인 작업), l(컨텍스트 구성) 또는 u(모델별 사용량). Claude Code 2.1.337 이상.', demo: '밴드가 무엇을 알려 주는지 예시 수치로 45초간 보여 줍니다. Esc로 끝냅니다.', demoOver: '데모가 끝났습니다. 밴드가 다시 이 세션을 보여 줍니다.' },
    demo: {
      rest: '대기 중에는 회색입니다. ┼는 일정한 속도일 때의 위치입니다',
      response: '응답 수신 중: 아이콘이 움직이고, 1분이 지나면 시간이 나옵니다',
      pace: '⚠ 이 속도라면 초기화 전에 한도가 소진됩니다',
      spent: '한도를 모두 썼습니다: 빨간 ↺는 다시 채워지는 시각입니다',
      fresh: '✦ 기간이 초기화되어 한도가 다시 채워졌습니다',
      unused: '◌ 주간 한도가 곧 초기화되며, 남은 양은 이월되지 않습니다',
      cache: '◷ 프롬프트 캐시가 곧 만료됩니다. 그 뒤에는 비용이 더 듭니다',
      cold: '❄ 캐시가 만료되었습니다. 다음 메시지에서 모두 다시 보냅니다',
      tight: '⚠ ↓ 컨텍스트가 자동 압축되기까지 여유가 얼마 없습니다',
      waiting: '◆ 다른 세션이 입력을 기다림, ⇄ 이 폴더에서 다른 세션이 작업 중',
      rows: 'ctrl+x j: ⚠ 멈춘 듯함, ▪ 백그라운드, ◆ ▸ 다른 세션',
      lens: 'ctrl+x l 또는 ‘컨텍스트’ 클릭: 내용, ┆에서 자동 압축',
      spend: 'ctrl+x u 또는 한도 클릭: 모델별 토큰, 막대는 가중치 기준',
      wake: '☾ 이 시각에 세션이 스스로 깨어납니다. ~는 반복입니다',
    },
    demoJobs: ['변경 사항 검토', '테스트 작성', '문서 검색', '변경 로그 업데이트', '모듈 구조 파악', '개발 서버'],
  },
}

// The Claude Code "language" setting is free text ("portuguese", "Brazilian Portuguese", "Português (Brasil)", "ja"...),
// and a system locale looks like "pt_BR.UTF-8". A code counts at the start alone, a name wherever it stands.
const NAMES: readonly (readonly [code: RegExp, name: RegExp, locale: Locale])[] = [
  [/^en(?![a-z])/i, /english|ingl[eéê]s/i, 'en'],
  [/^pt(?:br)?(?![a-z])/i, /portugu|bra[sz]il/i, 'pt-BR'],
  [/^es(?![a-z])/i, /spanish|espa[nñ]ol|castellano/i, 'es'],
  [/^fr(?![a-z])/i, /french|fran[cç]ais/i, 'fr'],
  [/^de(?![a-z])/i, /german|deutsch/i, 'de'],
  // the code of the country, as Claude Code takes it too
  [/^(?:ja|jp)(?![a-z])/i, /japanese|日本語/i, 'ja'],
  [/^(?:zh|cn)(?![a-z])/i, /chinese|mandarin|中文|汉语/i, 'zh-CN'],
  [/^(?:ko|kr)(?![a-z])/i, /korean|한국|한글/i, 'ko'],
]
// these codes are words as well: "en español", "de préférence en français"
const MAY_BE_A_WORD = /^(?:en|es|de)\s/i

export function matchLocale(text: string | null | undefined): Locale | null {
  const clean = (text ?? '').trim()
  // a language never set is listed as "Default (English)". It is no choice: Claude then answers in the language it is written to.
  if (/^default\b/i.test(clean)) return null
  const byCode = NAMES.find(([code]) => code.test(clean))?.[2] ?? null
  // of two names, the first one: "Portuguese, with the technical terms in English"
  const named = NAMES.map(([, name, locale]) => ({ locale, at: clean.search(name) })).filter(one => one.at >= 0)
  const byName = named.sort((a, b) => a.at - b.at)[0]?.locale ?? null
  return MAY_BE_A_WORD.test(clean) ? (byName ?? byCode) : (byCode ?? byName)
}

// An explicit choice wins, then the Claude Code language, then the system locale, then English.
export function resolveLocale(option: unknown, claudeLanguage: string | null, systemLocale: string | undefined): Locale {
  const chosen = LOCALES.find(l => l === option)
  return chosen ?? matchLocale(claudeLanguage) ?? matchLocale(systemLocale) ?? 'en'
}
