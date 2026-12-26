"""Walks the real Claude Code through what `claude plugin test` cannot see, since the test kit answers in the engine's place: what the engine
tells and when, its menus and commands, a /clear and a reload, several sessions at once. The API is a made-up server on this machine: no account,
no key, no quota spent. Ends with 1 when something is not as the README says.

    python3 real-engine/walk.py                    the whole walk, with the `claude` on the PATH
    python3 real-engine/walk.py --claude PATH      with another version of it
    python3 real-engine/walk.py others command     some of its parts

Needs Python 3.9 or later and nothing else. See CONTRIBUTING.md."""
import argparse
import datetime
import json
import os
import re
import shutil
import sys
import time

sys.dont_write_bytecode = True
from rig import HERE, SANDBOX, Box  # noqa: E402

CLOCK = r'\d\d:\d\d'
# the time the demo has left, on the band
DEMO = r'▶ (demo )?\d:\d\d'
PARTS = {}


def part(function):
    PARTS[function.__name__] = function
    return function


class Check:
    def __init__(self):
        self.wrong = []

    def shows(self, what, one, pattern, look=None, seconds=20):
        """Waits until the band of that session, or what `look` gives, has the pattern."""
        source = look or one.band
        good = one.box.until(lambda: re.search(pattern, source()), seconds)
        # of a whole screen, the part that was looked for says enough
        self.told(good, what, one, re.search(pattern, source()).group(0) if good and look else source())

    def lacks(self, what, one, pattern, look=None):
        """Gives it a moment, and then the pattern must not be there."""
        source = look or one.band
        one.box.wait(1.5)
        found = re.search(pattern, source())
        self.told(not found, what, one, found.group(0) if found else one.band())

    def told(self, good, what, one, seen):
        print(f"  {'ok   ' if good else 'WRONG'} {what}: {seen[:140]}", flush=True)
        if not good:
            self.wrong.append(what)
            print('\n'.join(f'        | {line}' for line in one.text().splitlines()), flush=True)


def limits(five, week=45):
    """The quota the server reports from here on: 2.5 hours are left of the 5-hour window, and 60 of the week."""
    return 'limits ' + json.dumps({'five': [five, 2.5], 'week': [week, 60]})


def call(tool, **given):
    return f'call {tool} {json.dumps(given)}'


def agent_doing(description, *steps):
    """An agent in the background that does those things one after another. Their separator is written so that the message of the person is not split on
    it."""
    return call('Agent', description=description, prompt=in_turn(steps), subagent_type='general-purpose', run_in_background=True).replace('\\u0000', ' \\u003b\\u003b ')


def flow_doing(*steps):
    """A workflow of one agent that does those things."""
    script = f"""export const meta = {{ name: 'one-look', description: 'One look', phases: [{{ title: 'Look' }}] }}
phase('Look')
return await agent({json.dumps(in_turn(steps))}, {{ label: 'Alpha look' }})
"""
    return call('Workflow', script=script).replace('\\\\u0000', ' \\\\u003b\\\\u003b ')


def in_front(seconds):
    """A command that holds what asked for it that long. Claude Code 2.1.333 refuses a long `sleep` in front."""
    return f"perl -e 'sleep {seconds}'"


def in_turn(steps):
    return '\x00'.join(steps)


def family(model):
    return next((name.capitalize() for name in ('opus', 'sonnet', 'haiku', 'fable') if name in model), model)


def plan_mode(one, on):
    """Turns plan mode on or off with Shift+Tab, which goes round the permission modes."""
    for _ in range(6):
        if ('plan mode on' in one.text()) == on:
            return
        one.key(b'\x1b[Z', 1.2)


@part
def language(box, check):
    one = box.session(LANG='pt_BR.UTF-8')
    check.shows('as it opens: the model by its name, in the language of the system', one, r'^. (Sonnet|Opus) [\d.]+ .*Cota')
    one.type('/config')
    one.key(b'language', 0.6)
    one.key(b'\r')
    one.key(b'\r')
    one.key(b'English', 0.6)
    one.key(b'\r', 1)
    for _ in range(4):
        if one.band():
            break
        one.key(b'\x1b', 1)
    check.shows('a language chosen in /config, with the session open', one, r'Quota')


@part
def figures(box, check):
    one = box.session()
    one.type(f'say hi ;; {limits(62)} ;; tokens 120000 ;; cache')
    check.shows('a response: the quota, when it runs out and resets, the context', one, rf'5h \S+ 62% ⚠ (out )?{CLOCK} ↺ {CLOCK}.* 7d \S+ 45%.* Ctx \S+ \d+% 120\.0k')
    one.type('/effort low')
    check.shows('the effort given to /effort', one, r' ◔ ')
    one.type(f'say hi ;; {limits(92, 46)} ;; tokens 130000 ;; cache')
    check.shows('the notice at 90% says when the quota runs out', one, rf'5h at 92%, runs out {CLOCK}, resets {CLOCK}', one.flat)
    one.box.wait(2)
    one.type('/compact')
    check.shows('after a compaction the context is told, as an estimate', one, r'Ctx \S+\s+\d+% ~\d')
    one.box.wait(2)
    one.type('fail')
    check.shows('a response that fails has a sign', one, r'^✗ ')
    one.box.wait(3)
    one.type(f'say hi ;; {limits(100, 47)} ;; over 5h')
    check.shows('the quota used up: its bar full, and when it is back', one, rf'5h ━+ 100%( ↑\d+)? ↺ {CLOCK}')


