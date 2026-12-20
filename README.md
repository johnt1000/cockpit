# cockpit

A Claude Code mod that keeps your model, effort, plan quota and context usage in a band above the prompt.

[Português](README.pt-BR.md)

![The band in a terminal, in Portuguese](docs/band-pt-BR.png)

The same band in English:

```
◆ Sonnet 5.5  ◑ medium  ◷ 5 h ▰▱▱▱▱ 7% ↑1 ↺ 23:30  ▦ week ▰▰▱▱▱ 35% ↺ Thu 21:00  ◧ context ▱▱▱▱▱ 5% 49k/1M
```

## Reading the band

| Item | Meaning |
| --- | --- |
| `◆` | Model in use. It spins while the model is responding. |
| `◔ ◑ ◕ ● ◉` | Effort level, from low to max. |
| `◷ 5 h` | Usage of the 5-hour quota window. |
| `▦ week` | Usage of the weekly quota window. |
| `✦ week <model>` | Weekly quota for one model, when your plan has it. |
| `↑1` | The window went up 1 percentage point in the last reading. Shown for one minute. |
| `↺` | When the window resets, in your local time. |
| `◧ context` | How full the context window is, and the token count. |

Colors turn to warning at 70% and to error at 90%. Quota figures appear after the first response of a session.

## Install

Requires Claude Code 2.1.287 or later.

```
/plugin marketplace add johnt1000/cockpit
/plugin install cockpit@cockpit
```

## Language

English, Português (Brasil), Español, Français, Deutsch, 日本語, 简体中文 and 한국어.

The default, `auto`, follows the Claude Code language setting, then your system locale, then English. To pick one, run `/plugin configure cockpit@cockpit`.

## What it reads, and what it does not do

- Reads the model, effort and language settings, the quota and context figures of the session, and the `LC_ALL`, `LC_MESSAGES` and `LANG` environment variables.
- Makes no network requests, runs no commands, and reads or writes no files.
- Does not approve, block or change tool calls.

At install time Claude Code may warn that a hook "may approve or rewrite every tool call". That is shown for hooks modules the installer does not inspect. You can list what this one hooks and calls with `claude plugin validate ./cockpit`.

## Development

```
claude plugin validate ./cockpit
claude plugin test ./cockpit
```

Translations live in `cockpit/hooks/i18n.ts`. Corrections and new languages are welcome.

## License

[MIT](LICENSE)
