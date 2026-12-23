import { mock } from 'claude-code/testing'

import type { Job, Peer } from '../types'
import type { Span } from './lens'
import type { Spent } from './spend'
import type { Pulse } from './work'

// What the tests share: the band to mount, a session whose events are answered, and made-up figures.

// for the tests that take seconds where the machine is slow or busy, as the one of the CI
export const SLOW_MS = 20_000

export const BAND = { plugin: 'cockpit', component: 'AbovePrompt', props: { hasSurvey: false } as never } as const

// The rows of /config as Claude Code lists them: the default model goes by no name there, a language never set has words of its own, and the
// effort has no row.
export const configRows = (language = 'Default (English)'): never =>
  [
    { key: 'model', label: 'Model', kind: 'choice', value: 'Default (recommended)', provider: { plugin: 'engine', tier: 'core' }, isLocked: false },
    { key: 'language', label: 'Language', kind: 'text', value: language, provider: { plugin: 'engine', tier: 'core' }, isLocked: false },
  ] as never
export const CONFIG_ROWS: never = configRows()

// The model a session is on, and the command that changes its effort, which prints nothing a mod could read.
export function onModel(on: any, model: () => string = () => 'claude-opus-5-5') {
  on('session.model', () => ({ value: model() }))
  on('command.run', { command: 'effort' }, () => ({}))
}
export const askEffort = ($: any, args = 'high') => $.command.run({ command: 'effort', args })

export const bandAt = (columns: number) => ({ ...BAND, props: { hasSurvey: false, bodyColumns: columns } as never, surface: 'terminal' as const })

// Sat 2026-12-19 22:05 in Brazil; the week resets on Thu 2026-12-24 21:00, so it started on Thu 2026-12-17 21:00
export const NOW = Date.parse('2026-12-19T22:05:00-03:00')

export const WEEK_RESET = '2026-12-24T21:00:00-03:00'

export const usageOf = (input: number, output: number) => ({ input_tokens: input, output_tokens: output, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 })

export const HOUR = 3_600_000

export const at = (ms: number) => new Date(NOW + ms).toISOString()

// A session whose usage the test can change, with every event the band follows answered. The person has asked for an effort, unless the test
// says for none.
export async function open($: any, on: any, { effort = 'high', ...usage }: { context?: object; rateLimits?: object[]; promptCache?: object; effort?: string }, isInteractive = true) {
  const clock = mock.clock(on, { now: NOW })
  const toasts: string[] = []
  // `hold`: what the figures wait for, for a test that needs them late; `leave`: what happens while another conversation is loaded; `rows`: more
  // rows of the settings, each in the place of the one that has its name
  const session: { model: string; context: object; rateLimits: object[]; promptCache?: object; hold?: Promise<void>; leave?: () => Promise<unknown>; rows?: object[] } = { model: 'claude-opus-5-5', context: { window: 400_000 }, rateLimits: [], ...usage }
  onModel(on, () => session.model)
  on('ui.toast', (_: unknown, e: { text: string }) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('session.end', () => ({ sessionId: 's1' }))
  on('session.load', async () => {
    await session.leave?.()
    return { skip: 'on hold' }
  })
  on('session.measure', (_: unknown, e: { changed?: string[] }) => ({ changed: e.changed ?? [] }))
  on('session.usage', async () => {
    await session.hold
    const { context, rateLimits, promptCache } = session
    return { value: { startedAt: 0, context, rateLimits, promptCache } }
  })
  const named = (rows: object[]) => rows as { key?: string }[]
  on('config.list', () => ({ value: [...named(CONFIG_ROWS as object[]).filter(row => !named(session.rows ?? []).some(one => one.key === row.key)), ...(session.rows ?? [])] }))
  on('env.get', () => ({ value: undefined }))
  on('turn.start', (_: unknown, e: { turnId: string }) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive })
  if (effort) await askEffort($, effort)
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const text = async (pattern: RegExp): Promise<string | undefined> => (await ui.find({ type: 'Text', text: pattern }))?.text
  const step = async (model = 'claude-opus-5-5', effort?: string) => {
    for await (const _ of $.turn.step({ turnId: 't1', index: 0, model, effort, messageCount: 1 })) {
      // just drain the stream
    }
  }
  const complete = (reason: string) => $.turn.complete({ turnId: 't1', reason, answer: '', durationMs: 1 })
  return { ui, clock, toasts, session, text, step, complete }
}

// The clock on the wall moved by `wall.ahead`, and not the timers: a machine that sleeps on Linux, or a clock put right. Hand its `on` to `open`.
export function wallOf(on: any) {
  const wall = { ahead: 0 }
  const beneath = (name: string, ...rest: any[]) => on(name, ...rest.slice(0, -1), name === 'clock.now' ? async (...args: unknown[]) => ({ value: (await rest.at(-1)(...args)).value + wall.ahead }) : rest.at(-1))
  return { wall, on: beneath as any }
}