@part
def live(box, check):
    """What moves while a response comes in, and the sign each one leaves."""
    one = box.session(args=['--permission-mode', 'default', '--allowedTools', 'Bash'])
    check.shows('at rest', one, r'^✻ ')
    # the size of the window comes with the first response, and the count with it
    one.type(f'say hi ;; {limits(30)} ;; tokens 60000')
    check.shows('a first response', one, r'^✓ .*5h \S+ 30%.* 60\.0k/')
    one.type('say hi ;; slow 12 ;; rate 400')
    counts, icons, end = [], set(), time.time() + 12
    while time.time() < end:
        box.wait(0.05)
        icons.add(one.band()[:1])
        found = re.search(r'~([\d.]+)k/', one.band())
        if found and found.group(1) not in counts:
            counts.append(found.group(1))
    check.told(len(counts) >= 8 and counts == sorted(counts, key=float), 'the count goes up at least 8 times in 12 seconds', one, ' '.join(counts))
    check.told(len(icons) >= 4, 'and the icon breathes', one, ''.join(sorted(icons)))
    check.shows('over: its sign, and the exact count', one, r'^✓ .* 60\.0k/')
    one.type(f"{call('Bash', command='sleep 9', description='Wait')} ;; {limits(62)} ;; tokens 60000 ;; slow 2")
    percents, end = [], time.time() + 5
    while time.time() < end:
        box.wait(0.02)
        percents += [seen for seen in re.findall(r'5h \S+ +(\d+)%', one.band()) if seen not in percents]
    check.told(percents == ['30', '62'], 'the quota is never a figure nobody read', one, ' '.join(percents))
    check.lacks('the next message takes the sign away', one, r'^✓')
    check.shows('the tool in use, with its seconds', one, r'^. \S+ [\d.]+ Bash \d+s ', seconds=12)
    check.shows('it leaves with the tool', one, r'^✓ (?!.*Bash)', seconds=25)
    # with no file changed there is nothing to load again
    with open(f'{box.mod}/hooks/demo.ts', 'a', encoding='utf-8') as held:
        held.write('\n// changed by the walk\n')
    one.type('/reload-plugins')
    box.wait(2)
    check.shows('the sign is still there after a reload', one, r'^✓ ')
    one.type('say hi ;; slow 8')
    box.wait(2)
    one.key(b'\x1b', 1)
    check.shows('a response the person stops leaves none', one, r'^✻ ')
    one.type('fail')
    check.shows('one that fails has its own', one, r'^✗ ')
    # an icon the terminal cannot draw
    with open(f'{box.mod}/hooks/session/icon.tsx', 'w', encoding='utf-8') as held:
        held.write('export default function Icon() {\n  throw new Error("broken by the walk")\n}\n')
    one.type('/reload-plugins')
    box.wait(2)
    one.type('say hi ;; slow 5')
    check.shows('and where the one that breathes fails, one that stands still takes its place', one, r'^✶ ', seconds=5)
    check.shows('with the rest of the band as ever', one, r'^✓ .*5h \S+ 62%')


@part
def narrow(box, check):
    one = box.session(cols=80)
    one.type(f'say hi ;; {limits(62)} ;; tokens 120000 ;; cache')
    check.shows('80 columns: the bars and the reset stay beside the warning, and the context on the same row', one, rf'5h [━╾─┿┽┼]+ 62% ⚠ (out )?{CLOCK} ↺ {CLOCK}.*Ctx [━╾─]+ \d+%')


@part
def resting(box, check):
    one = box.session(cols=80)
    one.type(f'say hi ;; {limits(10)} ;; tokens 120000 ;; cache')
    check.shows('80 columns at rest: when both windows reset, and the context on the same row', one, rf'5h \S+ 10% {CLOCK}\s+7d \S+ 45% \S+\s+Ctx \S+ \d+%')


@part
def model(box, check):
    one = box.session()
    one.type(f'say hi ;; {limits(30)} ;; tokens 120000 ;; cache')
    check.shows('a conversation on the model the session opens with', one, r'Ctx .*120\.0k')
    one.type('/model haiku')
    one.box.wait(1)
    # Claude Code asks first, with a conversation in the cache
    one.key(b'\r', 1.5)
    check.shows('another model, by its name', one, r'^. Haiku [\d.]+')
    check.lacks('and no effort until it is told', one, r'[◔◑◕●◉]')
    check.shows('and what the next message sends again', one, r'❄ (cache )?1\d\dk')


