# Contributing

Corrections, translations and reports are welcome.

## What cockpit is, and is not

cockpit shows the part of the work that stays out of sight, so that nobody loses time or quota to it. [PHILOSOPHY.md](PHILOSOPHY.md) is one page, and the measure of every change: read it before proposing one. It has four questions to answer before adding something.

It does not control anything: no changing of model or effort, no approving or blocking of tool calls, no panel of its own. A proposal that adds a control, or a second surface, will most likely be declined, however well made.

## Reporting a problem

Open an issue with:

- the output of `claude --version`;
- the version of cockpit (`/plugin`, or `cockpit/.claude-plugin/plugin.json`);
- the band as text, copied from the terminal, and what you expected in its place;
- your terminal, and whether you are inside tmux.

Leave out anything private: project names, file names, prompts.

A security problem goes in private, not in an issue: see [SECURITY.md](SECURITY.md).

## Working on it

The mod lives in `cockpit/`. Load it from your copy with `claude --plugin-dir ./cockpit`: it stands in for the one you have installed, and each file you save takes effect by itself. The first time, Claude Code also writes the types your editor goes by, in `cockpit/.claude-plugin/types`; until then every import is an error there.

```
claude plugin validate --strict ./cockpit
claude plugin test ./cockpit
```

Both must pass, on Claude Code 2.1.333 and on the current version: the CI runs them on 2.1.333, `stable` and `latest`, for each change and every morning. When a morning fails with no change of ours, a new Claude Code has changed something the mod stands on. Without `--strict` a type error is a warning, and passes. The oldest version can stand beside yours: `npm install --prefix /tmp/oldest @anthropic-ai/claude-code@2.1.333`, then `/tmp/oldest/node_modules/.bin/claude plugin test ./cockpit`.

- `hooks/register.tsx` holds the hooks, and `hooks/session/` what they set in motion: `draw.tsx` (the band and its rows), `icon.tsx` (the icon while something is at work, which draws itself), `clock.ts` (the animations), `context.ts`, `crew.ts` (agents, shells and monitors), `rows.ts`, `ledger.ts` (what each model used), `turns.ts` (what each message and each agent took), `focus.ts` (whether the person is at this terminal), `explain.ts` (what a sign means, said once), `others.ts` and `share.ts` (the other sessions), `waits.ts` (the timers), `changes.ts` (what moves), `notices.ts` (the alerts), `tour.ts` (the demo), `config.ts` and `state.ts`.
- Claude Code reads the source of a mod before it loads it. An `atom` is only read and updated in the file that declares it, which is why the other files go through the functions of `state.ts`; and `$` is only passed to a function called by its name.
- The other files in `hooks/` are pure functions, and are where most changes belong: `band.ts` (the band's figures), `pace.ts` (the forecasts of the quota), `work.ts`, `lens.ts` and `spend.ts` (the rows), `phases.ts` (the phases of a workflow, read off its script), `peers.ts` (what sessions tell each other), `wake.ts` (the wake-ups to come), `demo.ts` (the scenes of `/cockpit demo`).
- `types/index.d.ts` is the contract of what the mod keeps.
- The CI has the list of what the mod may call of Claude Code, and a call that is not on it fails. If yours has to stay, add it there and tell of it in both READMEs, under "What it reads, and what it does not do".
- Every change comes with a test. Each file of tests runs by itself, beside the others, and goes by its subject; `testing.tsx` holds what they share, with `screenOf`, which gives a drawing as the lines a terminal shows.
- Something the band shows needs a scene in `/cockpit demo`, unless only some accounts have it, a row in the README's two tables of signs, the short one and the full one folded under it, in both languages, and a line in `CHANGELOG.md`.
- The moving picture at the top of each README is drawn from the text blocks of that README. After changing one of them, run `node .github/assets/band.mjs`: the CI fails when a picture was left behind.

## Checking against the real Claude Code

`claude plugin test` answers in the engine's place, so what depends on what Claude Code itself does is walked against it. The CI walks it on each version it tests, and `passed` waits for that: where a job of the walk fails with nothing changed, run it again. Before the version goes up, the walk must pass on the oldest version and on the current one:

```
python3 real-engine/walk.py
python3 real-engine/walk.py --claude /tmp/oldest/node_modules/.bin/claude
```

It opens sessions in terminals of its own, with a made-up server on your machine in place of the API, and reads the screen: the band as the quota, the effort and the context move, the signs, the rows, the agents and workflows, commands left running, the wake-ups, another session that waits or has finished, what a message took, and `/cockpit`. It needs no account and no key, spends no quota, needs nothing beyond Python 3.9 and takes a few minutes. When something is not as the README says, it prints the screen and ends with 1.

Each part runs in a temporary folder, with a home and a configuration folder of its own and an environment built from nothing. On macOS a sandbox profile also holds the sessions to it: nothing is written outside, there is no network but the made-up server, `~/.claude`, `~/.claude.json` and the keychain files cannot be read, and `security` cannot be run. Other systems have no such fence, so run it there only where that is fine, such as a CI runner with no secrets.

Name parts to run only those, as in `python3 real-engine/walk.py others command`, and add `--keep` to look into their folders afterwards. A change in what the band says, in the command or in a shortcut comes with its line in `real-engine/walk.py`.

## Releasing

What stands on `main` is what people install, from the moment it is pushed, and each of them gets a version number only once: what is mended under the same number never reaches whoever took it first. So the version goes up in the last commit, once the CI has passed on those before it.

`main` takes only a commit whose check named `passed` is green. A push to `next` runs the CI and reaches nobody: `git push origin HEAD:next` first, then `git push origin HEAD:main`, with the same commits, once it is green. A commit that has passed is not tried again on `main` or under a tag; one that a merge made is.

The version stands in `cockpit/.claude-plugin/plugin.json` and at the top of `CHANGELOG.md`. A tag such as `v0.14.2` makes the release, with the text of that version in the changelog, after every check has passed on its commit. It fails when the three do not agree, or when the commit of the tag is not on `main`.

A version that needs a newer Claude Code says so in `engines` of `plugin.json`, in both READMEs and in the versions the CI runs on, all at once: whoever is behind keeps the version they have, and is told why.

## Translations

The texts live in `cockpit/hooks/i18n.ts`, one block for each language. To correct one, change it there. To add a language, add its block, its code to `LOCALES` and its names to `NAMES`, and its name in `plugin.json` and in both READMEs.

Keep the texts short: the band must fit a narrow terminal, and a test fails when a line of the demo does not fit a terminal of 80 columns.

## Style

Code, comments, commit messages and documents are in English; `README.pt-BR.md` follows `README.md`. Commit messages use `feat:`, `fix:`, `refactor:`, `docs:`, `test:` or `ci:` and say what changed for the person using the band.
