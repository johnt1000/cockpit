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

The mod lives in `cockpit/`. Load it from your copy with `claude --plugin-dir ./cockpit`: it stands in for the one you have installed, and each file you save takes effect by itself. The first time, Claude Code also writes the types your editor goes by, in `cockpit/.claude-plugin/types`; until then every import is an error there.

```
claude plugin validate --strict ./cockpit
claude plugin test ./cockpit
```

Both must pass, on Claude Code 2.1.333 and on the current version: the CI runs them on each. Without `--strict` a type error is a warning, and passes. The oldest version can stand beside yours: `npm install --prefix /tmp/oldest @anthropic-ai/claude-code@2.1.333`, then `/tmp/oldest/node_modules/.bin/claude plugin test ./cockpit`.

- `hooks/register.tsx` holds the hooks, and `hooks/session/` what they set in motion: `draw.tsx` (the band and its rows), `clock.ts` (the animations), `context.ts`, `crew.ts` (agents, shells and monitors), `rows.ts`, `ledger.ts` (what each model used), `others.ts` and `share.ts` (the other sessions), `waits.ts` (the timers), `changes.ts` (what moves), `notices.ts` (the alerts), `tour.ts` (the demo), `config.ts` and `state.ts`.
- Claude Code reads the source of a mod before it loads it. An `atom` is only read and updated in the file that declares it, which is why the other files go through the functions of `state.ts`; and `$` is only passed to a function called by its name.
- The other files in `hooks/` are pure functions, and are where most changes belong: `band.ts` (the band's figures), `pace.ts` (the forecasts of the quota), `work.ts`, `lens.ts` and `spend.ts` (the rows), `peers.ts` (what sessions tell each other), `wake.ts` (the wake-ups to come), `demo.ts` (the scenes of `/cockpit demo`).
- `types/index.d.ts` is the contract of what the mod keeps.
- The CI has the list of what the mod may call of Claude Code, and a call that is not on it fails. If yours has to stay, add it there and tell of it in both READMEs, under "What it reads, and what it does not do".
- Every change comes with a test. Each file of tests runs by itself, beside the others, and goes by its subject; `testing.tsx` holds what they share, with `screenOf`, which gives a drawing as the lines a terminal shows.
- Something the band shows needs a scene in `/cockpit demo`, unless only some accounts have it, a row in the README's two tables of signs, the short one and the full one folded under it, in both languages, and a line in `CHANGELOG.md`.
- The moving picture at the top of each README is drawn from the text blocks of that README. After changing one of them, run `node .github/assets/band.mjs`: the CI fails when a picture was left behind.

## Releasing

What stands on `main` is what people install, from the moment it is pushed, and each of them gets a version number only once: what is mended under the same number never reaches whoever took it first. So the version goes up in the last commit, once the CI has passed on those before it.

The version stands in `cockpit/.claude-plugin/plugin.json` and at the top of `CHANGELOG.md`. A tag such as `v0.14.2` makes the release, with the text of that version in the changelog, after every check has passed on its commit. It fails when the three do not agree.

A version that needs a newer Claude Code says so in `engines` of `plugin.json`, in both READMEs and in the versions the CI runs on, all at once: whoever is behind keeps the version they have, and is told why.

## Translations

The texts live in `cockpit/hooks/i18n.ts`, one block for each language. To correct one, change it there. To add a language, add its block, its code to `LOCALES` and its names to `NAMES`, and its name in `plugin.json` and in both READMEs.

Keep the texts short: the band must fit a narrow terminal, and a test fails when a line of the demo does not fit a terminal of 80 columns.

## Style

Code, comments, commit messages and documents are in English; `README.pt-BR.md` follows `README.md`. Commit messages use `feat:`, `fix:`, `refactor:`, `docs:`, `test:` or `ci:` and say what changed for the person using the band.