@part
def rewind(box, check):
    one = box.session()
    one.type(f'say one ;; {limits(30)} ;; tokens 80000 ;; cache')
    check.shows('a response', one, r'Ctx .*80\.0k')
    one.type('say two ;; tokens 150000 ;; cache')
    check.shows('and a longer conversation after another', one, r'Ctx .*150\.0k')
    # the menu of the rewind, back to before the second message
    one.key(b'\x1b', 0.4)
    one.key(b'\x1b', 2)
    one.key(b'\x1b[A', 0.8)
    one.key(b'\r', 2)
    one.key(b'\r', 3)
    check.shows('a rewind leaves the context as an estimate', one, r'Ctx \S+\s+\d+% ~')
    # the message taken back is in the box again
    one.key(b'\x15', 0.5)
    one.type('/model haiku')
    one.box.wait(1)
    one.key(b'\r', 1.5)
    check.shows('another model then reads again no more than the conversation holds', one, r'❄ (cache )?[78]\d(\.\d)?k')
    one.type('say three ;; tokens 140000 ;; usage [[10, 60000, 80000, 10]]')
    check.shows('and what comes in after the rewind is new, and not a cache that was lost', one, r'Ctx .*140\.0k')
    one.click('Haiku')
    check.shows('as the rows of what is at work say', one, r'message · 60k new', one.flat)


@part
def opusplan(box, check):
    # in plan mode the engine names one model and asks another
    one = box.session(args=['--model', 'opusplan', '--permission-mode', 'plan'])
    one.type(f'say hi ;; {limits(30)} ;; tokens 30000')
    check.shows('opusplan in plan mode: a response', one, r'5h \S+ 30%')
    asked = family(box.requested()[-1])
    check.shows(f'the band names the model that was asked, {asked}', one, rf'^. {asked} ')
    # plan mode going on moves the next request to Opus, with nothing chosen, and not past 200k tokens, where Sonnet answers there as well
    for tokens, is_said in ((120_000, True), (210_000, False)):
        two = box.session(args=['--model', 'opusplan', '--permission-mode', 'default'])
        two.type(f'say hi ;; {limits(30)} ;; tokens {tokens} ;; cache')
        check.shows(f'opusplan out of plan mode, {tokens // 1000}k of context', two, rf'Ctx .*{tokens // 1000}\.0k')
        plan_mode(two, True)
        if is_said:
            check.shows('into plan mode, what the next message sends again', two, rf'❄ (cache )?{tokens // 1000}k')
        else:
            check.lacks('into plan mode with that much, nothing is said', two, r'❄')
        plan_mode(two, False)
        check.lacks('and nothing on the way out', two, r'❄')


@part
def rows(box, check):
    one = box.session()
    one.type(f'say hi ;; {limits(62)} ;; tokens 120000 ;; cache')
    check.shows('a response', one, r'Ctx .*120\.0k')
    context = r'messages ~.*fixed ~'
    one.click('Ctx')
    check.shows('a click on the context opens its rows', one, context, one.flat)
    one.click('Ctx')
    # a busy machine can take seconds to put a click on the screen
    check.shows('and another closes them', one, rf'^(?!.*{context})', one.flat)
    if tuple(int(n) for n in box.version.split('.')) < (2, 1, 337):
        print('  --    the shortcuts of the rows need Claude Code 2.1.337 or later', flush=True)
        return
    for letter, what, pattern in (('l', 'the context', context), ('u', 'the tokens by model', r'tokens by model since'), ('j', 'what is at work', r'nothing running')):
        one.key(b'\x18', 0.3)
        one.key(letter.encode(), 1)
        check.shows(f'ctrl+x {letter} opens {what}', one, pattern, one.flat)
        one.key(b'\x18', 0.3)
        one.key(letter.encode(), 1)


@part
def agents(box, check):
    one = box.session(args=['--permission-mode', 'default', '--allowedTools', 'Agent', 'Task'])
    one.type(f"say hi ;; {limits(30)} ;; {call('Agent', description='Look around', prompt='look slowly', subagent_type='general-purpose', run_in_background=True)}")
    check.shows('an agent at work is counted', one, r'×1')
    one.click('×1')
    check.shows('and has a row', one, r'Look around', one.flat)
    check.lacks('which no title counts again', one, r'1 agent\b', one.flat)
    one.type('/clear')
    box.wait(2)
    check.shows('it goes on over a /clear', one, r'×1')
    check.shows('it leaves the band when it is over', one, r'^(?!.*×1).*5h', seconds=45)


@part
def team(box, check):
    """Agents with names, run as a team, five at once: all are counted, and the four that leave stay as one row, with what they took."""
    one = box.session(args=['--permission-mode', 'default', '--allowedTools', 'Agent', 'Bash'], CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS='1')
    quick = [call('Agent', name=f'{who}-review', description=f'Review the {who}', prompt='look slowly', subagent_type='general-purpose', run_in_background=True) for who in ('bugs', 'design', 'docs', 'safety')]
    long = call('Agent', name='speed-review', description='Review the speed', prompt=call('Bash', command=in_front(120), description='Measure for long'), subagent_type='general-purpose', run_in_background=True)
    # typed well before Enter, or a text this long is taken for a paste with its end in it
    one.key(f"say hi ;; {limits(30)} ;; {' ;; '.join(quick)} ;; {long}".encode(), 2)
    one.key(b'\r')
    check.shows('five agents with names, at work at once, are all counted', one, r'×5', seconds=40)
    one.click('×5')
    check.shows('and each has its row', one, r'✶ Review the bugs +Sonnet.*✶ Review the design +Sonnet|✶ Review the design +Sonnet.*✶ Review the bugs +Sonnet', one.flat)
    check.shows('four over, one is counted', one, r'×1', seconds=60)
    check.shows('and a minute on, one row has the four', one, r'4 of 5 agents finished +\d', one.flat, seconds=90)


