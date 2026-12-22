# Changelog

What changed in each version of cockpit, newest first. Versions follow [semantic versioning](https://semver.org); until 1.0.0 a minor version may change what the band shows.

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