// What a drawing puts on the terminal, line by line: its boxes in a row or a column, with their gaps and margins.
type Drawn = { type?: string; props?: { flexDirection?: string; gap?: string | number; columnGap?: string | number; marginTop?: number; marginLeft?: number }; children?: unknown }
const GAPS: Record<string, string> = { xs: ' ', md: '  ' }
function linesDrawn(one: unknown): string[] {
  if (typeof one === 'string' || typeof one === 'number') return [String(one)]
  if (Array.isArray(one)) return [one.flatMap(linesDrawn).join('')]
  if (typeof one !== 'object' || one === null) return []
  const { props = {}, children } = one as Drawn
  const kids = (Array.isArray(children) ? children.flat(3) : [children]).map(linesDrawn).filter(lines => lines.length > 0)
  const gap = props.gap ?? props.columnGap ?? ''
  const lines = props.flexDirection === 'column' ? kids.flat() : kids.length ? [kids.map(kid => kid.join('')).join(typeof gap === 'number' ? ' '.repeat(gap) : (GAPS[gap] ?? ''))] : []
  return [...Array.from({ length: props.marginTop ?? 0 }, () => ''), ...lines.map(line => ' '.repeat(props.marginLeft ?? 0) + line)]
}
export const screenOf = async (ui: any): Promise<string[]> => linesDrawn(await ui.drawn())

// How much of the last week went by in the slots of ten minutes the mod counts by, and whether the person worked in each.
export const slotsOf = (from: number, to: number, isAt: (at: Date) => boolean): number[] => {
  const slots: number[] = []
  for (let slot = Math.ceil(from / 600_000); slot * 600_000 < to; slot++) if (isAt(new Date(slot * 600_000))) slots.push(slot)
  return slots
}

// A reading of the quota, as a response brings it.
export const reading = ($: any, rateLimits: object[], context: object = ROOM) => $.session.measure({ changed: ['rateLimits'], context, rateLimits })

export const five = (percentUsed: number, hours = 3) => ({ kind: 'five_hour', percentUsed, resetsAt: at(hours * HOUR) })

export const week = (percentUsed: number, hours = 90) => ({ kind: 'seven_day', percentUsed, resetsAt: at(hours * HOUR) })

// Whether the person is at this terminal, as Claude Code tells a mod.
export const focusing = (on: any, focus: () => 'focused' | 'blurred' | 'unknown') => on('state.get', { plugin: 'engine', key: 'focus' }, () => ({ value: { value: focus(), version: 1 } }))