@part
def worktree(box, check):
    """A session in a worktree of Claude Code is told by its project as well."""
    here = box.session('tools')
    there = box.session('storefront/.claude/worktrees/checkout', args=['--permission-mode', 'default'])
    there.type(f'say hi ;; {limits(30)}')
    check.shows('a response in the worktree', there, r'5h \S+ 30%')
    there.type(call('Bash', command='touch made-up-words', description='Words of the person'))
    check.shows('it asks for a permission', there, r'made-up-words', there.flat)
    check.shows('the band of another says which worktree waits', here, r'◆ checkout', seconds=40)
    here.click('◆')
    check.shows('and its row of which project', here, r'◆ storefront/checkout ', here.flat)


@part
def background(box, check):
    one = box.session(args=['--permission-mode', 'default', '--allowedTools', 'Bash'])
    one.type(f"say hi ;; {limits(30)} ;; {call('Bash', command='sleep 25', description='Build the whole thing slowly', run_in_background=True)}")
    check.shows('a command left running is told with the session at rest', one, r'▪1')
    one.click('▪1')
    check.shows('and has a row, by its whole name', one, r'Build the whole thing slowly +shell', one.flat)
    one.click('▪1')
    one.type('/clear')
    box.wait(2)
    check.shows('it goes on over a /clear', one, r'▪1')
    check.shows('it leaves the band when it is over', one, r'^(?!.*▪1).*5h', seconds=45)


# two at once: that is all Claude Code runs side by side on a small machine
FLOW = """export const meta = { name: 'review-loop', description: 'Review things', phases: [{ title: 'Look' }] }
phase('Look')
await parallel(['Alpha look', 'Beta look'].map(label => () => agent('look slowly', { label })))
return await agent('look slowly', { label: 'Delta look' })
"""


@part
def workflow(box, check):
    """Its agents are on no list Claude Code gives a mod, so what is looked at is that they stay: past the half minute at which the band is put
    in line with that list, with the rows opened, and over a reload."""
    one = box.session(args=['--permission-mode', 'default', '--allowedTools', 'Workflow'])
    one.type(f"say hi ;; {limits(30)} ;; {call('Workflow', script=FLOW)}")
    check.shows('the agents of a workflow are counted, and the workflow is not counted beside them', one, r'^(?!.*▪).*×2')
    one.click('×2')
    check.shows('it has a row, with how many of its agents are over and for how long it has run', one, r'Review-loop +workflow 0/2 +\d+s', one.flat)
    check.shows('and so has each of them', one, r'Alpha look +Sonnet.*Beta look +Sonnet', one.flat)
    # with no file changed there is nothing to load again
    with open(f'{box.mod}/hooks/demo.ts', 'a', encoding='utf-8') as held:
        held.write('\n// changed by the walk\n')
    one.type('/reload-plugins')
    box.wait(3)
    check.shows('they are still there after a reload', one, r'×2')
    # what is loaded again starts with its rows closed
    one.click('×2')
    check.shows('the next one is counted past the half minute, and those before it as over', one, r'workflow 2/3 +\d+s', one.flat, seconds=30)
    box.wait(12)
    check.shows('and it stays', one, r'×1')
    check.shows('all of it leaves as the workflow ends', one, r'^(?!.*[×▪]\d).*5h', seconds=30)


PHASED = """export const meta = { name: 'review-loop', description: 'Review things', phases: [{ title: 'Look' }, { title: 'Sum up' }] }
await parallel(['alpha', 'beta'].map(who => () => agent('look slowly', { label: `look:${who}`, phase: 'Look' })))
phase('Sum up')
return await agent('look slowly', { label: 'total' })
"""


@part
def phases(box, check):
    """Claude Code names no phase to a mod: they are read off the script, which has to come with the call."""
    one = box.session(args=['--permission-mode', 'default', '--allowedTools', 'Workflow'])
    one.type(f"say hi ;; {limits(30)} ;; {call('Workflow', script=PHASED)}")
    check.shows('the agents of a workflow of two phases are counted', one, r'×2')
    one.click('×2')
    check.shows('the phase it is at has its agents, and the next one its name', one, r'Look +0/2.*✶ Look:alpha.*✶ Look:beta.*Sum up', one.flat)
    check.shows('the first is over in one row once the second begins', one, r'✓ Look +2/2 +\d+s.*Sum up +0/1.*✶ Total', one.flat, seconds=40)


# no name given: Claude Code makes one of the first words of the prompt
UNNAMED = """export const meta = { name: 'review-loop', description: 'Review things', phases: [{ title: 'Look' }] }
phase('Look')
const NL = String.fromCharCode(10)
await parallel(['# Madeupheading of the task', '- Madeupitem of the list'].map(start => () => agent(start + NL + 'look slowly')))
"""


