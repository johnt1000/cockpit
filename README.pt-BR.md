# cockpit

Mod para o Claude Code que mostra o modelo, o esforço, a cota do plano e o uso de contexto em uma faixa acima do prompt.

[English](README.md)

![A faixa em um terminal](docs/band-pt-BR.png)

Em texto:

```
✻ Sonnet 5.5  ◑ Médio  5h ▰▱▱▱▱ 10% ↑1 ↺ 23:30  7d ▰▰▱▱▱ 35% ↺ Qui 21:00  Ctx ▰▰▱▱▱ 40% 159,4k/400k
```

## Como ler a faixa

| Item | Significado |
| --- | --- |
| `✻` | Modelo em uso. O ícone respira enquanto o modelo responde, floresce ao terminar e fica vermelho por um instante se a resposta falhar. O nome se desfaz em partículas quando você troca de modelo. |
| `◔ ◑ ◕ ● ◉` | Nível de esforço, do baixo ao máximo. |
| `5h` | Uso da janela de cota de 5 horas. |
| `7d` | Uso da janela de cota semanal. |
| `↑1` | A janela subiu 1 ponto percentual na última leitura. Aparece por um minuto; enquanto houver agentes trabalhando, soma desde que eles começaram. A cota é da conta inteira, então outras sessões abertas também contam. |
| `×2` | Agentes trabalhando agora, de um workflow ou da ferramenta Agent. O ícone se move enquanto houver algum. |
| `↺` | Quando a janela volta, no seu horário local. |
| `⚠ acaba Qua 13:00` | No ritmo atual, a janela acaba nesse horário, antes de renovar. Substitui o `↺` enquanto isso valer. A mais de um dia de distância, mostra só o dia da semana. A janela semanal avisa mais tarde que a de 5 horas, porque noites e folgas diminuem o ritmo. |
| `✦` | A janela acabou de renovar. Aparece por alguns segundos. |
| `◷ cache 0:45` | O cache do prompt expira em 45 segundos. Aparece só no último minuto: um pedido feito depois que ele expira gasta mais cota. Com 50k tokens ou mais em jogo, mostra quantos: `0:45 · 152k`. |
| `❄ 152k` | O cache do prompt expirou: a sua próxima mensagem grava esses tokens de novo no cache. Aparece a partir de 50k tokens, em uma sessão que ficou aberta, até você enviar uma mensagem. |
| `Ctx` | Quanto da janela de contexto está ocupado, e a contagem de tokens. Usa a mesma janela que o `/context`, que pode ser menor que a do modelo. Durante a resposta, a contagem sobe ao vivo: é estimada pelo texto que chega e corrigida com o valor exato ao fim de cada pedido ao modelo, então inclui a última resposta. Logo depois de uma compactação, de um `/rewind` ou de um `/resume`, o `~` marca uma estimativa, até a próxima resposta trazer a medida. |
| `⇣ 17k` | Tokens que faltam para a compactação automática, que acontece antes de a janela encher. Substitui a contagem de tokens quando resta um décimo da janela. Na cor de alerta, a última rodada acrescentou mais do que o que resta. |

As cores passam para alerta em 70% e para erro em 90%; no contexto, o erro vem mais cedo quando a compactação automática aconteceria antes disso. A cota aparece depois da primeira resposta da sessão; uma conta sem cota de plano não mostra nenhuma. Uma janela que renova enquanto você está fora volta a 0% naquele momento.

A cota é a mesma para todas as sessões abertas nesta máquina. Quando uma delas recebe um número novo, as outras acompanham em até 30 segundos, desde que estejam na mesma conta.

Em terminal estreito, a faixa esconde primeiro os tokens, depois os horários e por fim as barras. O `⚠` e o `⇣` na cor de alerta sempre ficam.

## O que enche o contexto

Clique em `Ctx`, ou aperte `ctrl+x` e depois `l` no prompt, mesmo no meio de uma frase, e a faixa vira para mostrar do que o contexto é feito:

```
✻ Ctx 62%  ░░░▒▒▓▓▓▓███████████████···········┆···  █ ferramentas ~150k (Read ~96k)  ▓ mensagens ~46k  ▒ anexos ~20k  ░ fixo ~32k
```

- **ferramentas**: chamadas de ferramentas e seus resultados, com a que mais ocupa.
- **mensagens**: o que você e o Claude escreveram.
- **anexos**: o que o Claude Code acrescenta à conversa, como arquivos e lembretes.
- **fixo**: já está lá antes de a conversa começar: prompt de sistema, ferramentas, skills, arquivos de memória. A compactação não o diminui.
- `┆`: onde a compactação automática acontece.

Os números são estimativas do próprio Claude Code. Clique ou aperte de novo para a faixa voltar; ela também volta depois de 12 segundos ou quando uma resposta começa. O seu rascunho fica como está. O atalho requer o Claude Code 2.1.337 ou mais recente e não faz nada se você já usa `ctrl+x l` para outra coisa. O clique funciona onde o Claude Code controla o mouse, que é o modo de tela cheia; não funciona no modo clássico, que o tmux usa por padrão. Com `ctrl+x tab` você também chega ao `Ctx` e aperta Enter.

## Instalação

Requer o Claude Code 2.1.333 ou mais recente.

```
/plugin marketplace add johnt1000/cockpit
/plugin install cockpit@cockpit
```

## Idioma

English, Português (Brasil), Español, Français, Deutsch, 日本語, 简体中文 e 한국어.

O padrão, `auto`, segue o idioma configurado no Claude Code, depois o do sistema e por fim o inglês. Para escolher um, rode `/plugin configure cockpit@cockpit`.

## Ligar e desligar

`/cockpit off` esconde a faixa, os avisos e o atalho. `/cockpit on` traz tudo de volta, e `/cockpit` sozinho alterna. A escolha fica guardada para as próximas sessões, e as abertas acompanham em até 30 segundos.

## Alertas

Quando uma janela de cota ou o contexto passa de 70% ou do seu nível de erro, o Claude Code mostra um aviso curto e o item pisca por alguns segundos, uma vez por nível. Para desligar, rode `/plugin configure cockpit@cockpit` e defina `alerts` como false.

## Animações

Enquanto o modelo responde, a próxima célula de cada barra pisca na cor do ícone. As porcentagens e as barras sobem aos poucos, e, durante a compactação da conversa, a barra de contexto se esvazia repetidamente e depois desce para o novo nível. Nada se move enquanto o Claude Code está parado. Para desligar todas as animações, rode `/plugin configure cockpit@cockpit` e defina `animations` como false.

## O que o mod lê e o que não faz

- Lê as configurações de modelo, esforço e idioma, os números de cota, contexto e cache do prompt da sessão e as variáveis de ambiente `LC_ALL`, `LC_MESSAGES`, `LANG` e `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE`.
- Conta os caracteres da resposta enquanto ela chega, para estimar os tokens. Não guarda, altera nem envia o texto.
- Usa um atalho no prompt, o `ctrl+x l`. Não vê as outras teclas nem o seu rascunho.
- Guarda duas coisas na sua máquina, no espaço que o Claude Code dá a cada plugin: se a faixa está desligada e a última leitura da cota (porcentagens e horários de renovação), para as sessões abertas compartilharem.
- Não acessa a rede, não executa comandos e não mexe nos seus arquivos.
- Não aprova, bloqueia nem altera chamadas de ferramentas.

Na instalação, o Claude Code pode avisar que um hook "may approve or rewrite every tool call". O aviso aparece para módulos que o instalador não analisa. Para listar o que este mod usa, rode `claude plugin validate ./cockpit`.

## Desenvolvimento

```
claude plugin validate ./cockpit
claude plugin test ./cockpit
```

As traduções ficam em `cockpit/hooks/i18n.ts`. Correções e novos idiomas são bem-vindos.

## Licença

[MIT](LICENSE)
