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
| `◷ cache 0:45` | O cache do prompt expira em 45 segundos. Aparece só no último minuto: um pedido feito depois que ele expira gasta mais cota. |
| `Ctx` | Quanto da janela de contexto está ocupado, e a contagem de tokens. Usa a janela em que o Claude Code compacta a conversa, como o `/context`, que pode ser menor que a do modelo. Durante a resposta, a contagem sobe ao vivo: é estimada pelo texto que chega e corrigida com o valor exato ao fim de cada pedido ao modelo, então inclui a última resposta. Logo depois de uma compactação, de um `/rewind` ou de um `/resume`, o `~` marca uma estimativa, até a próxima resposta trazer a medida. |

As cores passam para alerta em 70% e para erro em 90%. A cota aparece depois da primeira resposta da sessão; uma conta sem cota de plano não mostra nenhuma. Uma janela que renova enquanto você está fora volta a 0% naquele momento.

Em terminal estreito, a faixa esconde primeiro os tokens, depois os horários e por fim as barras. O `⚠` sempre fica.

## Instalação

Requer o Claude Code 2.1.333 ou mais recente.

```
/plugin marketplace add johnt1000/cockpit
/plugin install cockpit@cockpit
```

## Idioma

English, Português (Brasil), Español, Français, Deutsch, 日本語, 简体中文 e 한국어.

O padrão, `auto`, segue o idioma configurado no Claude Code, depois o do sistema e por fim o inglês. Para escolher um, rode `/plugin configure cockpit@cockpit`.

## Alertas

Quando uma janela de cota ou o contexto passa de 70% ou de 90%, o Claude Code mostra um aviso curto e o item pisca por alguns segundos, uma vez por nível. Para desligar, rode `/plugin configure cockpit@cockpit` e defina `alerts` como false.

## Animações

Enquanto o modelo responde, a próxima célula de cada barra pisca na cor do ícone. As porcentagens e as barras sobem aos poucos, e, durante a compactação da conversa, a barra de contexto se esvazia repetidamente e depois desce para o novo nível. Nada se move enquanto o Claude Code está parado. Para desligar todas as animações, rode `/plugin configure cockpit@cockpit` e defina `animations` como false.

## O que o mod lê e o que não faz

- Lê as configurações de modelo, esforço e idioma, os números de cota, contexto e cache do prompt da sessão e as variáveis de ambiente `LC_ALL`, `LC_MESSAGES` e `LANG`.
- Conta os caracteres da resposta enquanto ela chega, para estimar os tokens. Não guarda, altera nem envia o texto.
- Não acessa a rede, não executa comandos e não lê nem grava arquivos.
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