@part
def unnamed(box, check):
    """An agent of a workflow with no name goes by the start of its prompt on the screen of its own session, and by no name in the others."""
    here = box.session('tools')
    other = box.session('storefront', args=['--permission-mode', 'default', '--allowedTools', 'Workflow'])
    other.type(f"say hi ;; {limits(30)} ;; {call('Workflow', script=UNNAMED)}")
    check.shows('two agents with no name are counted', other, r'×2')
    other.click('×2')
    check.shows('their own session has them by the start of their prompts', other, r'Madeupheading', other.flat)
    box.wait(12)
    here.click('Sonnet')
    check.shows('another has them as agents', here, r'workflow 0/2.*✶ Agent ', here.flat, seconds=30)
    check.lacks('and nothing of what they were asked', here, r'Madeup', here.flat)


@part
def pause(box, check):
    """Claude Code tells a mod of no pause: a workflow whose agents were stopped, with none begun after, is taken for paused. Taking it up again is
    a call that Claude makes, which the made-up server does not: the tests stand for it."""
    one = box.session(args=['--permission-mode', 'default', '--allowedTools', 'Workflow'])
    one.type(f"say hi ;; {limits(30)} ;; {call('Workflow', script=FLOW)}")
    check.shows('the agents of a workflow are counted', one, r'×2')
    one.type('/workflows')
    box.wait(2)
    one.key(b'p', 1)
    one.key(b'\x1b', 1)
    check.shows('paused, it leaves the band', one, r'^(?!.*[×▪]\d).*5h', seconds=45)
    # by a click: the shortcuts of the rows need Claude Code 2.1.337
    one.click('Sonnet')
    check.shows('and its row says so', one, r'Review-loop +workflow · paused', one.flat)


@part
def leftover(box, check):
    """An agent that is over is still listed while a command it left behind runs."""
    one = box.session(args=['--permission-mode', 'default', '--allowedTools', 'Agent', 'Bash'])
    shell = call('Bash', command='sleep 70', description='Serve things', run_in_background=True)
    one.type(f"say hi ;; {limits(30)} ;; {call('Agent', description='Start server', prompt=shell, subagent_type='general-purpose', run_in_background=True)}")
    check.shows('the command an agent left behind is told', one, r'▪1', seconds=30)
    box.wait(35)
    check.shows('and the agent itself, which is over, is not', one, r'^(?!.*×).*▪1')


@part
def tokens(box, check):
    """What the message took: two requests of the conversation and one agent, and the same after a reload. Then a cache lost to a change of effort."""
    one = box.session(args=['--permission-mode', 'default', '--allowedTools', 'Agent', 'Task'])
    look = call('Agent', description='Look around', prompt='look slowly', subagent_type='general-purpose', run_in_background=True)
    one.type(f'say hi ;; {limits(30)} ;; tokens 34000 ;; usage [[10, 30000, 0, 10], [10, 4000, 30000, 10]] ;; {look}')
    check.shows('an agent at work is counted', one, r'×1')
    one.click('×1')
    check.shows('the two requests: what is new, without what was read again', one, r'this message · 34k new', one.flat)
    # with no file changed there is nothing to load again
    with open(f'{box.mod}/hooks/demo.ts', 'a', encoding='utf-8') as held:
        held.write('\n// changed by the walk\n')
    one.type('/reload-plugins')
    box.wait(3)
    one.click('×1')
    check.shows('a reload leaves the count as it was', one, r'this message · 34k new', one.flat)
    # the request the agent had under way as the mod was loaded again is known to neither copy of it
    check.shows('and the turn that its end brings adds to it', one, r'last message · 34k new', one.flat, seconds=40)
    one.type(f'say hi ;; tokens 35000 ;; usage [[10, 1000, 34000, 10]] ;; {look}')
    check.shows('another message and another agent, which adds what it took and has it in its row', one, r'message · 10k new.*Look around [^✓]* 9k', one.flat, seconds=40)
    box.wait(3)
    one.type('say more ;; tokens 120000 ;; usage [[10, 85000, 35000, 10]] ;; slow 5')
    box.wait(2)
    one.type('say again ;; usage [[10, 1000, 120000, 10]]')
    check.shows('the next message starts over, and so does one typed over it, as its own turn begins', one, r'last message · 1k new', one.flat, seconds=25)
    one.type('/effort low')
    box.wait(1)
    one.type('say more ;; tokens 125000 ;; usage [[10, 122000, 0, 10]]')
    check.shows('a cache that was lost is told apart from what is new', one, r'last message · \dk new · \+12\dk cached again', one.flat)
    one.click('Ctx')
    check.shows('and the rows of the context say why', one, r'❄ cache written again \d+s ago: 12\dk · effort changed', one.flat)


@part
def wake(box, check):
    one = box.session(args=['--permission-mode', 'default', '--allowedTools', 'CronCreate'])
    # not on the hour nor the half hour, which Claude Code may bring forward
    soon = (datetime.datetime.now() + datetime.timedelta(hours=2)).replace(minute=17)
    one.type(f"say hi ;; {limits(30)} ;; {call('CronCreate', cron=f'{soon.minute} {soon.hour} {soon.day} {soon.month} *', prompt='say tick', recurring=False)}")
    check.shows('a scheduled task: when the session wakes', one, rf'☾ ~?{soon:%H:%M}')