export const answering = (input: () => number) =>
  async function* () {
    yield { kind: 'stop', stopReason: 'end_turn', usage: usageOf(input(), 0) } as never
    return { turnId: 't1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as never
  }

export const limits = (window: number, autoCompactThreshold?: number) => ({
  totalTokens: 0,
  rawMaxTokens: window,
  categories: [],
  autoCompactThreshold,
  isAutoCompactEnabled: autoCompactThreshold !== undefined,
})

export const breakdown = (inside?: { tools: number; messages: number; attachments: number }) =>
  ({
    ...limits(400_000, 367_000),
    totalTokens: 248_000,
    categories: [
      { id: 'system_prompt', name: 'System prompt', kind: 'used', tokens: 9_000 },
      { id: 'system_tools', name: 'System tools', kind: 'used', tokens: 14_000 },
      { id: 'memory_files', name: 'Memory files', kind: 'used', tokens: 9_500 },
      { id: 'messages', name: 'Messages', kind: 'used', tokens: 216_000 },
      { id: 'free_space', name: 'Free space', kind: 'free', tokens: 150_000 },
    ],
    messageBreakdown: inside && {
      toolCallTokens: 0,
      toolResultTokens: inside.tools,
      userMessageTokens: 0,
      assistantMessageTokens: inside.messages,
      // the last of them belongs to the fixed part
      attachmentTokens: inside.attachments + 70_000,
      redirectedContextTokens: 0,
      unattributedTokens: 0,
      toolCallsByType: [
        { name: 'mcp__claude_ai_Gmail__search_threads', callTokens: 0, resultTokens: inside.tools * 0.6 },
        { name: 'Bash', callTokens: 0, resultTokens: inside.tools * 0.4 },
      ],
      // as Claude Code lists them: what it adds as the session starts is among them, and in the other categories as well
      attachmentsByType: [{ name: 'invoked_skills', tokens: inside.attachments }, { name: 'prompt_snapshot', tokens: 60_000 }, { name: 'skill_listing', tokens: 7_000 }, { name: 'agent_listing_delta', tokens: 3_000 }],
    },
  }) as never

export const FULL = breakdown({ tools: 150_000, messages: 46_000, attachments: 20_000 })

export const plain = (rows: Span[][]) => rows.map(row => row.map(one => one.text).join('').trimEnd())

export const agent = (id: string, startedAt = 0, more: Partial<Job> = {}): Job => ({ id, kind: 'agent', label: id, startedAt, ...more })

export const doing = (what: string | null, since: number, tokens = 0): Pulse => {
  const [tool = '', ...target] = (what ?? '').split(' ')
  return { doing: what === null ? null : { tool, target: target.join(' ') }, since, tokens, out: 0 }
}

export const peer = (name: string, more: Partial<Peer> = {}): Peer => ({ at: NOW, name, model: 'claude-opus-5-5', status: 'busy', since: NOW - 4 * MIN, doing: null, isInTurn: true, agents: 0, ...more })

export const MIN = 60_000

export const HAIKU = 'claude-haiku-5-5'

// A session whose agents, shells and lists of tasks the test drives.
export async function working($: any, on: any, options: { context?: object } = {}) {
  on('session.state', (_: unknown, e: { status: string }) => ({ status: e.status }))
  on('agent.spawn', (_: unknown, e: { prompt: string; model?: string }) => ({ model: e.model ?? 'claude-haiku-5-5', agentId: e.prompt }))
  on('classic.Stop', () => ({}))
  on('prompt.submit', (_: unknown, e: { text: string }) => ({ text: e.text }))
  on('tool.run', { tool: 'Bash' }, () => ({ result: { stdout: '', stderr: '', backgroundTaskId: 'sh1' } }))
  const base = await open($, on, { context: { tokens: 248_000, window: 400_000, percent: 62, breakdown: FULL }, ...options })
  const start = async (id: string) => {
    await $.agent.spawn({ prompt: id, description: `work ${id}`, subagentType: 'general-purpose' })
    await $.turn.start({ turnId: id, agentId: id, text: '' })
  }
  const end = (id: string, reason = 'answer') => $.turn.complete({ turnId: id, agentId: id, reason, answer: '', durationMs: 1 })
  return { ...base, start, end }
}

// The icon is painted over and not drawn: every cell it was painted with since last asked, and none where the band is not on the screen.
export function painting(on: any) {
  const cells: string[] = []
  const painted = Object.assign(() => cells.splice(0), { isHidden: false })
  on('ui.blit', (_: unknown, e: { cells: string }) => {
    cells.push(e.cells)
    return { value: painted.isHidden ? { deny: 'not on the screen' } : {} }
  })
  return painted
}

// A session drawn by an app: none of its pages is there as it starts, and each says so as it comes. `now`: where the session is drawn.
export function inApp(on: any, now: string[]) {
  on('session.surfaces', () => ({ value: now }))
  on('session.attach', (_: unknown, e: { clientId: string }) => ({ clientId: e.clientId }))
}
export const attach = ($: any, now: string[], clientId = 'page') => {
  now.push('desktop')
  return $.session.attach({ surface: 'desktop', clientId })
}

// The store of the mod, shared with any other session.
export function storing(on: any, held: Record<string, unknown> = {}, isBusy: (name: string) => boolean = () => false): Record<string, unknown> {
  // a version for each key, as the real store keeps one
  const versions: Record<string, number> = {}
  const versionOf = (name: string) => (held[name] === undefined ? 0 : (versions[name] ??= 1))
  type Call = { key: string; value?: unknown; isVersioned?: boolean; ifVersion?: number }
  on('store.get', (_: unknown, e: Call) => ({ value: e.key === 'explained' && held.explained === undefined ? ['rest', 'spent', 'pace', 'unused', 'cold', 'tight', 'waiting', 'wake'] : held[e.key], ...(e.isVersioned ? { version: versionOf(e.key) } : {}) }))
  on('store.set', (_: unknown, e: Call) => {
    const { ifVersion } = e
    if (ifVersion !== undefined && (isBusy(e.key) || ifVersion !== versionOf(e.key))) return { value: { isSet: false, version: versionOf(e.key) } }
    versions[e.key] = versionOf(e.key) + 1
    held[e.key] = e.value
    return { value: ifVersion === undefined ? undefined : { isSet: true, version: versions[e.key] } }
  })
  on('store.delete', (_: unknown, e: Call) => {
    delete held[e.key]
    return { value: { isDeleted: true, version: 0 } }
  })
  on('store.keys', () => ({ value: Object.keys(held) }))
  on('command.register', () => ({ value: undefined }))
  return held
}

export const ROOM = { tokens: 100_000, window: 400_000, percent: 25 }

export const spent = (model: string, at: number, fresh: number): Spent => ({ at, model, fresh })

export const linesOf = (rows: readonly (readonly Span[])[]) => rows.map(row => row.map(one => one.text).join(''))
