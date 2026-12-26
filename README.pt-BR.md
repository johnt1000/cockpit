# cockpit

Saiba o que o Claude Code está fazendo, e o que está para acabar, sem precisar perguntar. O cockpit é um mod que mantém uma linha acima do prompt: o modelo e o esforço, o que está rodando, quanto da cota de 5 horas e da semanal já foi usado, e quanto do contexto está ocupado.

Ele avisa quando há algo a fazer: uma cota que acaba antes de renovar, e a que horas; um agente que parou de dar sinal; outra janela que espera a sua resposta, que falhou ou que terminou enquanto você estava em outro lugar; um cache do prompt prestes a expirar; uma semana de cota prestes a se perder.

Ele só informa, e não é um script: os números são os que o Claude Code já tem. Não acessa a rede, não executa comandos e não mexe nos seus arquivos.

[English](README.md) · [Changelog](CHANGELOG.md), em inglês

![A faixa acima do prompt, com as linhas de detalhe abertas uma após a outra: o que está rodando, o que enche o contexto e o que cada modelo usou. Um desenho com números de exemplo.](.github/assets/band.pt-BR.svg)

## Instalação

No Claude Code 2.1.333 ou mais recente:

```
/plugin install cockpit --marketplace johnt1000/cockpit
```

A faixa aparece assim que a instalação termina. `/cockpit demo` mostra, em 45 segundos, o que ela pode dizer.

