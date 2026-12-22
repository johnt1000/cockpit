# cockpit

Mod para o Claude Code que mostra o modelo, o esforço, a cota do plano e o uso de contexto em uma faixa acima do prompt.

[English](README.md)

![A faixa acima do prompt, com as linhas de detalhe abertas uma após a outra: o que está rodando, o que enche o contexto e o que cada modelo usou. Um desenho com números de exemplo.](.github/assets/band.pt-BR.svg)

## Instalação

Requer o Claude Code 2.1.333 ou mais recente.

```
/plugin marketplace add johnt1000/cockpit
/plugin install cockpit@cockpit
```

Depois rode `/cockpit demo` para ver, em um minuto e meio, o que a faixa pode dizer. Para atualizar mais tarde, atualize o plugin em `/plugin` e rode `/reload-plugins` em cada janela aberta. O que mudou em cada versão está no [changelog](CHANGELOG.md), em inglês.

## Como ler a faixa

```
✻ Opus 5.5 ×2  ◑ Médio  5h ▰▱▱▱▱ 10% ↺ 23:30  7d ▰▰▱▱▱ 35% ↺ Qui 21:00  Ctx ▰▰▱▱▱ 40%
```

| Item | Significado |
| --- | --- |
| `✻` | Modelo em uso. O ícone respira enquanto o modelo responde, floresce ao terminar e fica vermelho por um instante se a resposta falhar. O nome se desfaz em partículas quando você troca de modelo. O ícone e o nome ficam na cor da família do modelo. |
| `◔ ◑ ◕ ● ◉` | Nível de esforço, do baixo ao máximo. |
| `5h` | Uso da janela de cota de 5 horas. |
| `7d` | Uso da janela de cota semanal. |
| `Limite` | Uso do limite de gasto que um gateway do Claude define para a conta, pela estimativa do próprio gateway. Só aparece para quem usa um gateway. |
| `~37%` | Um número que ninguém leu na última hora, ou um `~0%` depois de uma renovação que chegou sem nenhuma sessão trabalhando. A cota é da conta inteira, então o valor real pode ser maior: o `⚠` pode ficar, e o `◌` some. Em uma sessão recém-aberta, os últimos números lidos por outra aparecem esmaecidos, com um `~`, até a primeira resposta da nova: o da janela de 5 horas por uma hora depois de lido, o da semana por um dia. Eles não abrem linhas, e podem ser de outra conta, se você usa mais de uma. |
| `↑1` | A janela subiu 1 ponto percentual na última leitura. Só fica na cor de alerta ao lado de um `⚠`. Aparece por um minuto; enquanto houver agentes trabalhando, soma desde que eles começaram. A cota é da conta inteira, então outras sessões abertas também contam. |
| `×2` | Agentes trabalhando agora, de um workflow ou da ferramenta Agent. O ícone se move enquanto houver algum. Em `×2 · 12m`, um deles não escreve nada há dez minutos, sem um agente seu trabalhando nem um comando ainda dentro do tempo limite; está no mesmo passo há doze. |
| `✗1` | Agentes que falharam desde a sua última mensagem. Some quando você envia a próxima. |
| `◆ storefront` | Outra sessão desta máquina, pelo nome da pasta do projeto, parada até você responder a uma pergunta ou a um pedido de permissão, ou por uma resposta que falhou na última meia hora. `◆2` quando há mais: as linhas de [o que está rodando](#o-que-está-rodando) dizem quais. Leva alguns segundos para aparecer. Com a cota esgotada, uma falha aparece só nas linhas. |
| `↺` | Quando a janela volta, no seu horário local. Na cor de erro, a cota acabou e só volta nesse horário; com as duas janelas esgotadas, só a que volta por último diz isso. |
| `⚠ acaba Qua 13:00` | No ritmo atual, a janela acaba nesse horário, antes de renovar. Com o `↺` ao lado, você vê por quanto tempo ficaria sem cota. A mais de um dia de distância, mostra só o dia da semana. Na janela de 5 horas, o que os últimos vinte minutos gastaram também conta, para você saber a tempo de um disparo de agentes. A semanal avisa mais tarde, porque noites e folgas diminuem o ritmo, e depois que o mod contou uma semana das suas horas ela também se guia por elas: um fim de semana à frente não conta como trabalho, nem um que já acabou como começo lento. |
| `◌ vão sobrar ~45%` | No ritmo atual, essa parte da cota semanal ainda estará sem uso quando a janela renovar, e ela não acumula. Aparece no último dia e meio, a partir de 25%. |
| `✦` | A janela acabou de renovar. Aparece por alguns segundos. |
| `◷ cache 0:45` | O cache do prompt expira em 45 segundos. Aparece só no último minuto: um pedido feito depois que ele expira gasta mais cota. Com 50k tokens ou mais em jogo, mostra quantos: `0:45 · 152k`. |
| `❄ cache 152k` | O cache do prompt expirou: a sua próxima mensagem grava esses tokens de novo no cache. Aparece a partir de 50k tokens, em uma sessão que ficou aberta ou em uma conversa que você retomou, até você enviar uma mensagem. |
| `☾ 14:30` | Esta sessão vai acordar sozinha nesse horário, por um `/loop` ou uma tarefa que você agendou. Aparece enquanto ela está em repouso, com um `~` quando se repete, porque nesse caso ela pode começar até meia hora depois. Depois de um `/resume`, volta quando o próximo turno termina. |
| `Ctx` | Quanto da janela de contexto está ocupado, e a contagem de tokens. Usa a mesma janela que o `/context`, que pode ser menor que a do modelo. Durante a resposta, a contagem sobe ao vivo: é estimada pelo texto que chega (com um `~` enquanto for estimativa) e corrigida com o valor exato ao fim de cada pedido ao modelo, então inclui a última resposta. Logo depois de uma compactação, de um `/rewind` ou de um `/resume`, o `~` também marca uma estimativa, até a próxima resposta trazer a medida. Uma barra só enche a última célula em 100%. |
| `↓17k` | Tokens que faltam para a compactação automática, que acontece antes de a janela encher. Substitui a contagem de tokens quando resta um décimo da janela, ou quando a última rodada acrescentou mais do que o que resta: nesse caso, com um `⚠` antes. |

Uma janela de cota passa para a cor de alerta em 70% quando é usada mais depressa do que o tempo passa, e para a de erro em 90%; o `Limite`, de duração desconhecida, muda em 70% de qualquer modo. O contexto também muda em 70%, e passa para a cor de erro em 90% ou cinco pontos antes da compactação automática, o que vier primeiro. A sessão tem números de cota próprios depois da primeira resposta; uma conta sem cota de plano não mostra nenhum. Uma janela que renova enquanto você está fora volta a `~0%` naquele momento.

A cota é a mesma para todas as sessões abertas nesta máquina. Quando uma delas recebe um número novo, as outras acompanham em até 30 segundos, desde que estejam na mesma conta.

Em terminal estreito, a faixa esconde primeiro o `☾`, depois os tokens e as palavras, depois os horários, depois o nome ao lado do `◆`, depois as barras e por fim o `↑`. O que avisa sempre fica, com menos palavras: `⚠ 13:00`, `◌ ~45%`, `◷ 0:45`, `❄ 152k`, `⚠ ↓8k`, `◆1` e o `↺` de uma cota esgotada.

## Ver mais

Estes itens se abrem em linhas embaixo da faixa. Clique em um deles ou use o atalho no prompt, mesmo no meio de uma frase; repita para fechar. As linhas ficam abertas até você fechar e acompanham o que acontece; `/clear`, `/rewind`, `/resume` e `/cockpit off` também as fecham. O seu rascunho fica como está.

| Clique | Atalho | Mostra |
| --- | --- | --- |
| O modelo, com `×2`, `✗1` e `◆` | `ctrl+x`, depois `j` | O que está rodando |
| `Ctx` | `ctrl+x`, depois `l` | O que enche o contexto |
| `5h` ou `7d` | `ctrl+x`, depois `u` | O que cada modelo usou |

São até sete linhas, ou dez para o que está rodando, e menos em um terminal baixo. Os atalhos requerem o Claude Code 2.1.337 ou mais recente e não fazem nada se você já os usa para outra coisa. O clique funciona onde o Claude Code controla o mouse, que é o modo de tela cheia; não funciona no modo clássico, que o tmux usa por padrão.

### O que está rodando

```
✻ Opus 5.5 ×3 ✗1 ◆ storefront  ◑ Médio  5h ▰▱▱▱▱ 23% ↑3  7d ▰▰▱▱▱ 40%  Ctx ▰▰▱▱▱ 40%

  3 agentes · 1 shell

  ✗ Check:api         Haiku 5.5   falhou 14:32                    2m    12k
  ⚠ Review:types      Opus 5.5    Bash  Run unit tests · 6m       9m    84k
  ✶ Review:tests      Haiku 5.5   pensando                        9m    52k
  ✶ Find callers      Haiku 5.5   Read  band.ts (+2)              3m    41k
  ▪ Local dev server              shell                          22m
  ✓ Read the API      Haiku 5.5   terminou 14:33                  1m    18k

  outras sessões
  ◆ storefront        Opus 5.5    esperando você                 12m
  ▸ tools             Sonnet 5.5  Edit  search.ts · 2 agentes     4m
```

- A primeira linha soma o que está rodando agora.
- `✶` um agente trabalhando: o ícone respira junto com o da faixa. Depois, o modelo, na cor da sua família, a ferramenta que ele está usando, há quanto tempo trabalha e os seus tokens. `(+2)` quer dizer que ele pediu mais duas ferramentas de uma vez.
- `· 6m`: há quanto tempo ele está nesse mesmo passo, a partir de um minuto. Depois de cinco minutos sem escrever nada, o ícone vira um `⚠` e ele sobe na lista, porque pode estar travado ou esperando por você. Um que roda um comando tem até um minuto depois do tempo limite que recebeu, quando isso vem mais tarde, e um que espera por um agente seu não é marcado.
- `▪` um shell em segundo plano, um monitor ou um workflow. O Claude Code passa para segundo plano o comando que estoura o tempo limite, então pode haver um ali sem você ter pedido.
- `✗` o que falhou desde a sua última mensagem.
- `☾` quando esta sessão vai acordar sozinha, e se isso se repete. O que será pedido a ela não aparece.
- `✓` o que terminou bem no último minuto.
- Sem nada para mostrar, as linhas se fecham sozinhas depois de alguns segundos.
- **Outras sessões** abertas nesta máquina, pelo nome da pasta do projeto, com a ferramenta em uso e o arquivo em que ela está: `▸` trabalhando, com os agentes que tem, `◆` parada até você responder a uma pergunta ou a um pedido de permissão, e `✗` parada por uma resposta que falhou, até você pedir algo a ela de novo. As que estão em repouso não aparecem. A novidade leva alguns segundos, e uma sessão encerrada à força some depois de pouco mais de um minuto. Elas precisam deste mod na versão 0.8.0 ou mais recente.
- `+7`: quantos não couberam.

Um terminal estreito deixa de mostrar primeiro o modelo. Os tokens são os do último pedido do agente mais tudo o que ele escreveu, em negrito quando um está bem acima dos outros. Servem para comparar agentes; não são a cota que cada um gastou.

### O que enche o contexto

```
✻ Opus 5.5  ◑ Médio  5h ▰▱▱▱▱ 23% ↺ 04:30  7d ▰▰▱▱▱ 40% ↺ Qui 21:00  Ctx ▰▰▰▱▱ 62% 248,0k/400k

  ░░░▒▒▓▓▓▓▓███████████████·········┆·····  ↓~92k

  █ ferramentas  ~150k  Read ~96k · Bash ~31k · Grep ~12k
  ▓ mensagens     ~46k
  ▒ anexos        ~20k
  ░ fixo          ~32k  System tools ~14k · Memory files ~9k
```

- **ferramentas**: chamadas de ferramentas e seus resultados, com as que mais ocupam.
- **mensagens**: o que você e o Claude escreveram.
- **anexos**: o que o Claude Code acrescenta à conversa, como arquivos e lembretes.
- **fixo**: já está lá antes de a conversa começar: prompt de sistema, ferramentas, skills, arquivos de memória. A compactação não o diminui. Os nomes são os que o `/context` usa.
- `┆`: onde a compactação automática acontece, e `↓` quantos tokens faltam para ela.

O total é medido. As partes são estimativas do próprio Claude Code, ajustadas para que juntas formem o total, com cada imagem contada como cerca de 1,5k tokens: o Claude Code as estima pelo tamanho do arquivo, o que pode dar cem vezes mais. Durante uma rodada, o que chega vai sendo somado: o que você e o Claude escreveram entra em mensagens, e o resto, em ferramentas. O fim da rodada corrige.

### O que cada modelo usou

```
✻ Opus 5.5  ◑ Médio  5h ▰▰▱▱▱ 37% ↺ 04:30  7d ▰▰▱▱▱ 42% ↺ Qui 21:00  Ctx ▰▱▱▱▱ 13% 50,6k/400k

  tokens por modelo desde Dom 11:09, nesta máquina

                 5h             7d
  ✶ Opus 5.5     ▰▰▰▱▱  310k    ▰▰▰▱▱  4,2M  ↑12k
    Fable 5.2    ▱▱▱▱▱     0    ▰▱▱▱▱    2M
    Haiku 5.5    ▰▰▱▱▱  134k    ▰▱▱▱▱  900k
```

A cota chega como um número só para a conta inteira, sem dizer qual modelo gastou. Por isso, cada sessão anota os tokens dos próprios pedidos, incluindo os dos agentes, e as linhas somam todas as sessões desta máquina, abertas ou já fechadas.

- Os números são o que cada modelo leu pela primeira vez ou escreveu, e a barra é a parte dele naquela janela. O que ele relê do cache do prompt fica de fora: é um volume muito maior e pesa bem menos.
- Cada família de modelos tem a sua cor, a mesma na faixa, no que está rodando, aqui e nas outras sessões: Opus laranja, Sonnet azul, Haiku verde-azulado, Fable rosa, qualquer outro cinza. O modelo desta sessão aparece em negrito, e um modelo trabalhando agora, na conversa ou num agente, respira ao lado do nome, como o ícone da faixa. As linhas acompanham cada pedido assim que ele termina, da conversa ou de um agente, e o `↑12k` é o que um modelo ganhou na última leva de trabalho; some um minuto depois do último pedido. Trocar de modelo faz o novo gravar a conversa inteira no cache dele, o que aparece como um `↑` grande.
- São tokens, não uma fatia da cota: cada modelo pesa diferente nela, e o Claude Code não informa quanto.
- Ficam de fora outras máquinas, os aplicativos do Claude, sessões sem este mod e tudo o que veio antes de ele ser instalado ou atualizado para a 0.7.0. A primeira linha diz desde quando ele conta.

## Configurações

| O quê | Como | Padrão |
| --- | --- | --- |
| Idioma da faixa | `/plugin configure cockpit@cockpit`, `language` | `auto` |
| Animações | `/plugin configure cockpit@cockpit`, `animations` | ligadas |
| Avisos sobre a cota e o contexto | `/plugin configure cockpit@cockpit`, `alerts` | ligados |
| A própria faixa | `/cockpit off`, `/cockpit on` | ligada |
| Um passeio pela faixa | `/cockpit demo` | |

## Idioma

English, Português (Brasil), Español, Français, Deutsch, 日本語, 简体中文 e 한국어.

O padrão, `auto`, segue o idioma configurado no Claude Code, depois o do sistema e por fim o inglês. Para escolher um, rode `/plugin configure cockpit@cockpit`.

## Ligar e desligar

`/cockpit off` esconde a faixa, os avisos e os atalhos. `/cockpit on` traz tudo de volta, e `/cockpit` sozinho alterna. A escolha fica guardada para as próximas sessões, e as abertas acompanham em até 30 segundos. O mod continua contando os tokens e avisando as outras sessões sobre esta; para parar isso também, desative o plugin em `/plugin`.

`/cockpit demo` mostra na faixa um minuto e meio de números de exemplo, com uma linha embaixo dizendo o que cada cena mostra: uma sessão recém-aberta, uma resposta chegando, a cota subindo pelos níveis de alerta até acabar, o aviso de ritmo, uma janela que renova, a cota que sobraria, o cache, o contexto perto da compactação, agentes trabalhando, outra sessão que espera, as linhas do que está rodando, do que enche o contexto e do que cada modelo usou, uma sessão que vai acordar sozinha, e uma troca de modelo. Em um aplicativo, onde as linhas não se abrem e o `Esc` não chega até ele, o demo deixa essas cenas de fora e leva pouco mais de um minuto. `▶ demo 0:42` fica na faixa enquanto isso. Termina sozinho, com `Esc`, com `/cockpit demo` de novo, com `/cockpit off` ou quando você envia uma mensagem. Nada do demo é gravado nem mostrado às outras sessões, e os números da sua sessão continuam guardados e voltam como estavam.

## Alertas

O Claude Code mostra um aviso curto, e o item pisca por alguns segundos, quando:

- a janela de 5 horas, ou o `Limite`, entra em um ritmo que a esgota antes de renovar, com o horário em que isso aconteceria;
- uma janela de cota passa de 70% antes da hora, ou passa de 90%;
- o contexto passa de 70%, ou do seu nível de erro.

Cada um é dado uma vez. Com várias sessões abertas, um aviso de cota é dado uma vez só para todas: por aquela em que você está, quando o terminal diz qual é, ou pela que recebeu o número. No terminal, uma sessão recém-aberta também avisa, se nenhuma outra avisou. Para desligar, rode `/plugin configure cockpit@cockpit` e defina `alerts` como false.

## Animações

Enquanto o modelo responde, a próxima célula de cada barra pisca na cor do ícone. As porcentagens e as barras sobem aos poucos, e, durante a compactação da conversa, a barra de contexto se esvazia repetidamente e depois desce para o novo nível. Nada se move enquanto o Claude Code está parado, exceto no último minuto do cache do prompt, nos tempos das linhas que você deixou abertas e em um número de cota que muda: o que outra sessão leu, ou o de uma janela que renova. Para desligar todas as animações, rode `/plugin configure cockpit@cockpit` e defina `animations` como false. Os números continuam mudando: o contexto uma vez a cada pedido ao modelo, e a contagem do cache a cada 15 segundos. Com um leitor de tela ligado, as animações já ficam desligadas.

## O que o mod lê e o que não faz

- Pede ao Claude Code a lista de configurações e guarda três delas: o modelo, o esforço e o idioma. Lê os números de cota, contexto e cache do prompt da sessão e as variáveis de ambiente `LC_ALL`, `LC_MESSAGES`, `LANG` e `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE`.
- Pergunta ao Claude Code se há um leitor de tela ligado, se a sessão trabalha, espera ou está em repouso, onde ela é desenhada, o seu identificador e a pasta do projeto, e percebe quando uma configuração muda.
- Conta os caracteres da resposta enquanto ela chega, para estimar os tokens. Não guarda, altera nem envia o texto.
- Acompanha o trabalho em segundo plano: o nome e os tokens de cada agente, as ferramentas que ele pede e do que tratam (uma descrição, um nome de arquivo, uma busca), e os shells e monitores em segundo plano. Nunca mostra um comando nem um prompt, exceto o programa que um shell roda, quando ele não tem descrição.
- Lê quando a sessão vai acordar sozinha, na lista que o Claude Code dá ao fim de cada rodada. O prompt que acompanha cada despertar fica de fora.
- Percorre a conversa enquanto as linhas do contexto estão abertas, só para saber o tamanho das imagens. Não guarda nada dela.
- Percebe quando você envia uma mensagem e quando uma entra na fila, para apagar o `✗` e saber que uma tarefa em segundo plano terminou. Não guarda nada do texto.
- Pergunta se a janela do terminal está em foco, para dar um aviso de cota na sessão em que você está.
- Usa três atalhos no prompt, `ctrl+x j`, `ctrl+x l` e `ctrl+x u`, e o `Esc` só enquanto o demo roda. Fora disso, ele percebe o `Esc` e o deixa passar: em repouso, o Claude Code pode cancelar o próximo turno de um `/loop` com essa tecla, então o `☾` desse turno sai da faixa. Não vê as outras teclas nem o seu rascunho.
- Guarda sete coisas na sua máquina, no espaço que o Claude Code dá a cada plugin. Tudo isso continua com a faixa desligada.
  - Se a faixa está desligada.
  - A última leitura da cota, para as sessões abertas compartilharem: porcentagens, horários de renovação e quando foi lida.
  - Quais níveis da cota já foram avisados, até a janela renovar.
  - Se a conta não tem cota de plano.
  - Os tokens que cada sessão usou, sob o identificador dela, por modelo e a cada dez minutos, durante uma semana; o que passa disso sai quando uma sessão começa ou grava. Eles também dizem as horas em que você trabalha. As sessões paradas há horas são somadas em um só registro, para esse espaço continuar pequeno.
  - Quando começou a contá-los.
  - Só enquanto uma sessão trabalha ou espera por você, ou está parada por uma resposta que falhou, uma linha para as outras sessões, sob o identificador dela: o nome da pasta do projeto e o modelo, se ela trabalha ou espera e desde quando, se a conversa está em uma rodada, quantos agentes tem, quando falhou, quando a linha foi escrita, e a ferramenta em uso com, quando houver, o nome do arquivo ou do site em que ela está. Descrições e buscas ficam só na sua tela. A linha de uma sessão encerrada à força fica até outra começar.
- Não acessa a rede, não executa comandos e não mexe nos seus arquivos.
- Não aprova, bloqueia nem altera chamadas de ferramentas.

Na instalação, o Claude Code pode avisar que um hook "may approve or rewrite every tool call". O aviso aparece para módulos que o instalador não analisa. Para listar o que este mod usa, rode `claude plugin validate ./cockpit`.

## Compatibilidade

| Claude Code | O que funciona |
| --- | --- |
| 2.1.333 ou mais recente | A faixa, e as linhas de detalhe por clique |
| 2.1.337 ou mais recente | Também os atalhos |

Cada mudança é testada na 2.1.333 e na 2.1.355. No terminal a faixa abre as linhas de detalhe; no aplicativo de desktop, no VS Code e no celular ela mostra só a faixa.

## Solução de problemas

| O que você vê | O que fazer |
| --- | --- |
| Nenhuma faixa | Confira a versão com `claude --version`: precisa ser a 2.1.333 ou mais recente. Rode `/cockpit on`, caso ela tenha sido desligada em outra sessão, e depois `/reload-plugins`. Ela também some enquanto o Claude Code mostra uma pesquisa no lugar dela. |
| A faixa sem `5h` nem `7d` | A cota chega com a primeira resposta da sessão. Uma conta sem cota de plano, como a cobrada pela API, não tem o que mostrar. |
| Um número com `~` antes | Na cota: ninguém o leu na última hora, a janela renovou sem ninguém trabalhando, ou a sessão é nova e mostra o que outra leu por último. A próxima resposta traz o valor real. No contexto: é uma estimativa, até um pedido trazer a medida. |
| Ainda sem `Ctx` | Também chega com a primeira resposta. |
| O clique não abre nada | O clique funciona no modo de tela cheia do Claude Code. No modo clássico, que o tmux usa por padrão, use os atalhos. |
| O atalho não faz nada | Os atalhos precisam da 2.1.337 ou mais recente, e dão a vez ao que você tiver configurado nas mesmas teclas. Antes da primeira resposta de uma sessão nova, `ctrl+x l` e `ctrl+x u` não têm o que abrir, nem `ctrl+x u` em uma conta sem cota de plano. |
| Atualizou e nada mudou | Rode `/reload-plugins` em cada janela aberta: cada sessão carrega o mod por conta própria. |
| Os tokens por modelo parecem baixos | Eles são contados só nesta máquina, por sessões com este mod, desde o momento que a primeira linha informa. |
| Movimento demais | Defina `animations` como false em `/plugin configure cockpit@cockpit`. |
| Não sabe o que um símbolo significa | Rode `/cockpit demo`: cada cena diz o que mostra. |

Se nada disso resolver, [abra uma issue](https://github.com/johnt1000/cockpit/issues/new/choose) com a saída de `claude --version` e o que a faixa mostra.

## Desenvolvimento

```
claude plugin validate ./cockpit
claude plugin test ./cockpit
```

As traduções ficam em `cockpit/hooks/i18n.ts`. Correções e novos idiomas são bem-vindos. Veja o [CONTRIBUTING](CONTRIBUTING.md), em inglês.

## Licença

[MIT](LICENSE)
