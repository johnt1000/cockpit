# cockpit

A Claude Code mod that keeps your model, effort, plan quota and context usage in a band above the prompt.

[Português](README.pt-BR.md)

![The band above the prompt, with its rows open one after another: what is at work, what fills the context and what each model used. A drawing with made-up figures.](.github/assets/band.svg)

## Install

Requires Claude Code 2.1.333 or later.

```
/plugin marketplace add johnt1000/cockpit
/plugin install cockpit@cockpit
```

Then run `/cockpit demo` to see, in a minute and a half, what the band can say. To update later, update the plugin from `/plugin` and run `/reload-plugins` in each open window. What changed in each version is in the [changelog](CHANGELOG.md).

## Reading the band

```
✻ Opus 5.5 ×2  ◑ Medium  5h ▰▱▱▱▱ 10% ↺ 23:30  7d ▰▰▱▱▱ 35% ↺ Thu 21:00  Ctx ▰▰▱▱▱ 40%
```

| Item | Meaning |
| --- | --- |
| `✻` | Model in use. The icon breathes while the model is responding, blooms when it is done, and turns red for a moment if the response fails. The name breaks into particles when you switch models. The icon and the name take the color of the model's family. |
| `◔ ◑ ◕ ● ◉` | Effort level, from low to max. |
| `5h` | Usage of the 5-hour quota window. |
| `7d` | Usage of the weekly quota window. |
| `Limit` | Usage of the spend limit a Claude gateway sets on an account, by the gateway's own estimate. Only behind one. |
| `~37%` | A figure nobody has read in the last hour, or a `~0%` after a reset that came with no session at work. The quota is the whole account's, so the real one may be higher: `⚠` can stay, and `◌` leaves. In a session you have just opened, the last figures another one read stand dimmed, with a `~`, until its first response: that of the 5-hour window for an hour after it was read, that of the week for a day. They open no rows, and may be of another account if you use more than one. |
| `↑1` | The window went up 1 percentage point in the last reading. It takes the warning color only beside a `⚠`. Shown for one minute; while agents work, it adds up from when they started. The quota is the whole account's, so other open sessions count too. |
| `×2` | Agents working now, from a workflow or the Agent tool. The icon moves while there are any. In `×2 · 12m`, one of them has written nothing for ten minutes, with no agent of its own at work and no command still within its time limit; it has been on the same step for twelve. |
| `✗1` | Agents that failed since your last message. It goes away when you send the next one. |
| `◆ storefront` | Another session of this machine, by the folder of its project, stopped until you answer a question or a permission, or by a response that failed in the last half hour. `◆2` when there are more: the rows of [what is at work](#what-is-at-work) say which. It takes a few seconds to show. With the quota used up, a failure is told in the rows alone. |
| `↺` | When the window resets, in your local time. In the error color, the quota is used up until then; with both windows used up, only the one that comes back last says so. |
| `⚠ out Wed 13:00` | At the current pace, the window runs out at that time, before it resets. With `↺` beside it, you see for how long you would be without quota. More than a day ahead it gives only the weekday. In the 5-hour window, what the last twenty minutes used counts as well, so that a burst of agents is told in time. The weekly one warns later, since nights and days off slow the pace down, and once the mod has counted a week of your hours it goes by them too: a weekend ahead is not taken for work, nor one behind for a slow start. |
| `◌ ~45% will go unused` | At the current pace, that much of the weekly quota will still be unused when the window resets, and it does not carry over. Shown in the last day and a half, from 25% up. |
| `✦` | The window has just reset. Shown for a few seconds. |
| `◷ cache 0:45` | The prompt cache expires in 45 seconds. Shown in its last minute only: a request after it expires costs more quota. With 50k tokens or more at stake, it says how many: `0:45 · 152k`. |
| `❄ cache 152k` | The prompt cache has expired: your next message caches those tokens again. Shown from 50k tokens, in a session left open or in a conversation you bring back, until you send a message. |
| `☾ 14:30` | This session will wake by itself at that time, for a `/loop` or a task you scheduled. Shown while it rests, with a `~` when it repeats, since one that does may start up to half an hour late. After a `/resume` it comes back as the next turn ends. |
| `Ctx` | How full the context window is, and the token count. It measures against the same window as `/context`, which can be smaller than the model's. During a response the count climbs live: it is estimated from the text coming in, and carries a `~` while it is, then set to the exact figure at the end of each model request, so it includes the latest reply. Right after a compaction, a rewind or a resume, `~` also marks an estimate, until the next response measures it. A bar fills its last cell only at 100%. |
| `↓17k` | Tokens left before automatic compaction, which runs before the window is full. It replaces the token count when the room is down to a tenth of the window, or when the last turn added more than what is left: a `⚠` stands before it then. |

A quota window turns to the warning color at 70% when it is used faster than it passes, and to the error color at 90%; the `Limit`, whose length is not known, turns at 70% in any case. The context turns at 70% as well, and to the error color at 90% or five points before automatic compaction, whichever comes first. A session has quota figures of its own after its first response; an account without a plan quota shows none. A window that resets while you are away goes back to `~0%` at that moment.

The quota is the same for every session you have open on this machine. When one of them gets a new figure, the others follow within 30 seconds, as long as they are on the same account.

When the terminal is narrow, the band drops the `☾` first, then the token counts and the words, then the reset times, then the name after the `◆`, then the bars, and at last the `↑`. What warns always stays, in fewer words: `⚠ 13:00`, `◌ ~45%`, `◷ 0:45`, `❄ 152k`, `⚠ ↓8k`, `◆1`, and the `↺` of a quota that is used up.

## Seeing more

These items open into rows under the band. Click one, or press its shortcut at the prompt, even in the middle of a sentence; do it again to close. The rows stay open until you close them, and keep up with what happens; `/clear`, a rewind, a resume and `/cockpit off` close them too. Your draft stays as it is.

| Click | Shortcut | Shows |
| --- | --- | --- |
| The model, with `×2`, `✗1` and `◆` | `ctrl+x`, then `j` | What is at work |
| `Ctx` | `ctrl+x`, then `l` | What fills the context |
| `5h` or `7d` | `ctrl+x`, then `u` | What each model used |

There are up to seven rows, or ten for what is at work, and fewer in a short terminal. The shortcuts need Claude Code 2.1.337 or later, and do nothing if you have bound them to something else. Clicking works where Claude Code handles the mouse, which is its full-screen mode; it does not in the classic one, and tmux uses that by default.

### What is at work

```
✻ Opus 5.5 ×3 ✗1 ◆ storefront  ◑ Medium  5h ▰▱▱▱▱ 23% ↑3  7d ▰▰▱▱▱ 40%  Ctx ▰▰▱▱▱ 40%

  3 agents · 1 shell

  ✗ Check:api         Haiku 5.5   failed 14:32                   2m    12k
  ⚠ Review:types      Opus 5.5    Bash  Run unit tests · 6m      9m    84k
  ✶ Review:tests      Haiku 5.5   thinking                       9m    52k
  ✶ Find callers      Haiku 5.5   Read  band.ts (+2)             3m    41k
  ▪ Local dev server              shell                         22m
  ✓ Read the API      Haiku 5.5   finished 14:33                 1m    18k

  other sessions
  ◆ storefront        Opus 5.5    waiting for you               12m
  ▸ tools             Sonnet 5.5  Edit  search.ts · 2 agents     4m
```

- The first row adds up what is at work now.
- `✶` an agent at work: the icon breathes with the one on the band. Then its model, in the color of its family, the tool it is using, how long it has been at work, and its tokens. `(+2)` means it asked for two more tools at once.
- `· 6m`: how long it has been on that same step, shown from one minute. After five minutes without writing anything, its icon turns into a `⚠` and it moves up, since the agent may be stuck, or waiting for you. One that runs a command is given until a minute past its time limit, when that comes later, and one that waits for an agent of its own is not marked.
- `▪` a background shell, a monitor or a workflow. Claude Code moves a command that runs past its time limit to the background, so one can be there without you asking.
- `✗` what failed since your last message.
- `☾` when this session will wake by itself, and whether it does so again. What it will be asked is not shown.
- `✓` what finished well in the last minute.
- With nothing left to show, the rows close by themselves after a few seconds.
- **Other sessions** open on this machine, by the folder of their project, with the tool in use and the file it is on: `▸` at work, with the agents it has, `◆` stopped until you answer a question or a permission, and `✗` stopped by a response that failed, until you ask something of it again. Those at rest are left out. The news takes a few seconds, and a session that was killed leaves after a little over a minute. They need this mod at 0.8.0 or later.
- `+7`: how many more did not fit.

A narrow terminal drops the model first. The tokens are those of the agent's last request plus all it wrote, in bold when one is well above the others. They compare agents; they are not the quota each one spent.

### What fills the context

```
✻ Opus 5.5  ◑ Medium  5h ▰▱▱▱▱ 23% ↺ 04:30  7d ▰▰▱▱▱ 40% ↺ Thu 21:00  Ctx ▰▰▰▱▱ 62% 248.0k/400k

  ░░░▒▒▓▓▓▓▓███████████████·········┆·····  ↓~92k

  █ tools        ~150k  Read ~96k · Bash ~31k · Grep ~12k
  ▓ messages      ~46k
  ▒ attachments   ~20k
  ░ fixed         ~32k  System tools ~14k · Memory files ~9k
```

- **tools**: tool calls and their results, with the tools that take the most.
- **messages**: what you and Claude wrote.
- **attachments**: what Claude Code adds to the conversation, such as files and reminders.
- **fixed**: there before the conversation starts: system prompt, tools, skills, memory files. A compaction does not shrink it. The names are the ones `/context` uses.
- `┆`: where automatic compaction runs, and `↓` how many tokens are left before it.

The total is measured. The parts are Claude Code's own estimates, scaled so that together they make the total, with images counted at about 1.5k tokens each: Claude Code estimates them by the size of the file, which can be a hundred times more. While a turn runs, what comes in is added as it comes: what you and Claude wrote to the messages, the rest to the tools. The end of the turn puts it right.

### What each model used

```
✻ Opus 5.5  ◑ Medium  5h ▰▰▱▱▱ 37% ↺ 04:30  7d ▰▰▱▱▱ 42% ↺ Thu 21:00  Ctx ▰▱▱▱▱ 13% 50.6k/400k

  tokens by model since Sun 11:09, on this machine

                 5h             7d
  ✶ Opus 5.5     ▰▰▰▱▱  310k    ▰▰▰▱▱  4.2M  ↑12k
    Fable 5.2    ▱▱▱▱▱     0    ▰▱▱▱▱    2M
    Haiku 5.5    ▰▰▱▱▱  134k    ▰▱▱▱▱  900k
```

The quota comes as one figure for the whole account, with no word on which model spent it. So every session writes down the tokens of its own requests, agents included, and the rows add up all the sessions of this machine, open or closed.

- The figures are what each model read for the first time or wrote, and the bar is its share of the window. What it reads again from the prompt cache is left out: there is far more of it, and it weighs much less.
- Each family of models has its own color, the same on the band, in what is at work, here and for the other sessions: Opus orange, Sonnet blue, Haiku teal, Fable pink, any other grey. The model of this session stands in bold, and a model at work right now, in the conversation or in an agent, breathes beside its name as the icon on the band does. The rows follow each request as it ends, of the conversation or of an agent, and `↑12k` is what a model gained in the latest burst of work; it goes a minute after the last request. A change of model makes the new one write the whole conversation into its cache, which shows as a large `↑`.
- These are tokens, not a share of the quota: models weigh differently on it, and Claude Code does not say how much.
- Not counted: other machines, the Claude apps, sessions without this mod, and whatever came before it was installed or updated to 0.7.0. The first row says since when it counts.

## Settings

| What | How | Default |
| --- | --- | --- |
| Language of the band | `/plugin configure cockpit@cockpit`, `language` | `auto` |
| Animations | `/plugin configure cockpit@cockpit`, `animations` | on |
| Notices about the quota and the context | `/plugin configure cockpit@cockpit`, `alerts` | on |
| The band itself | `/cockpit off`, `/cockpit on` | on |
| A tour of the band | `/cockpit demo` | |

## Language

English, Português (Brasil), Español, Français, Deutsch, 日本語, 简体中文 and 한국어.

The default, `auto`, follows the Claude Code language setting, then your system locale, then English. To pick one, run `/plugin configure cockpit@cockpit`.

## Turning it off and on

`/cockpit off` hides the band, its notices and its shortcuts. `/cockpit on` brings it back, and `/cockpit` alone switches. The choice is kept for your next sessions, and the open ones follow within 30 seconds. The mod goes on counting tokens and telling the other sessions about this one; to stop that too, disable the plugin in `/plugin`.

`/cockpit demo` plays a minute and a half of made-up figures on the band, with a line under it saying what each scene shows: a session just opened, a response streaming, the quota climbing through its levels until it is used up, the pace warning, a window that resets, the quota that would go unused, the cache, the context near compaction, agents at work, another session that waits, the rows of what is at work, of what fills the context and of what each model used, a session that will wake by itself, and a model change. In an app, where no rows open and `Esc` does not reach it, it leaves out their scenes and takes a little over a minute. `▶ demo 0:42` stays on the band meanwhile. It ends by itself, with `Esc`, with `/cockpit demo` again, with `/cockpit off`, or when you send a message. Nothing of it is saved or told to other sessions, and the session's own figures are kept and come back as they are.

## Alerts

Claude Code shows a short notice, and the item blinks for a few seconds, when:

- the 5-hour window, or the `Limit`, gets on course to run out before its reset, with the time at which it would;
- a quota window goes past 70% ahead of time, or past 90%;
- the context passes 70%, or its error level.

Each is told once. With several sessions open, a notice about the quota is given once for all of them: by the one you are at, where the terminal says which one that is, or by the one that got the figure. In the terminal, a session you have just opened tells it too, when no other one has. To turn this off, run `/plugin configure cockpit@cockpit` and set `alerts` to false.

## Animations

While the model is responding, the next cell of each bar blinks in the icon's color. Percentages and bars count up when they rise, and while the conversation is compacted the context bar empties over and over, then falls to its new level. Nothing moves while Claude Code is idle, but for the last minute of the prompt cache, the times in rows you have open, and a quota figure that changes: one another session read, or a window that resets. To turn off every animation, run `/plugin configure cockpit@cockpit` and set `animations` to false. The figures still change then: the context once for each model request, and the countdown of the cache every 15 seconds. With a screen reader on, the animations are off by themselves.

## What it reads, and what it does not do

- Asks Claude Code for its list of settings, and keeps three of them: the model, the effort and the language. Reads the quota, context and prompt cache figures of the session, and the `LC_ALL`, `LC_MESSAGES`, `LANG` and `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` environment variables.
- Asks Claude Code whether a screen reader is on, whether the session is at work, waiting or at rest, where it is drawn, its id and the folder of its project, and hears when a setting changes.
- Counts the characters of the reply as it streams, to estimate tokens. It does not keep, change or send the text.
- Follows the work in the background: the name and tokens of each agent, the tools it asks for and what they are about (a description, a file name, a search), and the background shells and monitors. It never shows a command or a prompt, except the program a shell runs, when it has no description.
- Reads when the session will wake by itself, from the list Claude Code gives as a turn ends. The prompt that comes with each wake-up is left alone.
- Goes over the conversation while the context rows are open, for the size of its images alone. It keeps nothing of it.
- Hears when you send a message and when one is queued, to clear `✗` and to know that a background task is over. It keeps nothing of the text.
- Asks whether its terminal window has the focus, to give a notice about the quota in the session you are at.
- Takes three shortcuts at the prompt, `ctrl+x j`, `ctrl+x l` and `ctrl+x u`, and `Esc` only while the demo plays. At any other time it hears `Esc` and lets it through: at rest, Claude Code may cancel the next turn of a `/loop` with it, so the `☾` of that turn leaves the band. It does not see your other keys or your draft.
- Keeps seven things on your machine, in the storage Claude Code gives each plugin. All of it goes on with the band off.
  - Whether the band is off.
  - The last quota reading, so that open sessions can share it: percentages, reset times and when it was read.
  - Which levels of the quota were already told, until their window resets.
  - Whether the account has no plan quota.
  - The tokens each session used, under its id, by model and ten minutes, for a week; what is older goes as sessions start or write. They also tell the hours you work. Sessions that have been silent for hours are added up into one entry, so this storage stays small.
  - When it began to count them.
  - Only while a session works or waits for you, or stands stopped by a response that failed, a line for the other sessions, under its id: its project folder's name and its model, whether it works or waits and since when, whether its conversation is in a turn, how many agents it has, when it failed, when the line was written, and the tool in use with, when there is one, the name of the file or of the site it is on. Descriptions and searches stay on your own screen. The line of a session that was killed stays until another one starts.
- Makes no network requests, runs no commands, and touches none of your files.
- Does not approve, block or change tool calls.

At install time Claude Code may warn that a hook "may approve or rewrite every tool call". That is shown for hooks modules the installer does not inspect. You can list what this one hooks and calls with `claude plugin validate ./cockpit`.

## Compatibility

| Claude Code | What works |
| --- | --- |
| 2.1.333 or later | The band, and the rows by click |
| 2.1.337 or later | The shortcuts as well |

Every change is tested on 2.1.333 and on 2.1.353. In the terminal the band opens its rows; in the desktop app, in VS Code and on mobile it shows the band alone.

## Troubleshooting

| What you see | What to do |
| --- | --- |
| No band at all | Check the version with `claude --version`: it needs 2.1.333 or later. Run `/cockpit on`, in case it was turned off in another session, then `/reload-plugins`. It also gives way while Claude Code shows a survey in its place. |
| The band has no `5h` or `7d` | The quota comes with the first response of a session. An account without a plan quota, such as one billed by the API, has none to show. |
| A figure has a `~` before it | On the quota: nobody has read it in the last hour, its window reset with nobody at work, or this session is new and shows what another one read last. The next response brings the real one. On the context: it is an estimate, until a request measures it. |
| No `Ctx` yet | It comes with the first response as well. |
| A click opens nothing | Clicks work in Claude Code's full-screen mode. In the classic one, which tmux uses by default, use the shortcuts. |
| A shortcut does nothing | The shortcuts need 2.1.337 or later, and give way to anything else you have bound to the same keys. Before the first response of a new session `ctrl+x l` and `ctrl+x u` have nothing to open, nor has `ctrl+x u` on an account without a plan quota. |
| You updated and nothing changed | Run `/reload-plugins` in each open window: every session loads the mod by itself. |
| The tokens by model look low | They are counted on this machine only, by sessions with this mod, since the time the first row says. |
| Too much movement | Set `animations` to false in `/plugin configure cockpit@cockpit`. |
| You are not sure what a symbol means | Run `/cockpit demo`: each scene says what it shows. |

If none of this helps, [open an issue](https://github.com/johnt1000/cockpit/issues/new/choose) with the output of `claude --version` and what the band shows.

## Development

```
claude plugin validate ./cockpit
claude plugin test ./cockpit
```

Translations live in `cockpit/hooks/i18n.ts`. Corrections and new languages are welcome. See [CONTRIBUTING](CONTRIBUTING.md).

## License

[MIT](LICENSE)
