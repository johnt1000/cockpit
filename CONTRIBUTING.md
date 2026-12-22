# Contributing

Corrections, translations and reports are welcome.

## What cockpit is, and is not

cockpit informs. It tells what the models are doing, what holds the work back, and which quotas may run out too early or go unused. It stays in one band above the prompt, with a few rows under it on request.

It does not control anything: no changing of model or effort, no approving or blocking of tool calls, no panel of its own. A proposal that adds a control, or a second surface, will most likely be declined, however well made.

## Reporting a problem

Open an issue with:

- the output of `claude --version`;
- the version of cockpit (`/plugin`, or `cockpit/.claude-plugin/plugin.json`);
- the band as text, copied from the terminal, and what you expected in its place;
- your terminal, and whether you are inside tmux.

Leave out anything private: project names, file names, prompts.

## Working on it

The mod lives in `cockpit/`. Load it from your copy with `claude --plugin-dir ./cockpit`, and after each change run `/reload-plugins`.

```
claude plugin validate ./cockpit
claude plugin test ./cockpit
```

Both must pass, on Claude Code 2.1.333 and on the current version: the CI runs them on each.

- `hooks/register.tsx` holds the hooks, and `hooks/session/` what they set in motion: `draw.tsx` (the band and its rows), `clock.ts` (the animations), `context.ts`, `crew.ts` (agents, shells and monitors), `rows.ts`, `ledger.ts` (what each model used), `others.ts` and `share.ts` (the other sessions), `waits.ts` (the timers), `changes.ts` (what moves), `notices.ts` (the alerts), `tour.ts` (the demo), `config.ts` and `state.ts`.
- Claude Code reads the source of a mod before it loads it. An `atom` is only read and updated in the file that declares it, which is why the other files go through the functions of `state.ts`; and `$` is only passed to a function called by its name.
- The other files in `hooks/` are pure functions, and are where most changes belong: `band.ts` (the band's figures), `pace.ts` (the forecasts of the quota), `work.ts`, `lens.ts` and `spend.ts` (the rows), `peers.ts` (what sessions tell each other), `wake.ts` (the wake-ups to come), `demo.ts` (the scenes of `/cockpit demo`).
- `types/index.d.ts` is the contract of what the mod keeps.
- Every change comes with a test. Each file of tests runs by itself, beside the others, and goes by its subject; `testing.tsx` holds what they share, with `screenOf`, which gives a drawing as the lines a terminal shows.
- Something the band shows needs a scene in `/cockpit demo`, unless only some accounts have it, a row in the README's table of symbols, in both languages, and a line in `CHANGELOG.md`.
- The moving picture at the top of each README is drawn from the text blocks of that README. After changing one of them, run `node .github/assets/band.mjs`: the CI fails when a picture was left behind.

## Releasing

The version stands in `cockpit/.claude-plugin/plugin.json` and at the top of `CHANGELOG.md`. Once the CI has passed on `main`, a tag such as `v0.14.2` makes the release, with the text of that version in the changelog. It fails when the three do not agree.

## Translations

The texts live in `cockpit/hooks/i18n.ts`, one block for each language. To correct one, change it there. To add a language, add its block, its code to `LOCALES` and its names to `NAMES`, and its name in `plugin.json` and in both READMEs.

Keep the texts short: the band must fit a narrow terminal, and a test fails when a line of the demo does not fit a terminal of 80 columns.

## Style

Code, comments, commit messages and documents are in English; `README.pt-BR.md` follows `README.md`. Commit messages use `feat:`, `fix:`, `refactor:`, `docs:`, `test:` or `ci:` and say what changed for the person using the band.
