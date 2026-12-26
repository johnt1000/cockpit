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
  // under them: the cache of the conversation that had to be written again, why, and where plan mode goes with more than 200k tokens
  lensNotes: { missed: string; causes: { effort: string; model: string; tools: string }; planned: string }
  // the rows of what is at work
  work: { empty: string; failed: string; thinking: string; agent: string; shell: string; monitor: string; workflow: string; task: string; done: string; waiting: string; others: string; wake: string; repeats: string; paused: string; commented: string }
  // what another session waits for; the row of this session; and, beside what failed or finished, that it was another session; one the quota stopped
  needs: { permission: string; answer: string; here: string; elsewhere: string; held: string; sessions: [string, string] }
  // one, and more than one
  counts: { agent: [string, string]; shell: [string, string]; monitor: [string, string]; workflow: [string, string]; task: [string, string]; artifact: [string, string]; finished: [string, string]; finishedOf: string }
  // in the title of what is at work: the tokens since the person's last message, those that are new, sent again as the cache was lost, and
  // found in it
  message: { now: string; last: string; fresh: string; again: string }
  // the rows of what each model used
  spend: { since: string; empty: string }
  // for a screen reader, in place of the signs
  spoken: { resets: string; effort: string; left: string; cold: string; silent: string; neighbor: string; responding: string; fresh: string; rise: string; tight: string; late: string; quiet: string; expired: string }
  // /cockpit, and what it answers
  command: { description: string; on: string; off: string; usage: string; keys: string; demo: string; demoOver: string }
  // one line for each scene of the demo
  demo: Record<SceneName, string>
  // what the made-up agents of the demo are asked to do: reviewing, searching, one that failed, one that is done; and a shell
  demoJobs: readonly [string, string, string, string, string]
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
    lensNotes: { missed: 'cache written again {time} ago: {n}', causes: { effort: 'effort changed', model: 'model changed', tools: 'tools changed' }, planned: 'plan mode goes to Sonnet' },
    work: { empty: 'nothing running', failed: 'failed', thinking: 'thinking', agent: 'agent', shell: 'shell', monitor: 'monitor', workflow: 'workflow', task: 'task', done: 'finished', waiting: 'waiting for you', others: 'other sessions', wake: 'wakes by itself', repeats: 'repeats', paused: 'paused', commented: 'a comment wakes it' },
    needs: { permission: 'asks for permission', answer: 'waits for your answer', here: 'this session', elsewhere: 'another session', held: 'out of quota until {time}', sessions: ['{n} other session at work', '{n} other sessions at work'] },
    counts: { agent: ['{n} agent', '{n} agents'], shell: ['{n} shell', '{n} shells'], monitor: ['{n} monitor', '{n} monitors'], workflow: ['{n} workflow', '{n} workflows'], task: ['{n} task', '{n} tasks'], artifact: ['{n} artifact', '{n} artifacts'], finished: ['{n} agent finished', '{n} agents finished'], finishedOf: '{n} of {all} agents finished' },
    message: { now: 'this message', last: 'last message', fresh: '{n} new', again: '+{n} cached again' },
    spend: { since: 'tokens by model since {time}, on this machine', empty: 'nothing recorded yet' },
    spoken: { resets: 'resets {time}', effort: 'effort {level}', left: '{n} left before compaction', cold: 'cache expired, {n}', silent: 'one silent for {time}', neighbor: 'another session at work in this folder', responding: 'responding', fresh: 'has just reset', rise: 'up by {n}', tight: 'less than the last response took', late: 'late by {time}', quiet: 'nothing for {time}', expired: 'the cache will have expired' },
    command: { description: 'Turn the cockpit band on or off, or play its demo', on: 'Band on.', off: 'Band off. To bring it back: /cockpit on', usage: 'Usage: /cockpit [on|off|demo]', keys: 'Rows under the band: ctrl+x, then j (what is at work), l (what fills the context) or u (what each model used). Claude Code 2.1.337 or later.', demo: 'Made-up figures for 45 seconds, to show what the band says. Esc ends it.', demoOver: 'Demo over: the band shows this session again.' },
    demo: {
      rest: 'Grey at rest. ┼ is where the quota would be at an even pace',
      response: 'At work: … a silent model, then the tool and its time; ✓ done',
      pace: '⚠ at this pace the quota runs out before it resets',
      spent: 'The quota is used up: ↺ in red says when it comes back',
      fresh: 'The window has reset: whole again. ▪1 a command still runs',
      unused: '◌ the week is about to reset, and the rest does not carry over',
      cache: '◷ the prompt cache is about to expire: after that it costs more',
      cold: '❄ the cache has expired: the next message sends all of it again',
      tight: '⚠ ↓ little room left before the context is compacted by itself',
      waiting: '◆ another session waits for you, ✗ failed, ✓ done; ⇄ same folder',
      rows: 'ctrl+x j: what needs you first, ⚠ stuck, ▪ background, tokens',
      lens: 'ctrl+x l, or Ctx: what fills it, ↑ what grew, ❄ cache, ┆ limit',
      spend: 'ctrl+x u, or click the quota: the tokens of each model',
      wake: '☾ this session wakes by itself at that time; ~ if it repeats',
      model: 'A change of model shows at once; ❄ is what it will send again',
    },
    demoJobs: ['Review the change', 'Search the docs', 'Update the changelog', 'Map the modules', 'Dev server'],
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
    lensNotes: { missed: 'cache refeito há {time}: {n}', causes: { effort: 'mudou o esforço', model: 'mudou o modelo', tools: 'mudaram as ferramentas' }, planned: 'o modo de planejamento usa o Sonnet' },
    work: { empty: 'nada rodando', failed: 'falhou', thinking: 'pensando', agent: 'agente', shell: 'shell', monitor: 'monitor', workflow: 'workflow', task: 'tarefa', done: 'terminou', waiting: 'esperando você', others: 'outras sessões', wake: 'acorda sozinha', repeats: 'se repete', paused: 'em pausa', commented: 'acorda com um comentário' },
    needs: { permission: 'pede permissão', answer: 'espera sua resposta', here: 'esta sessão', elsewhere: 'outra sessão', held: 'sem cota até {time}', sessions: ['{n} outra sessão trabalhando', '{n} outras sessões trabalhando'] },
    counts: { agent: ['{n} agente', '{n} agentes'], shell: ['{n} shell', '{n} shells'], monitor: ['{n} monitor', '{n} monitores'], workflow: ['{n} workflow', '{n} workflows'], task: ['{n} tarefa', '{n} tarefas'], artifact: ['{n} artifact', '{n} artifacts'], finished: ['{n} agente terminou', '{n} agentes terminaram'], finishedOf: '{n} de {all} agentes terminaram' },
    message: { now: 'esta mensagem', last: 'última mensagem', fresh: '{n} novos', again: '+{n} refeitos no cache' },
    spend: { since: 'tokens por modelo desde {time}, nesta máquina', empty: 'nada registrado ainda' },
    spoken: { resets: 'renova {time}', effort: 'esforço {level}', left: 'faltam {n} para compactar', cold: 'cache expirado, {n}', silent: 'um parado há {time}', neighbor: 'outra sessão trabalhando nesta pasta', responding: 'respondendo', fresh: 'acabou de renovar', rise: 'subiu {n}', tight: 'menos do que a última resposta usou', late: 'atraso de {time}', quiet: 'nada há {time}', expired: 'o cache já terá expirado' },
    command: { description: 'Liga ou desliga a faixa do cockpit, ou mostra a demo', on: 'Faixa ligada.', off: 'Faixa desligada. Para voltar: /cockpit on', usage: 'Uso: /cockpit [on|off|demo]', keys: 'Linhas embaixo da faixa: ctrl+x, depois j (o que está rodando), l (o que enche o contexto) ou u (o que cada modelo usou). Claude Code 2.1.337 ou mais novo.', demo: 'Números de exemplo por 45 segundos, para mostrar o que a faixa diz. Esc encerra.', demoOver: 'Demo encerrada: a faixa voltou a mostrar esta sessão.' },
    demo: {
      rest: 'Cinza em repouso. ┼ é onde a cota estaria em ritmo constante',
      response: 'Trabalhando: … modelo calado, a ferramenta e o tempo; ✓ no fim',
      pace: '⚠ neste ritmo a cota acaba antes de renovar',
      spent: 'A cota acabou: o ↺ em vermelho diz quando ela volta',
      fresh: 'A janela renovou: cota inteira. ▪1 um comando segue rodando',
      unused: '◌ a semana está para renovar, e o que sobrar não acumula',
      cache: '◷ o cache do prompt está para expirar: depois disso custa mais',
      cold: '❄ o cache expirou: a próxima mensagem envia tudo isso de novo',
      tight: '⚠ ↓ pouco espaço antes de o contexto ser compactado sozinho',
      waiting: '◆ outra sessão espera você, ✗ falhou, ✓ terminou; ⇄ mesma pasta',
      rows: 'ctrl+x j: antes o que pede você, ⚠ travado, ▪ ao fundo, tokens',
      lens: 'ctrl+x l ou Ctx: o que o enche, ↑ o que cresceu, ❄ cache, ┆',
      spend: 'ctrl+x u ou clique na cota: os tokens de cada modelo',
      wake: '☾ esta sessão acorda sozinha nesse horário; ~ se isso se repete',
      model: 'Outro modelo aparece na hora; ❄ é o que será enviado de novo',
    },
    demoJobs: ['Revisar a mudança', 'Pesquisar a documentação', 'Atualizar o changelog', 'Mapear os módulos', 'Servidor local'],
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
    lensNotes: { missed: 'caché reescrita hace {time}: {n}', causes: { effort: 'cambió el esfuerzo', model: 'cambió el modelo', tools: 'cambiaron las herramientas' }, planned: 'el modo de planificación usa Sonnet' },
    work: { empty: 'nada en curso', failed: 'falló', thinking: 'pensando', agent: 'agente', shell: 'shell', monitor: 'monitor', workflow: 'workflow', task: 'tarea', done: 'terminó', waiting: 'te espera', others: 'otras sesiones', wake: 'despierta sola', repeats: 'se repite', paused: 'en pausa', commented: 'despierta con un comentario' },
    needs: { permission: 'pide permiso', answer: 'espera tu respuesta', here: 'esta sesión', elsewhere: 'otra sesión', held: 'sin cuota hasta {time}', sessions: ['{n} otra sesión trabajando', '{n} otras sesiones trabajando'] },
    counts: { agent: ['{n} agente', '{n} agentes'], shell: ['{n} shell', '{n} shells'], monitor: ['{n} monitor', '{n} monitores'], workflow: ['{n} workflow', '{n} workflows'], task: ['{n} tarea', '{n} tareas'], artifact: ['{n} artifact', '{n} artifacts'], finished: ['{n} agente terminó', '{n} agentes terminaron'], finishedOf: '{n} de {all} agentes terminaron' },
    message: { now: 'este mensaje', last: 'último mensaje', fresh: '{n} nuevos', again: '+{n} otra vez en caché' },
    spend: { since: 'tokens por modelo desde {time}, en esta máquina', empty: 'nada registrado aún' },
    spoken: { resets: 'se renueva {time}', effort: 'esfuerzo {level}', left: 'faltan {n} para compactar', cold: 'caché caducada, {n}', silent: 'uno parado desde hace {time}', neighbor: 'otra sesión trabajando en esta carpeta', responding: 'respondiendo', fresh: 'acaba de renovarse', rise: 'subió {n}', tight: 'menos de lo que usó la última respuesta', late: 'con {time} de retraso', quiet: 'nada desde hace {time}', expired: 'la caché ya habrá caducado' },
    command: { description: 'Activa o desactiva la banda de cockpit, o muestra la demo', on: 'Banda activada.', off: 'Banda desactivada. Para volver a mostrarla: /cockpit on', usage: 'Uso: /cockpit [on|off|demo]', keys: 'Filas bajo la banda: ctrl+x, y luego j (lo que está en curso), l (lo que llena el contexto) o u (lo que usó cada modelo). Claude Code 2.1.337 o posterior.', demo: 'Cifras de ejemplo durante 45 segundos, para mostrar lo que dice la banda. Esc la termina.', demoOver: 'Demo terminada: la banda vuelve a mostrar esta sesión.' },
    demo: {
      rest: 'Gris en reposo. ┼ es donde estaría la cuota a ritmo constante',
      response: 'Trabajando: … modelo callado, la herramienta y su tiempo; ✓ fin',
      pace: '⚠ a este ritmo la cuota se agota antes de renovarse',
      spent: 'La cuota se agotó: ↺ en rojo dice cuándo vuelve',
      fresh: 'La ventana se renovó: cuota completa. ▪1 un comando sigue',
      unused: '◌ la semana está por renovarse, y lo que sobre no se acumula',
      cache: '◷ la caché del prompt está por caducar: después cuesta más',
      cold: '❄ la caché caducó: el próximo mensaje envía todo esto otra vez',
      tight: '⚠ ↓ queda poco espacio antes de que el contexto se compacte solo',
      waiting: '◆ otra sesión te espera, ✗ falló, ✓ terminó; ⇄ misma carpeta',
      rows: 'ctrl+x j: primero lo que te pide, ⚠ atascado, ▪ de fondo, tokens',
      lens: 'ctrl+x l o Ctx: qué lo llena, ↑ lo que creció, ❄ caché, ┆',
      spend: 'ctrl+x u o clic en la cuota: los tokens de cada modelo',
      wake: '☾ esta sesión despierta sola a esa hora; ~ si se repite',
      model: 'Otro modelo se ve al momento; ❄ es lo que se enviará otra vez',
    },
    demoJobs: ['Revisar el cambio', 'Buscar en la documentación', 'Actualizar el changelog', 'Mapear los módulos', 'Servidor local'],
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
    lensNotes: { missed: 'cache réécrit il y a {time} : {n}', causes: { effort: 'effort modifié', model: 'modèle modifié', tools: 'outils modifiés' }, planned: 'le mode plan utilise Sonnet' },
    work: { empty: 'rien en cours', failed: 'échec', thinking: 'réfléchit', agent: 'agent', shell: 'shell', monitor: 'moniteur', workflow: 'workflow', task: 'tâche', done: 'terminé', waiting: 'vous attend', others: 'autres sessions', wake: 'se réveille seule', repeats: 'se répète', paused: 'en pause', commented: 'un commentaire la réveille' },
    needs: { permission: 'demande une permission', answer: 'attend votre réponse', here: 'cette session', elsewhere: 'autre session', held: 'sans quota jusqu’à {time}', sessions: ['{n} autre session au travail', '{n} autres sessions au travail'] },
    counts: { agent: ['{n} agent', '{n} agents'], shell: ['{n} shell', '{n} shells'], monitor: ['{n} moniteur', '{n} moniteurs'], workflow: ['{n} workflow', '{n} workflows'], task: ['{n} tâche', '{n} tâches'], artifact: ['{n} artifact', '{n} artifacts'], finished: ['{n} agent terminé', '{n} agents terminés'], finishedOf: '{n} agents sur {all} terminés' },
    message: { now: 'ce message', last: 'dernier message', fresh: '{n} nouveaux', again: '+{n} remis en cache' },
    spend: { since: 'tokens par modèle depuis {time}, sur cet ordinateur', empty: 'rien d’enregistré' },
    spoken: { resets: 'réinitialisation {time}', effort: 'effort {level}', left: 'encore {n} avant le compactage', cold: 'cache expiré, {n}', silent: 'un muet depuis {time}', neighbor: 'une autre session travaille dans ce dossier', responding: 'réponse en cours', fresh: 'vient de se réinitialiser', rise: 'en hausse de {n}', tight: 'moins que n’en a pris la dernière réponse', late: 'en retard de {time}', quiet: 'rien depuis {time}', expired: 'le cache aura expiré' },
    command: { description: 'Active ou désactive le bandeau cockpit, ou lance sa démo', on: 'Bandeau activé.', off: 'Bandeau désactivé. Pour le rétablir : /cockpit on', usage: 'Utilisation : /cockpit [on|off|demo]', keys: 'Lignes sous le bandeau : ctrl+x, puis j (ce qui est en cours), l (ce qui remplit le contexte) ou u (ce que chaque modèle a utilisé). Claude Code 2.1.337 ou plus récent.', demo: 'Des chiffres d’exemple pendant 45 secondes, pour montrer ce que dit le bandeau. Échap l’arrête.', demoOver: 'Démo terminée : le bandeau affiche de nouveau cette session.' },
    demo: {
      rest: 'Gris au repos. ┼ : où serait le quota à un rythme régulier',
      response: 'Au travail : … modèle muet, l’outil et son temps ; ✓ à la fin',
      pace: '⚠ à ce rythme, le quota sera épuisé avant sa réinitialisation',
      spent: 'Le quota est épuisé : ↺ en rouge dit quand il revient',
      fresh: 'Fenêtre réinitialisée : quota entier. ▪1 une commande tourne',
      unused: '◌ la semaine va être réinitialisée, et le reste n’est pas reporté',
      cache: '◷ le cache du prompt va expirer : après, cela coûte plus cher',
      cold: '❄ le cache a expiré : le prochain message renvoie tout cela',
      tight: '⚠ ↓ peu de place avant que le contexte soit compacté de lui-même',
      waiting: '◆ une autre session attend, ✗ échec, ✓ finie ; ⇄ même dossier',
      rows: 'ctrl+x j : d’abord ce qui vous attend, ⚠ bloqué, ▪ fond, tokens',
      lens: 'ctrl+x l ou Ctx : son contenu, ↑ la hausse, ❄ le cache, ┆',
      spend: 'ctrl+x u ou clic sur le quota : les tokens de chaque modèle',
      wake: '☾ cette session se réveille seule à cette heure ; ~ : se répète',
      model: 'Un autre modèle s’affiche ; ❄ est ce qui sera renvoyé',
    },
    demoJobs: ['Relire la modification', 'Fouiller la documentation', 'Mettre à jour le changelog', 'Cartographier les modules', 'Serveur local'],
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
    lensNotes: { missed: 'Cache vor {time} neu geschrieben: {n}', causes: { effort: 'Effort geändert', model: 'Modell geändert', tools: 'Werkzeuge geändert' }, planned: 'der Planmodus nutzt Sonnet' },
    work: { empty: 'nichts läuft', failed: 'fehlgeschlagen', thinking: 'denkt nach', agent: 'Agent', shell: 'Shell', monitor: 'Monitor', workflow: 'Workflow', task: 'Task', done: 'fertig', waiting: 'wartet auf dich', others: 'andere Sitzungen', wake: 'wacht von selbst auf', repeats: 'wiederholt sich', paused: 'pausiert', commented: 'ein Kommentar weckt sie' },
    needs: { permission: 'bittet um Erlaubnis', answer: 'wartet auf Antwort', here: 'diese Sitzung', elsewhere: 'andere Sitzung', held: 'ohne Kontingent bis {time}', sessions: ['{n} andere Sitzung aktiv', '{n} andere Sitzungen aktiv'] },
    counts: { agent: ['{n} Agent', '{n} Agenten'], shell: ['{n} Shell', '{n} Shells'], monitor: ['{n} Monitor', '{n} Monitore'], workflow: ['{n} Workflow', '{n} Workflows'], task: ['{n} Task', '{n} Tasks'], artifact: ['{n} Artifact', '{n} Artifacts'], finished: ['{n} Agent fertig', '{n} Agenten fertig'], finishedOf: '{n} von {all} Agenten fertig' },
    message: { now: 'diese Nachricht', last: 'letzte Nachricht', fresh: '{n} neu', again: '+{n} erneut im Cache' },
    spend: { since: 'Tokens je Modell seit {time}, auf diesem Gerät', empty: 'noch nichts erfasst' },
    spoken: { resets: 'Zurücksetzung {time}', effort: 'Effort {level}', left: 'noch {n} bis zur Komprimierung', cold: 'Cache abgelaufen, {n}', silent: 'einer seit {time} still', neighbor: 'eine andere Sitzung arbeitet in diesem Ordner', responding: 'antwortet', fresh: 'gerade zurückgesetzt', rise: 'um {n} gestiegen', tight: 'weniger, als die letzte Antwort brauchte', late: '{time} verspätet', quiet: 'seit {time} nichts', expired: 'der Cache ist dann abgelaufen' },
    command: { description: 'Schaltet die cockpit-Leiste ein oder aus oder startet die Demo', on: 'Leiste eingeschaltet.', off: 'Leiste ausgeschaltet. Wieder einschalten: /cockpit on', usage: 'Verwendung: /cockpit [on|off|demo]', keys: 'Zeilen unter der Leiste: ctrl+x, dann j (was gerade läuft), l (was den Kontext füllt) oder u (was jedes Modell verbraucht hat). Ab Claude Code 2.1.337.', demo: '45 Sekunden lang Beispielwerte, die zeigen, was die Leiste anzeigt. Esc beendet die Demo.', demoOver: 'Demo beendet: Die Leiste zeigt wieder diese Sitzung.' },
    demo: {
      rest: 'Grau im Leerlauf. ┼: Stand bei gleichmäßigem Verbrauch',
      response: 'Bei der Arbeit: … Modell still, Werkzeug und Zeit; ✓ am Ende',
      pace: '⚠ dieses Tempo leert das Kontingent vor der Zurücksetzung',
      spent: 'Das Kontingent ist aufgebraucht: ↺ in Rot sagt, bis wann',
      fresh: 'Fenster zurückgesetzt: Kontingent voll. ▪1 ein Befehl läuft',
      unused: '◌ die Woche wird bald zurückgesetzt, und der Rest verfällt',
      cache: '◷ der Prompt-Cache läuft gleich ab: Danach kostet es mehr',
      cold: '❄ Cache abgelaufen: Die nächste Nachricht sendet alles erneut',
      tight: '⚠ ↓ wenig Platz, bevor der Kontext von selbst komprimiert wird',
      waiting: '◆ andere Sitzung wartet, ✗ Fehler, ✓ fertig; ⇄ gleicher Ordner',
      rows: 'ctrl+x j: erst was dich braucht, ⚠ hängt, ▪ Hintergrund, Tokens',
      lens: 'ctrl+x l oder Ctx: Inhalt, ↑ Zuwachs, ❄ Cache, ┆ Grenze',
      spend: 'ctrl+x u oder Klick aufs Kontingent: Tokens je Modell',
      wake: '☾ diese Sitzung wacht dann von selbst auf; ~ bei Wiederholung',
      model: 'Modellwechsel sofort sichtbar; ❄ wird dann erneut gesendet',
    },
    demoJobs: ['Änderung prüfen', 'Dokumentation durchsuchen', 'Changelog aktualisieren', 'Module erfassen', 'Dev-Server'],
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
    lensNotes: { missed: '{time} 前にキャッシュを再作成：{n}', causes: { effort: 'effort を変更', model: 'モデルを変更', tools: 'ツールを変更' }, planned: 'プランモードは Sonnet を使用' },
    work: { empty: '実行中なし', failed: '失敗', thinking: '思考中', agent: 'エージェント', shell: 'シェル', monitor: 'モニター', workflow: 'ワークフロー', task: 'タスク', done: '完了', waiting: '入力待ち', others: '他のセッション', wake: '自動で再開', repeats: '繰り返し', paused: '一時停止中', commented: 'コメントで再開' },
    needs: { permission: '許可待ち', answer: '回答待ち', here: 'このセッション', elsewhere: '別のセッション', held: '{time} まで使用量の上限', sessions: ['作業中の他のセッション {n}', '作業中の他のセッション {n}'] },
    counts: { agent: ['エージェント {n}', 'エージェント {n}'], shell: ['シェル {n}', 'シェル {n}'], monitor: ['モニター {n}', 'モニター {n}'], workflow: ['ワークフロー {n}', 'ワークフロー {n}'], task: ['タスク {n}', 'タスク {n}'], artifact: ['アーティファクト {n}', 'アーティファクト {n}'], finished: ['エージェント{n}件が完了', 'エージェント{n}件が完了'], finishedOf: 'エージェント{all}件中{n}件が完了' },
    message: { now: 'このメッセージ', last: '前回のメッセージ', fresh: '新規 {n}', again: '再キャッシュ +{n}' },
    spend: { since: 'モデル別トークン、{time} から、このマシンのみ', empty: 'まだ記録なし' },
    spoken: { resets: 'リセット {time}', effort: 'effort {level}', left: '圧縮まで残り {n}', cold: 'キャッシュ切れ、{n}', silent: '1 つは {time} 無反応', neighbor: 'このフォルダーで別のセッションが作業中', responding: '応答中', fresh: 'リセット直後', rise: '{n} 上昇', tight: '前回の応答の使用量より少ない', late: '{time} 遅れ', quiet: '{time} 応答なし', expired: 'キャッシュは期限切れ' },
    command: { description: 'cockpit バーの表示を切り替え、またはデモを再生します', on: 'バーを表示しました。', off: 'バーを非表示にしました。戻すには /cockpit on', usage: '使い方: /cockpit [on|off|demo]', keys: 'バーの下の行：ctrl+x のあと j（実行中のもの）、l（コンテキストの内訳）、u（モデル別の使用量）。Claude Code 2.1.337 以降。', demo: 'バーの表示内容を、サンプルの数値で45秒間お見せします。Esc で終了します。', demoOver: 'デモを終了しました。バーはこのセッションの表示に戻りました。' },
    demo: {
      rest: '待機中は灰色です。┼ は一定のペースなら達している位置です',
      response: '作業中：… は無応答、次にツールと時間。終わると ✓',
      pace: '⚠ このペースではリセット前に使用枠がなくなります',
      spent: '使用枠を使い切りました：赤い ↺ が戻る時刻です',
      fresh: 'ウィンドウがリセット。▪1 はコマンドが裏で実行中',
      unused: '◌ まもなく週がリセットされます。残りは繰り越されません',
      cache: '◷ プロンプトキャッシュがまもなく切れ、その後は割高です',
      cold: '❄ キャッシュが切れました。次のメッセージですべて送り直します',
      tight: '⚠ ↓ 自動圧縮までの余裕がわずかです',
      waiting: '◆ 別セッションが入力待ち ✗ 失敗 ✓ 完了、⇄ 同じフォルダー',
      rows: 'ctrl+x j：要対応が先、⚠ 停滞、▪ 裏の処理、トークン',
      lens: 'ctrl+x l やコンテキストで内訳、↑ 増加、❄ キャッシュ、┆ 上限',
      spend: 'ctrl+x u、使用枠をクリック：モデル別トークン',
      wake: '☾ この時刻にセッションが自動で再開します。~ は繰り返しです',
      model: 'モデル変更はすぐ表示。❄ は次に送り直す分です',
    },
    demoJobs: ['変更をレビュー', 'ドキュメントを検索', '変更履歴を更新', 'モジュールを整理', '開発サーバー'],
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
    lensNotes: { missed: '{time} 前重新写入缓存：{n}', causes: { effort: 'effort 已更改', model: '模型已更改', tools: '工具已更改' }, planned: '计划模式使用 Sonnet' },
    work: { empty: '没有运行中的任务', failed: '失败', thinking: '思考中', agent: '代理', shell: 'shell', monitor: '监视器', workflow: '工作流', task: '任务', done: '已完成', waiting: '等待你', others: '其他会话', wake: '自动唤醒', repeats: '重复', paused: '已暂停', commented: '收到评论时唤醒' },
    needs: { permission: '请求权限', answer: '等待你的回答', here: '当前会话', elsewhere: '另一个会话', held: '额度用尽，{time} 恢复', sessions: ['{n} 个其他会话运行中', '{n} 个其他会话运行中'] },
    counts: { agent: ['{n} 个代理', '{n} 个代理'], shell: ['{n} 个 shell', '{n} 个 shell'], monitor: ['{n} 个监视器', '{n} 个监视器'], workflow: ['{n} 个工作流', '{n} 个工作流'], task: ['{n} 个任务', '{n} 个任务'], artifact: ['{n} 个 artifact', '{n} 个 artifact'], finished: ['{n} 个代理已完成', '{n} 个代理已完成'], finishedOf: '{all} 个代理中 {n} 个已完成' },
    message: { now: '本条消息', last: '上条消息', fresh: '新增 {n}', again: '重新缓存 +{n}' },
    spend: { since: '各模型 token，{time} 起，仅本机', empty: '暂无记录' },
    spoken: { resets: '{time} 重置', effort: 'effort {level}', left: '距离压缩还剩 {n}', cold: '缓存已过期，{n}', silent: '其中一个 {time} 没有动静', neighbor: '另一个会话正在此文件夹中工作', responding: '正在回复', fresh: '刚刚重置', rise: '上升 {n}', tight: '少于上次回复的用量', late: '晚了 {time}', quiet: '{time} 没有新内容', expired: '届时缓存已过期' },
    command: { description: '开启或关闭 cockpit 条带，或播放演示', on: '条带已开启。', off: '条带已关闭。恢复显示：/cockpit on', usage: '用法：/cockpit [on|off|demo]', keys: '条带下方的行：按 ctrl+x，再按 j（运行中的任务）、l（上下文的内容）或 u（各模型用量）。需要 Claude Code 2.1.337 或更高版本。', demo: '用示例数字演示 45 秒，展示条带显示的内容。按 Esc 结束。', demoOver: '演示结束：条带已恢复显示本会话。' },
    demo: {
      rest: '空闲时为灰色。┼ 是匀速使用时应处的位置',
      response: '工作中：… 模型无响应，然后是工具和时间；✓ 结束',
      pace: '⚠ 按当前速度，额度会在重置前用完',
      spent: '额度已用完：红色的 ↺ 表示何时恢复',
      fresh: '窗口已重置：额度已满。▪1 有命令在后台运行',
      unused: '◌ 本周即将重置，剩余额度不会累积',
      cache: '◷ 提示缓存即将过期：之后的消息开销会更大',
      cold: '❄ 缓存已过期：下一条消息会重新发送这些内容',
      tight: '⚠ ↓ 距离上下文自动压缩只剩很少空间',
      waiting: '◆ 另一会话在等你，✗ 失败，✓ 完成；⇄ 同一文件夹',
      rows: 'ctrl+x j：先是需要你的，⚠ 卡住，▪ 后台，token',
      lens: 'ctrl+x l，或点击“上下文”：构成、↑ 增长、❄ 缓存、┆ 压缩线',
      spend: 'ctrl+x u，或点击额度：各模型的 token',
      wake: '☾ 本会话届时会自动唤醒；~ 表示会重复',
      model: '切换模型会即时显示；❄ 是下一条要重新发送的量',
    },
    demoJobs: ['审查这次改动', '搜索文档', '更新变更日志', '梳理各模块', '开发服务器'],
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
    lensNotes: { missed: '{time} 전 캐시 다시 작성: {n}', causes: { effort: 'effort 변경', model: '모델 변경', tools: '도구 변경' }, planned: '계획 모드는 Sonnet 사용' },
    work: { empty: '실행 중인 작업 없음', failed: '실패', thinking: '생각 중', agent: '에이전트', shell: '셸', monitor: '모니터', workflow: '워크플로', task: '작업', done: '완료', waiting: '입력 대기', others: '다른 세션', wake: '스스로 깨어남', repeats: '반복', paused: '일시 중지', commented: '댓글이 오면 깨어남' },
    needs: { permission: '권한 요청', answer: '답변 대기', here: '이 세션', elsewhere: '다른 세션', held: '사용량 소진, {time} 재개', sessions: ['작업 중인 다른 세션 {n}', '작업 중인 다른 세션 {n}'] },
    counts: { agent: ['에이전트 {n}', '에이전트 {n}'], shell: ['셸 {n}', '셸 {n}'], monitor: ['모니터 {n}', '모니터 {n}'], workflow: ['워크플로 {n}', '워크플로 {n}'], task: ['작업 {n}', '작업 {n}'], artifact: ['아티팩트 {n}', '아티팩트 {n}'], finished: ['에이전트 {n}개 완료', '에이전트 {n}개 완료'], finishedOf: '에이전트 {all}개 중 {n}개 완료' },
    message: { now: '이 메시지', last: '지난 메시지', fresh: '새로 {n}', again: '다시 캐시 +{n}' },
    spend: { since: '모델별 토큰, {time}부터, 이 기기만', empty: '아직 기록 없음' },
    spoken: { resets: '{time} 초기화', effort: 'effort {level}', left: '압축까지 {n} 남음', cold: '캐시 만료, {n}', silent: '하나는 {time}째 조용함', neighbor: '다른 세션이 이 폴더에서 작업 중', responding: '응답 중', fresh: '방금 초기화됨', rise: '{n} 상승', tight: '지난 응답이 쓴 양보다 적음', late: '{time} 늦음', quiet: '{time}째 응답 없음', expired: '캐시가 만료된 뒤' },
    command: { description: 'cockpit 밴드를 켜거나 끄거나 데모를 보여 줍니다', on: '밴드를 켰습니다.', off: '밴드를 껐습니다. 다시 켜기: /cockpit on', usage: '사용법: /cockpit [on|off|demo]', keys: '밴드 아래의 행: ctrl+x 다음에 j(실행 중인 작업), l(컨텍스트 구성) 또는 u(모델별 사용량). Claude Code 2.1.337 이상.', demo: '밴드가 무엇을 알려 주는지 예시 수치로 45초간 보여 줍니다. Esc로 끝냅니다.', demoOver: '데모가 끝났습니다. 밴드가 다시 이 세션을 보여 줍니다.' },
    demo: {
      rest: '대기 중에는 회색입니다. ┼는 일정한 속도일 때의 위치입니다',
      response: '작업 중: … 응답 없음, 도구와 시간, 끝나면 ✓',
      pace: '⚠ 이 속도라면 초기화 전에 한도가 소진됩니다',
      spent: '한도를 모두 썼습니다: 빨간 ↺는 다시 채워지는 시각입니다',
      fresh: '기간이 초기화됨. ▪1 백그라운드 명령이 아직 실행 중',
      unused: '◌ 주간 한도가 곧 초기화되며, 남은 양은 이월되지 않습니다',
      cache: '◷ 프롬프트 캐시가 곧 만료됩니다. 그 뒤에는 비용이 더 듭니다',
      cold: '❄ 캐시가 만료되었습니다. 다음 메시지에서 모두 다시 보냅니다',
      tight: '⚠ ↓ 컨텍스트가 자동 압축되기까지 여유가 얼마 없습니다',
      waiting: '◆ 다른 세션이 대기, ✗ 실패, ✓ 완료, ⇄ 같은 폴더',
      rows: 'ctrl+x j: 먼저 확인할 것, ⚠ 멈춤, ▪ 백그라운드, 토큰',
      lens: 'ctrl+x l 또는 ‘컨텍스트’ 클릭: 내용, ↑ 증가, ❄ 캐시, ┆',
      spend: 'ctrl+x u 또는 한도 클릭: 모델별 토큰',
      wake: '☾ 이 시각에 세션이 스스로 깨어납니다. ~는 반복입니다',
      model: '모델 변경은 바로 표시됩니다. ❄ 는 다시 보낼 양입니다',
    },
    demoJobs: ['변경 사항 검토', '문서 검색', '변경 로그 업데이트', '모듈 구조 파악', '개발 서버'],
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
