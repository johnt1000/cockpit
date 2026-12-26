# cockpit

Know what Claude Code is doing, and what it is about to run out of, without asking. cockpit is a mod that keeps one line above the prompt: the model and its effort, what is at work, how much of your 5-hour and weekly quota is used, and how full the context is.

It speaks up when there is something to act on: a quota that runs out before it resets, and at what time; an agent that has gone silent; another window that waits for your answer, has failed, or finished while you were elsewhere; a prompt cache about to expire; a week of quota about to be lost.

It only informs, and it is not a script: the figures are the ones Claude Code already has. It uses no network, runs no command and touches none of your files.

[Português](README.pt-BR.md) · [Changelog](CHANGELOG.md)

![The band above the prompt, with its rows open one after another: what is at work, what fills the context and what each model used. A drawing with made-up figures.](.github/assets/band.svg)

## Install

In Claude Code 2.1.333 or later:

```
/plugin install cockpit --marketplace johnt1000/cockpit
```

The band comes up as soon as it is installed. `/cockpit demo` shows, in 45 seconds, what it can say.

- **Update**: Claude Code does not update it by itself unless you say so: in `/plugin`, under Marketplaces, choose cockpit and turn auto-update on. To do it by hand, choose it under Installed, then **Update now**. Run `/reload-plugins` in the windows already open.
- **Remove**: in `/plugin`, under Installed, choose cockpit, then **Uninstall**. What it kept stays on your machine for a while: [where, and how to erase it](#what-it-reads-and-what-it-does-not-do).

## Reading the band

```
✻ Opus 5.5 ×2 5m ◑    5h ╾┼──── 10% 23:30    7d ━━┼─── 35% Thu    Ctx ━━╾─── 40%
```

From left to right: an icon for the state of the session, and the model; what is alive, which is how many agents are at work and for how long the first of them has been (`×2 5m`) or, with none, the tool in use; the effort (`◔` low, `◑` medium, `◕` high, `●` very high, `◉` max); how much of the 5-hour (`5h`) and of the weekly quota (`7d`) is used, and when each one resets; how full the context is (`Ctx`).

The icon breathes, in color, while Claude works, and says how the last response ended: `✓` well, `✗` on an error. At rest it is a quiet `✻`.

The stroke across a quota's line (`┼`) is where it would stand by now at an even pace. The thick part short of it means there is quota to spare; past it, that you are using it faster than it lasts.

**What is still is grey, what is alive is lit, and what needs you has the only alert color.** One thing at a time takes it, the most pressing one: yellow for a warning, red for what has failed, is used up or is about to be. Whatever else has something to say keeps its sign, in the color of your text.

The rest comes only when there is something to tell:

| You see | It means | You can |
| --- | --- | --- |
| The icon breathing, in color | Claude is at work: a response, a compaction, or agents | |
| `✓` in its place | The response ended well. It stays until your next message, or for ten minutes | |
| `✗` in its place, in red | The response failed. It stays until your next message | Send it again |
| `Read 12s` | The response has waited 12 seconds for that tool | |
| `… 45s` | Nothing has come from the model for 45 seconds | Wait a little, or stop it and ask again |
| `×2 5m` | 2 agents are at work, the first of them for 5 minutes | Look at the rows: `ctrl+x`, then `j` |
| `×2 ⚠ 12m` | One of the 2 agents at work has written nothing for a long time: it has been on the same step for 12 minutes | The same rows say which |
| `▪1 7m` | A command, or something else in the background, has been running for 7 minutes | The same rows say which |
| `✗1` | An agent failed since your last message | The same rows say which |
| `◆ storefront 12m` | Your session in that folder has waited 12 minutes for your permission or your answer | Go to it |
| `✗ storefront 12m` | It stopped on an error, 12 minutes ago | Go to it |
| `✓ storefront 12m` | It finished 12 minutes ago, with you elsewhere | Go to it when you can |
| `⇄` | Another session is at work in the very folder of this one | Mind that both can change the same files |
| `⚠ out 22:10`, `⚠ 35 min` | At this pace the quota runs out at 22:10, or in 35 minutes, before it resets | Lower the effort, or start the next task on a lighter model |
| `100% ↺ 23:30` in red | The quota is used up until then | |
| `◌ ~45% will go unused` | The week resets within a day and a half, or with little but days off in between, and at this pace that much of it is lost | Do the heavy work now |
| `↑3` | The quota went up 3 points at the last reading, or since the agents at work began | |
| `~` before a figure | An estimate, or a quota read some time ago, which may be higher by now | Go on: the next response puts it right |
| `↓17k · ~2 turns` | Tokens left before Claude Code compacts the conversation, and how many more turns fit. With `⚠`, your last turn added more than that | `/compact` with what to keep, or `/clear` |
| `◷ cache 4 min`, `◷ cache 0:45` | The prompt cache expires by then, and a message sent after that costs more quota | Send the next one before, if you have it |
| `❄ cache 152k` | The prompt cache has expired, or another model comes next, chosen by you or by plan mode: your next message caches those tokens again | `/clear`, if you are done with the conversation, or the model or mode you had, if you switched |
| `☾ 14:30` | This session wakes by itself then, for a `/loop` or a scheduled task. With `❄`, the prompt cache will have expired; with `+4m`, it is four minutes late | |

On a narrow terminal the items stand closer, and the same signs come with fewer words, such as `⚠ 22:10` and `❄ 152k`.

<details>
<summary>Each sign in full: how it is worked out, when it shows and when it leaves</summary>

| Item | Meaning |
| --- | --- |
| `✻` | The model in use, behind the icon of the session. The icon breathes, in color and bold, while a response comes in, the conversation is compacted or agents are at work, and gives that color up as soon as something else on the band has one; where nothing moves, as with the animations off, it is a lit `✶`. A response that ended well leaves a `✓` until your next message, or for ten minutes, and not while agents or a workflow go on. One that failed leaves a `✗` until your next message. At rest, and after a response you stopped, it is a dim `✻`. The name breaks into particles when you switch models, in the color of the new one's family for that moment. |
| `◔ ◑ ◕ ● ◉` | Effort level, from low to max: that of the last request, or the one you have given to `/effort` since. While nobody says which one it is, it is left out: before the first request of a session, and after you change the model, until the next one. One chosen in the menu of `/effort` shows at once; one chosen there for this session alone comes with the next request. A level changed by a shortcut, such as `Shift+Up`, shows with the next request. |
| `━━╾─┼─` | How much is used, in halves of a cell; the last half fills only at 100%. The stroke (`┼`, or `┿` and `┽` over the thick part) is where the quota would stand by now at an even pace: by the clock in the 5-hour window, and by your hours in the week, once the mod has counted a week of them, so that a weekend ahead leaves nothing to spare. The context has none. |
| `5h` | Usage of the 5-hour quota window. One nobody has used yet has no end, and says where there is room that it starts with your next message. |
| `7d` | Usage of the weekly quota window. |
| `Limit` | Usage of the spend limit a Claude gateway sets on an account, by the gateway's own estimate. Only behind one. |
| `~37%` | A figure nobody has read in the last hour, or a `~0%` after a reset that came with no session at work. The quota is the whole account's, so the real one may be higher: `⚠` can stay, and `◌` leaves. In a session you have just opened, the last figures another one read stand dimmed, with a `~` and the reset of each, until its first response: that of the 5-hour window for an hour after it was read, that of the week for a day. They open no rows, and may be of another account if you use more than one. |
| `↑1` | The window went up 1 percentage point in the last reading. In bold when a response took five points of the 5 hours or more. Shown for one minute; while agents work, it adds up from when they started. The quota is the whole account's, so other open sessions count too. |
| `×2` | Agents working now, from a workflow or the Agent tool. The icon moves while there are any. From a minute on, how long the first of them has been at it follows, as `×2 5m`, with a `~` where nobody saw it start; on a narrow terminal it is left out. In `×2 ⚠ 12m`, one of them has written nothing for ten minutes, with no agent of its own at work and no command still within its time limit; it has been on the same step for twelve. |
| `▪1 7m` | What runs in the background with no agent to follow (commands, monitors, workflows between agents and calls to a server's tool), and for how long the first of them has. It shows at rest too. Beside agents only the count shows. |
| `✗1` | Agents that failed since your last message. It goes away when you send the next one. |
| `… 45s`, `Read 12s` | One of the two, while a response takes its time. `… 45s`: a request is open and nothing has come of it for that long, from 30 seconds on, and in color from three minutes: a model can think for a while with nothing told of it. With the animations off it is looked at once a minute, and told from a minute and a half on. `Read 12s`: the tool the response waits for, from 5 seconds on, without the time a permission took; where different ones run at once it is `tools 12s`, since nothing tells which still runs. Not for agents, which are counted, nor for what waits for you. Beside agents it is in the rows alone. It shows only where it fits beside all the rest, so a narrow terminal mostly does not have it. With the animations off it is the name alone for its first minute. |
| `⇄` | Another session of this machine is at work in the very folder of this one. Two folders of the same name are not taken for one. |
| `◆ storefront`, `✗ storefront`, `✓ storefront` | Another session of this machine, by the folder of its project, and of its worktree where it has one, with something for you. `◆`: it waits until you answer a question or a permission. `✗`: a response of it failed, in the last half hour. `✓`: it finished with you elsewhere, in the last half hour, and you have not been back to it; it is lit, with no alert color. One that goes on by itself, with a `/loop`, a task that repeats, a monitor or a workflow, has not finished. The band has one kind at a time, the most pressing, in that order; with several of that kind, their number, as `◆2`, or for `✗` the name of the first and how many more, as `✗ storefront +1`, since `✗1` alone is an agent of this session: the rows of [what is at work](#what-is-at-work) say which. After the name, or the number, how long the one that has waited longest has done so, from a minute on. It takes a few seconds to show, or about ten when no other session was at work in the last minute. With the quota used up, a failure is told in the rows alone. So are the `✗` and the `✓` of another session while an agent of this one has failed: `✗1` is the nearer of them. A session the quota stopped goes on by itself when that is back; one still stopped five minutes later counts here, for half an hour. Whether you were elsewhere goes by the focus of that session's terminal; where the terminal does not say, only a response that went on for a minute or more after you last wrote, answered or opened the rows there counts as finished with you away, and its `✓` leaves after ten minutes. |
| `23:30`, `Thu`, `40 min` | When the window resets, in your local time: the minutes left in its last hour, the time within twelve hours, and the day alone beyond that. Beside a `⚠` it has a `↺` before it, to be told from the time the quota runs out, and the hour as well where both fall on the same day. With the quota used up, `↺` and the whole moment say until when, counted down in the last five minutes; with both windows used up, only the one that comes back last says so. With usage credits on, work goes on past it and is billed. |
| `⚠ out Wed 13:00` | At the current pace, the window runs out at that time, before it resets. With `↺` beside it, you see for how long you would be without quota. In the last hour it says in how many minutes, and more than six hours ahead only the weekday. In the 5-hour window, what the last twenty minutes used counts as well, so that a burst of agents is told in time. The weekly one warns later, since nights and days off slow the pace down, and once the mod has counted a week of your hours it goes by them too: a weekend ahead is not taken for work, nor one behind for a slow start. After three days or more with next to no use, it leaves your hours aside for a few days. The weekly one also counts what the last day used: where another day like it would use the week up well before the reset, it warns, so that a day of many agents is told in time, after a limit reset too. That part stays quiet before a day off, when, by your hours, the next twenty-four have less than an hour of work in them, as long as the week is on course to end under 90%. Once a week of your hours is counted, the weekly one names no hour you do not work: an estimate that falls in the night or on a day off moves on to your next hour of work, going by the week before, and where none is left before the reset it names the day alone. Where you are at work right now with two hours or less to go, the time stays as it is. |
| `◌ ~45% will go unused` | At the current pace, that much of the weekly quota will still be unused when the window resets, and it does not carry over. Shown in the last day and a half, from 25% up. Before days off it shows sooner: in the last three and a half days, once your hours say that three hours of work or less are left before the reset. |
| `◷ cache 0:45` | The prompt cache expires in 45 seconds. Shown in its last minute, with 50k tokens or more at stake; of a cache that lasts an hour, with 100k or more, from five minutes on, and in color in the last one: a request after it expires costs more quota. Where there is room it says how many: `0:45 · 152k`. |
| `❄ cache 152k` | Your next message caches those tokens again: the prompt cache has expired, you chose another model in the middle of the conversation, or plan mode changes which one comes next, and each model has a cache of its own. Shown from 50k tokens, until you send a message; an expired one in a session left open or in a conversation you bring back. It leaves as you go back to the model that wrote the cache, and does not show for one that answered in the last few requests, which still has most of the conversation. After a `/rewind` it counts no more than the conversation still holds. With `opusplan`, or `haiku`, the permission mode says which model comes next: the sign follows plan mode going on and off where Claude Code tells a mod, and stays away where it cannot be known. Above 200k tokens `opusplan` sends plan mode to Sonnet too, so nothing changes there. |
| `☾ 14:30` | This session will wake by itself at that time, for a `/loop` or a task you scheduled. Shown while it rests, with a `~` when it repeats, since one that does may start up to half an hour late: from a minute past its time it says how late it is, as `+4m`. A `❄` after it means the prompt cache, of 50k tokens or more, will have expired by then. After a `/resume` it comes back as the next turn ends. |
| `Ctx` | How full the context window is, and the token count. It measures against the same window as `/context`, which can be smaller than the model's. Where the conversation is more than a tenth past it, Claude Code is going by a wider one, and the band measures against the model's. During a response the count climbs live: it is estimated from the text coming in, and carries a `~` while it is, then set to the exact figure at the end of each model request, so it includes the latest reply. Right after a compaction, a rewind or a resume, `~` also marks an estimate, until the next response measures it. From half full on, `┤` on the line is where the conversation is compacted. `compacting 25s` says how long a compaction has been at it. |
| `↓17k` | Tokens left before automatic compaction, which runs before the window is full. `~2 turns` is how many more fit by what the last five added, once three have told. It replaces the token count when the room is down to a tenth of the window, or when the last turn added more than what is left: a `⚠` stands before it then. |

A quota window reaches its first level at 70% when it is used faster than it passes, and its second at 90%; the `Limit`, whose length is not known, reaches the first at 70% in any case. The context does at 70% as well, and its second at 90% or five points before automatic compaction, whichever comes first. A level has its figure in bold. The first one of a quota has no color of its own while its pace does not end it early: 80% with 79% of the week gone by asks nothing of you.

What takes the color, from the most pressing: a quota that is used up, a response of this session that failed, another session that waits for you or failed, a context about to be compacted, the quota that runs out first or is past 90%, an agent that seems stuck, a model that has been silent for three minutes, an agent that failed, anything at its first level, a cache about to expire, a week that will go unused, and a cache that has expired. The first two levels are yellow and red, and the last two the soft color your theme has for suggestions. No sign is told by its color alone, and none by green against red: what matters has a sign or a figure in bold, and a color where the rest has none. A session has quota figures of its own after its first response; an account without a plan quota shows none. A window that resets while you are away goes back to `~0%` at that moment.

The quota is the same for every session you have open on this machine. When one of them gets a new figure, the others follow within 30 seconds, as long as they are on the same account.

When the terminal is narrow, the items stand closer first; then the band drops the `☾`, then the token counts and the words; then the bars get shorter, and next goes the reset time of the week, then that of the 5 hours, then the name after the `◆`, then the bars, then the `↑`, and at last the `↺` beside a `⚠`, that of the week before that of the 5 hours. The tool in use and the time of the agents come only where they fit beside all that: nothing is given up for them but the wider space. What warns always stays, in fewer words: `⚠ 13:00`, `◌ ~45%`, `◷ 0:45`, `❄ 152k`, `⚠ ↓8k`, `◆1`, `✗ storefront`, and the `↺` of a quota that is used up. Where not even that fits in one row, the band takes a second one.

</details>

## Seeing more

These items open into rows under the band. Click one, or press its shortcut at the prompt, even in the middle of a sentence; do it again to close. The rows stay open and keep up with what happens; `/clear`, a rewind, a resume and `/cockpit off` close them too, and those of what is at work close by themselves once there is nothing left to show. What the agents of your last message took counts as something to show: with that row there, they stay until your next message. Your draft stays as it is.

| Click | Shortcut | Shows |
| --- | --- | --- |
| The model and what stands beside it (`×2`, `▪1`, `✗1`, `⇄`, and `◆`, `✗` or `✓` of another session), or `☾` | `ctrl+x`, then `j` | What is at work |
| `Ctx`, `◷` or `❄` | `ctrl+x`, then `l` | What fills the context |
| `5h` or `7d` | `ctrl+x`, then `u` | What each model used |

There are up to fourteen rows of what is at work, ten of what each model used, or seven of what fills the context, and fewer in a short terminal. The shortcuts need Claude Code 2.1.337 or later, and do nothing if you have bound them to something else. Clicking works where Claude Code handles the mouse, which is its full-screen mode: `/tui` says which mode you are in, and `/tui fullscreen` switches to it.

### What is at work

```
✻ Opus 5.5 ×2 9m ▪1 ✗1 ◆ storefront 12m ◑    5h ━╾┼─── 23% ↑3 04:30    7d ━━╾┼── 40% Thu    Ctx ━━╾─── 40%

  this session · this message · 474k new

  ◆ storefront               Opus 5.5    asks for permission                12m
  ✗ Check:api                Haiku 5.5   failed 14:32                        2m    12k

  ⚠ Review:types             Opus 5.5    Bash  Run unit tests · 6m           9m    84k
  ✶ This session             Opus 5.5    Read  work.ts                      11m    96k
  ▪ Review-loop                          workflow 4/5                        9m
    ✓ Look                               4/4                                 5m   212k
      Check                              0/1
      ✶ Review:tests         Haiku 5.5   thinking                            4m    52k
      Sum up
  ▪ Local dev server                     shell                              22m
  ▸ tools                    Sonnet 5.5  Edit  search.ts                     4m
  ✓ 5 of 8 agents finished                                                        230k
    ✓ Read the API           Haiku 5.5   finished 14:33                      1m    18k
```

`✶` agents and, as `This session`, the conversation while it responds; `▪` what runs in the background; `✗` what failed; `✓` what has just finished; `◆` another session that waits for you, and `▸` one at work. What stands further in is part of the row above it.

<details>
<summary>How to read these rows</summary>

- The first row says what your last message took, the agents it started included: `this message` while they are at it, `last message` after. With other sessions in the rows it starts with `this session`, since the figure is of this one alone. It counts what is at work, here and in the other sessions, only where some of it has no row: otherwise the rows themselves are the count. `new` is what the models read for the first time or wrote; `cached again`, from 50k on, what had been sent before and had to be sent anew because the cache of it was lost. What was found in the cache is not told: it is the largest figure by far, and nothing is to be done about it. Where it does not all fit, `cached again` goes first, then the whole of it: no figure is cut.
- The rows come in the order of what they ask of you: the sessions that wait for you, those that failed, what failed here and the sessions that finished; then what is at work, what seems stuck first, then this session, the workflows with their phases and agents under them, the other agents, commands, monitors, wake-ups and the other sessions at work; and last what has just finished here. What is alive is lit, and what is over or only waits is dim.
- `✶` an agent at work or, as `This session`, the conversation while it responds: the icon breathes. Then its model, the tool it is using, how long it has been at work, and its new tokens. `(+2)` means it asked for two more tools at once.
- `· 6m`: how long it has been on that same step, shown from one minute. After five minutes without writing anything, the icon of an agent turns into a `⚠` and it moves up, since it may be stuck, or waiting for you. One that runs a command is given until a minute past its time limit, when that comes later, and one that waits for an agent of its own is not marked.
- `▪` a background shell, a monitor, a workflow or a call to a server's tool that goes on in the background, which shows once a turn has ended, under the names of the server and the tool. A workflow has its agents under it, and says how many of those that began are over (`1/3`); one you paused leaves the band a few seconds later, and its row says `workflow · paused` until your next message gets its response, when Claude Code no longer lists it; a monitor only waits, and comes last, dimmed, though `▪` counts it on the band. `~7m`: nobody here saw it start, and that is how long it has been known. Claude Code moves a command that runs past its time limit to the background, so one can be there without you asking. Loaded into a session already open, as after an install, the mod learns of what was running as the next turn ends.
- A workflow with more than one phase has them under it, in the order of its script: `✓ Look 4/4`, one that is over, in a single row, with how long it took and the new tokens of all its agents; the one it is at, with its agents under it; and by its name alone, dimmed, one that has not begun. The `✓` comes once a later phase has begun, since until then more agents may come. Claude Code does not tell a mod the phase of an agent: it is read off the script Claude wrote for the workflow, by the names that gives its agents. Where that leaves any doubt, as with names worked out as it runs, a script called by its name or its file, or a workflow taken up again, the agents stand under the workflow with no phases.
- `✗` what failed since your last message.
- `☾` when this session will wake by itself, and whether it does so again. What it will be asked is not shown. `☾ 2 artifacts`: Claude Code watches that many pages this session published or edited, and a comment sent to Claude from one of them wakes it. The watch is no work of the session: the band does not count it, and the other sessions are not told.
- `✓` what finished well in the last minute or, under a workflow still at work, a phase of it that is over.
- `✓ 4 of 5 agents finished`, once an agent of your last message has left its row: all that are over, with the new tokens they took, and under it those that finished in the last minute. One that was stopped is not counted as finished, though its tokens are in the figure, and one that failed keeps its own row. Where the conversation has no row of its own, a `This session` row below has the rest, so that the figure of the first row can be followed down them. An agent that began before your message has in its row all it took since it began. It is the first to give way, with the rest of what is over.
- With nothing left to show, the rows close by themselves after a few seconds. With `✓ 4 of 5 agents finished` there, they stay, until your next message or until you close them.
- **Other sessions** open on this machine, by the folder of their project, and one in a worktree of Claude Code as `storefront/checkout`, the project and the worktree (the band has the worktree alone where both do not fit): `▸` at work, with the tool in use and the file it is on, and under its row each workflow with its agents, its other agents and what runs in its background, by name. Where not all of that has a row, its own row says how many agents, workflows and commands it has (`×7 ▪1` with little room). One with only a command, a monitor or a workflow left running is at work for as long as that runs. A workflow goes by its name where that is one word, as `review-loop`, and as `workflow` otherwise; `◆` stopped until you answer, saying `asks for permission` or `waits for your answer`, or `waiting for you` where that is not known; `✗` stopped by a response that failed, until you ask something of it again, or by the quota, saying `out of quota until` and the time at which that is back; `✓` finished with you elsewhere, for half an hour, or ten minutes where the terminal does not say whether you are there, or until you are back to it. This session's own work has `✗` and `✓` too, so those of another one say `another session`, and leave out the time where both do not fit. Those at rest are left out. The news takes a few seconds, about ten for the first session to start work after a quiet minute, and a session that was killed leaves after a little over a minute. They need this mod at 0.8.0 or later, `✓` and what is asked for need 0.22.0 on both sides, and what stands under its row 0.25.0.
- With more than fits, what stands under another row gives way first: the agents of the other sessions, then the phases of the workflows here that are over or to come, then the one they are at, then their agents, then what else the other sessions run. A workflow says the phase it is at where that has no row, as `workflow 4/5 · Check 0/1`, and how many of its agents are not shown, as `· +2`, and the row of another session has its figures.
- `+7`: how many more did not fit. The sessions that wait for you stay, and something at work always does; then come three of those that failed or finished, two of the other sessions at work, and the rest of what is at work. `This session` is the first to give its row up when there is other work, and is not in the number.

A narrow terminal drops the model first, then the tokens, then how long each has been at work. The tokens of an agent are the new ones since it began, and those of `This session` the new ones since your last message: read for the first time or written, not what was read again from the cache, so they can be added up. Those of a phase that is over are the sum of its agents, and not more beside them. They are in bold when one is well above the others. They come from the requests that are over, so one that was stopped or failed is not in them, and they are not a share of the quota.

</details>

### What fills the context

```
✻ Opus 5.5 ◑    5h ━╾┼─── 23% 04:30    7d ━━╾┼── 40% Thu    Ctx ━━━╾─┤ 62% 248.0k/400k

  ░░░▒▒▓▓▓▓▓███████████████·········┆·····  ↓~92k

  █ tools        ~150k  ↑38k  Read ~96k ↑31k · Bash ~31k · Grep ~12k
  ▓ messages      ~46k  ↑4k
  ▒ attachments   ~20k
  ░ fixed         ~32k        System tools ~14k · Memory files ~9k
  ❄ cache written again 2m ago: 238k · effort changed
```

The total is measured and the parts are estimates; `┆` is where automatic compaction runs.

<details>
<summary>How to read these rows</summary>

- **tools**: tool calls and their results, with the tools that take the most.
- **messages**: what you and Claude wrote.
- **attachments**: what Claude Code adds to the conversation, such as files and reminders.
- **fixed**: there before the conversation starts: system prompt, tools, skills, memory files. A compaction does not shrink it. The names are the ones `/context` uses.
- `┆`: where automatic compaction runs, and `↓` how many tokens are left before it.
- `↑38k`: what a part gained since the response began, from 1k tokens on, whenever you open the rows. Beside the tools, the one that brought most since then comes first, with how much it was.
- `❄ cache written again 2m ago: 238k`: in your last message the cache of the conversation had to be written again, 50k tokens or more. Where Claude Code guesses that a change of effort, of model or of tools brought it, the line says which.
- `>200k  plan mode goes to Sonnet`: the setting is `opusplan`, plan mode is on and the conversation is past 200k tokens: the requests go to Sonnet, though Claude Code still names Opus. To plan with Opus, `/compact` first. Known where Claude Code tells a mod of the switch into plan mode.
- With fewer rows the fixed part goes first, then the attachments, then the line of plan mode, then that of the cache.

The total is measured. The parts are Claude Code's own estimates, scaled so that together they make the total, with images counted at about 1.5k tokens each: Claude Code estimates them by the size of the file, which can be a hundred times more. While a turn runs, what comes in is added as it comes: what you and Claude wrote to the messages, the rest to the tools. The end of the turn puts it right.

</details>

### What each model used

```
✻ Opus 5.5 ◑    5h ━━─┼── 37% 04:30    7d ━━╾┼── 42% Thu    Ctx ━───── 13% 50.6k/400k

  tokens by model since Sun 11:09, on this machine

                 5h              7d
  ✶ Opus 5.5     ━━━━━─  310k    ━━╾───  4.2M    ↑12k
    Fable 5.2    ──────     0    ━━╾───    2M
    Haiku 5.5    ━─────  134k    ━─────  900k
```

The tokens read for the first time or written, by all the sessions of this machine, in each window of the quota. The order and the bars go by weight, as `/usage` counts it, and `↑12k` is what a model has just gained. How much of the quota is used, its pace and its reset are on the band, right above. None of this is a share of the quota.

<details>
<summary>How to read these rows</summary>

The quota comes as one figure for the whole account, with no word on which model spent it. So every session writes down the tokens of its own requests, those of agents and compactions included, and the rows add up all the sessions of this machine, open or closed.

- The figures are what each model read for the first time or wrote. The bar is its share of what this machine used in the window, by weight, as Claude Code counts it to tell in `/usage` what your usage went to: against a token read again from the prompt cache, one read for the first time weighs 10, one written to the cache 12.5 and one the model writes 50, and the family multiplies that: Haiku by 1, Opus by 5, Fable by 10, Sonnet and any other by 3. The rows are in that order, so a model can come first with fewer tokens, and one that is alone there has no bar. A window that holds what an older version of cockpit wrote goes by the tokens: for up to a week after an update, or while a session still runs the older one.
- The model of this session stands in bold and the others are dimmed, and a model at work right now, in the conversation or in an agent, breathes beside its name as the icon on the band does. The rows follow each request as it ends, of the conversation or of an agent. `↑12k` is what a model gained in the latest burst of work, and goes a minute after its last request. A change of model makes the new one write the whole conversation into its cache, which shows as a large `↑`.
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
| `┼ ┤ ┆` | <code>&#124;</code> | `✗` | `X` |
| `✻` | `*` | `✓` | `v` |
| `✶` | `+` | `◌` | `o` |
| `◔ ◑ ◕ ● ◉` | `1 2 3 4 5` | `◷` | `&` |
| `⚠` | `!` | `❄` | `#` |
| `↺` | `@` | `☾` | `z` |
| `↑ ↓` | `^ v` | `⇄` | `=` |
| `▪ ▸` | `_ >` | `× · …` | `x . ~` |

</details>

<details>
<summary>Turning it off and on</summary>

`/cockpit off` hides the band, its notices and its shortcuts. `/cockpit on` brings it back, and `/cockpit` alone changes nothing: it says whether the band is on, what else can be typed and, at a terminal with the band on, the shortcuts of the rows. The choice is kept for your next sessions, and the open ones follow within 30 seconds. The mod goes on counting tokens and telling the other sessions about this one; to stop that too, disable the plugin in `/plugin`.

`/cockpit demo` plays 45 seconds of made-up figures on the band, with a line under it saying what each scene shows: the band at rest, a response at work and its end, the pace warning, the quota used up, a window that resets with a command still running, the quota that would go unused, the cache, the context near compaction, other sessions that wait, failed or finished, the rows of what is at work, of what fills the context and of what each model used, a session that will wake by itself, and a change of model. In an app, where no rows open and `Esc` does not reach it, it leaves out their scenes and takes half a minute. `▶ demo 0:42` stays on the band meanwhile. It ends by itself, with `Esc`, with `/cockpit demo` again, with `/cockpit off`, or when you send a message. Nothing of it is saved or told to other sessions, and the session's own figures are kept and come back as they are.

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

While Claude works, the icon breathes, in color: it is drawn by itself, in its one cell, so the rest of the band is not drawn again for it. The count of the context goes up at most once a second, and the tool in use counts its seconds. A quota that is read shows its new figure at once, and only its bar slides to it; the bar of the context falls to its new level after a compaction. A light crosses an item once, in a little over a second, when it turns into a warning, when its window has just reset, and when another session comes to have something for you, but once in ten minutes for one that finishes round after round. Nothing moves while nothing is at work, but for the last minute of the prompt cache, the minutes left in the last hour before a reset, the times in rows you have open, and a quota figure that changes: one another session read, or a window that resets. To turn off every animation, run `/plugin configure cockpit@cockpit` and set `animations` to false. The figures still change then: the icon at work is a still `✶`, the context is counted once for each model request, the countdown of the cache every 15 seconds, and the tool in use has its time from a minute on. With a screen reader on, with Reduce motion on in Claude Code's `/config`, or in an app, the animations are off by themselves. Where it is a Mac itself that asks for less motion, the icon stands still.

For a screen reader the band is written in words, with no line and no sign: `Opus 5.5, effort high, responding, Read 12s. 5h 62%, out 22:43, resets 00:35. Ctx 25%, 100.0k/400k.`

</details>

## What it reads, and what it does not do

It informs, and nothing more:

- It makes no network requests, runs no commands, and touches none of your files.
- It does not approve, block or change tool calls, and does not see your draft.
- While Claude works, the icon of its band is drawn by a small module of its own, in that one cell. It runs where your terminal is drawn, and is given the signs, their pace and their color, and nothing else.
- Your words (prompts, commands, searches) never reach another session. The other sessions of this machine are told the name of the project's folder (and of the worktree, where Claude Code made one), a number made of its path (which says whether two are in the same one, and nothing else), the model, whether it works, waits, stopped or finished (of a wait, whether it is for a permission or an answer, never for what), and the tool in use with the name of the file or of the site it is on. Of what it has at work beside the conversation they are told the names its rows have: those of its agents and of its background commands, which Claude writes, that of a workflow where it is one word, and those of a server and its tool. Never the command, nor what an agent is doing. An agent of a workflow that was given no name goes, on your own screen, by the first words of its prompt, as in Claude Code's own list: the other sessions are told of it as `agent`.
- What it keeps is in one file of your user alone, in `~/.claude/plugins/store/`, whose name begins with `cockpit_cockpit`: figures, session ids and the line for the other sessions, which is the one place with the name of a project's folder and of its worktree. Uninstalling the plugin leaves the file there; Claude Code clears it once no session has used it for 30 days, and you can delete it yourself, with your sessions closed.

`claude plugin install` and `claude plugin enable` may warn that a hook "may approve or rewrite every tool call". Claude Code says so of any mod, since it does not look inside one there; this one does neither. To see what it hooks and calls, before you install it or after:

```
claude plugin marketplace add johnt1000/cockpit
claude plugin validate ~/.claude/plugins/marketplaces/cockpit/cockpit
```

Among its calls there is no `$.http`, `$.process` or `$.fs`: no network, no commands, no files. A `gating hook without .catch` is a place where a mod could refuse something: if this one ever fails there, Claude Code goes on without it.

If you find a way to make it do otherwise, [report it in private](SECURITY.md).

<details>
<summary>All that it reads and keeps</summary>

- Asks Claude Code which model the session is on, and for its list of settings, of which it goes by three: the language, Reduce motion and, where Claude Code does not say which model comes next, the model you set. Hears when you pick a model, and the level you give to `/effort`. Reads the quota, context and prompt cache figures of the session, with Claude Code's guess of why a cache was lost, and the `LC_ALL`, `LC_MESSAGES`, `LANG`, `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` and `CLAUDE_CODE_EFFORT_LEVEL` environment variables.
- Asks Claude Code for the agents of the session, every half a minute and as you open the rows of what is at work: which are at work, their names, their models and when they began.
- Reads one more setting, the effort of each model (`modelSettings`), as the menu of `/effort` opens and closes: nothing else says what was chosen there.
- Asks Claude Code whether a screen reader is on, whether the session is at work, waiting or at rest, where it is drawn, its id and the folder of its project, and hears when a setting changes and when an app opens it.
- Counts the characters of the reply as it streams, to estimate tokens. It does not keep, change or send the text.
- Follows the work in the background: the name and tokens of each agent, the tools it asks for and what they are about (a description, a file name, a search), and the background shells, monitors and workflows. Of the script of a workflow it reads the titles of the phases and the names of the agents, and keeps nothing else; the phases stay on your own screen. It never shows a command or a prompt, except the program a shell runs, when it has no description, and the first words of the prompt of a workflow agent that was given no name, which stay on your own screen.
- Reads when the session will wake by itself, from the list Claude Code gives as a turn ends. The prompt that comes with each wake-up is left alone.
- Goes over the conversation as a response begins and while the context rows are open, for the size of its images alone, to tell what each part gained. It keeps nothing of it.
- Hears whether it was the quota that stopped a response, to tell the other sessions when this one can go on.
- Hears when you send a message and when one is queued, to clear `✗`, to start the count of the tokens over and to know that a background task is over. The words of a message typed while a response is under way are held in memory until the next one begins, to tell whether that one is theirs; they are not kept or sent anywhere.
- Asks whether its terminal window has the focus: to give a notice about the quota in the session you are at, and to know whether you saw a response end, which decides whether the session tells the others that it has finished.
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
  - Only while a session works or waits for you, stands stopped by a response that failed, or has finished with you elsewhere, a line for the other sessions, under its id: its project folder's name, with that of a worktree of Claude Code, a number made of the folder's path, its model, whether it works, waits or has finished and since when, whether a wait is for a permission or an answer, whether its conversation is in a turn, how many agents it has, when it failed, when the quota that stopped it is back, when the line was written, and the tool in use with, when there is one, the name of the file or of the site it is on. Of what it has at work beside the conversation, up to thirty entries, each with its kind, its name (that of an agent or of a background command as Claude wrote it, the program a command runs where it has none, or the names of a server and its tool), its model, since when and, of a workflow, how many of its agents are over. What the conversation or an agent is doing by way of a description or a search stays on your own screen. The line of a session that was killed stays until another one is opened.

</details>

## Compatibility

| Where | What works |
| --- | --- |
| The terminal, with Claude Code 2.1.333 or later | The band, and its rows by click in the full-screen mode |
| The terminal, with 2.1.337 or later | The shortcuts as well |
| The desktop app, and VS Code with its extension at 2.1.333 or later | The band alone, with a still icon. In a WSL session of the desktop app, nothing; in an SSH one, only with cockpit installed on that machine too |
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
| Claude Code says the limit of Fable is reached, and the band warns of nothing | On some plans Fable has a weekly limit of its own, which Claude Code does not tell mods. `/usage` shows it. |
| The icon does not move while Claude works | With the animations off, Reduce motion, a screen reader or in an app it is a still `✶`. Where it stands still by itself in a terminal, its drawing failed: `/reload-plugins` brings it back. |
| No tool name beside the model | It comes after 5 seconds of one tool, with no agents at work, and only where it fits beside everything else: on a narrow terminal it mostly does not. |
| No `✓` after a response | There is none while an agent or a workflow still runs, nor after a response you stopped. |
| Another session finished, and no `✓` came | It says so when you were elsewhere as it came to rest, by the focus of its terminal; where the terminal does not tell, only a response of a minute or more counts. One that goes on by itself, as in a `/loop`, has not finished. Both sessions need 0.22.0 or later. |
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
