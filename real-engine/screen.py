"""As much of a terminal as Claude Code draws with: the cursor, the clearing and the scrolling. Colors are left out."""
import re
import unicodedata

CSI = re.compile(r'\x1b\[([?<>=!]?)([0-9;:]*)([ -/]*)([@-~])')
STRING = re.compile(r'\x1b[\]PX^_].*?(?:\x07|\x1b\\)', re.S)
SHORT = re.compile(r'\x1b[ -/]*[0-~]')


class Screen:
    def __init__(self, cols, rows):
        self.cols, self.rows = cols, rows
        self.cells = [self.blank() for _ in range(rows)]
        self.r = self.c = 0
        self.saved = (0, 0)
        # the start of a sequence whose end has not come yet
        self.rest = ''

    def blank(self):
        return [' '] * self.cols

    def clear(self):
        self.cells = [self.blank() for _ in range(self.rows)]

    def scroll(self):
        self.cells.pop(0)
        self.cells.append(self.blank())

    def put(self, ch):
        if unicodedata.combining(ch) or ch in '\ufe0f\u200d':
            return
        if self.c >= self.cols:
            self.c = 0
            self.down()
        self.cells[self.r][self.c] = ch
        self.c += 1

    def down(self):
        if self.r == self.rows - 1:
            self.scroll()
        else:
            self.r += 1

    def to(self, row, col):
        self.r = min(self.rows - 1, max(0, row))
        self.c = min(self.cols - 1, max(0, col))

    def feed(self, text):
        text = self.rest + text
        self.rest = ''
        i = 0
        while i < len(text):
            ch = text[i]
            if ch == '\x1b':
                found = CSI.match(text, i)
                if found:
                    self.csi(found.group(1), found.group(2), found.group(4))
                    i = found.end()
                    continue
                found = STRING.match(text, i)
                if found:
                    i = found.end()
                    continue
                found = SHORT.match(text, i)
                if found and text[i + 1:i + 2] not in ('[', ']', 'P', 'X', '^', '_'):
                    if found.group(0) == '\x1b7':
                        self.saved = (self.r, self.c)
                    if found.group(0) == '\x1b8':
                        self.r, self.c = self.saved
                    i = found.end()
                    continue
                self.rest = text[i:]
                return
            if ch == '\r':
                self.c = 0
            elif ch == '\n':
                self.down()
            elif ch == '\b':
                self.c = max(0, self.c - 1)
            elif ch == '\t':
                self.c = min(self.cols - 1, (self.c // 8 + 1) * 8)
            elif ch >= ' ':
                self.put(ch)
            i += 1

    def csi(self, private, args, last):
        nums = [int(n) if n.isdigit() else 0 for n in args.split(';')] if args else []
        n = max(1, nums[0]) if nums else 1
        kind = nums[0] if nums else 0
        if private:
            # the other screen, the one of a full-screen app
            if last == 'h' and 1049 in nums:
                self.clear()
            return
        if last in 'ABCDEFGd':
            row, col = {
                'A': (self.r - n, self.c), 'B': (self.r + n, self.c), 'C': (self.r, self.c + n), 'D': (self.r, self.c - n),
                'E': (self.r + n, 0), 'F': (self.r - n, 0), 'G': (self.r, n - 1), 'd': (n - 1, self.c),
            }[last]
            self.to(row, col)
        elif last in 'Hf':
            self.to(n - 1, max(1, nums[1]) - 1 if len(nums) > 1 else 0)
        elif last == 'J':
            if kind:
                self.clear()
                return
            self.cells[self.r][self.c:] = [' '] * (self.cols - self.c)
            for row in range(self.r + 1, self.rows):
                self.cells[row] = self.blank()
        elif last == 'K':
            if kind == 0:
                self.cells[self.r][self.c:] = [' '] * (self.cols - self.c)
            elif kind == 1:
                self.cells[self.r][: self.c + 1] = [' '] * (self.c + 1)
            else:
                self.cells[self.r] = self.blank()
        elif last == 'X':
            end = min(self.cols, self.c + n)
            self.cells[self.r][self.c:end] = [' '] * (end - self.c)
        elif last == 'S':
            for _ in range(n):
                self.scroll()

    def lines(self):
        return [''.join(row).rstrip() for row in self.cells]
