<!-- cockpit informs and does not control: a change that adds a control or a second surface will most likely be declined. CONTRIBUTING.md has the rest. Leave out anything private: project names, file names, prompts. -->

## What changes for the person using the band

## If it adds or removes something they see

<!-- From PHILOSOPHY.md. Leave this part out for a fix that changes nothing on the screen. -->

- Which it serves: quota and tokens, hidden work, or what needs the person:
- What they will do differently for having seen it:
- Whether Claude Code already shows it, in an easier way:
- What leaves to make room for it:

## Checked

- [ ] `claude plugin validate --strict ./cockpit` and `claude plugin test ./cockpit` pass, on 2.1.333 and on the current version
- [ ] a test comes with the change
- [ ] if it depends on what Claude Code itself does: `python3 real-engine/walk.py`
- [ ] if the band shows something new: a scene in `/cockpit demo`, a row in both tables of signs of both READMEs, its texts in every language and a line in `CHANGELOG.md`