@part
def others(box, check):
    first = box.session('tools')
    second = box.session('storefront', args=['--permission-mode', 'default'])
    second.type(f'say hi ;; {limits(62)}')
    check.shows('the quota one session got reaches the other, marked as read elsewhere', first, r'5h ~62%', seconds=40)
    second.type(call('Bash', command='touch made-up-words', description='Words of the person'))
    check.shows('the second asks for a permission', second, r'made-up-words', second.flat)
    check.shows('and the first says so, by the folder of its project', first, r'◆ storefront', seconds=40)
    first.click('◆')
    check.shows('its row says what it waits for', first, r'◆ storefront .*asks for permission', first.flat)
    check.lacks('neither the command nor its description travels', first, r'made-up-words|Words of the person', first.flat)
    second.key(b'\x1b', 1)
    check.shows('answered, it leaves the band of the first', first, r'^(?!.*◆).*5h', seconds=40)


# what a terminal says as its window gets the focus, and as it loses it
FOCUS, BLUR = b'\x1b[I', b'\x1b[O'


@part
def needs(box, check):
    """The person is at one session while another works, asks for a permission and finishes."""
    here = box.session('tools')
    api = box.session('api', args=['--permission-mode', 'default'])
    # nothing is said of the focus until it moves: a short response is then taken for one the person waited for
    api.type(f'say hi ;; {limits(30)}')
    check.shows('a response in the other session', api, r'5h \S+ 30%')
    box.wait(12)
    check.lacks('a short one, with the focus unknown, is not told as finished', here, r'✓')
    api.type(call('Bash', command='touch made-up-words', description='Words of the person') + ' ;; slow 2')
    check.shows('it asks for a permission', api, r'made-up-words', api.flat)
    api.key(BLUR)
    check.shows('the band of this one says so', here, r'◆ api', seconds=20)
    here.click('◆')
    check.shows('and its row says what for', here, r'◆ api .*asks for permission', here.flat)
    api.key(b'\r')
    api.key(BLUR)
    check.shows('allowed, it goes on and finishes', here, r'✓ api', seconds=30)
    check.shows('and its row says so', here, r'✓ api .*finished \d\d:\d\d · another session', here.flat)
    check.lacks('nothing of what it was asked travels', here, r'made-up-words|Words of the person', here.flat)
    api.key(FOCUS)
    check.shows('it leaves once the person is back there', here, r'^(?!.*✓).*(5h|Quota)', seconds=25)
    # a key pressed there counts as the person being back, so the focus leaves after it
    api.type('say hi ;; slow 4')
    api.key(BLUR)
    check.shows('another response nobody saw', here, r'✓ api', seconds=30)
    api.type('say hi ;; slow 14')
    check.shows('it leaves with a message sent there', here, r'^(?!.*✓).*(5h|Quota)', seconds=20)
    # with nothing left to tell the rows close by themselves: open ones have the session that answers, or say what they had
    box.wait(4)
    if not re.search(r'▸ api|✓ api|nothing running', here.flat().split('5h')[-1]):
        here.click('Sonnet')
    check.shows('while it responds its row is that of one at work', here, r'▸ api', here.flat)
    here.type('say hi ;; slow 8')
    check.shows('this session has a row while it responds', here, r'This session +Sonnet [\d.]+ +thinking', here.flat)


@part
def command(box, check):
    one = box.session()
    one.type(f'say hi ;; {limits(62)} ;; tokens 60000 ;; cache')
    check.shows('a response', one, r'5h \S+ 62%')
    one.type('/cockpit')
    one.box.wait(1)
    check.shows('/cockpit alone leaves the band as it was', one, r'5h \S+ 62%', seconds=3)
    one.type('/cockpit off')
    check.shows('/cockpit off takes the band away', one, r'^$')
    one.type('/clear')
    one.box.wait(1)
    check.lacks('and it stays away after a /clear', one, r'.')
    one.type('/cockpit on')
    check.shows('/cockpit on brings it back, with the quota it had', one, r'5h \S+ 62%')
    one.type('say hi ;; tokens 60000 ;; cache')
    check.shows('a response after the /clear', one, r' 60\.0k/')
    # with no file changed there is nothing to load again
    with open(f'{box.mod}/hooks/demo.ts', 'a', encoding='utf-8') as held:
        held.write('\n// changed by the walk\n')
    one.type('/reload-plugins')
    one.box.wait(2)
    check.shows('a reload leaves a count that was measured as it was', one, r' 60\.0k/')
    one.type('/cockpit demo')
    check.shows('/cockpit demo plays, with the time that is left', one, DEMO, one.flat)
    one.key(b'\x1b', 1)
    check.lacks('Esc ends it', one, DEMO, one.flat)
    check.shows('and the figures of the session come back', one, r'5h \S+ 62%.* 60\.0k/')


