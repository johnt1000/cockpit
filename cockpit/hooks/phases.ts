import type { FlowPlan } from '../types'

// The phases of a workflow, and which of them each of its agents is of. Claude Code tells a mod when an agent of a workflow begins, and not its phase:
// that is read off the script Claude wrote for it, which comes with the call. The script is only read, and never run, and of it nothing is
// kept but the titles of the phases and the names it gives its agents.
// A phase told wrong is worse than none: a script that leaves any doubt has no plan, and its agents stand under the workflow as they are.

type Literal = { end: number; pieces: string[] | null }
type Frame = { at: number; isBlock: boolean; from: number; isDefined: boolean; isAwaited: boolean }
type Call = { at: number; open: number; frames: Frame[]; isAlone: boolean; isDefined: boolean; isAwaited: boolean }

const SCRIPT_MAX = 100_000
const PHASES_MAX = 20
const RULES_MAX = 60
const CLOSES: Record<string, string> = { ')': '(', ']': '[', '}': '{' }
// after these a slash opens a pattern, and does not divide
const BEFORE_PATTERN = /(?:^|[(,=:[!&|?{};+\-*%<>~]|\b(?:return|typeof|case|in|of))\s*$/

// The script with the text of its strings, comments and patterns blanked, every other character in its place, and its strings by where they start.
function blanked(script: string): { code: string; literals: Map<number, Literal> } | null {
  const out = script.split('')
  const literals = new Map<number, Literal>()
  const blank = (from: number, to: number) => {
    out.fill(' ', from, to)
  }
  // the templates open around what is read, each with the brackets open in the value it is at
  const templates: { start: number; pieces: string[]; isPlain: boolean; depth: number }[] = []
  let i = 0
  // the text of a string up to its end, or up to a value inside a template
  const read = (quote: string): { text: string; isPlain: boolean; isValue: boolean } | null => {
    let [text, isPlain] = ['', true]
    for (; i < script.length; i++) {
      const c = script[i] as string
      if (c === '\\') {
        i += 1
        const next = script[i] ?? ''
        if (/['"`\\$]/.test(next)) text += next
        else isPlain = false
      } else if (c === quote) return { text, isPlain, isValue: false }
      else if (quote === '`' && c === '$' && script[i + 1] === '{') return { text, isPlain, isValue: true }
      else if (quote !== '`' && c === '\n') return null
      else text += c
    }
    return null
  }
  const template = (one: (typeof templates)[number]): boolean => {
    const from = i
    const part = read('`')
    if (!part) return false
    blank(from, i)
    one.pieces.push(part.text)
    one.isPlain &&= part.isPlain
    if (part.isValue) {
      // a value stands in brackets of its own
      out[i] = ' '
      out[i + 1] = '('
      one.depth = 0
      i += 2
      templates.push(one)
    } else {
      out[i] = '"'
      i += 1
      literals.set(one.start, { end: i, pieces: one.isPlain ? one.pieces : null })
    }
    return true
  }
  while (i < script.length) {
    const c = script[i] as string
    const start = i
    const inside = templates.at(-1)
    if (c === '/' && (script[i + 1] === '/' || script[i + 1] === '*')) {
      const end = script[i + 1] === '/' ? script.indexOf('\n', i) : script.indexOf('*/', i + 2) + 2
      if (end === 1) return null
      i = end < 0 ? script.length : end
      blank(start, i)
    } else if (c === '/' && BEFORE_PATTERN.test(out.slice(Math.max(0, i - 40), i).join(''))) {
      let isClass = false
      for (i += 1; i < script.length && (isClass || script[i] !== '/'); i++) {
        if (script[i] === '\n') return null
        if (script[i] === '\\') i += 1
        else if (script[i] === '[') isClass = true
        else if (script[i] === ']') isClass = false
      }
      i += 1
      blank(start, i)
      out[start] = '0'
    } else if (c === '"' || c === "'") {
      i += 1
      const part = read(c)
      if (!part) return null
      i += 1
      blank(start + 1, i - 1)
      out[start] = out[i - 1] = '"'
      literals.set(start, { end: i, pieces: part.isPlain ? [part.text] : null })
    } else if (c === '`') {
      out[i] = '"'
      i += 1
      if (!template({ start, pieces: [], isPlain: true, depth: 0 })) return null
    } else if (inside && c === '}' && inside.depth === 0) {
      out[i] = ')'
      i += 1
      templates.pop()
      if (!template(inside)) return null
    } else {
      if (inside && c === '{') inside.depth += 1
      if (inside && c === '}') inside.depth -= 1
      i += 1
    }
  }
  return templates.length ? null : { code: out.join(''), literals }
}

// Where a line ends a statement, with no semicolon to say so.
const GOES_ON = /(?:[=(,+\-*/&|?:<>.[{]|\b(?:else|await|return|of|in))\s*$/
const IS_HEAD = /^\s*(?:\}\s*)?(?:else\s+)?(?:if|for|while)\b[^]*\)\s*$/
const TAKEN_UP = /^\s*[.,?:+\-*/&|=)\]]/

// The calls of `agent` and `phase`, each with the brackets it stands in. Null where one of them is used in a way that cannot be followed.
function callsIn(code: string): { agents: Call[]; phases: Call[] } | null {
  const [agents, phases]: [Call[], Call[]] = [[], []]
  const stack: { char: string; frame: Frame }[] = []
  const frameAt = (at: number, isBlock: boolean): Frame => ({ at, isBlock, from: at + 1, isDefined: false, isAwaited: false })
  const root = frameAt(-1, true)
  const top = () => stack.at(-1)?.frame ?? root
  const next = (one: Frame, from: number) => Object.assign(one, { from, isDefined: false, isAwaited: false })
  const tokens = /[A-Za-z_$][\w$]*|=>|[()[\]{};\n]/g
  for (let m = tokens.exec(code); m; m = tokens.exec(code)) {
    const [word, at, one] = [m[0], m.index, top()]
    if (word === '(' || word === '[' || word === '{') stack.push({ char: word, frame: frameAt(at, word === '{') })
    else if (CLOSES[word]) {
      if (stack.pop()?.char !== CLOSES[word]) return null
    } else if (word === ';') next(one, at + 1)
    else if (word === '\n') {
      const said = code.slice(one.from, at)
      if (one.isBlock && !GOES_ON.test(said) && !IS_HEAD.test(said) && !TAKEN_UP.test(code.slice(at + 1, at + 200))) next(one, at + 1)
    } else if (word === '=>' || word === 'function') one.isDefined = true
    else if (word === 'await' || word === 'return') one.isAwaited = true
    else if (word === 'agent' || word === 'phase' || word === 'workflow') {
      const isMember = /\.\s*$/.test(code.slice(Math.max(0, at - 20), at))
      const after = /^\s*(.?)/.exec(code.slice(at + word.length))
      if (isMember || (after?.[1] === ':' && !/\?/.test(code.slice(one.from, at)))) continue
      if (after?.[1] !== '(') {
        // another name for it, or something else by that name
        if (word === 'agent') return null
        continue
      }
      // the agents of a workflow called by this one are told as its own, and its script is not here
      if (word === 'workflow') return null
      const frames = [root, ...stack.map(it => it.frame)]
      const call: Call = {
        at,
        open: at + word.length + after[0].length - 1,
        frames,
        isAlone: one.isBlock && code.slice(one.from, at).trim() === '',
        isDefined: frames.some(it => it.isBlock && it.isDefined),
        isAwaited: frames.some(it => it.isAwaited),
      }
      ;(word === 'agent' ? agents : phases).push(call)
    }
  }
  return stack.length ? null : { agents, phases }
}

type Range = [from: number, to: number]

// What stands between two brackets, by its commas.
function partsOf(code: string, open: number): Range[] {
  const parts: Range[] = []
  let [depth, from] = [0, open + 1]
  for (let i = open; i < code.length; i++) {
    const c = code[i] as string
    if ('([{'.includes(c)) depth += 1
    else if (')]}'.includes(c)) depth -= 1
    if (depth === 0 || (depth === 1 && c === ',')) {
      if (code.slice(from, i).trim()) parts.push([from, i])
      from = i + 1
    }
    if (depth === 0) break
  }
  return parts
}

const startOf = (code: string, [from, to]: Range): number => from + (/\S/.exec(code.slice(from, to))?.index ?? 0)

// The fields of an object written out, or null where it is not one, or takes in another.
function fieldsOf(code: string, range: Range): Map<string, Range> | null {
  const open = startOf(code, range)
  if (code[open] !== '{') return null
  const fields = new Map<string, Range>()
  const parts = partsOf(code, open)
  if (code.slice((parts.at(-1)?.[1] ?? open) + 1, range[1]).replace(/^[\s,}]*/, '')) return null
  for (const [from, to] of parts) {
    const key = /^\s*([\w$]+)\s*(:?)/.exec(code.slice(from, to))
    if (!key?.[1]) return null
    fields.set(key[1], key[2] ? [from + key[0].length, to] : [to, to])
  }
  return fields
}

// ---------- names ----------

// A name as the pieces around its values: a single piece is all of it.
const ANY = ['', '']
function isNamed(pieces: readonly string[], name: string): boolean {
  const [first = '', ...rest] = pieces
  if (rest.length === 0) return name === first
  const last = rest.pop() ?? ''
  if (!name.startsWith(first) || !name.endsWith(last) || name.length < first.length + last.length) return false
  let at = first.length
  for (const piece of rest) {
    const found = name.indexOf(piece, at)
    if (found < 0) return false
    at = found + piece.length
  }
  return at <= name.length - last.length
}

// Whether one name could be of both.
function canBeBoth(a: readonly string[], b: readonly string[]): boolean {
  if (a.length === 1) return isNamed(b, a[0] ?? '')
  if (b.length === 1) return isNamed(a, b[0] ?? '')
  const [aFirst = '', bFirst = '', aLast = '', bLast = ''] = [a[0], b[0], a.at(-1), b.at(-1)]
  return (aFirst.startsWith(bFirst) || bFirst.startsWith(aFirst)) && (aLast.endsWith(bLast) || bLast.endsWith(aLast))
}

// The phase an agent of that name is of, by its place in the plan, or -1.
export const phaseAt = (plan: FlowPlan, name: string): number => plan.names.find(one => isNamed(one.pieces, name))?.phase ?? -1

// ---------- the plan ----------

// The phase that `phase()` had set when an agent with none of its own begins, or null where the order of the script does not say.
function phaseBefore(agent: Call, phases: readonly Call[]): Call | null {
  const set = phases.filter(one => one.at < agent.at).at(-1)
  // a function goes by the phase it is called in, and what nobody waits for by one that may come later
  if (!set || !set.isAlone || agent.isDefined || !agent.isAwaited) return null
  if (!set.frames.every((frame, i) => agent.frames[i] === frame)) return null
  // in a block that sets a phase further down, and may be gone over again
  const within = agent.frames.slice(set.frames.length)
  return phases.some(one => one !== set && one.frames.some(frame => within.includes(frame))) ? null : set
}

// Whatever it cannot read has no plan: the workflow is told of all the same.
export function planOf(script: unknown, tidy: (text: string) => string): FlowPlan | null {
  try {
    return readPlan(script, tidy)
  } catch {
    return null
  }
}

function readPlan(script: unknown, tidy: (text: string) => string): FlowPlan | null {
  if (typeof script !== 'string' || script.length > SCRIPT_MAX) return null
  const source = blanked(script)
  const calls = source && callsIn(source.code)
  if (!source || !calls || calls.agents.length === 0 || calls.agents.length > RULES_MAX) return null
  const { code, literals } = source
  // a string that is all there is in that place
  const literalOf = (range: Range | undefined): string[] | null => {
    if (!range) return null
    const one = literals.get(startOf(code, range))
    return one && !code.slice(one.end, range[1]).trim() ? one.pieces : null
  }
  // a name put together with `+` is known by the string it starts with
  const nameOf = (range: Range | undefined): string[] => {
    const whole = literalOf(range)
    if (whole || !range) return whole ?? ANY
    const one = literals.get(startOf(code, range))
    const rest = one ? code.slice(one.end, range[1]) : ''
    return one?.pieces && /^\s*\+[^?|&<>=]*$/.test(rest) ? [one.pieces[0] ?? '', ''] : ANY
  }
  const titleOf = (range: Range | undefined): string | null => {
    const pieces = literalOf(range)
    return pieces?.length === 1 ? tidy(pieces[0] ?? '') || null : null
  }

  const titles: string[] = []
  const meta = /\bexport\s+const\s+meta\s*=\s*(?=\{)/.exec(code)
  const listed = meta && fieldsOf(code, [meta.index + meta[0].length, code.indexOf('{', meta.index) + 1])?.get('phases')
  if (listed && code[startOf(code, listed)] === '[') {
    for (const part of partsOf(code, startOf(code, listed))) {
      const title = titleOf(fieldsOf(code, part)?.get('title'))
      if (title === null) return null
      if (!titles.includes(title)) titles.push(title)
    }
  }

  const names: FlowPlan['names'] = []
  for (const agent of calls.agents) {
    const [, options] = partsOf(code, agent.open)
    const fields = options ? fieldsOf(code, options) : new Map<string, Range>()
    if (!fields) return null
    const own = fields.get('phase')
    const set = own ? null : phaseBefore(agent, calls.phases)
    const title = own ? titleOf(own) : set && titleOf(partsOf(code, set.open)[0])
    if (!title) return null
    if (!titles.includes(title)) titles.push(title)
    names.push({ pieces: nameOf(fields.get('label')).map(tidy), phase: titles.indexOf(title) })
  }
  // one phase says no more than the workflow does
  if (titles.length < 2 || titles.length > PHASES_MAX) return null
  return names.some((a, i) => names.slice(i + 1).some(b => a.phase !== b.phase && canBeBoth(a.pieces, b.pieces))) ? null : { titles, names }
}
