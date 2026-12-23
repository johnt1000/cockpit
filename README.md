# cockpit

Know what Claude Code is doing, and what it is about to run out of, without asking. cockpit is a mod that keeps one line above the prompt: the model and its effort, how much of your 5-hour and weekly quota is used, and how full the context is.

It speaks up when there is something to act on: a quota that runs out before it resets, and at what time; an agent that has gone silent, or another window that waits for your answer; a prompt cache about to expire; a week of quota about to be lost.

It only informs, and it is not a script: the figures are the ones Claude Code already has. It uses no network, runs no command and touches none of your files.

[Português](README.pt-BR.md) · [Changelog](CHANGELOG.md)

![The band above the prompt, with its rows open one after another: what is at work, what fills the context and what each model used. A drawing with made-up figures.](.github/assets/band.svg)

## Install

In Claude Code 2.1.333 or later:

```
/plugin install cockpit --marketplace johnt1000/cockpit
```

The band comes up as soon as it is installed. `/cockpit demo` shows, in a minute and a half, what it can say.

- **Update**: Claude Code does not update it by itself unless you say so: in `/plugin`, under Marketplaces, choose cockpit and turn auto-update on. To do it by hand, choose it under Installed, then **Update now**. Run `/reload-plugins` in the windows already open.
- **Remove**: in `/plugin`, under Installed, choose cockpit, then **Uninstall**. What it kept stays on your machine for a while: [where, and how to erase it](#what-it-reads-and-what-it-does-not-do).

## Reading the band

```
✻ Opus 5.5 ×2 ◑    5h ╾┼──── 10% 23:30    7d ━━┼─── 35% Thu    Ctx ━━╾─── 40%
```

From left to right: the model, whose icon moves while it works, and how many agents are at work (`×2`); the effort (`◔` low, `◑` medium, `◕` high, `●` very high, `◉` max); how much of the 5-hour (`5h`) and of the weekly quota (`7d`) is used, and when each one resets; how full the context is (`Ctx`).

The stroke across a quota's line (`┼`) is where it would stand by now at an even pace. The thick part short of it means there is quota to spare; past it, that you are using it faster than it lasts.

**The band is grey while there is nothing to do.** One thing at a time takes a color, the most pressing one: yellow for a warning, red for what is used up or about to be. Whatever else has something to say keeps its sign, in the color of your text.

The rest comes only when there is something to tell:

| You see | It means | You can |
| --- | --- | --- |
| `×2 ⚠ 12m` | One of the 2 agents at work has written nothing for a long time: it has been on the same step for 12 minutes | Look at the rows: `ctrl+x`, then `j` |
| `▪1 7m` | A command has been running in the background for 7 minutes | The same rows say which |
| `✗1` | An agent failed since your last message | The same rows say which |
| `… 45s` | Nothing has come from the model for 45 seconds | Wait a little, or stop it and ask again |
| `Bash 3m`, `2m` | A tool has been running for 3 minutes, or the response has taken 2 | |
| `◆ storefront 12m` | Your session in that folder has waited 12 minutes for your answer, or stopped on an error then | Go to it |
| `⇄` | Another session is at work in the very folder of this one | Mind that both can change the same files |
| `⚠ out 22:10`, `⚠ 35 min` | At this pace the quota runs out at 22:10, or in 35 minutes, before it resets | Lower the effort, or start the next task on a lighter model |
| `100% ↺ 23:30` in red | The quota is used up until then | |
| `◌ ~45% will go unused` | The week resets within a day and a half, or with little but days off in between, and at this pace that much of it is lost | Do the heavy work now |
| `↑3` | The quota went up 3 points at the last reading, or since the agents at work began | |
| `✦` | The window has just reset | |
| `~` before a figure | An estimate, or a quota read some time ago, which may be higher by now | Go on: the next response puts it right |
| `↓17k · ~2 turns` | Tokens left before Claude Code compacts the conversation, and how many more turns fit. With `⚠`, your last turn added more than that | `/compact` with what to keep, or `/clear` |
| `◷ cache 4 min`, `◷ cache 0:45` | The prompt cache expires by then, and a message sent after that costs more quota | Send the next one before, if you have it |
| `❄ cache 152k` | The prompt cache has expired, or another model comes next, chosen by you or by plan mode: your next message caches those tokens again | `/clear`, if you are done with the conversation, or the model or mode you had, if you switched |
| `>200k` | With `opusplan`, the conversation is long enough for plan mode to go to Sonnet | `/compact`, to plan with Opus |
| `1M → 200k` | The context window has another size, as after a change of model | |
| `☾ 14:30` | This session wakes by itself then, for a `/loop` or a scheduled task. With `❄`, the prompt cache will have expired; with `+4m`, it is four minutes late | |

On a narrow terminal the items stand closer, and the same signs come with fewer words, such as `⚠ 22:10` and `❄ 152k`.

<details>
<summary>Each sign in full: how it is worked out, when it shows and when it leaves</summary>

| Item | Meaning |
| --- | --- |
| `✻` | Model in use. The icon breathes while the model is responding, blooms when it is done, and turns into a red `✗` for a moment if the response fails. The name breaks into particles when you switch models, in the color of the new one's family for that moment. |
| `◔ ◑ ◕ ● ◉` | Effort level, from low to max: that of the last request, or the one you have given to `/effort` since. While nobody says which one it is, it is left out: before the first request of a session, and after you change the model, until the next one. One chosen in the menu of `/effort` shows at once; one chosen there for this session alone comes with the next request. A level changed by a shortcut, such as `Shift+Up`, shows with the next request. |
| `━━╾─┼─` | How much is used, in halves of a cell; the last half fills only at 100%. The stroke (`┼`, or `┿` and `┽` over the thick part) is where the quota would stand by now at an even pace: by the clock in the 5-hour window, and by your hours in the week, once the mod has counted a week of them, so that a weekend ahead leaves nothing to spare. The context has none. |
| `5h` | Usage of the 5-hour quota window. One nobody has used yet has no end, and says where there is room that it starts with your next message. |
| `7d` | Usage of the weekly quota window. |
| `Limit` | Usage of the spend limit a Claude gateway sets on an account, by the gateway's own estimate. Only behind one. |
| `~37%` | A figure nobody has read in the last hour, or a `~0%` after a reset that came with no session at work. The quota is the whole account's, so the real one may be higher: `⚠` can stay, and `◌` leaves. In a session you have just opened, the last figures another one read stand dimmed, with a `~` and the reset of each, until its first response: that of the 5-hour window for an hour after it was read, that of the week for a day. They open no rows, and may be of another account if you use more than one. |
| `↑1` | The window went up 1 percentage point in the last reading. In bold when a response took five points of the 5 hours or more. Shown for one minute; while agents work, it adds up from when they started. The quota is the whole account's, so other open sessions count too. |
| `×2` | Agents working now, from a workflow or the Agent tool. The icon moves while there are any. In `×2 ⚠ 12m`, one of them has written nothing for ten minutes, with no agent of its own at work and no command still within its time limit; it has been on the same step for twelve. |
| `▪1 7m` | Commands and workflows running in the background, and for how long the first of them has. It shows at rest too. A monitor is left out: it waits for something to happen. |
| `✗1` | Agents that failed since your last message. It goes away when you send the next one. |
| `… 45s`, `Bash 3m`, `2m` | One of the three, while a response takes its time. `… 45s`: a request is open and nothing has come of it for that long, from 30 seconds on, and in color from three minutes: a model can think for a while with nothing told of it. It takes the animations, which are what hears the text come in. `Bash 3m`: the tool the response waits for, from a minute on, without the time a permission took; of several at once only the time of the response is told; not for agents, which are counted, nor for what waits for you. `2m`: how long the response has taken, from a minute on. |
| `>200k` | The setting is `opusplan`, plan mode is on and the conversation is past 200k tokens: the requests go to Sonnet, though Claude Code still names Opus. Known where Claude Code tells a mod of the switch into plan mode. |
| `⇄` | Another session of this machine is at work in the very folder of this one. Two folders of the same name are not taken for one. |
| `◆ storefront` | Another session of this machine, by the folder of its project, stopped until you answer a question or a permission, or by a response that failed in the last half hour. After the name, or the number, how long the one that has waited longest has done so, from a minute on. `◆2` when there are more: the rows of [what is at work](#what-is-at-work) say which. It takes a few seconds to show, or up to half a minute when no other session was at work in the last minute. With the quota used up, a failure is told in the rows alone. A session the quota stopped goes on by itself when that is back; one still stopped five minutes later counts here, for half an hour. |
| `23:30`, `Thu`, `40 min` | When the window resets, in your local time: the minutes left in its last hour, the time within twelve hours, and the day alone beyond that. Beside a `⚠` it has a `↺` before it, to be told from the time the quota runs out, and the hour as well where both fall on the same day. With the quota used up, `↺` and the whole moment say until when, counted down in the last five minutes; with both windows used up, only the one that comes back last says so. With usage credits on, work goes on past it and is billed. |
| `⚠ out Wed 13:00` | At the current pace, the window runs out at that time, before it resets. With `↺` beside it, you see for how long you would be without quota. In the last hour it says in how many minutes, and more than six hours ahead only the weekday. In the 5-hour window, what the last twenty minutes used counts as well, so that a burst of agents is told in time. The weekly one warns later, since nights and days off slow the pace down, and once the mod has counted a week of your hours it goes by them too: a weekend ahead is not taken for work, nor one behind for a slow start. After three days or more with next to no use, it leaves your hours aside for a few days. The weekly one also counts what the last day used: where another day like it would use the week up well before the reset, it warns, so that a day of many agents is told in time, after a limit reset too. That part stays quiet before a day off, when, by your hours, the next twenty-four have less than an hour of work in them, as long as the week is on course to end under 90%. Once a week of your hours is counted, the weekly one names no hour you do not work: an estimate that falls in the night or on a day off moves on to your next hour of work, going by the week before, and where none is left before the reset it names the day alone. Where you are at work right now with two hours or less to go, the time stays as it is. |
| `◌ ~45% will go unused` | At the current pace, that much of the weekly quota will still be unused when the window resets, and it does not carry over. Shown in the last day and a half, from 25% up. Before days off it shows sooner: in the last three and a half days, once your hours say that three hours of work or less are left before the reset. |
| `✦` | The window has just reset. Shown for a few seconds. |
| `◷ cache 0:45` | The prompt cache expires in 45 seconds. Shown in its last minute, with 50k tokens or more at stake; of a cache that lasts an hour, with 100k or more, from five minutes on, and in color in the last one: a request after it expires costs more quota. Where there is room it says how many: `0:45 · 152k`. |
| `❄ cache 152k` | Your next message caches those tokens again: the prompt cache has expired, you chose another model in the middle of the conversation, or plan mode changes which one comes next, and each model has a cache of its own. Shown from 50k tokens, until you send a message; an expired one in a session left open or in a conversation you bring back. It leaves as you go back to the model that wrote the cache, and does not show for one that answered in the last few requests, which still has most of the conversation. After a `/rewind` it counts no more than the conversation still holds. With `opusplan`, or `haiku`, the permission mode says which model comes next: the sign follows plan mode going on and off where Claude Code tells a mod, and stays away where it cannot be known. Above 200k tokens `opusplan` sends plan mode to Sonnet too, so nothing changes there. |
| `☾ 14:30` | This session will wake by itself at that time, for a `/loop` or a task you scheduled. Shown while it rests, with a `~` when it repeats, since one that does may start up to half an hour late: from a minute past its time it says how late it is, as `+4m`. A `❄` after it means the prompt cache, of 50k tokens or more, will have expired by then. After a `/resume` it comes back as the next turn ends. |
| `Ctx` | How full the context window is, and the token count. It measures against the same window as `/context`, which can be smaller than the model's. Where the conversation is more than a tenth past it, Claude Code is going by a wider one, and the band measures against the model's. During a response the count climbs live: it is estimated from the text coming in, and carries a `~` while it is, then set to the exact figure at the end of each model request, so it includes the latest reply. Right after a compaction, a rewind or a resume, `~` also marks an estimate, until the next response measures it. From half full on, `┤` on the line is where the conversation is compacted. The brighter part of the line is what the prompt cache does not hold: what came since the last request, or all of it once the cache has expired. `1M → 200k` tells for a minute of a window that changed size, and `compacting 25s` how long a compaction has been at it. |
| `↓17k` | Tokens left before automatic compaction, which runs before the window is full. `~2 turns` is how many more fit by what the last five added, once three have told. It replaces the token count when the room is down to a tenth of the window, or when the last turn added more than what is left: a `⚠` stands before it then. |

A quota window reaches its first level at 70% when it is used faster than it passes, and its second at 90%; the `Limit`, whose length is not known, reaches the first at 70% in any case. The context does at 70% as well, and its second at 90% or five points before automatic compaction, whichever comes first. A level has its figure in bold.

What takes the color, from the most pressing: a quota that is used up, a session that waits for you, a context about to be compacted, the quota that runs out first or is past 90%, an agent that seems stuck, one that failed, anything at its first level, a cache about to expire, a week that will go unused, and a cache that has expired. The first two levels are yellow and red, and the last two the soft color your theme has for suggestions. No sign is told by its color alone, and none by green against red: what matters has a sign or a figure in bold, and a color where the rest has none. A session has quota figures of its own after its first response; an account without a plan quota shows none. A window that resets while you are away goes back to `~0%` at that moment.

The quota is the same for every session you have open on this machine. When one of them gets a new figure, the others follow within 30 seconds, as long as they are on the same account.

When the terminal is narrow, the items stand closer first; then the band drops the `☾`, then the token counts and the words; then the bars get shorter, and next goes the reset time of the week, then that of the 5 hours, then the name after the `◆`, then the bars, then the `↑`, and at last the `↺` beside a `⚠`, that of the week before that of the 5 hours. What warns always stays, in fewer words: `⚠ 13:00`, `◌ ~45%`, `◷ 0:45`, `❄ 152k`, `⚠ ↓8k`, `◆1`, and the `↺` of a quota that is used up. Where not even that fits in one row, the band takes a second one.

</details>

## Seeing more

These items open into rows under the band. Click one, or press its shortcut at the prompt, even in the middle of a sentence; do it again to close. The rows stay open and keep up with what happens; `/clear`, a rewind, a resume and `/cockpit off` close them too, and those of what is at work close by themselves once there is nothing left to show. Your draft stays as it is.

| Click | Shortcut | Shows |
| --- | --- | --- |
| The model, with `×2`, `✗1` and `◆`, or `☾` | `ctrl+x`, then `j` | What is at work |
| `Ctx`, `◷` or `❄` | `ctrl+x`, then `l` | What fills the context |
| `5h` or `7d` | `ctrl+x`, then `u` | Where the quota stands, and what each model used |

There are up to ten rows, or seven for what fills the context, and fewer in a short terminal. The shortcuts need Claude Code 2.1.337 or later, and do nothing if you have bound them to something else. Clicking works where Claude Code handles the mouse, which is its full-screen mode: `/tui` says which mode you are in, and `/tui fullscreen` switches to it.

### What is at work

```
✻ Opus 5.5 ×3 ✗1 ◆ storefront ◑    5h ━╾┼─── 23% ↑3 04:30    7d ━━╾┼── 40% Thu    Ctx ━━╾─── 40%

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

`✶` agents, `▪` what runs in the background, `✗` what failed, `✓` what has just finished, `◆` and `▸` the other sessions.

<details>
<summary>How to read these rows</summary>

- The first row adds up what is at work now.
- `✶` an agent at work: the icon breathes with the one on the band. Then its model, the tool it is using, how long it has been at work, and its tokens. `(+2)` means it asked for two more tools at once.
- `· 6m`: how long it has been on that same step, shown from one minute. After five minutes without writing anything, its icon turns into a `⚠` and it moves up, since the agent may be stuck, or waiting for you. One that runs a command is given until a minute past its time limit, when that comes later, and one that waits for an agent of its own is not marked.
- `▪` a background shell, a monitor or a workflow. A workflow comes before its agents, with how many of those that began are over (`1/3`); a monitor only waits, and comes last, dimmed. `~7m`: nobody here saw it start, and that is how long it has been known. Claude Code moves a command that runs past its time limit to the background, so one can be there without you asking.
- `✗` what failed since your last message.
- `☾` when this session will wake by itself, and whether it does so again. What it will be asked is not shown.
- `✓` what finished well in the last minute.
- With nothing left to show, the rows close by themselves after a few seconds.
- **Other sessions** open on this machine, by the folder of their project, with the tool in use and the file it is on: `▸` at work, with the agents it has, `◆` stopped until you answer a question or a permission, and `✗` stopped by a response that failed, until you ask something of it again, or by the quota, with `↺` and the time at which that is back. Those at rest are left out. The news takes a few seconds, the first session to start work after a quiet minute up to half a minute with the rows closed, and a session that was killed leaves after a little over a minute. They need this mod at 0.8.0 or later.
- `+7`: how many more did not fit.

A narrow terminal drops the model first, then the tokens, then how long each has been at work. The tokens are those of the agent's last request plus all it wrote, in bold when one is well above the others. They compare agents; they are not the quota each one spent.

</details>

### What fills the context

```
✻ Opus 5.5 ◑    5h ━╾┼─── 23% 04:30    7d ━━╾┼── 40% Thu    Ctx ━━━╾── 62% 248.0k/400k

  ░░░▒▒▓▓▓▓▓███████████████·········┆·····  ↓~92k

  █ tools        ~150k  Read ~96k · Bash ~31k · Grep ~12k
  ▓ messages      ~46k
  ▒ attachments   ~20k
  ░ fixed         ~32k  System tools ~14k · Memory files ~9k
```

The total is measured and the parts are estimates; `┆` is where automatic compaction runs.

<details>
<summary>How to read these rows</summary>

- **tools**: tool calls and their results, with the tools that take the most.
- **messages**: what you and Claude wrote.
- **attachments**: what Claude Code adds to the conversation, such as files and reminders.
- **fixed**: there before the conversation starts: system prompt, tools, skills, memory files. A compaction does not shrink it. The names are the ones `/context` uses.
- `┆`: where automatic compaction runs, and `↓` how many tokens are left before it.
- `↑12k`: what a part gained since you last closed these rows, from 1k tokens on. It starts over when the conversation gets shorter.

The total is measured. The parts are Claude Code's own estimates, scaled so that together they make the total, with images counted at about 1.5k tokens each: Claude Code estimates them by the size of the file, which can be a hundred times more. While a turn runs, what comes in is added as it comes: what you and Claude wrote to the messages, the rest to the tools. The end of the turn puts it right.

</details>

### Where the quota stands, and what each model used

```
✻ Opus 5.5 ◑    5h ━━─┼── 37% 04:30    7d ━━╾┼── 42% Thu    Ctx ━───── 13% 50.6k/400k

  5h  ━━━━╾──┼────  37%  0.6×  ends at ~62%  resets 04:30 · 2h00
  7d  ━━━━━─┼─────  42%  0.8×  ends at ~81%  resets Thu 21:00 · 3d
  this session: ~64% of what this machine used in the 5 hours

  tokens by model since Sun 11:09, on this machine

                 5h              7d
  ✶ Opus 5.5     ━━━━━─  310k    ━━╾───  4.2M  ↑12k
    Fable 5.2    ──────     0    ━━╾───    2M
    Haiku 5.5    ━─────  134k    ━─────  900k
```

The first rows are the quota: how much is used, how many times faster than an even pace (`1.4×` is too fast, `0.8×` leaves some over), where it is heading, and when it resets. Under them, tokens read for the first time or written, by all the sessions of this machine; the order and the bars go by weight, as `/usage` counts it. Neither is a share of the quota.

<details>
<summary>How to read these rows</summary>

The quota comes as one figure for the whole account, with no word on which model spent it. So every session writes down the tokens of its own requests, those of agents and compactions included, and the rows add up all the sessions of this machine, open or closed.

- `1.4×`: the quota is being used 1.4 times faster than would last until the reset, by the clock in the 5 hours and by your hours in the week, once a week of them is counted. It waits until a twentieth of the window has gone by. The end is where that pace leads, and a `⚠` takes its place where that is before the reset.
- The part of this session is of what this machine used in the 5-hour window, by weight, as the bars below, and not of the quota: what other machines and the Claude apps spend is not known here.
- The figures are what each model read for the first time or wrote. The bar is its share of what this machine used in the window, by weight, as Claude Code counts it to tell in `/usage` what your usage went to: against a token read again from the prompt cache, one read for the first time weighs 10, one written to the cache 12.5 and one the model writes 50, and the family multiplies that: Haiku by 1, Opus by 5, Fable by 10, Sonnet and any other by 3. The rows are in that order, so a model can come first with fewer tokens, and one that is alone there has no bar. A window that holds what an older version of cockpit wrote goes by the tokens: for up to a week after an update, or while a session still runs the older one.
- The model of this session stands in bold and the others are dimmed, and a model at work right now, in the conversation or in an agent, breathes beside its name as the icon on the band does. The rows follow each request as it ends, of the conversation or of an agent, and `↑12k` is what a model gained in the latest burst of work; it goes a minute after the last request. A change of model makes the new one write the whole conversation into its cache, which shows as a large `↑`.
- None of this is a share of the quota: Anthropic does not say how a plan counts these tokens.
- Not counted: other machines, the Claude apps, sessions without this mod, the small requests Claude Code makes for itself, such as the one for a title, and whatever came before it was installed or updated to 0.7.0. The sessions of another account on this machine are. The first row says since when it counts.

</details>

## Settings

| What | How | Default |
| --- | --- | --- |
| Language of the band | `/plugin configure cockpit@cockpit`, `language` | `auto` |
| Symbols, for a font that lacks the usual ones | `/plugin configure cockpit@cockpit`, `symbols` | `usual` |
| Animations | `/plugin configure cockpit@cockpit`, `animations` | on |
| Notices about the quota and the context | `/plugin configure cockpit@cockpit`, `alerts` | on |
| The band itself | `/cockpit off`, `/cockpit on` | on |
| A tour of the band | `/cockpit demo` | |

The first four are in `/config` as well: type `cockpit` there. A change holds at once, in the windows already open too.

<details>
<summary>Language</summary>

English, Português (Brasil), Español, Français, Deutsch, 日本語, 简体中文 and 한국어.

The default, `auto`, follows the Claude Code language setting, then your system locale (`LC_ALL`, `LC_MESSAGES` or `LANG`, none of which Windows sets), then English. To pick one for the band alone, run `/plugin configure cockpit@cockpit`.

</details>

<details>
<summary>Symbols</summary>

With `symbols` set to `plain`, every sign is drawn with a character of any keyboard, as wide as the one it stands for:

| Usual | Plain | Usual | Plain |
| --- | --- | --- | --- |
| `━╾─` | `==-` | `◆` | `?` |
| `┼` | <code>&#124;</code> | `✗` | `X` |
| `✻` | `*` | `◌` | `o` |
| `◔ ◑ ◕ ● ◉` | `1 2 3 4 5` | `◷` | `&` |
| `⚠` | `!` | `❄` | `#` |
| `↺` | `@` | `☾` | `z` |
| `↑ ↓` | `^ v` | `✦` | `+` |

</details>

<details>
<summary>Turning it off and on</summary>

`/cockpit off` hides the band, its notices and its shortcuts. `/cockpit on` brings it back, and `/cockpit` alone changes nothing: it says whether the band is on, what else can be typed and, at a terminal with the band on, the shortcuts of the rows. The choice is kept for your next sessions, and the open ones follow within 30 seconds. The mod goes on counting tokens and telling the other sessions about this one; to stop that too, disable the plugin in `/plugin`.

`/cockpit demo` plays 45 seconds of made-up figures on the band, with a line under it saying what each scene shows: the band at rest, a response streaming, the pace warning, the quota used up, a window that resets, the quota that would go unused, the cache, the context near compaction, another session that waits, the rows of what is at work, of what fills the context and of the quota, and a session that will wake by itself. In an app, where no rows open and `Esc` does not reach it, it leaves out their scenes and takes half a minute. `▶ demo 0:42` stays on the band meanwhile. It ends by itself, with `Esc`, with `/cockpit demo` again, with `/cockpit off`, or when you send a message. Nothing of it is saved or told to other sessions, and the session's own figures are kept and come back as they are.

</details>

<details>
<summary>Alerts</summary>

Claude Code shows a short notice, and a light crosses the item once, when:

- the `Limit` gets on course to run out before its reset, or the 5-hour window does, once half of it is used or it would run out within half an hour, with the time at which it would run out. The `⚠` on the band does not wait for that;
- a quota window goes past 70% ahead of time, or past 90%, where the notice of the 5-hour one says when it would run out as well;
- the context passes 70%, or its error level.

The first time a sign shows on this machine, a notice says once what it means, while nothing is being answered and one at a time.

Each is told once. With several sessions open, a notice about the quota is given once for all of them: by the one you are at, where the terminal says which one that is, or by the one that got the figure. A session you have just opened tells it too, when no other one has. To turn this off, run `/plugin configure cockpit@cockpit` and set `alerts` to false.

</details>

<details>
<summary>Animations</summary>

While the model is responding, only the icon moves. It breathes in the colors of your terminal and is painted over where it stands, so the rest of the band is not drawn again for it; the figures catch up every six seconds. Percentages and bars count up when a new reading raises them, and the context bar falls to its new level after a compaction. A light crosses an item once, in a little over a second, when it turns into a warning, when its window has just reset, and when another session starts to wait for you. Nothing moves while Claude Code is idle, but for the last minute of the prompt cache, the minutes left in the last hour before a reset, the times in rows you have open, and a quota figure that changes: one another session read, or a window that resets. To turn off every animation, run `/plugin configure cockpit@cockpit` and set `animations` to false. The figures still change then: the context once for each model request, and the countdown of the cache every 15 seconds. With a screen reader on, with Reduce motion on in Claude Code's `/config`, or in an app, the animations are off by themselves.

For a screen reader the band is written in words, with no line and no sign: `Opus 5.5, effort high. 5h 62%, out 22:43, resets 00:35. Ctx 25%, 100.0k/400k.`

</details>

## What it reads, and what it does not do

It informs, and nothing more:

- It makes no network requests, runs no commands, and touches none of your files.
- It does not approve, block or change tool calls, and does not see your draft.
- While it works, it paints over one cell of its own band, the icon.
- Your words (prompts, commands, descriptions, searches) never reach another session. The other sessions of this machine are told the name of the project's folder, a number made of its path (which says whether two are in the same one, and nothing else), the model, and the tool in use with the name of the file or of the site it is on.
- What it keeps is in one file of your user alone, in `~/.claude/plugins/store/`, whose name begins with `cockpit_cockpit`: figures, session ids and the line for the other sessions. Uninstalling the plugin leaves the file there; Claude Code clears it once no session has used it for 30 days, and you can delete it yourself, with your sessions closed.

`claude plugin install` and `claude plugin enable` may warn that a hook "may approve or rewrite every tool call". Claude Code says so of any mod, since it does not look inside one there; this one does neither. To see what it hooks and calls, before you install it or after:

```
claude plugin marketplace add johnt1000/cockpit
claude plugin validate ~/.claude/plugins/marketplaces/cockpit/cockpit
```

Among its calls there is no `$.http`, `$.process` or `$.fs`: no network, no commands, no files. A `gating hook without .catch` is a place where a mod could refuse something: if this one ever fails there, Claude Code goes on without it.

If you find a way to make it do otherwise, [report it in private](SECURITY.md).

<details>
<summary>All that it reads and keeps</summary>

- Asks Claude Code which model the session is on, and for its list of settings, of which it goes by three: the language, Reduce motion and, where Claude Code does not say which model comes next, the model you set. Hears when you pick a model, and the level you give to `/effort`. Reads the quota, context and prompt cache figures of the session, and the `LC_ALL`, `LC_MESSAGES`, `LANG`, `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` and `CLAUDE_CODE_EFFORT_LEVEL` environment variables.
- Asks Claude Code for the agents of the session, every half a minute and as you open the rows of what is at work: which are at work, their names, their models and when they began.
- Reads one more setting, the effort of each model (`modelSettings`), as the menu of `/effort` opens and closes: nothing else says what was chosen there.
- Asks Claude Code whether a screen reader is on, whether the session is at work, waiting or at rest, where it is drawn, its id and the folder of its project, and hears when a setting changes and when an app opens it.
- Counts the characters of the reply as it streams, to estimate tokens. It does not keep, change or send the text.
- Follows the work in the background: the name and tokens of each agent, the tools it asks for and what they are about (a description, a file name, a search), and the background shells, monitors and workflows. It never shows a command or a prompt, except the program a shell runs, when it has no description.
- Reads when the session will wake by itself, from the list Claude Code gives as a turn ends. The prompt that comes with each wake-up is left alone.
- Goes over the conversation while the context rows are open, for the size of its images alone. It keeps nothing of it.
- Hears whether it was the quota that stopped a response, to tell the other sessions when this one can go on.
- Hears when you send a message and when one is queued, to clear `✗` and to know that a background task is over. It keeps nothing of the text.
- Asks whether its terminal window has the focus, to give a notice about the quota in the session you are at.
- Takes three shortcuts at the prompt, `ctrl+x j`, `ctrl+x l` and `ctrl+x u`, and `Esc` only while the demo plays. At any other time it hears `Esc` and lets it through: at rest, Claude Code may cancel the next turn of a `/loop` with it, so the `☾` of that turn leaves the band. It does not see your other keys or your draft.
- Keeps nine things in that file, the storage Claude Code gives each plugin. All of it goes on with the band off.
  - Whether the band is off.
  - The last quota reading, so that open sessions can share it: percentages, reset times and when it was read.
  - Which levels of the quota were already told, until their window resets.
  - Which signs have been explained.
  - What the week stood at over the last day, for the weekly `⚠`: percentages, when each was read and when that week resets.
  - Whether the account has no plan quota.
  - The tokens each session used and what they weigh, under its id, by model and ten minutes, for a week; what is older goes as sessions start or write. They also tell the hours you work. Sessions that have been silent for hours are added up into one entry, and those with nobody at the keyboard, as `claude -p` runs them, write in that one, so this storage stays small.
  - When it began to count them.
  - Only while a session works or waits for you, or stands stopped by a response that failed, a line for the other sessions, under its id: its project folder's name, a number made of the folder's path, its model, whether it works or waits and since when, whether its conversation is in a turn, how many agents it has, when it failed, when the quota that stopped it is back, when the line was written, and the tool in use with, when there is one, the name of the file or of the site it is on. Descriptions and searches stay on your own screen. The line of a session that was killed stays until another one is opened.

</details>

## Compatibility

| Where | What works |
| --- | --- |
| The terminal, with Claude Code 2.1.333 or later | The band, and its rows by click in the full-screen mode |
| The terminal, with 2.1.337 or later | The shortcuts as well |
| The desktop app, and VS Code with its extension at 2.1.333 or later | The band alone. In a WSL session of the desktop app, nothing; in an SSH one, only with cockpit installed on that machine too |
| The phone and claude.ai, through Remote Control | Nothing there: the band stays in the terminal the session runs in |
| `claude -p` | Nothing is drawn. Its tokens and the quota it reads count for the other sessions |

Every change, and every morning what stands on `main`, is tested on 2.1.333 and on the stable and the latest Claude Code, in the terminal. What is said here of the apps comes from Claude Code's documentation: if you see something else, [tell us](https://github.com/johnt1000/cockpit/issues/new/choose).

With a Team or an Enterprise login, or on a machine an organization manages, Claude Code keeps some events from the mods a person installs. There `☾`, the `❄` of a conversation you bring back and the row of a workflow do not show, and after a `/compact` the `Ctx` is right again only from the next response on. The tokens a compaction uses are not counted, and a model picked with its shortcut shows with the next request, with no `❄` before it. The **Errors** tab of `/plugin` says so: nothing is broken.

## Troubleshooting

| What you see | What to do |
| --- | --- |
| No band at all | Where a line above the prompt says `plugin panel hidden`, `ctrl+x ctrl+a` brings it back. Otherwise look at `/plugin`: under its tabs it names the mods at work, and **Errors** says why one is not. Claude Code must be 2.1.333 or later, and `disableAllHooks`, `--safe-mode`, `--bare` or an organization keep mods out. With cockpit at work, `/cockpit` says whether the band was turned off, in this session or in another, and `/cockpit on` brings it back. It also gives way while Claude Code shows a survey in its place. |
| The band has no `5h` or `7d` | The quota comes with the first response of a session. An account without a plan quota, such as one billed by the API, has none to show. |
| The band has a `7d` and no `5h` | Your account has no 5-hour limit, as a verified Ultra one: the week is all there is to show. |
| Claude Code says the limit of Fable is reached, and the band is green | On some plans Fable has a weekly limit of its own, which Claude Code does not tell mods. `/usage` shows it. |
| A figure has a `~` before it | On the quota: nobody has read it in the last hour, its window reset with nobody at work, or this session is new and shows what another one read last. The next response brings the real one. On the context: it is an estimate, until a request measures it. |
| No effort, or no `Ctx` yet | They come with the first response as well. After a change of model the effort is back with the next one. |
| A click opens nothing | Clicks work in Claude Code's full-screen mode: run `/tui fullscreen`, or use the shortcuts. With a screen reader, and in the `tmux -CC` of iTerm2, there are only the shortcuts. |
| A shortcut does nothing | The shortcuts need 2.1.337 or later, and give way to anything else you have bound to the same keys. Before the first response of a new session `ctrl+x l` and `ctrl+x u` have nothing to open, nor has `ctrl+x u` on an account without a plan quota. |
| You updated and nothing changed | Run `/reload-plugins` in each open window: every session loads the mod by itself. |
| The tokens by model look low | They are counted on this machine only, by sessions with this mod, since the time the first row says. |
| The times are hours off | Claude Code runs on another machine or in a container, and goes by the clock there. Add `"env": { "TZ": "Europe/Dublin" }`, with your own time zone, to its `settings.json`. The commands Claude runs get it as well. |
| Too much movement | Set `animations` to false in `/plugin configure cockpit@cockpit`. |
| You are not sure what a symbol means | Run `/cockpit demo`: each scene says what it shows. |

If none of this helps, [open an issue](https://github.com/johnt1000/cockpit/issues/new/choose) with the output of `claude --version` and what the band shows.

## Development

```
claude plugin validate --strict ./cockpit
claude plugin test ./cockpit
```

Translations live in `cockpit/hooks/i18n.ts`. Corrections and new languages are welcome. See [CONTRIBUTING](CONTRIBUTING.md), and [PHILOSOPHY](PHILOSOPHY.md) for what the project is for.

## License

[MIT](LICENSE)