@part
def midturn(box, check):
    """A command that ends while a turn is open leaves the band then, and not only when the turn ends."""
    one = box.session(args=['--permission-mode', 'default', '--allowedTools', 'Bash'])
    short = call('Bash', command='sleep 7', description='Build the first part', run_in_background=True)
    one.type(f"say hi ;; {limits(30)} ;; {short} ;; {call('Bash', command=in_front(30), description='Wait in front')}")
    check.shows('a command left running, with the turn still open', one, r'▪1')
    check.shows('it leaves as it ends, while the command in front still runs', one, r'^(?!.*▪).*Bash \d+s', seconds=20)


@part
def agentshell(box, check):
    """A command left running by an agent, of the Agent tool or of a workflow, is counted, and leaves as it ends: with the agent at work or over."""
    args = ['--permission-mode', 'default', '--allowedTools', 'Agent', 'Bash', 'Workflow']
    moment = call('Bash', command='sleep 8', description='Serve a moment', run_in_background=True)
    wait = call('Bash', command=in_front(22), description='Agent waits')
    for folder, whose, asked in (('storefront', 'an agent', agent_doing('Look around', moment, wait)), ('tools', 'an agent of a workflow', flow_doing(moment, wait))):
        one = box.session(folder, args=args)
        # typed well before Enter, or a text this long is taken for a paste with its end in it
        one.key(f'say hi ;; {limits(30)} ;; {asked}'.encode(), 2)
        one.key(b'\r')
        check.shows(f'the command of {whose} is counted beside it', one, r'×1 ▪1', seconds=30)
        check.shows('and leaves as it ends, with the agent still at work', one, r'^(?!.*▪).*×1', seconds=20)
    two = box.session('api', args=args)
    two.type(f"say hi ;; {limits(30)} ;; {agent_doing('Start server', call('Bash', command='sleep 15', description='Serve things', run_in_background=True))}")
    check.shows('one left by an agent that is over is counted alone', two, r'^(?!.*×).*▪1', seconds=30)
    check.shows('and leaves as it ends, with the session at rest', two, r'^(?!.*[×▪]\d).*5h', seconds=30)


@part
def woken(box, check):
    """An agent that ends with a command of its own still running goes on when that one ends. The notice of its first end can reach the conversation
    after that: the agent is at work then, and stays counted."""
    one = box.session(args=['--permission-mode', 'default', '--allowedTools', 'Agent', 'Bash'])
    serve = call('Bash', command='sleep 15', description='Serve a while', run_in_background=True)
    # each request of the agent takes 12 s: it is over at about 24 s, woken at about 28 s, and at work until about 40 s. The command in front ends
    # between the two, at about 32 s, and the notice goes in with the request that follows it
    look = agent_doing('Start server', serve, 'slow 12')
    one.key(f"say hi ;; {limits(30)} ;; {look} ;; {call('Bash', command=in_front(31), description='Wait in front')}".encode(), 2)
    one.key(b'\r')
    check.shows('an agent and the command it left, with the conversation at a command of its own', one, r'×1 ▪1', seconds=30)

    def sent():
        """The requests of the conversation itself that answer the message."""
        with open(box.log) as held:
            return sum(1 for line in held if line.startswith('main ') and ' say hi' in line)

    check.told(box.until(lambda: sent() >= 3, 45), 'the command in front over, the notice of the first end of the agent goes in', one, f'{sent()} requests')
    box.wait(2)
    check.shows('the agent its command woke is still counted', one, r'×1', seconds=2)


@part
def outrun(box, check):
    """A command in front that outruns its time is moved to the background by Claude Code: it is counted from then on, over a reload, until it ends."""
    one = box.session(args=['--permission-mode', 'default', '--allowedTools', 'Bash'])
    slow = call('Bash', command="perl -e 'sleep 30'", description='Serve slowly', timeout=4000)
    one.type(f'say hi ;; {limits(30)} ;; {slow}')
    check.shows('moved to the background as its time ran out, it is counted', one, r'▪1')
    # with no file changed there is nothing to load again
    with open(f'{box.mod}/hooks/demo.ts', 'a', encoding='utf-8') as held:
        held.write('\n// changed by the walk\n')
    one.type('/reload-plugins')
    box.wait(2)
    check.shows('and still after a reload', one, r'▪1')
    one.click('▪1')
    check.shows('and has a row', one, r'Serve slowly +shell', one.flat)
    check.shows('it leaves as it ends', one, r'^(?!.*▪).*5h', seconds=45)


@part
def monitor(box, check):
    """A monitor is counted with what runs in the background. Its events do not take it away, and the end of its stream does."""
    one = box.session(args=['--permission-mode', 'default', '--allowedTools', 'Monitor'])
    # the tool is not loaded until it is looked for
    find = call('ToolSearch', query='select:Monitor', max_results=1)
    watched = call('Monitor', description='Watch the log', command='sleep 12; echo one; sleep 14', timeout_ms=60000)
    one.key(f'say hi ;; {limits(30)} ;; {find} ;; {watched}'.encode(), 2)
    one.key(b'\r')
    check.shows('Claude Code says a monitor runs', one, r'1 monitor still running', one.flat)
    check.shows('a monitor is counted', one, r'▪1', seconds=3)
    one.click('Sonnet')
    check.shows('and has a row', one, r'Watch the log +monitor', one.flat)
    check.shows('its first event comes', one, r'Monitor event: one', one.flat, seconds=30)
    box.wait(2)
    check.shows('and leaves it at work', one, r'Watch the log +monitor', one.flat, seconds=3)
    check.shows('its stream ends', one, r'Monitor "Watch the log" stream ended', one.flat, seconds=40)
    check.shows('and it leaves the band', one, r'^(?!.*▪).*5h')
    check.lacks('and its row is not one at work', one, r'Watch the log +monitor', one.flat)


