"""Drives the real Claude Code in a terminal of its own, away from whoever runs it: a home and a configuration folder made for the walk, an
environment built from nothing, so that no key or token of theirs goes along, and the made-up server as the address of the API. On macOS a sandbox
profile holds it to that: no network but that server, nothing written outside the walk's folder, and neither their configuration of Claude Code nor
their keychain read. On other systems there is no such fence."""
import codecs
import fcntl
import json
import os
import pty
import re
import select
import shutil
import signal
import struct
import subprocess
import sys
import tempfile
import termios
import time

from screen import Screen

HERE = os.path.dirname(os.path.abspath(__file__))
SANDBOX = '/usr/bin/sandbox-exec'
ROWS = 40

# of two rules that fit the same thing, the later one counts
PROFILE = '''(version 1)
(allow default)
(deny network*)
(allow network-outbound (remote ip "localhost:{port}"))
(deny file-write*)
(allow file-write* (subpath "{box}") (literal "/dev/null") (literal "/dev/tty") (literal "/dev/dtracehelper") (regex #"^/dev/ttys[0-9]+$"))
(deny file-read* (subpath "{home}/.claude") (literal "{home}/.claude.json") (subpath "{home}/Library/Keychains"))
(allow file-read* (subpath "{engine}"))
(deny process-exec (literal "/usr/bin/security"))
'''

# the line of the band starts with its icon, whatever the state of the session, and the name of the model
BAND = re.compile(r'\s*[✻✗✓·✢✳✶✽] (Default|Padrão|Opus|Sonnet|Haiku|Fable)\b')


