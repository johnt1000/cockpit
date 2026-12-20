# cockpit

Mod para o Claude Code que mostra o modelo, o esforço, a cota do plano e o uso de contexto em uma faixa acima do prompt.

[English](README.md)

![A faixa em um terminal](docs/band-pt-BR.png)

Em texto:

```
◆ Sonnet 5.5  ◑ médio  ◷ 5 h ▰▱▱▱▱ 7% ↑1 ↺ 23:30  ▦ semana ▰▰▱▱▱ 35% ↺ qui 21:00  ◧ contexto ▱▱▱▱▱ 5% 49k/1M
```

## Como ler a faixa

| Item | Significado |
| --- | --- |
| `◆` | Modelo em uso. Gira enquanto o modelo responde. |
| `◔ ◑ ◕ ● ◉` | Nível de esforço, do baixo ao máximo. |
| `◷ 5 h` | Uso da janela de cota de 5 horas. |
| `▦ semana` | Uso da janela de cota semanal. |
| `✦ semana <modelo>` | Cota semanal de um modelo, quando o plano tem. |
| `↑1` | A janela subiu 1 ponto percentual na última leitura. Aparece por um minuto. |
| `↺` | Quando a janela volta, no seu horário local. |
| `◧ contexto` | Quanto da janela de contexto está ocupado, e a contagem de tokens. |

As cores passam para alerta em 70% e para erro em 90%. A cota aparece depois da primeira resposta da sessão.

## Instalação

Requer o Claude Code 2.1.287 ou mais recente.

```
/plugin marketplace add johnt1000/cockpit
/plugin install cockpit@cockpit
```

## Idioma

English, Português (Brasil), Español, Français, Deutsch, 日本語, 简体中文 e 한국어.

O padrão, `auto`, segue o idioma configurado no Claude Code, depois o do sistema e por fim o inglês. Para escolher um, rode `/plugin configure cockpit@cockpit`.

## O que o mod lê e o que não faz

- Lê as configurações de modelo, esforço e idioma, os números de cota e contexto da sessão e as variáveis de ambiente `LC_ALL`, `LC_MESSAGES` e `LANG`.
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