- **Atualizar**: o Claude Code só o atualiza sozinho se você pedir: em `/plugin`, na aba Marketplaces, escolha cockpit e ligue a atualização automática. Para atualizar na mão, escolha-o na aba Installed e depois **Update now**. Rode `/reload-plugins` nas janelas já abertas.
- **Remover**: em `/plugin`, na aba Installed, escolha cockpit e depois **Uninstall**. O que ele guardou fica na sua máquina por um tempo: [onde, e como apagar](#o-que-o-mod-lê-e-o-que-não-faz).

## Como ler a faixa

```
✻ Opus 5.5 ×2 5m ◑    5h ╾┼──── 10% 23:30    7d ━━┼─── 35% Qui    Ctx ━━╾─── 40%
```

Da esquerda para a direita: um ícone com o estado da sessão, e o modelo; o que está vivo, que é quantos agentes estão trabalhando e há quanto tempo o primeiro deles (`×2 5m`) ou, sem nenhum, a ferramenta em uso; o esforço (`◔` baixo, `◑` médio, `◕` alto, `●` muito alto, `◉` máximo); quanto da cota de 5 horas (`5h`) e da semanal (`7d`) já foi usado, e quando cada uma renova; quanto do contexto está ocupado (`Ctx`).

O ícone respira, com cor, enquanto o Claude trabalha, e diz como terminou a última resposta: `✓` bem, `✗` com um erro. Em repouso é um `✻` discreto.

O traço que cruza a linha de uma cota (`┼`) é onde ela estaria agora em um ritmo constante. Se a parte grossa não chega até ele, há cota de sobra; se passa dele, você está usando mais depressa do que ela dura.

**O que está parado fica cinza, o que está vivo fica aceso, e o que precisa de você tem a única cor de alerta.** Uma coisa por vez a ganha, a mais urgente: amarelo para um aviso, vermelho para o que falhou, acabou ou está para acabar. O que mais tiver algo a dizer mantém o seu símbolo, na cor do seu texto.

O resto só aparece quando há algo a dizer:

| Você vê | Quer dizer | O que dá para fazer |
| --- | --- | --- |
| O ícone respirando, com cor | O Claude está trabalhando: uma resposta, uma compactação ou agentes | |
| `✓` no lugar dele | A resposta terminou bem. Fica até a sua próxima mensagem, ou por dez minutos | |
| `✗` no lugar dele, em vermelho | A resposta falhou. Fica até a sua próxima mensagem | Envie de novo |
| `Read 12s` | A resposta espera essa ferramenta há 12 segundos | |
| `… 45s` | Nada chega do modelo há 45 segundos | Espere um pouco, ou pare e peça de novo |
| `×2 5m` | 2 agentes estão trabalhando, o primeiro deles há 5 minutos | Veja as linhas: `ctrl+x`, depois `j` |
| `×2 ⚠ 12m` | Um dos 2 agentes que estão trabalhando não escreve nada há muito tempo: está no mesmo passo há 12 minutos | As mesmas linhas dizem qual |
| `▪1 7m` | Um comando, ou outra coisa em segundo plano, está rodando há 7 minutos | As mesmas linhas dizem qual |
| `✗1` | Um agente falhou desde a sua última mensagem | As mesmas linhas dizem qual |
| `◆ storefront 12m` | A sua sessão nessa pasta espera há 12 minutos a sua permissão ou a sua resposta | Vá até ela |
| `✗ storefront 12m` | Ela parou em um erro, há 12 minutos | Vá até ela |
| `✓ storefront 12m` | Ela terminou há 12 minutos, com você em outro lugar | Vá até ela quando puder |
| `⇄` | Outra sessão está trabalhando nesta mesma pasta | Cuidado: as duas podem mudar os mesmos arquivos |
| `⚠ acaba 22:10`, `⚠ 35 min` | Neste ritmo a cota acaba às 22:10, ou em 35 minutos, antes de renovar | Diminua o esforço, ou comece a próxima tarefa em um modelo mais leve |
| `100% ↺ 23:30` em vermelho | A cota acabou, e só renova nesse horário | |
| `◌ vão sobrar ~45%` | A semana renova em até um dia e meio, ou quase só há folga até lá, e neste ritmo essa parte dela se perde | Faça agora o trabalho pesado |
| `↑3` | A cota subiu 3 pontos na última leitura, ou desde que os agentes começaram | |
| `~` antes de um número | Uma estimativa, ou uma cota lida há algum tempo, que já pode ser maior | Siga em frente: a próxima resposta corrige |
| `↓17k · ~2 turnos` | Tokens que faltam para o Claude Code compactar a conversa, e quantos turnos ainda cabem. Com `⚠`, o seu último turno acrescentou mais do que isso | `/compact` com o que deve ficar, ou `/clear` |
| `◷ cache 4 min`, `◷ cache 0:45` | O cache do prompt expira nesse tempo, e uma mensagem enviada depois disso gasta mais cota | Envie a próxima antes, se já tiver uma |
| `❄ cache 152k` | O cache do prompt expirou, ou vem outro modelo, por escolha sua ou pelo modo de planejamento: a sua próxima mensagem grava esses tokens no cache de novo | `/clear`, se já terminou com a conversa, ou o modelo ou o modo anterior, se você trocou |
| `☾ 14:30` | Esta sessão acorda sozinha nesse horário, por um `/loop` ou uma tarefa agendada. Com `❄`, o cache do prompt já terá expirado; com `+4m`, ela está quatro minutos atrasada | |

Em terminal estreito os itens ficam mais próximos, e os mesmos sinais vêm com menos palavras, como `⚠ 22:10` e `❄ 152k`.

<details>
<summary>Cada sinal por inteiro: como é calculado, quando aparece e quando some</summary>

| Item | Significado |
| --- | --- |
| `✻` | O modelo em uso, atrás do ícone da sessão. O ícone respira, com cor e em negrito, enquanto uma resposta chega, a conversa é compactada ou há agentes trabalhando, e cede a cor assim que outra coisa na faixa ganha uma; onde nada se move, como com as animações desligadas, é um `✶` aceso. Uma resposta que terminou bem deixa um `✓` até a sua próxima mensagem, ou por dez minutos, e não enquanto agentes ou um workflow continuam. Uma que falhou deixa um `✗` até a sua próxima mensagem. Em repouso, e depois de uma resposta que você parou, é o `✻` esmaecido. O nome se desfaz em partículas quando você troca de modelo, na cor da família do novo durante esse instante. |
| `◔ ◑ ◕ ● ◉` | Nível de esforço, do baixo ao máximo: o do último pedido, ou o que você deu ao `/effort` depois dele. Enquanto ninguém diz qual é, ele não aparece: antes do primeiro pedido de uma sessão e, depois que você troca de modelo, até o próximo pedido. O que você escolhe no menu do `/effort` aparece na hora; o que escolhe ali só para esta sessão vem com o próximo pedido. O nível mudado por um atalho, como `Shift+Up`, aparece com o próximo pedido. |
| `━━╾─┼─` | Quanto já foi usado, em meias células; a última metade só enche em 100%. O traço (`┼`, ou `┿` e `┽` sobre a parte grossa) é onde a cota estaria agora em um ritmo constante: pelo relógio na janela de 5 horas, e pelas suas horas na semana, depois que o mod contou uma semana delas, para um fim de semana à frente não parecer sobra. O contexto não tem esse traço. |
| `5h` | Uso da janela de cota de 5 horas. Uma que ninguém usou ainda não tem fim, e diz, onde há espaço, que começa na próxima mensagem. |
| `7d` | Uso da janela de cota semanal. |
| `Limite` | Uso do limite de gasto que um gateway do Claude define para a conta, pela estimativa do próprio gateway. Só aparece para quem usa um gateway. |
| `~37%` | Um número que ninguém leu na última hora, ou um `~0%` depois de uma renovação que chegou sem nenhuma sessão trabalhando. A cota é da conta inteira, então o valor real pode ser maior: o `⚠` pode ficar, e o `◌` some. Em uma sessão recém-aberta, os últimos números lidos por outra aparecem esmaecidos, com um `~` e o horário em que cada janela renova, até a primeira resposta da nova: o da janela de 5 horas por uma hora depois de lido, o da semana por um dia. Eles não abrem linhas, e podem ser de outra conta, se você usa mais de uma. |
| `↑1` | A janela subiu 1 ponto percentual na última leitura. Fica em negrito quando uma resposta gastou cinco pontos ou mais das 5 horas. Aparece por um minuto; enquanto houver agentes trabalhando, soma desde que eles começaram. A cota é da conta inteira, então outras sessões abertas também contam. |
| `×2` | Agentes trabalhando agora, de um workflow ou da ferramenta Agent. O ícone se move enquanto houver algum. A partir de um minuto vem há quanto tempo o primeiro deles trabalha, como `×2 5m`, com um `~` quando ninguém o viu começar; em terminal estreito isso fica de fora. Em `×2 ⚠ 12m`, um deles não escreve nada há dez minutos, sem nenhum agente dele trabalhando nem um comando ainda dentro do tempo limite; está no mesmo passo há doze. |
| `▪1 7m` | O que roda em segundo plano sem um agente para acompanhar (comandos, monitores, workflows entre um agente e outro e chamadas à ferramenta de um servidor), e há quanto tempo o primeiro deles. Aparece também em repouso. Ao lado de agentes aparece só a contagem. |
| `✗1` | Agentes que falharam desde a sua última mensagem. Some quando você envia a próxima. |
| `… 45s`, `Read 12s` | Um dos dois, enquanto uma resposta demora. `… 45s`: há um pedido aberto e nada chega dele há esse tempo, a partir de 30 segundos, e com cor a partir de três minutos: um modelo pode pensar por um bom tempo sem que nada seja informado. Com as animações desligadas, isso é olhado uma vez por minuto, e dito a partir de um minuto e meio. `Read 12s`: a ferramenta que a resposta espera, a partir de 5 segundos, sem contar o tempo de uma permissão; com ferramentas diferentes ao mesmo tempo é `ferramentas 12s`, porque nada diz qual ainda está rodando. Não vale para agentes, que têm a sua contagem, nem para o que espera por você. Ao lado de agentes, fica só no painel. Só aparece onde cabe ao lado de todo o resto, então um terminal estreito em geral não o mostra. Com as animações desligadas, é só o nome no primeiro minuto. |
| `⇄` | Outra sessão desta máquina está trabalhando nesta mesma pasta. Duas pastas de mesmo nome não são confundidas. |
| `◆ storefront`, `✗ storefront`, `✓ storefront` | Outra sessão desta máquina, pelo nome da pasta do projeto, e do worktree quando houver, com algo para você. `◆`: ela espera até você responder a uma pergunta ou a um pedido de permissão. `✗`: uma resposta dela falhou, na última meia hora. `✓`: ela terminou com você em outro lugar, na última meia hora, e você ainda não voltou a ela; fica aceso, sem cor de alerta. Uma que continua sozinha, com um `/loop`, uma tarefa que se repete, um monitor ou um workflow, não terminou. A faixa mostra um tipo por vez, o mais urgente, nessa ordem; havendo várias desse tipo, o número delas, como `◆2`, ou, no `✗`, o nome da primeira e quantas mais, como `✗ storefront +1`, porque `✗1` sozinho é um agente desta sessão: as linhas de [o que está rodando](#o-que-está-rodando) dizem quais. Depois do nome, ou do número, há quanto tempo espera a que espera há mais tempo, a partir de um minuto. Leva alguns segundos para aparecer, ou uns dez quando nenhuma outra sessão trabalhou no último minuto. Com a cota esgotada, uma falha aparece só nas linhas. O mesmo vale para o `✗` e o `✓` de outra sessão enquanto um agente desta falhou: o `✗1` é o mais próximo deles. Uma sessão que a cota parou continua sozinha quando ela volta; a que ainda estiver parada cinco minutos depois conta aqui, por meia hora. Se você estava em outro lugar, quem diz é o foco do terminal daquela sessão; quando o terminal não diz, só uma resposta que passou de um minuto depois da última vez em que você escreveu, respondeu ou abriu as linhas ali conta como terminada com você ausente, e o `✓` dela sai depois de dez minutos. |
| `23:30`, `Qui`, `40 min` | Quando a janela renova, no seu horário local: os minutos que faltam na última hora, o horário em até doze horas, e só o dia além disso. Ao lado de um `⚠` vem com um `↺` antes, para não se confundir com o horário em que a cota acaba, e também com a hora quando os dois caem no mesmo dia. Com a cota esgotada, o `↺` e o momento completo dizem até quando, em contagem regressiva nos últimos cinco minutos; com as duas janelas esgotadas, só a que volta por último diz isso. Com créditos de uso ligados, o trabalho continua além dela e é cobrado. |
| `⚠ acaba Qua 13:00` | No ritmo atual, a janela acaba nesse horário, antes de renovar. Com o `↺` ao lado, você vê por quanto tempo ficaria sem cota. Na última hora diz em quantos minutos, e a mais de seis horas de distância, só o dia da semana. Na janela de 5 horas, o que os últimos vinte minutos gastaram também conta, para você saber a tempo de um disparo de agentes. A semanal avisa mais tarde, porque noites e folgas diminuem o ritmo, e depois que o mod contou uma semana das suas horas ela também se guia por elas: um fim de semana à frente não conta como trabalho, nem um que já acabou como começo lento. Depois de três dias ou mais quase sem uso, ela deixa as suas horas de lado por alguns dias. A semanal também leva em conta o que o último dia gastou: quando outro dia igual esgotaria a semana bem antes de renovar, ela avisa, para você saber a tempo de um dia de muitos agentes, mesmo depois de o limite ser zerado no meio da semana. Essa parte não avisa antes de uma folga, quando, pelas suas horas, as próximas vinte e quatro têm menos de uma hora de trabalho, desde que a semana caminhe para terminar abaixo de 90%. Depois de contada uma semana das suas horas, a semanal não cita um horário em que você não trabalha: uma estimativa que cai de noite ou numa folga passa para a sua próxima hora de trabalho, como na semana anterior, e quando não há mais nenhuma antes de renovar ela mostra só o dia. Quando você está trabalhando agora e faltam duas horas ou menos, o horário fica como está. |
| `◌ vão sobrar ~45%` | No ritmo atual, essa parte da cota semanal ainda estará sem uso quando a janela renovar, e ela não acumula. Aparece no último dia e meio, a partir de 25%. Antes de uma folga aparece mais cedo: nos últimos três dias e meio, quando, pelas suas horas, restam três horas de trabalho ou menos antes de renovar. |
| `◷ cache 0:45` | O cache do prompt expira em 45 segundos. Aparece no último minuto, com 50k tokens ou mais em jogo; o de um cache que dura uma hora, com 100k ou mais, aparece a partir de cinco minutos, e com cor no último: um pedido feito depois que ele expira gasta mais cota. Onde há espaço, mostra quantos: `0:45 · 152k`. |
| `❄ cache 152k` | A sua próxima mensagem grava esses tokens no cache de novo: o cache do prompt expirou, você escolheu outro modelo no meio da conversa, ou o modo de planejamento muda qual vem a seguir, e cada modelo tem o seu próprio cache. Aparece a partir de 50k tokens, até você enviar uma mensagem; o que expirou, em uma sessão que ficou aberta ou em uma conversa que você retomou. Sai quando você volta ao modelo que gravou o cache, e não aparece para um que respondeu nos últimos pedidos, que ainda tem a maior parte da conversa. Depois de um `/rewind`, não conta mais do que a conversa ainda tem. Com `opusplan`, ou `haiku`, é o modo de permissão que diz qual modelo vem a seguir: o sinal acompanha a entrada e a saída do modo de planejamento onde o Claude Code as informa a um mod, e não aparece onde não dá para saber. Acima de 200k tokens, o `opusplan` manda o modo de planejamento para o Sonnet também, então ali nada muda. |
| `☾ 14:30` | Esta sessão vai acordar sozinha nesse horário, por um `/loop` ou uma tarefa que você agendou. Aparece enquanto ela está em repouso, com um `~` quando se repete, porque nesse caso ela pode começar até meia hora depois: passado um minuto do horário, diz de quanto é o atraso, como `+4m`. Um `❄` depois dele quer dizer que o cache do prompt, de 50k tokens ou mais, já terá expirado. Depois de um `/resume`, volta quando o próximo turno termina. |
| `Ctx` | Quanto da janela de contexto está ocupado, e a contagem de tokens. Usa a mesma janela que o `/context`, que pode ser menor que a do modelo. Quando a conversa passa mais de um décimo dela, o Claude Code está usando uma janela maior, e a faixa mede contra a do modelo. Durante a resposta, a contagem sobe ao vivo: é estimada pelo texto que chega (com um `~` enquanto for estimativa) e corrigida com o valor exato ao fim de cada pedido ao modelo, então inclui a última resposta. Logo depois de uma compactação, de um `/rewind` ou de um `/resume`, o `~` também marca uma estimativa, até a próxima resposta trazer a medida. A partir da metade, o `┤` na linha é onde a conversa será compactada. `compactando 25s` diz há quanto tempo dura uma compactação. |
| `↓17k` | Tokens que faltam para a compactação automática, que acontece antes de a janela encher. `~2 turnos` é quantos ainda cabem pelo que os últimos cinco acrescentaram, depois que três já disseram. Substitui a contagem de tokens quando resta um décimo da janela, ou quando o último turno acrescentou mais do que o que resta: nesse caso, com um `⚠` antes. |

Uma janela de cota chega ao primeiro nível em 70% quando é usada mais depressa do que o tempo passa, e ao segundo em 90%; o `Limite`, de duração desconhecida, chega ao primeiro em 70% de qualquer modo. O contexto também, e ao segundo em 90% ou cinco pontos antes da compactação automática, o que vier primeiro. Quem está em um nível tem o número em negrito. O primeiro nível de uma cota não tem cor enquanto o ritmo não a faz acabar antes: 80% com 79% da semana passada não pede nada de você.

O que ganha a cor, do mais urgente ao menos: uma cota esgotada, uma resposta desta sessão que falhou, outra sessão que espera por você ou falhou, um contexto prestes a ser compactado, a cota que acaba primeiro ou passou de 90%, um agente que parece travado, um modelo calado há três minutos, um agente que falhou, o que estiver no primeiro nível, um cache prestes a expirar, uma semana que vai sobrar e um cache que expirou. Os dois níveis são amarelo e vermelho, e os dois últimos usam a cor suave que o seu tema tem para sugestões. Nenhum sinal depende só da cor, nem de distinguir verde de vermelho: o que importa tem um símbolo ou um número em negrito, e cor onde o resto não tem nenhuma. A sessão tem números de cota próprios depois da primeira resposta; uma conta sem cota de plano não mostra nenhum. Uma janela que renova enquanto você está fora volta a `~0%` naquele momento.

A cota é a mesma para todas as sessões abertas nesta máquina. Quando uma delas recebe um número novo, as outras acompanham em até 30 segundos, desde que estejam na mesma conta.

Em terminal estreito, os itens primeiro se aproximam; em seguida a faixa esconde o `☾`, depois os tokens e as palavras; aí as barras encurtam, e em seguida sai o horário de renovação da semana, depois o das 5 horas, depois o nome ao lado do `◆`, depois as barras, depois o `↑` e por fim o `↺` ao lado de um `⚠`, o da semana antes do das 5 horas. A ferramenta em uso e o tempo dos agentes só aparecem onde cabem ao lado de tudo isso: nada sai por causa deles, a não ser o espaço mais folgado. O que avisa sempre fica, com menos palavras: `⚠ 13:00`, `◌ ~45%`, `◷ 0:45`, `❄ 152k`, `⚠ ↓8k`, `◆1`, `✗ storefront` e o `↺` de uma cota esgotada. Onde nem isso cabe em uma linha, a faixa usa uma segunda.

</details>

## Ver mais

Estes itens se abrem em linhas embaixo da faixa. Clique em um deles ou use o atalho no prompt, mesmo no meio de uma frase; repita para fechar. As linhas ficam abertas e acompanham o que acontece; `/clear`, `/rewind`, `/resume` e `/cockpit off` também as fecham, e as do que está rodando se fecham sozinhas quando não há mais nada para mostrar. O que os agentes da sua última mensagem consumiram conta como algo para mostrar: com essa linha ali, elas ficam até a sua próxima mensagem. O seu rascunho fica como está.

| Clique | Atalho | Mostra |
| --- | --- | --- |
| O modelo e o que está ao lado dele (`×2`, `▪1`, `✗1`, `⇄`, e o `◆`, `✗` ou `✓` de outra sessão), ou `☾` | `ctrl+x`, depois `j` | O que está rodando |
| `Ctx`, `◷` ou `❄` | `ctrl+x`, depois `l` | O que enche o contexto |
| `5h` ou `7d` | `ctrl+x`, depois `u` | O que cada modelo usou |

São até quatorze linhas do que está rodando, dez do que cada modelo usou, ou sete do que enche o contexto, e menos em um terminal baixo. Os atalhos requerem o Claude Code 2.1.337 ou mais recente e não fazem nada se você já os usa para outra coisa. O clique funciona onde o Claude Code controla o mouse, que é o modo de tela cheia: `/tui` diz em que modo você está, e `/tui fullscreen` muda para ele.

### O que está rodando

```
✻ Opus 5.5 ×2 9m ▪1 ✗1 ◆ storefront 12m ◑    5h ━╾┼─── 23% ↑3 04:30    7d ━━╾┼── 40% Qui    Ctx ━━╾─── 40%

  esta sessão · esta mensagem · 474k novos

  ◆ storefront                  Opus 5.5    pede permissão                     12m
  ✗ Check:api                   Haiku 5.5   falhou 14:32                        2m    12k

  ⚠ Review:types                Opus 5.5    Bash  Run unit tests · 6m           9m    84k
  ✶ Esta sessão                 Opus 5.5    Read  work.ts                      11m    96k
  ▪ Review-loop                             workflow 4/5                        9m
    ✓ Look                                  4/4                                 5m   212k
      Check                                 0/1
      ✶ Review:tests            Haiku 5.5   pensando                            4m    52k
      Sum up
  ▪ Local dev server                        shell                              22m
  ▸ tools                       Sonnet 5.5  Edit  search.ts                     4m
  ✓ 5 de 8 agentes terminaram                                                        230k
    ✓ Read the API              Haiku 5.5   terminou 14:33                      1m    18k
```

`✶` agentes e, como `Esta sessão`, a conversa enquanto responde; `▪` o que roda em segundo plano; `✗` o que falhou; `✓` o que acabou de terminar; `◆` outra sessão que espera por você, e `▸` uma trabalhando. O que está recuado faz parte da linha de cima.

<details>
<summary>Como ler estas linhas</summary>

- A primeira linha diz o que a sua última mensagem consumiu, incluindo os agentes que ela iniciou: `esta mensagem` enquanto eles ainda trabalham nela, `última mensagem` depois. Com outras sessões nas linhas, ela começa com `esta sessão`, porque o número é só desta. Ela conta o que está rodando, aqui e nas outras sessões, só quando alguma coisa não tem linha: do contrário as próprias linhas são a contagem. `novos` é o que os modelos leram pela primeira vez ou escreveram; `refeitos no cache`, a partir de 50k, o que já tinha sido enviado e precisou ser enviado de novo porque o cache se perdeu. O que veio do cache não aparece: é de longe o maior número, e não pede nada de você. Onde não cabe tudo, saem primeiro os `refeitos no cache`, e então tudo isso: nenhum número é cortado.
- As linhas vêm na ordem do que pedem de você: as sessões que esperam por você, as que falharam, o que falhou aqui e as sessões que terminaram; depois o que está rodando, primeiro o que parece travado, em seguida esta sessão, os workflows com as suas fases e os seus agentes recuados, os outros agentes, comandos, monitores, despertares e as outras sessões trabalhando; e por último o que acabou de terminar aqui. O que está vivo fica aceso, e o que acabou ou só espera fica esmaecido.
- `✶` um agente trabalhando ou, como `Esta sessão`, a conversa enquanto responde: o ícone respira. Depois, o modelo, a ferramenta em uso, há quanto tempo trabalha e os seus tokens novos. `(+2)` quer dizer que ele pediu mais duas ferramentas de uma vez.
- `· 6m`: há quanto tempo ele está nesse mesmo passo, a partir de um minuto. Depois de cinco minutos sem escrever nada, o ícone de um agente vira um `⚠` e ele sobe na lista, porque pode estar travado ou esperando por você. Um que roda um comando tem até um minuto depois do tempo limite que recebeu, quando isso vem mais tarde, e um que espera por um agente dele não é marcado.
- `▪` um shell em segundo plano, um monitor, um workflow ou a chamada à ferramenta de um servidor que segue em segundo plano, que aparece quando um turno termina, com os nomes do servidor e da ferramenta. Um workflow tem os seus agentes recuados embaixo dele e diz quantos dos que começaram já terminaram (`1/3`); um que você pausou sai da faixa alguns segundos depois, e a linha dele diz `workflow · em pausa` até a sua próxima mensagem ser respondida, quando o Claude Code deixa de listá-lo; um monitor só espera, e vem por último, esmaecido, embora o `▪` da faixa o conte. `~7m`: ninguém aqui o viu começar, e esse é o tempo desde que se sabe dele. O Claude Code passa para segundo plano o comando que estoura o tempo limite, então pode haver um ali sem você ter pedido. Carregado em uma sessão já aberta, como depois de instalar, o mod fica sabendo do que já rodava quando o próximo turno termina.
- Um workflow com mais de uma fase as tem embaixo dele, na ordem do script: `✓ Look 4/4`, uma que acabou, em uma linha só, com o tempo que levou e os tokens novos de todos os seus agentes; a fase atual, com os agentes dela recuados; e só pelo nome, apagada, uma que ainda não começou. O `✓` vem quando uma fase seguinte começa, porque até ali podem vir mais agentes. O Claude Code não diz a um mod de qual fase é um agente: isso é lido no script que o Claude escreveu para o workflow, pelos nomes que ele dá aos agentes. Quando isso deixa alguma dúvida, como com nomes montados durante a execução, um script chamado pelo nome ou pelo arquivo, ou um workflow retomado, os agentes ficam embaixo do workflow, sem fases.
- `✗` o que falhou desde a sua última mensagem.
- `☾` quando esta sessão vai acordar sozinha, e se isso se repete. O que será pedido a ela não aparece. `☾ 2 artifacts`: o Claude Code observa essa quantidade de páginas que esta sessão publicou ou editou, e um comentário enviado ao Claude a partir de uma delas acorda a sessão. A observação não é trabalho da sessão: a faixa não a conta, e as outras sessões não ficam sabendo.
- `✓` o que terminou bem no último minuto ou, embaixo de um workflow ainda rodando, uma fase dele que acabou.
- `✓ 4 de 5 agentes terminaram`, quando um agente da sua última mensagem já saiu da linha dele: todos os que acabaram, com os tokens novos que consumiram, e embaixo os que terminaram no último minuto. Um que foi parado não conta como terminado, embora os tokens dele estejam no número, e um que falhou mantém a sua própria linha. Quando a conversa não tem linha própria, uma linha `Esta sessão` abaixo tem o resto, para que o número da primeira linha possa ser acompanhado nelas. Um agente que começou antes da sua mensagem tem na linha dele tudo o que consumiu desde que começou. É das primeiras a sair, com o resto do que já acabou.
- Sem nada para mostrar, as linhas se fecham sozinhas depois de alguns segundos. Com `✓ 4 de 5 agentes terminaram` ali, elas ficam, até a sua próxima mensagem ou até você fechá-las.
- **Outras sessões** abertas nesta máquina, pelo nome da pasta do projeto, e uma em um worktree do Claude Code como `storefront/checkout`, o projeto e o worktree (a faixa fica só com o worktree quando os dois não cabem): `▸` trabalhando, com a ferramenta em uso e o arquivo em que ela está, e embaixo da linha dela cada workflow com os seus agentes, os outros agentes e o que roda em segundo plano, pelo nome. Quando nem tudo isso tem linha, a própria linha dela diz quantos agentes, workflows e comandos tem (`×7 ▪1` com pouco espaço). Uma que só tem um comando, um monitor ou um workflow rodando está trabalhando enquanto ele rodar. Um workflow vai pelo nome quando é uma palavra só, como `review-loop`, e como `workflow` quando não é; `◆` parada até você responder, dizendo `pede permissão` ou `espera sua resposta`, ou `esperando você` quando não se sabe qual; `✗` parada por uma resposta que falhou, até você pedir algo a ela de novo, ou pela cota, dizendo `sem cota até` e o horário em que ela volta; `✓` terminou com você em outro lugar, por meia hora, ou dez minutos quando o terminal não diz se você está lá, ou até você voltar a ela. O trabalho desta sessão também tem `✗` e `✓`, então os de outra dizem `outra sessão`, e deixam o horário de fora onde os dois não cabem. As que estão em repouso não aparecem. A novidade leva alguns segundos, uns dez para a primeira sessão a trabalhar depois de um minuto parado, e uma sessão encerrada à força some depois de pouco mais de um minuto. Elas precisam deste mod na versão 0.8.0 ou mais recente, o `✓` e o que é pedido precisam da 0.22.0 dos dois lados, e o que fica embaixo da linha dela, da 0.25.0.
- Quando não cabe tudo, o que está recuado sob outra linha sai primeiro: os agentes das outras sessões, depois as fases dos workflows daqui que acabaram ou ainda não começaram, depois a fase atual, depois os agentes deles, depois o resto que as outras sessões rodam. Um workflow diz a fase atual quando ela não tem linha, como `workflow 4/5 · Check 0/1`, e quantos dos seus agentes não aparecem, como `· +2`, e a linha de outra sessão tem os números dela.
- `+7`: quantos não couberam. As sessões que esperam por você ficam, e sempre fica algo do que está rodando; depois vêm três das que falharam ou terminaram, duas das outras sessões que trabalham e o resto do que está rodando. `Esta sessão` é a primeira a ceder a linha quando há outro trabalho, e não entra nesse número.

Um terminal estreito deixa de mostrar primeiro o modelo, depois os tokens, depois há quanto tempo cada um trabalha. Os tokens de um agente são os novos desde que ele começou, e os de `Esta sessão` os novos desde a sua última mensagem: lidos pela primeira vez ou escritos, sem o que foi relido do cache, então dá para somá-los. Os de uma fase que acabou são a soma dos seus agentes, e não algo a mais ao lado deles. Ficam em negrito quando um está bem acima dos outros. Vêm dos pedidos que já terminaram, então um que foi parado ou falhou não está neles, e não são uma fatia da cota.

</details>

### O que enche o contexto

```
✻ Opus 5.5 ◑    5h ━╾┼─── 23% 04:30    7d ━━╾┼── 40% Qui    Ctx ━━━╾─┤ 62% 248,0k/400k

  ░░░▒▒▓▓▓▓▓███████████████·········┆·····  ↓~92k

  █ ferramentas  ~150k  ↑38k  Read ~96k ↑31k · Bash ~31k · Grep ~12k
  ▓ mensagens     ~46k  ↑4k
  ▒ anexos        ~20k
  ░ fixo          ~32k        System tools ~14k · Memory files ~9k
  ❄ cache refeito há 2m: 238k · mudou o esforço
```

O total é medido e as partes são estimativas; `┆` é onde a compactação automática acontece.

<details>
<summary>Como ler estas linhas</summary>

- **ferramentas**: chamadas de ferramentas e seus resultados, com as que mais ocupam.
- **mensagens**: o que você e o Claude escreveram.
- **anexos**: o que o Claude Code acrescenta à conversa, como arquivos e lembretes.
- **fixo**: já está lá antes de a conversa começar: prompt de sistema, ferramentas, skills, arquivos de memória. A compactação não o diminui. Os nomes são os que o `/context` usa.
- `┆`: onde a compactação automática acontece, e `↓` quantos tokens faltam para ela.
- `↑38k`: quanto uma parte cresceu desde que a resposta começou, a partir de 1k tokens, em qualquer momento em que você abra as linhas. Ao lado das ferramentas, vem primeiro a que mais trouxe desde então, com quanto foi.
- `❄ cache refeito há 2m: 238k`: na sua última mensagem o cache da conversa precisou ser gravado de novo, com 50k tokens ou mais. Quando o Claude Code supõe que foi uma mudança de esforço, de modelo ou de ferramentas, a linha diz qual.
- `>200k  o modo de planejamento usa o Sonnet`: a configuração é `opusplan`, o modo de planejamento está ligado e a conversa passou de 200k tokens: os pedidos vão para o Sonnet, embora o Claude Code ainda diga Opus. Para planejar com o Opus, faça antes um `/compact`. Aparece onde o Claude Code avisa um mod da entrada no modo de planejamento.
- Com menos linhas, sai primeiro a parte fixa, depois os anexos, depois a linha do modo de planejamento e por fim a do cache.

O total é medido. As partes são estimativas do próprio Claude Code, ajustadas para que juntas formem o total, com cada imagem contada como cerca de 1,5k tokens: o Claude Code as estima pelo tamanho do arquivo, o que pode dar cem vezes mais. Durante um turno, o que chega vai sendo somado: o que você e o Claude escreveram entra em mensagens, e o resto, em ferramentas. O fim do turno corrige.

</details>

### O que cada modelo usou

```
✻ Opus 5.5 ◑    5h ━━─┼── 37% 04:30    7d ━━╾┼── 42% Qui    Ctx ━───── 13% 50,6k/400k

  tokens por modelo desde Dom 11:09, nesta máquina

                 5h              7d
  ✶ Opus 5.5     ━━━━━─  310k    ━━╾───  4,2M    ↑12k
    Fable 5.2    ──────     0    ━━╾───    2M
    Haiku 5.5    ━─────  134k    ━─────  900k
```

Os tokens lidos pela primeira vez ou escritos, por todas as sessões desta máquina, em cada janela da cota. A ordem e as barras vão pelo peso, como o `/usage` o conta, e `↑12k` é o que um modelo acabou de ganhar. Quanto da cota já foi usado, o ritmo e a renovação estão na faixa, logo acima. Nada disso é uma fatia da cota.

<details>
<summary>Como ler estas linhas</summary>

A cota chega como um número só para a conta inteira, sem dizer qual modelo gastou. Por isso, cada sessão anota os tokens dos próprios pedidos, incluindo os dos agentes e os das compactações, e as linhas somam todas as sessões desta máquina, abertas ou já fechadas.

- Os números são o que cada modelo leu pela primeira vez ou escreveu. A barra é a parte dele no que esta máquina usou naquela janela, pelo peso, como o Claude Code conta para dizer no `/usage` em que o seu uso foi gasto: em relação a um token relido do cache do prompt, um lido pela primeira vez pesa 10, um gravado no cache 12,5 e um que o modelo escreve 50, e a família multiplica isso: Haiku por 1, Opus por 5, Fable por 10, Sonnet e qualquer outra por 3. As linhas seguem essa ordem, então um modelo pode vir primeiro com menos tokens, e um que está sozinho ali não tem barra. Uma janela que guarda o que uma versão mais antiga do cockpit gravou vai pelos tokens: por até uma semana depois de atualizar, ou enquanto uma sessão ainda roda a anterior.
- O modelo desta sessão aparece em negrito e os outros, esmaecidos, e um modelo trabalhando agora, na conversa ou num agente, respira ao lado do nome, como o ícone da faixa. As linhas acompanham cada pedido assim que ele termina, da conversa ou de um agente. `↑12k` é o que um modelo ganhou na última leva de trabalho, e some um minuto depois do último pedido dele. Trocar de modelo faz o novo gravar a conversa inteira no cache dele, o que aparece como um `↑` grande.
- Nada disso é uma fatia da cota: a Anthropic não diz como um plano conta esses tokens.
- Ficam de fora outras máquinas, os aplicativos do Claude, sessões sem este mod, os pedidos pequenos que o Claude Code faz para si, como o de um título, e tudo o que veio antes de ele ser instalado ou atualizado para a 0.7.0. As sessões de outra conta nesta máquina entram. A primeira linha diz desde quando ele conta.

</details>

## Configurações

| O quê | Como | Padrão |
| --- | --- | --- |
| Idioma da faixa | `/plugin configure cockpit@cockpit`, `language` | `auto` |
| Símbolos, para uma fonte que não tem os de sempre | `/plugin configure cockpit@cockpit`, `symbols` | `usual` |
| Animações | `/plugin configure cockpit@cockpit`, `animations` | ligadas |
| Avisos sobre a cota e o contexto | `/plugin configure cockpit@cockpit`, `alerts` | ligados |
| A própria faixa | `/cockpit off`, `/cockpit on` | ligada |
| Um passeio pela faixa | `/cockpit demo` | |

As quatro primeiras também estão no `/config`: digite `cockpit` ali. A mudança vale na hora, também nas janelas já abertas.

<details>
<summary>Idioma</summary>

English, Português (Brasil), Español, Français, Deutsch, 日本語, 简体中文 e 한국어.

O padrão, `auto`, segue o idioma configurado no Claude Code, depois o do sistema (`LC_ALL`, `LC_MESSAGES` ou `LANG`, que o Windows não define) e por fim o inglês. Para escolher um só para a faixa, rode `/plugin configure cockpit@cockpit`.

</details>

<details>
<summary>Símbolos</summary>

Com `symbols` em `plain`, cada sinal é desenhado com um caractere de qualquer teclado, da mesma largura:

| De sempre | Simples | De sempre | Simples |
| --- | --- | --- | --- |
| `━╾─` | `==-` | `◆` | `?` |
| `┼ ┤ ┆` | <code>&#124;</code> | `✗` | `X` |
| `✻` | `*` | `✓` | `v` |
| `✶` | `+` | `◌` | `o` |
| `◔ ◑ ◕ ● ◉` | `1 2 3 4 5` | `◷` | `&` |
| `⚠` | `!` | `❄` | `#` |
| `↺` | `@` | `☾` | `z` |
| `↑ ↓` | `^ v` | `⇄` | `=` |
| `▪ ▸` | `_ >` | `× · …` | `x . ~` |

</details>

<details>
<summary>Ligar e desligar</summary>

`/cockpit off` esconde a faixa, os avisos e os atalhos. `/cockpit on` traz tudo de volta, e `/cockpit` sozinho não muda nada: diz se a faixa está ligada, o que mais dá para digitar e, em um terminal com a faixa ligada, os atalhos das linhas. A escolha fica guardada para as próximas sessões, e as abertas acompanham em até 30 segundos. O mod continua contando os tokens e avisando as outras sessões sobre esta; para parar isso também, desative o plugin em `/plugin`.

`/cockpit demo` mostra na faixa 45 segundos de números de exemplo, com uma linha embaixo dizendo o que cada cena mostra: a faixa em repouso, uma resposta em andamento e o fim dela, o aviso de ritmo, a cota esgotada, uma janela que renova com um comando ainda rodando, a cota que ficaria sem uso, o cache, o contexto perto da compactação, outras sessões que esperam, falharam ou terminaram, as linhas do que está rodando, do que enche o contexto e do que cada modelo usou, uma sessão que vai acordar sozinha, e uma troca de modelo. Em um aplicativo, onde não há linhas para abrir e o `Esc` não chega até ela, essas cenas ficam de fora e ela leva meio minuto. `▶ demo 0:42` fica na faixa enquanto isso. Termina sozinha, com `Esc`, com `/cockpit demo` de novo, com `/cockpit off` ou quando você envia uma mensagem. Nada da demo é gravado nem mostrado às outras sessões, e os números da sua sessão continuam guardados e voltam como estavam.

</details>

<details>
<summary>Alertas</summary>

O Claude Code mostra um aviso curto, e uma luz atravessa o item uma vez, quando:

- o `Limite` entra em um ritmo que o esgota antes de renovar, ou a janela de 5 horas entra nesse ritmo e já teve metade usada ou acabaria em no máximo meia hora, com o horário em que isso aconteceria. O `⚠` da faixa não espera por isso;
- uma janela de cota passa de 70% antes da hora, ou passa de 90%, quando o aviso da de 5 horas diz também a que horas ela acabaria;
- o contexto passa de 70%, ou do seu nível de erro.

Na primeira vez que um sinal aparece nesta máquina, um aviso diz uma vez o que ele quer dizer, um de cada vez e enquanto nada está sendo respondido.

Cada um é dado uma vez. Com várias sessões abertas, um aviso de cota é dado uma vez só para todas: por aquela em que você está, quando o terminal diz qual é, ou pela que recebeu o número. Uma sessão recém-aberta também avisa, se nenhuma outra avisou. Para desligar, rode `/plugin configure cockpit@cockpit` e defina `alerts` como false.

</details>

<details>
<summary>Animações</summary>

Enquanto o Claude trabalha, o ícone respira, com cor: ele se desenha sozinho, na sua única célula, sem redesenhar o resto da faixa. A contagem do contexto sobe no máximo uma vez por segundo, e a ferramenta em uso conta os seus segundos. Uma cota lida mostra o número novo na hora, e só a barra desliza até ele; a barra do contexto desce para o novo nível depois de uma compactação. Uma luz atravessa um item uma vez, em pouco mais de um segundo, quando ele vira um aviso, quando a sua janela acaba de renovar e quando outra sessão passa a ter algo para você, mas só uma vez em dez minutos para a que termina rodada após rodada. Nada se move enquanto nada está rodando, exceto no último minuto do cache do prompt, nos minutos da última hora antes de renovar, nos tempos das linhas que você deixou abertas e em um número de cota que muda: o que outra sessão leu, ou o de uma janela que renova. Para desligar todas as animações, rode `/plugin configure cockpit@cockpit` e defina `animations` como false. Os números continuam mudando: o ícone ao trabalhar é um `✶` parado, o contexto é contado uma vez a cada pedido ao modelo, a contagem do cache a cada 15 segundos, e a ferramenta em uso mostra o tempo a partir de um minuto. Com um leitor de tela ligado, com o Reduce motion ligado no `/config` do Claude Code ou em um aplicativo, as animações já ficam desligadas. Quando é o próprio Mac que pede menos movimento, o ícone fica parado.

Para um leitor de tela, a faixa é escrita em palavras, sem linhas nem símbolos: `Opus 5.5, esforço alto, respondendo, Read 12s. 5h 62%, acaba 22:43, renova 00:35. Ctx 25%, 100,0k/400k.`

</details>

## O que o mod lê e o que não faz

Ele informa, e mais nada:

- Não acessa a rede, não executa comandos e não mexe nos seus arquivos.
- Não aprova, bloqueia nem altera chamadas de ferramentas, e não vê o seu rascunho.
- Enquanto o Claude trabalha, o ícone da faixa é desenhado por um pequeno módulo do próprio mod, naquela única célula. Ele roda onde o seu terminal é desenhado, e recebe os sinais, o ritmo e a cor deles, e nada mais.
- As suas palavras (prompts, comandos, buscas) nunca chegam a outra sessão. As outras sessões desta máquina ficam sabendo o nome da pasta do projeto (e do worktree, quando o Claude Code criou um), um número feito do caminho dela (que diz se duas estão na mesma pasta, e mais nada), o modelo, se ela trabalha, espera, parou ou terminou (de uma espera, se é por uma permissão ou por uma resposta, nunca de quê), e a ferramenta em uso com o nome do arquivo ou do site em que ela está. Do que ela tem rodando ao lado da conversa, ficam sabendo os nomes que as linhas dela têm: os dos agentes e dos comandos em segundo plano, que quem escreve é o Claude, o de um workflow quando é uma palavra só, e os de um servidor e da ferramenta dele. Nunca o comando, nem o que um agente está fazendo. Um agente de workflow sem nome aparece, na sua tela, com as primeiras palavras do prompt dele, como na lista do próprio Claude Code: para as outras sessões ele é só `agente`.
- O que ele guarda fica em um arquivo só do seu usuário, em `~/.claude/plugins/store/`, com o nome começando por `cockpit_cockpit`: números, identificadores de sessão e a linha para as outras sessões, o único lugar com o nome da pasta de um projeto e do worktree dele. Desinstalar o plugin deixa o arquivo ali; o Claude Code o apaga quando nenhuma sessão o usa por 30 dias, e você mesmo pode apagá-lo, com as suas sessões fechadas.

O `claude plugin install` e o `claude plugin enable` podem avisar que um hook "may approve or rewrite every tool call" (pode aprovar ou reescrever qualquer chamada de ferramenta). O Claude Code diz isso de qualquer mod, porque ali não olha dentro dele; este não faz nem uma coisa nem outra. Para ver o que ele intercepta e chama, antes de instalar ou depois:

```
claude plugin marketplace add johnt1000/cockpit
claude plugin validate ~/.claude/plugins/marketplaces/cockpit/cockpit
```

Entre as chamadas não há `$.http`, `$.process` nem `$.fs`: sem rede, sem comandos, sem arquivos. Um `gating hook without .catch` é um ponto em que um mod poderia recusar algo: se este falhar ali, o Claude Code segue sem ele.

Se você achar um jeito de fazer o mod agir de outro modo, [avise em particular](SECURITY.md) (o texto está em inglês).

<details>
<summary>Tudo o que ele lê e guarda</summary>

- Pergunta ao Claude Code em que modelo a sessão está, e pede a lista de configurações, das quais usa três: o idioma, o Reduce motion e, onde o Claude Code não informa qual modelo vem a seguir, o modelo que você definiu. Percebe quando você escolhe um modelo e o nível que você dá ao `/effort`. Lê os números de cota, contexto e cache do prompt da sessão, com o palpite do Claude Code sobre por que um cache se perdeu, e as variáveis de ambiente `LC_ALL`, `LC_MESSAGES`, `LANG`, `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` e `CLAUDE_CODE_EFFORT_LEVEL`.
- Pede ao Claude Code os agentes da sessão, a cada meio minuto e quando você abre as linhas do que está rodando: quais estão trabalhando, seus nomes, seus modelos e quando começaram.
- Lê mais uma configuração, o esforço de cada modelo (`modelSettings`), quando o menu do `/effort` abre e fecha: nada mais diz o que foi escolhido ali.
- Pergunta ao Claude Code se há um leitor de tela ligado, se a sessão trabalha, espera ou está em repouso, onde ela é desenhada, o seu identificador e a pasta do projeto, e percebe quando uma configuração muda e quando um aplicativo a abre.
- Conta os caracteres da resposta enquanto ela chega, para estimar os tokens. Não guarda, altera nem envia o texto.
- Acompanha o trabalho em segundo plano: o nome e os tokens de cada agente, as ferramentas que ele pede e do que tratam (uma descrição, um nome de arquivo, uma busca), e os shells, monitores e workflows em segundo plano. Do script de um workflow, lê os títulos das fases e os nomes dos agentes, e não guarda mais nada; as fases ficam só na sua tela. Nunca mostra um comando nem um prompt, exceto o programa que um shell roda, quando ele não tem descrição, e as primeiras palavras do prompt de um agente de workflow sem nome, que ficam só na sua tela.
- Lê quando a sessão vai acordar sozinha, na lista que o Claude Code dá ao fim de cada turno. O prompt que acompanha cada despertar fica de fora.
- Percorre a conversa quando uma resposta começa e enquanto as linhas do contexto estão abertas, só para saber o tamanho das imagens, para dizer quanto cada parte cresceu. Não guarda nada dela.
- Percebe se foi a cota que parou uma resposta, para dizer às outras sessões quando esta pode continuar.
- Percebe quando você envia uma mensagem e quando uma entra na fila, para apagar o `✗`, recomeçar a contagem dos tokens e saber que uma tarefa em segundo plano terminou. As palavras de uma mensagem digitada durante uma resposta ficam na memória até a próxima começar, para saber se ela é delas; não são guardadas nem enviadas a lugar nenhum.
- Pergunta se a janela do terminal está em foco: para dar um aviso de cota na sessão em que você está, e para saber se você viu uma resposta terminar, o que decide se a sessão conta às outras que terminou.
- Usa três atalhos no prompt, `ctrl+x j`, `ctrl+x l` e `ctrl+x u`, e o `Esc` só enquanto a demo roda. Fora disso, ele percebe o `Esc` e o deixa passar: em repouso, o Claude Code pode cancelar o próximo turno de um `/loop` com essa tecla, então o `☾` desse turno sai da faixa. Não vê as outras teclas nem o seu rascunho.
- Guarda nove coisas nesse arquivo, o espaço que o Claude Code dá a cada plugin. Tudo isso continua com a faixa desligada.
  - Se a faixa está desligada.
  - A última leitura da cota, para as sessões abertas compartilharem: porcentagens, horários de renovação e quando foi lida.
  - Quais níveis da cota já foram avisados, até a janela renovar.
  - Quais sinais já foram explicados.
  - Em quanto a semana estava ao longo do último dia, para o `⚠` semanal: porcentagens, quando cada uma foi lida e quando essa semana renova.
  - Se a conta não tem cota de plano.
  - Os tokens que cada sessão usou e quanto eles pesam, sob o identificador dela, por modelo e a cada dez minutos, durante uma semana; o que passa disso sai quando uma sessão começa ou grava. Eles também dizem as horas em que você trabalha. As sessões paradas há horas são somadas em um só registro, e as que não têm ninguém ao teclado, como as do `claude -p`, gravam direto nele, para esse espaço continuar pequeno.
  - Quando começou a contá-los.
  - Só enquanto uma sessão trabalha ou espera por você, está parada por uma resposta que falhou ou terminou com você em outro lugar, uma linha para as outras sessões, sob o identificador dela: o nome da pasta do projeto, com o de um worktree do Claude Code, um número feito do caminho dela, o modelo, se ela trabalha, espera ou terminou e desde quando, se uma espera é por uma permissão ou por uma resposta, se a conversa está em um turno, quantos agentes tem, quando falhou, quando volta a cota que a parou, quando a linha foi escrita, e a ferramenta em uso com, quando houver, o nome do arquivo ou do site em que ela está. Do que ela tem rodando ao lado da conversa, até trinta itens, cada um com o tipo, o nome (o de um agente ou de um comando em segundo plano como o Claude escreveu, o programa que o comando roda quando não há, ou os nomes de um servidor e da ferramenta dele), o modelo, desde quando e, de um workflow, quantos dos seus agentes terminaram. O que a conversa ou um agente está fazendo por uma descrição ou uma busca fica só na sua tela. A linha de uma sessão encerrada à força fica até outra ser aberta.

</details>

## Compatibilidade

| Onde | O que funciona |
| --- | --- |
| No terminal, com o Claude Code 2.1.333 ou mais recente | A faixa, e as linhas de detalhe por clique no modo de tela cheia |
| No terminal, com a 2.1.337 ou mais recente | Também os atalhos |
| No aplicativo de desktop, e no VS Code com a extensão 2.1.333 ou mais recente | Só a faixa, com o ícone parado. Em uma sessão WSL do aplicativo de desktop, nada; em uma SSH, só com o cockpit instalado também naquela máquina |
| No celular e no claude.ai, pelo Remote Control | Nada ali: a faixa fica no terminal em que a sessão roda |
| `claude -p` | Nada é desenhado. Os tokens e a cota que ele lê contam para as outras sessões |

Cada mudança, e toda manhã o que está na `main`, é testada na 2.1.333 e nas versões estável e mais recente do Claude Code, no terminal. O que se diz aqui dos aplicativos vem da documentação do Claude Code: se você vir outra coisa, [conte para nós](https://github.com/johnt1000/cockpit/issues/new/choose).

Com um login Team ou Enterprise, ou em uma máquina gerenciada por uma organização, o Claude Code não entrega alguns eventos aos mods que a pessoa instala. Ali o `☾`, o `❄` de uma conversa retomada e a linha de um workflow não aparecem, e depois de um `/compact` o `Ctx` só volta a estar certo a partir da próxima resposta. Os tokens que uma compactação usa não entram na conta, e o modelo escolhido pelo atalho aparece com o próximo pedido, sem o `❄` antes. A aba **Errors** do `/plugin` diz isso: nada está quebrado.

## Solução de problemas

| O que você vê | O que fazer |
| --- | --- |
| Nenhuma faixa | Se uma linha acima do prompt diz `plugin panel hidden`, `ctrl+x ctrl+a` traz a faixa de volta. Senão, veja o `/plugin`: abaixo das abas ele nomeia os mods em uso, e **Errors** diz por que um não está. O Claude Code precisa ser o 2.1.333 ou mais recente, e `disableAllHooks`, `--safe-mode`, `--bare` ou uma organização deixam os mods de fora. Com o cockpit em uso, `/cockpit` diz se a faixa foi desligada, nesta sessão ou em outra, e `/cockpit on` a traz de volta. Ela também some enquanto o Claude Code mostra uma pesquisa de satisfação no lugar dela. |
| A faixa sem `5h` nem `7d` | A cota chega com a primeira resposta da sessão. Uma conta sem cota de plano, como a cobrada pela API, não tem o que mostrar. |
| A faixa com `7d` e sem `5h` | A sua conta não tem limite de 5 horas, como uma conta Ultra verificada: só há a semana para mostrar. |
| O Claude Code diz que o limite do Fable acabou, e a faixa não avisa nada | Em alguns planos o Fable tem um limite semanal próprio, que o Claude Code não informa aos mods. O `/usage` mostra. |
| O ícone não se move enquanto o Claude trabalha | Com as animações desligadas, com o Reduce motion, um leitor de tela ou em um aplicativo, ele é um `✶` parado. Se ficar parado sozinho num terminal, o desenho dele falhou: `/reload-plugins` o traz de volta. |
| Nenhum nome de ferramenta ao lado do modelo | Ele aparece depois de 5 segundos na mesma ferramenta, sem agentes trabalhando, e só onde cabe ao lado de todo o resto: em terminal estreito, em geral não cabe. |
| Nenhum `✓` depois de uma resposta | Não há enquanto um agente ou um workflow ainda roda, nem depois de uma resposta que você parou. |
| Outra sessão terminou e o `✓` não veio | Ela avisa quando você estava em outro lugar na hora em que ela parou, pelo foco do terminal dela; quando o terminal não diz, só conta uma resposta de um minuto ou mais. Uma que continua sozinha, como em um `/loop`, não terminou. As duas sessões precisam da 0.22.0 ou mais recente. |
| Um número com `~` antes | Na cota: ninguém o leu na última hora, a janela renovou sem ninguém trabalhando, ou a sessão é nova e mostra o que outra leu por último. A próxima resposta traz o valor real. No contexto: é uma estimativa, até um pedido trazer a medida. |
| Ainda sem o esforço ou sem `Ctx` | Também chegam com a primeira resposta. Depois de uma troca de modelo, o esforço volta com a próxima. |
| O clique não abre nada | O clique funciona no modo de tela cheia do Claude Code: rode `/tui fullscreen`, ou use os atalhos. Com um leitor de tela, e no `tmux -CC` do iTerm2, só há os atalhos. |
| O atalho não faz nada | Os atalhos precisam da 2.1.337 ou mais recente, e dão a vez ao que você tiver configurado nas mesmas teclas. Antes da primeira resposta de uma sessão nova, `ctrl+x l` e `ctrl+x u` não têm o que abrir, nem `ctrl+x u` em uma conta sem cota de plano. |
| Atualizou e nada mudou | Rode `/reload-plugins` em cada janela aberta: cada sessão carrega o mod por conta própria. |
| Os tokens por modelo parecem baixos | Eles são contados só nesta máquina, por sessões com este mod, desde o momento que a primeira linha informa. |
| As horas estão erradas | O Claude Code roda em outra máquina ou em um contêiner, e segue o relógio de lá. Acrescente `"env": { "TZ": "America/Sao_Paulo" }`, com o seu próprio fuso, ao `settings.json` dele. Os comandos que o Claude roda também recebem esse fuso. |
| Movimento demais | Defina `animations` como false em `/plugin configure cockpit@cockpit`. |
| Não sabe o que um símbolo significa | Rode `/cockpit demo`: cada cena diz o que mostra. |

Se nada disso resolver, [abra uma issue](https://github.com/johnt1000/cockpit/issues/new/choose) com a saída de `claude --version` e o que a faixa mostra.

## Desenvolvimento

```
claude plugin validate --strict ./cockpit
claude plugin test ./cockpit
```

As traduções ficam em `cockpit/hooks/i18n.ts`. Correções e novos idiomas são bem-vindos. Veja o [CONTRIBUTING](CONTRIBUTING.md), em inglês, e a [FILOSOFIA](PHILOSOPHY.pt-BR.md), que diz para que o projeto existe.

## Licença

[MIT](LICENSE)
