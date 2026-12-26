# Changelog

What changed in each version of cockpit, newest first. Versions follow [semantic versioning](https://semver.org); until 1.0.0 a minor version may change what the band shows.

## 0.27.0 (2026-12-26)

- Agents that are over no longer vanish from the rows with what they took: once one of your last message has left its row, `✓ 4 of 5 agents finished` has all of them, with their new tokens, those of the last minute under it, and a `This session` row for the rest where the conversation has none. What the first row says your message took can now be followed down the rows.
- The first row of what is at work no longer counts what already has its row, and the row of another session no longer counts what stands right under it. The counts are back wherever something does not fit.
- With other sessions in the rows, the first one starts with `this session`: what your message took read as theirs.
- With that row of the agents that are over, the rows of what is at work no longer close by themselves: they stay until your next message.
- A session in a worktree of Claude Code is told as `project/worktree`, where it went by the worktree alone. Where both do not fit on the band, it has the worktree. It is the session in the worktree that needs this version.

## 0.26.1 (2026-12-26)

- The watch Claude Code keeps on an artifact the session published or edited is no longer a monitor of the band, where it looked stuck: it waits for hours with nothing to do. With the rows open, a single `☾` row says how many artifacts would wake the session with a comment.

## 0.26.0 (2026-12-25)

- A workflow has its phases under it, with its agents in the one they are of: a phase that is over in a single row, with its time and its tokens, the one at work with its agents, and those to come by name. With little room the phases go before the agents, and the workflow says which one it is at, as `workflow 4/5 · Check 0/1`.
- The phase of an agent is read off the script Claude wrote for the workflow, since Claude Code does not tell a mod of it. A script that leaves any doubt shows no phases, and its rows are those of 0.25.0. The other sessions are not told of phases.

## 0.25.0 (2026-12-25)

With it come the changes of 0.24.1, below, which was not released on its own.

- What another session has at work stands under its row: each workflow with its agents and how many are over, its other agents and what runs in its background. Its row counts them. Both sessions need 0.25.0.
- So the names of agents, of background commands and of workflows now reach the other sessions of your machine, where they stayed on your own screen. Commands, prompts and searches still do: an agent of a workflow that was given no name is told there as `agent`, since the name Claude Code gives it is the start of its prompt.
- A session at rest with a command, a monitor or a workflow left running is told to the others for as long as it runs. A command alone does not light `⇄`.
- The agents of a workflow stand under it, in your own rows too. With more than fits they give way first, and the workflow says how many, as `· +2`.
- The rows of what is at work are up to fourteen, from ten.
- A monitor counts in `▪` on the band. It was in the rows alone.
- A call to a tool of an MCP server that goes on in the background is counted and has its row, from the end of the turn on.
- An agent found at work, as after a reload, goes by its name or description, and never by the summary of what it is doing.
- An agent woken by a command it had left running no longer leaves the band while it works: the notice of its first end passes twice with a turn open, and was taken for a second end.

## 0.24.1 (2026-12-25)

- A workflow you paused says so in its row (`workflow · paused`), and is no longer counted on the band as at work. Claude Code tells a mod of no pause: it is known by the agents, which are stopped, with none begun after them.
- With the animations off, and through a screen reader, a response that has gone quiet is told as well, from a minute and a half on.
- A screen reader hears that a wake-up will find the prompt cache expired.
- The sign of a session that finishes round after round is lit once in ten minutes, and not at each round.

## 0.24.0 (2026-12-23)

`ctrl+x u` has one thing to tell, and tells it alone: the tokens of each model, in the 5 hours and in the week.

- The rows of the quota left it: how much is used, the pace and the reset are on the band, right above, which also warns of a quota that runs out.
- So did the part of each session, and the one that spent most. The names of the project folders that 0.22 and 0.23 kept beside the tokens for it are taken away.
- `↑12k` is back beside a model: what it gained in the latest burst of work, for a minute.

## 0.23.0 (2026-12-23)

What was only half told, told whole, and a band that is calmer when much goes on.

- `ctrl+x u` names the session that spends most right now (`most now: api`), beside the one that spent most of the 5 hours.
- `ctrl+x j` counts the other sessions that are at work, and no longer those that wait, failed or finished: they have their rows right under it.
- `ctrl+x l` says how much the tool that brought most in this response brought: `Read ~96k ↑31k`.
- A quota past 70% takes the color only when its pace ends it early, or from 90%. A point ahead of the clock it asked for nothing, and took the color from the icon of what is alive. The notice at 70% stays.
- The bars are plain to see on any background: the line is in the gray of the labels, what is used and the stroke of the pace in the tone of the figures.
- The band has one time beside the model, and one `✗`: a long command beside agents is in the rows alone, and with an agent of this session failed so is another session that did.

## 0.22.1 (2026-12-23)

- `ctrl+x j` no longer says what was read again from the cache: it was the largest figure in the row, and nothing was to be done about it. What is new and what had to be cached again stay.
- `/cockpit demo` ends with a change of model again, particles and all.

## 0.22.0 (2026-12-23)

The band is alive again, it tells what needs you, and it says where the tokens went.

### Alive

- While Claude works the icon breathes, in color and bold, and gives the color up as soon as something else has one. A `✓` in its place says that the response ended well, until your next message or for ten minutes, and a `✗` that it failed.
- The tool in use has its seconds (`Read 12s`, from five), agents say for how long the first of them has been at it (`×2 5m`), and the count of the context goes up each second.
- What is alive is lit. A quota that was read is its new figure at once, and only its bar slides.
- With the animations off and through a screen reader, a response is told from rest. A screen reader hears again that a window has reset, what it went up by and that the quota is still to come, and now a tight context and a late wake-up as well.
- The icon stands still where a Mac asks for less motion, with nothing set in Claude Code.

### What needs you

- `◆ api 4m` waits for you, `✗ api 4m` failed and `✓ api 4m` finished while you were elsewhere: each state of another session has its sign. One that failed always goes by its name, and one that goes on by itself, as in a `/loop`, has not finished.
- The rows start with what needs you, say whether a session asks for permission or waits for your answer, and have a row for this session while it responds. Something at work is always among them, however much has failed.
- Rows closed while they were being measured no longer open again by themselves.
- Another session shows within ten seconds rather than thirty, open rows are drawn once a second rather than twice, and over a `/clear` the others are told what goes on within seconds.

### Where the tokens go

- `ctrl+x j` says what your last message took: what is new, what had to be cached again and what was read again. Each agent has its new tokens since it began, in place of the size of its context.
- `ctrl+x l` says what grew in this response, with the tool that brought most ahead of the others. When the cache had to be written again, it says when, how much and, where a change of effort, model or tools brought it, which.
- `ctrl+x u` names the other session that used most of the 5 hours, counts a session as one over a `/clear`, and says how old the reading of the quota is after ten minutes.

### Gone

- The time of the whole response (`2m`): Claude Code shows it, from the start.
- `✦` at a reset: the figure that fell, and the light that crosses it, say the same.
- `1M → 200k`: it warned with nothing to be done about it.
- The brighter part of the line of the context: it did not read without the README, and `❄` says it with a figure.
- `>200k` beside the model: it is in the rows of the context, where there is room to say what it means.
- The `↑` beside each model in `ctrl+x u`: what each message took says it better.
- The time of `▪1` beside agents: it is in the rows, and two times in a row were one too many.

## 0.21.2 (2026-12-23)

The agents of a workflow no longer vanish. Since 0.21.0 the band dropped them within half a minute, and at once when the rows were opened: it went by a list Claude Code gives a mod, which leaves them out.

- `×5` stays for as long as they work: at rest, with the rows open and over `/reload-plugins`.
- A workflow has its time and how many of its agents are over (`1/3`), and is not counted beside them as well.
- The last agent of a workflow leaves its `✓`, even when the workflow is told to be over first.
- An agent that is over is no longer counted for as long as a command it left behind runs, as it was since 0.21.0.
- After `/reload-plugins`, the agents already at work are followed again: the tool each one is in, and its tokens.
- What the quota went up by (`↑6`) leaves a minute after the last agent is over, with the session at rest too.
- What nobody saw start says for how long it has been known (`~7m`). A monitor, which only waits, comes last.
- [PHILOSOPHY.md](PHILOSOPHY.md) says what cockpit is for, and what to ask before adding to it.

## 0.21.1 (2026-12-23)

What is going on shows again, and the look stays as quiet as it was.

- `▪1 7m` on the band: a command runs in the background, and for how long, with the rows closed and the session at rest.
- The rows of what is at work give a name all the room there is, with its time beside it.
- A quota that is used up says `100%` again, with its bar full: half a bar in red read as half of it used.
- The rows of the quota have a bar for each window.

## 0.21.0 (2026-12-23)

Easier to get to know, and to hear.

- The first time a sign shows on this machine, a notice says once what it means. `alerts` set to false turns that off as well.
- A level picked in the menu of `/effort` shows at once. For that the mod reads one more setting, the effort of each model.
- A click on `◷` or `❄` opens what fills the context, and one on `☾` what is at work.
- With a screen reader on, the band is written in words, with no lines and no signs.
- Agents are counted by Claude Code's own list as well: one that the band had missed or lost comes back within half a minute, and at once as you open the rows of what is at work. One that waits for a message is not at work.
- On a wide terminal the rows of what is at work cut fewer names.
- `Bash 3m` leaves out the time a permission took to be given, and names no tool where several run at once. `… 45s` takes a color from three minutes on.
- The room left before a compaction is told at once when the window shrinks, and `1M → 200k` only when the window the band goes by has changed.
- The rows of the quota foretell no end for a window that has just opened, and those of the context keep what has grown when others take their place.
- `/cockpit demo` takes 45 seconds, half of what it did, and shows the signs of the last versions.

## 0.20.0 (2026-12-23)

What holds you up, and what the context is about to do.

### The context

- From half full on, `┤` on the line of the context is where the conversation is compacted.
- The room left says how many more turns fit: `↓17k · ~2 turns`.
- The part of the line the prompt cache does not hold is brighter: all of it, once the cache has expired.
- `>200k` beside the model: with `opusplan`, plan mode goes to Sonnet in a conversation that long, whatever Claude Code names.
- `1M → 200k` for a minute when the window changes size, and `compacting 25s` while a compaction goes on.
- The rows of the context say what each part gained since you last looked: `↑12k`.

### What holds you up

- `… 45s` when nothing has come from the model for 30 seconds or more, `Bash 3m` for a tool that takes over a minute, and `2m` for a response that does.

### Other sessions

- `◆ storefront 12m`: how long the one that waits has done so.
- `⇄` when another session is at work in the very folder of this one. For that, each tells the others a number made of the path of its folder, and never the path.

## 0.19.0 (2026-12-23)

The quota says more where it matters: how fast it goes, where it is heading, and how long until it is back.

### The quota

- `ctrl+x u`, or a click on `5h` or `7d`, opens with where each window stands: how much is used, how many times faster than an even pace (`1.4×`), where that leads and when it resets. A line says which part of what this machine used in the 5 hours was this session's.
- Within the hour a `⚠` says in how many minutes the quota runs out: `⚠ 35 min`.
- With the quota used up, the bar is the time gone by until it is back, and the last five minutes are counted down.
- A response that takes five points of the 5 hours or more has its `↑` in bold.
- A 5-hour window nobody has used yet says that it starts with your next message.

### The cache and the wake-ups

- The end of a prompt cache that lasts an hour, with 100k tokens or more, is told from five minutes on: `◷ cache 4 min`.
- A wake-up that will find the cache expired says so (`☾ 14:30 ❄`), and one that is late says by how much (`☾ ~14:30 +4m`).

## 0.18.0 (2026-12-23)

A new look. The band is grey while there is nothing to do, and one thing at a time has a color: where there is one, there is something to look at.

### The look

- One color at a time, for the most pressing thing. What else warns keeps its sign and a figure in bold, in the color of the text. The model, the effort and the levels have no color of their own any more.
- The bars are one line, thick as far as the level, in halves of a cell: `━━╾───`.
- A stroke across the line of each quota (`┼`) is where it would stand by now at an even pace: by the clock in the 5 hours, and by the hours you work in the week.
- Nothing shifts from 9% to 10%, and on a wide terminal the items stand further apart.
- The effort shows as its sign alone.
- The resets take fewer cells: `40 min` in the last hour, the time within twelve hours, and the day alone beyond. The `↺` stands before one beside a `⚠`, or with the quota used up.
- The rows under the band follow it: grey, with a color for what is wrong.

### Movement

- A light crosses an item once when it turns into a warning, when its window has just reset, and when another session starts to wait for you. It takes the place of the blinking.

### Settings

- `symbols` set to `plain` draws every sign with characters of any keyboard, for a font that lacks the usual ones.

## 0.17.0 (2026-12-23)

The band costs much less while Claude responds: it is drawn about ten times a minute, down from some five hundred.

### Faster

- The icon is painted over where it stands, and the rest of the band is drawn again only for what has changed: something playing, rows open, or every six seconds.
- The forecast of the quota looks up the hours worked instead of going through them, and each text is measured once.
- With no other session at work, the machine's store is read every thirty seconds in place of every five. Once another one is seen, every five again.

### What changes on the band

- The next cell of each bar no longer blinks, and the context bar stands still during a compaction.
- The live count of the context catches up every six seconds.
- While it moves, the icon takes the color of your terminal's text, and the family color of the model stays on its name.
- The first session to start work after a quiet minute can take up to half a minute to show.

## 0.16.1 (2026-12-22)

Plan mode now says what the next message sends again, the warnings keep to your hours, and on 80 columns the reset of the 5 hours stays.

### What the next message sends again

- With `opusplan`, or `haiku`, going into or out of plan mode shows `❄` by itself when the next request goes to a model that does not hold the conversation, of 50k tokens or more, until you send a message. Past 200k tokens `opusplan` stays on Sonnet in plan mode too, so nothing is said there.

### Warnings

- At rest on 80 columns the band keeps the time the 5-hour window resets: that of the week gives way first.
- An agent that seems stuck shows as `×3 ⚠ 12m`, with the sign every warning has, in place of `×3 · 12m`.
- The weekly `⚠` names no hour you do not work: once a week of your hours is counted, an estimate that falls outside them moves on to the next hour you do work, and with none left before the reset it names the day alone. It is never moved back. Where you are at work right now, with two hours or less to go, the time stays as it is.
- A time is given only up to six hours ahead, and beyond that the weekday: a projection that far is not good to the hour.

### Before a weekend

- `◌` also speaks before a rest that lasts until the reset, such as a weekend: in the last three and a half days, once the week before had three hours of work or less from that moment on. There it goes by your hours alone.

## 0.16.0 (2026-12-22)

The band says more of what it costs to go on: how long you would be without quota, on 80 columns too, what another model has to read again, and a week that the last day is using up. It interrupts less, and `/cockpit` alone no longer turns it off.

### Warnings that arrive

- On 80 columns the `↺` shows beside a `⚠`. The word of the effort gives way to it, to the other reset times and to the bars, and its sign stays. On narrower bands the `↺` beside a `⚠` now lasts longer than the `↑`, and that of the week gives way before that of the 5 hours.
- The weekly `⚠` also counts what the last day used: where another day like it would use the week up well before the reset, it says so. A day of many agents, and the days after a limit reset, are no longer lost in the average of the week. Once your hours are counted, this stays quiet before a day off while the week is on course to end under 90%, so that a heavy Friday does not announce a Saturday. `◌` leaves while it stands.
- `❄` shows when you choose another model in the middle of a conversation, with the tokens your next message sends again, warm as the cache of the one before may be. It leaves as you choose back, and stays away for a model that answered a moment ago. After a `/rewind` it counts no more than the conversation still holds, for an expired cache too. With `opusplan`, or `haiku` in plan mode, it follows the model the next request goes to, and says nothing where that cannot be known.

### Fewer interruptions

- The notice that the 5-hour window is on course to run out waits until half of it is used, or it would run out within half an hour. The `⚠` on the band comes as before, and so does the notice of the `Limit`.

### Tokens by model

- `ctrl+x u` orders its rows and draws its bars by weight, as Claude Code counts it for the shares of `/usage`: what is read again from the cache, what is read for the first time, written to the cache or written by the model, and the family of the model. The figures stay in tokens. A window that holds what an older version wrote goes by the tokens until that is out of it: up to a week for the weekly one.

### The command

- `/cockpit` alone no longer switches the band off or on: it says whether it is on, how the command is used and, at a terminal with the band on, the shortcuts of the rows. Picked from the menu of commands, it used to turn the band off in every session. `/cockpit off` and `/cockpit on` do what they did.

### What stays private

- For the weekly `⚠` the mod keeps one more thing, on your machine: what the week stood at over the last day.
- A security problem can be reported in private: `SECURITY.md` says how.

### The project

- What Claude Code itself does can be checked before a release: `python3 real-engine/walk.py` walks the real one, with a made-up server in place of the API, and needs no account and no key.
- Each change is tested on 2.1.333 and on the stable and the latest Claude Code, and so is what stands on `main`, every morning.
- A release is made only of a commit that is on `main`, which is what people install.

## 0.15.1 (2026-12-22)

### What was told and was not so

- With no language set in Claude Code, the band speaks that of your system. Since 0.14.2 it spoke English to whoever had set none. `en español` and `en français` are no longer read as English, `ptbr`, `jp`, `kr` and `cn` are understood, and a language chosen in the menu of `/config` is on an open band at once.
- After days away, or after a week that ran out, the weekly `⚠` goes by the clock. It took the empty days of the week before for rest, and kept quiet until about 90%. In the 5-hour window a burst that follows a limit reset is told from its first minutes.
- The band names the model in full as a session opens and as you change it, one picked for this session alone too, and no longer as "Default" or by an alias. One picked while a response comes in stands once that is over. The effort follows `/effort`, and is left out while nobody says which one it is: it went on naming the old one until the next request.
- In the desktop app and in VS Code a session follows what the others read of the quota, shows the ones that wait for you, and is shown to them when it waits. It went by itself, on figures up to an hour old.
- On Claude Code 2.1.333 the rows of what fills the context open, and `Ctx` stays on the band after a compaction, with its estimate.
- `Ctx` no longer reads above 100%. With a conversation far past the window Claude Code says it compacts at, which it can say after a change of model while it goes by a wider one, the band measures against the window of the model and drops the `↓`.
- A session the quota stopped is no longer told as one that failed: its row says when the quota is back, and `◆` calls you to it only if it is still stopped five minutes after that.
- A window still on an older version of the mod no longer takes the quota of the others back to a figure read before theirs.
- After the machine sleeps, on Linux and WSL, a window that has reset, an old figure and `❄` show within seconds, and not hours later.
- After a reload of the mod in the middle of work, the other sessions hear when that work ends, and the count of the context keeps no `~` it had not before.
- An agent that goes on with another model has that one in its row. Behind Amazon Bedrock or a gateway a model goes by its name, and its address no longer breaks the band.
- The tokens a compaction uses are in the tokens by model.
- The countdown of the prompt cache is back when you go back to the model that wrote it, and does not run for a conversation compacted since.

### What stays in sight

- Notices given together are shown one after the other. Outside the full-screen mode only the last one could be read, and the others were never told again.
- The notice at 90% says when the 5-hour window runs out as well as when it resets: `5h at 93%, runs out 11:26, resets 13:39`.
- Where not even the warnings fit in one row, whole items go to a second one. They used to break in the middle of their words, on 60 columns with two warnings and on 45 at rest.
- In the rows of what is at work, how long an agent has been stuck outlasts its tokens and its age. On 60 columns it was cut. The file another session is on outlasts the words beside it.
- A response that failed turns the icon into a red `✗` for a moment. Where the model's color is the red of an error, nothing changed.
- A session you have just opened shows the reset of the last quota read, dimmed as the figure is. A time within twelve hours goes without its weekday.
- `◷` counts down from 50k tokens up, as `❄` does. One model alone has no bars in the tokens by model: they were always full, as those of a quota used up.

### Less work and less movement

- While a response comes in the band is drawn once at each step and not twice, for some 40% less processor time, and it rests where it is not in sight.
- With Reduce motion on in Claude Code the band holds still, as Claude Code's own signs do. So it does in an app, where each step was a message.
- A script that calls `claude -p` many times leaves one entry in the storage and not one for each run, and no session waits for the entries of the others as it starts.

### What stays private

- A command with no description goes by its first word only when that is plainly a program. A value set before it could be in the row, in some ways of writing it.
- An address given to a tool where a file is asked for is told to the other sessions by its site alone, as any other address is.

### Texts

- The demo says that the use of the quota went up, and not the quota. In Japanese and Korean a weekday alone is no longer another word, in Chinese the band no longer has the name of the status line, and several texts in Portuguese, Spanish, French and German are put right.
- `/plugin` links to the README, and Claude Code 2.1.323 to 2.1.332 says as you install the mod that it cannot run it.
- The README opens with what the band is for and a short table of signs, each with what can be done about it; the rest is a click away. It says how to install in one line, how to update and to remove, where the mod keeps what it keeps, what works in an app and with a Team or Enterprise login, and that the settings are in `/config` too.

## 0.15.0 (2026-12-22)

### What was told and was not so

- An agent that goes on writing for minutes, or runs a long command within the time limit it was given, is no longer drawn as stuck.
- The weekly `⚠` speaks up to the reset. In the last day and a half it could not show, at any percentage.
- With `animations` off, or a screen reader on, the context follows each model request, and not each turn; `✦` shows when a window resets; a compaction is told; and the countdown of the prompt cache changes every 15 seconds. A screen reader turned on with the session open is noticed at the next turn.
- The notice that the context is filling up comes in the middle of a long turn, and not after it. In the first turn of a session, however long, the context is on the band from the first response on.
- Before the first response the band names the default model in your language, and no longer as "Default (recommended)".
- In the middle of a turn, the rows of what fills the context file under tools what the tools brought, and add up to the count on the band when opened there. They stay open through a compaction, and then show what is left.
- A workflow has its row in what is at work, so "nothing running" is no longer said between two of its phases.
- What moves on the band, the blinking cells and the figures on their way up, takes the color of the model, as the icon does.
- The countdown of the prompt cache leaves when you choose another model.
- With several agents or sessions at work, the quota no longer goes back to an older figure as a long response ends: each reading counts from when its response began. Nor does a turn that is stopped, or dies with no response, bring one back, here and in the other sessions.
- A clock that is set back no longer leaves every session with an old figure of the quota until its hour comes again.
- Agents that go on working after a `/resume` or a `/branch` stay on the band, as they did after a `/clear`.
- `↑` leaves a minute after its own window rose, when two of them rise at different moments.
- The site of an address is told without the name and password that may stand before it, whatever these hold. With an `@` in the password, a part of it was shown, and told to the other sessions.
- The tokens by model that are older than a week leave the storage as a session starts.

### Warnings that arrive

- On a narrow terminal what warns stays, in fewer words: `◌ ~45%` and `❄ 152k` were the first to go.
- `↺` stands beside `⚠`, and no longer gives way to it. When the quota is used up it takes the error color and no band is too narrow for it.
- A level of the quota is told once in each window and for all the open sessions, in the one you are at where the terminal says so. A session you have just opened tells it on its first reading, when no other one has.
- `⚠` stands before `↓` when the next turn may not fit, and marks the agent that may be stuck. Both were told by color alone.
- `/cockpit demo` fits a terminal of 80 columns, opens on a new session, shows a quota that is used up, and teaches `▪` and `▸`. Off the terminal it leaves out the scenes about the rows, which are not there.

### Forecasts that hold

- `⚠` tells a burst: what the last twenty minutes used counts beside the average of the 5-hour window, which hid agents started late in a quiet one.
- The weekly `⚠` and `◌` go by the hours you worked in the last week as well as by the clock, once a week of them is counted. A weekend ahead no longer lights `⚠`, nor does one behind keep it silent.
- The notice comes as the 5-hour window gets on course to run out, with the time at which it would. At 70% a window that is on time no longer gives a notice nor turns yellow.
- `~` marks a quota figure nobody has read in the last hour, and a `~0%` that came by the clock. `◌` leaves with it, since the quota may have been spent elsewhere.
- A session you have just opened shows the last quota another one read, dimmed, as long as it is recent, in place of the sentence that promised it. An account with no plan quota is promised none.
- A session left idle over the reset of both windows follows the others again.
- The spend limit of a Claude gateway has a name in each language, a `⚠` and a notice, goes from one session to the others, and is told in the README.

### New

- `×5 · 12m`: one of the agents at work has stopped, and may hold up the others. The rows always said so; the band showed only a healthy count.
- `◆ storefront` names the session that waits for you, when it is one alone.
- A session whose last response failed is told to the others, as `✗` in their rows and, for half an hour, with `◆` on their bands. It used to vanish as one that ended well.
- `❄` also tells what a conversation you bring back sends again, when its prompt cache has expired.
- `☾ 14:30`: when a session at rest will wake by itself, for a `/loop` or a scheduled task. It has a line in the rows as well.
- The README tells what the mod newly reads and keeps: the levels of the quota already told, whether the account has a plan quota, when a response failed, whether the terminal has the focus, the wake-ups of the session, and `Esc` at rest.

## 0.14.2 (2026-12-22)

- With `animations` off, or a screen reader on, the icon and the bars hold still while agents work, the prompt cache countdown waits for the end of the turn, and the tokens by model mark the model of the conversation while it responds.
- `/cockpit off` ends a demo that is playing, and `/cockpit demo` shows on a band that is off.
- The language setting is understood when the language is not the first word, as in "Brazilian Portuguese" or "Simplified Chinese".
- In Japanese, Chinese and Korean the demo names the context item as the band does, and the German texts address the person in one way.
- A background shell whose description is its own command goes by the name of its program, and values set before the program are left out.
- A figure just short of a million reads `1M`, not `1000k`.
- The picture and the examples of the README have the colors and the bars the band draws.

## 0.14.1 (2026-12-21)

- When something the band does in the background fails, it leaves no loose error in the session. A test now makes the band fail on purpose, before a response and in the middle of one, and checks that messages, tools, agents, compactions and responses go on as they would without it.

## 0.14.0 (2026-12-21)

- Each family of models has one color wherever a model is named: on the band, in what is at work, in the tokens by model and for the other sessions. Opus orange, Sonnet blue, Haiku teal, Fable pink, any other grey; none of the alert colors.
- `/cockpit` names the demo in its description.

## 0.13.2 (2026-12-21)

- The tokens by model use the cells of the band, the model of this session stands in its color on the band, and a model at work breathes beside its name.
- The tokens by model follow each request as it ends, of the conversation or of an agent, and `↑12k` says what a model gained in the latest burst of work, for a minute.

## 0.13.1 (2026-12-20)

- The made-up agents of the demo are named in the language of the band.
- The README starts with the install, and gains the settings, the compatibility and a troubleshooting table.

## 0.13.0 (2026-12-20)

- `/cockpit demo` says under the band what each scene shows, in the eight languages.
- Three scenes open the rows: what is at work, what fills the context, and what each model used.

## 0.12.0 (2026-12-20)

- `/cockpit demo` plays about a minute of made-up figures on the band. The session's own figures are kept and come back as they are, and nothing of the demo is saved or told to other sessions.

## 0.11.0 (2026-12-20)

- The context rows add what came in since they were measured, so they agree with the count on the band, and follow the end of each turn.
- An agent's tokens climb while it writes.
- A bar fills its last cell only at 100%, and the blinking cell is dimmer than a filled one.
- The live context count carries a `~` while it is an estimate.
- Other sessions are told the tool in use and the name of the file or site only: descriptions and searches stay on your own screen.
- A session that could not be gathered into the shared entry keeps its own, and an older quota reading never replaces a newer one.
- `/cockpit` alone reads the stored switch before it turns it.
- The tokens by model are drawn with lighter bars, and the first row says what they are.

## 0.10.0 (2026-12-20)

- `◌` warns, in the last day and a half of the week, of the quota that will go unused.
- The icon of an agent at work breathes in its row, rows start with a capital, and the model stands in the color of the band.

## 0.9.0 (2026-12-20)

- `◆1` tells on the band that another session waits for you.
- The model name opens the rows of what is at work, with anything at work or not.

## 0.8.0 (2026-12-20)

- The rows of what is at work are laid out in columns, keep what finished for a minute with `✓`, and list the other sessions of the machine.

## 0.7.0 (2026-12-20)

- The quota opens the tokens each model used, over every session of the machine.
- The context is weighed against the same window as `/context`.

## 0.6.0 (2026-12-20)

- A click, or `ctrl+x` then `j` or `l`, opens rows under the band: what is at work and what fills the context.

## 0.5.1 (2026-12-20)

- `/cockpit off` and `/cockpit on`, kept for the next sessions and followed by the open ones.
- Open sessions share the last quota reading.
- `❄` says what a cold prompt cache makes the next message send again.

## 0.5.0 (2026-12-20)

- What fills the context, and the room left before automatic compaction (`↓`).

## 0.4.3 (2026-12-20)

- `×2` on the band while agents work, and `✗1` when one failed.

## 0.4.2 (2026-12-20)

- Stale readings and pace warnings are corrected when a window resets while you are away.

## 0.4.1 (2026-12-20)

- The next cell of each bar blinks while the model responds.
- The compaction is animated, and the context item stays after it.

## 0.4.0 (2026-12-19)

- The context count climbs live during a response.
- `⚠` warns when the quota would run out before it resets.
- Notices at 70% and 90%, and one clock for every animation.

## 0.3.0 (2026-12-19)

- A more compact band, the real context limit, and an animation when the model changes.

## 0.2.0 (2026-12-19)

- The first version: model, effort, the 5-hour and weekly quota and the context in a band above the prompt, in eight languages.