class Box:
    """A folder of its own for some sessions, with a copy of the mod and the server they talk to."""

    def __init__(self, claude, mod):
        self.claude = os.path.realpath(claude)
        self.path = os.path.realpath(tempfile.mkdtemp(prefix='real-engine-'))
        self.sessions = []
        for part in ('home', 'tmp', 'config'):
            os.makedirs(f'{self.path}/{part}')
        # a copy: Claude Code writes types into the folder of a mod it loads, and the walk edits one of its files
        self.mod = f'{self.path}/mod'
        shutil.copytree(mod, self.mod)
        self.port = 0
        said = subprocess.run([self.claude, '--version'], env=self.env(), cwd=self.path, capture_output=True, text=True, timeout=60).stdout
        self.version = said.split()[0]
        self.log = f'{self.path}/server.log'
        self.server = subprocess.Popen([sys.executable, '-B', f'{HERE}/server.py', self.log], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        self.port = int(self.server.stdout.readline())

    def env(self, **more):
        """The whole environment of a session: nothing comes from the one of whoever runs this, but the time zone."""
        node = shutil.which('node')
        return {
            'HOME': f'{self.path}/home', 'TMPDIR': f'{self.path}/tmp', 'CLAUDE_CODE_TMPDIR': f'{self.path}/tmp', 'CLAUDE_CONFIG_DIR': f'{self.path}/config',
            'PATH': os.pathsep.join(['/usr/bin', '/bin'] + ([os.path.dirname(node)] if node else [])),
            'TERM': 'xterm-256color', 'LANG': 'en_US.UTF-8', **({'TZ': os.environ['TZ']} if 'TZ' in os.environ else {}),
            'ANTHROPIC_BASE_URL': f'http://127.0.0.1:{self.port}',
            # a word that is no credential: with it the engine takes the session for one of a plan, which has a quota
            'CLAUDE_CODE_OAUTH_TOKEN': 'made-up',
            # full screen, where the mouse is handled
            'CLAUDE_CODE_NO_FLICKER': '1', 'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC': '1', 'CLAUDE_CODE_MAX_RETRIES': '0',
            'DISABLE_AUTOUPDATER': '1', 'DISABLE_TELEMETRY': '1', 'DISABLE_ERROR_REPORTING': '1',
            **more,
        }

    def session(self, folder='storefront', cols=150, args=(), **env):
        """A session in a project folder of that name, past what a first start asks."""
        work = f'{self.path}/{folder}'
        os.makedirs(work, exist_ok=True)
        self.trust(work)
        command = [self.claude, '--plugin-dir', self.mod, *args]
        if os.path.exists(SANDBOX):
            home = os.path.realpath(os.path.expanduser('~'))
            with open(f'{self.path}/fence.sb', 'w') as out:
                out.write(PROFILE.format(port=self.port, box=self.path, home=home, engine=os.path.dirname(self.claude)))
            command = [SANDBOX, '-f', f'{self.path}/fence.sb', *command]
        one = Session(self, command, work, cols, self.env(**env))
        self.sessions.append(one)
        if not self.until(lambda: '❯' in one.text() and one.band(), 40):
            raise RuntimeError('the session did not come up with its band:\n' + one.text())
        self.wait(1.5)
        return one

    def trust(self, work):
        """The configuration file of the walk, in its own folder: the first start done, and the project folder trusted."""
        path = f'{self.path}/config/.claude.json'
        held = {'hasCompletedOnboarding': True, 'lastOnboardingVersion': self.version, 'theme': 'dark', 'projects': {}}
        if os.path.exists(path):
            with open(path) as before:
                held = json.load(before)
        held.setdefault('projects', {}).setdefault(work, {'hasTrustDialogAccepted': True, 'hasCompletedProjectOnboarding': True, 'projectOnboardingSeenCount': 9})
        with open(path, 'w') as out:
            json.dump(held, out)

    def wait(self, seconds):
        """Lets every session go on for that long: one whose terminal is not read stops."""
        end = time.time() + seconds
        while True:
            left = end - time.time()
            if left <= 0:
                return
            running = {one.fd: one for one in self.sessions if not one.gone}
            if not running:
                time.sleep(left)
                return
            for fd in select.select(list(running), [], [], left)[0]:
                running[fd].read()

    def until(self, seen, seconds=20):
        """Waits until `seen()` holds, and says whether it did."""
        end = time.time() + seconds
        while time.time() < end:
            self.wait(0.1)
            if seen():
                return True
        return False

    def requested(self):
        """The model of each request of the conversation itself, as the server got them."""
        with open(self.log) as held:
            return [line.split()[1] for line in held if line.startswith('main ')]

    def close(self, keep=False):
        for one in self.sessions:
            one.close()
        self.server.stdin.close()
        self.server.wait()
        self.server.stdout.close()
        if not keep:
            shutil.rmtree(self.path, ignore_errors=True)


class Session:
    def __init__(self, box, command, work, cols, env):
        self.box, self.screen, self.gone = box, Screen(cols, ROWS), False
        self.decode = codecs.getincrementaldecoder('utf-8')('replace')
        self.pid, self.fd = pty.fork()
        if self.pid == 0:
            os.chdir(work)
            os.execve(command[0], command, env)
        fcntl.ioctl(self.fd, termios.TIOCSWINSZ, struct.pack('HHHH', ROWS, cols, 0, 0))
        os.kill(self.pid, signal.SIGWINCH)

    def read(self):
        try:
            data = os.read(self.fd, 65536)
        except OSError:
            data = b''
        if not data:
            self.gone = True
            return
        text = self.decode.decode(data)
        # what a terminal answers when it is asked who it is, and where its cursor stands
        if '\x1b[c' in text or '\x1b[0c' in text:
            os.write(self.fd, b'\x1b[?62;c')
        if '\x1b[6n' in text:
            os.write(self.fd, b'\x1b[1;1R')
        self.screen.feed(text)

    def key(self, raw, wait=0.6):
        os.write(self.fd, raw)
        self.box.wait(wait)

    def type(self, text):
        """The text at the prompt, and Enter."""
        self.key(text.encode(), 0.4)
        self.key(b'\r')

    def click(self, word):
        """A press and a release of the mouse on that word of the band, as a terminal tells them."""
        for y, line in enumerate(self.screen.lines()):
            if BAND.match(line) and word in line:
                at = f'{line.index(word) + 2};{y + 1}'
                self.key(f'\x1b[<0;{at}M'.encode(), 0.1)
                self.key(f'\x1b[<0;{at}m'.encode(), 1)
                return

    def band(self):
        return next((line.strip() for line in self.screen.lines() if BAND.match(line)), '')

    def text(self):
        return '\n'.join(line for line in self.screen.lines() if line.strip())

    def flat(self):
        """The screen as one line, the spaces run together."""
        return re.sub(r'\s+', ' ', self.text())

    def close(self):
        """Ends the process this session started, and no other."""
        for sign, seconds in ((signal.SIGTERM, 1.2), (signal.SIGKILL, 0.3)):
            if os.waitpid(self.pid, os.WNOHANG)[0]:
                break
            os.kill(self.pid, sign)
            self.box.wait(seconds)
        else:
            os.waitpid(self.pid, 0)
        self.gone = True
        os.close(self.fd)