# a server of one tool, which answers after as long as asked
SLOW_SERVER = """import json, sys, threading, time
def answer(ident, result):
    sys.stdout.write(json.dumps({'jsonrpc': '2.0', 'id': ident, 'result': result}) + '\\n')
    sys.stdout.flush()
def wait(ident, seconds):
    time.sleep(seconds)
    answer(ident, {'content': [{'type': 'text', 'text': 'made up'}]})
for line in sys.stdin:
    asked = json.loads(line)
    method, ident = asked.get('method'), asked.get('id')
    if ident is None:
        continue
    if method == 'initialize':
        answer(ident, {'protocolVersion': asked['params']['protocolVersion'], 'capabilities': {'tools': {}}, 'serverInfo': {'name': 'slow', 'version': '0'}})
    elif method == 'tools/list':
        answer(ident, {'tools': [{'name': 'wait', 'description': 'Waits.', 'inputSchema': {'type': 'object', 'properties': {'seconds': {'type': 'number'}}}}]})
    elif method == 'tools/call':
        threading.Thread(target=wait, args=(ident, asked['params']['arguments']['seconds']), daemon=True).start()
    else:
        answer(ident, {})
"""


@part
def mcptask(box, check):
    """A call to an MCP server that takes long is moved to the background by Claude Code, and is counted as a command left running is."""
    with open(f'{box.path}/slow.py', 'w', encoding='utf-8') as held:
        held.write(SLOW_SERVER)
    with open(f'{box.path}/mcp.json', 'w', encoding='utf-8') as held:
        json.dump({'mcpServers': {'slow': {'type': 'stdio', 'command': sys.executable, 'args': ['-B', f'{box.path}/slow.py']}}}, held)
    args = ['--mcp-config', f'{box.path}/mcp.json', '--strict-mcp-config', '--permission-mode', 'default', '--allowedTools', 'mcp__slow__wait', 'Bash']
    one = box.session(args=args, CLAUDE_CODE_MCP_AUTO_BACKGROUND_MS='3000')
    find = call('ToolSearch', query='select:mcp__slow__wait', max_results=1)
    one.key(f"say hi ;; {limits(30)} ;; {find} ;; {call('mcp__slow__wait', seconds=35)} ;; {call('Bash', command=in_front(12), description='Wait in front')}".encode(), 2)
    one.key(b'\r')
    check.shows('Claude Code says an MCP task runs', one, r'1 MCP task still running', one.flat, seconds=30)
    check.shows('and it is counted with the session at rest', one, r'▪1', seconds=3)
    one.click('Sonnet')
    # by its mark: the message typed above names the tool too
    check.shows('and has a row', one, r'▪ +[Ss]low\W{1,3}wait', one.flat, seconds=3)
    check.shows('it is over', one, r'\(slow/wait\) completed', one.flat, seconds=45)
    check.shows('and leaves the band', one, r'^(?!.*▪).*5h')


def main():
    parser = argparse.ArgumentParser(description='Walks the real Claude Code, with a made-up server in place of the API.')
    parser.add_argument('parts', nargs='*', metavar='part', help=f"which to run, of: {', '.join(PARTS)} (all of them by default)")
    parser.add_argument('--claude', default=shutil.which('claude'), help='the Claude Code to drive (default: the one on the PATH)')
    parser.add_argument('--mod', default=os.path.join(HERE, os.pardir, 'cockpit'), help='the folder of the mod (default: cockpit/)')
    parser.add_argument('--keep', action='store_true', help='keep the folder of each part, to look into')
    given = parser.parse_args()
    if unknown := [name for name in given.parts if name not in PARTS]:
        parser.error(f"no part called {', '.join(unknown)}: there are {', '.join(PARTS)}")
    if not given.claude:
        parser.error('no claude on the PATH: give one with --claude')

    if not os.path.exists(SANDBOX):
        print('No sandbox on this system: the sessions have a home and a configuration folder of their own, but nothing holds them off the network.')
    check = Check()
    for name in given.parts or PARTS:
        box = Box(given.claude, os.path.abspath(given.mod))
        print(f'{name} (Claude Code {box.version})', flush=True)
        try:
            PARTS[name](box, check)
        except Exception as error:  # one part that breaks does not stop the walk
            check.wrong.append(f'{name}: {error}')
            print(f'  WRONG {error}', flush=True)
        finally:
            box.close(given.keep)
            if given.keep:
                print(f'  kept in {box.path}')
    print(f"{len(check.wrong)} wrong: {'; '.join(check.wrong)}" if check.wrong else 'all as the README says')
    sys.exit(1 if check.wrong else 0)


if __name__ == '__main__':
    main()
