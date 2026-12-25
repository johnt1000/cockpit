# Security

## Reporting a vulnerability

Report it in private: open the **Security** tab of this repository on GitHub and choose **Report a vulnerability**, or go straight to [the form](https://github.com/johnt1000/cockpit/security/advisories/new). Only you and the maintainer see the report. Please do not open a public issue for it.

Tell:

- the version of cockpit and the output of `claude --version`;
- what happens, and the steps that make it happen;
- what someone could get from it.

Leave out what is private to you: project names, file names, prompts and any secret. A made-up example that shows the same is enough.

One person maintains cockpit. There is no promised time for an answer, and no reward.

## What counts

cockpit runs inside Claude Code, and says what it does there in [What it reads, and what it does not do](README.md#what-it-reads-and-what-it-does-not-do). A way to make it do otherwise is a vulnerability. For example:

- the mod makes a network request, runs a command or touches a file of yours;
- it approves, blocks or changes a tool call;
- your words (a prompt, a command, a search), or what an agent is doing, reach another session;
- a password or a token that was part of a command or an address is shown on the screen, or told to another session;
- a name that comes from outside (a file, a site, an agent, a model, a project folder) makes the terminal do something, or breaks the band so that it hides or forges what it tells;
- something in the way the project is built or released could put other code in what people install.

A figure that is wrong or a sign that is missing is a bug: [open an issue](https://github.com/johnt1000/cockpit/issues/new/choose). A problem in Claude Code itself goes to Anthropic, not to this project.

## Supported versions

The latest one only: what stands on `main` is what people install. A fix comes out as a new version.
