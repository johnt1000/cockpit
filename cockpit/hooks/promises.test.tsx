import { expect, test } from 'claude-code/testing'

import { BAND, FULL, HOUR, MIN, NOW, SLOW_MS, bandAt, five, limits, open, peer, reading, screenOf, storing, week, working } from './testing'

// What the band and its rows are there to tell, one by one, whatever they look like. A sign can change its shape, and the pattern here with it;
// what it says cannot go without this file being told.

const STILL = { options: { animations: false }, timeoutMs: SLOW_MS }
const context = (tokens: number, window = 400_000) => ({ tokens, window, percent: Math.round((tokens / window) * 100), breakdown: limits(window, window * 0.85) })
const bandOf = async (ui: any): Promise<string> => ((await screenOf(ui)).at(-1) ?? '').replace(/\u00a0/g, ' ')
const missing = (line: string, all: Record<string, RegExp>): string[] => Object.entries(all).filter(([, pattern]) => !pattern.test(line)).map(([what]) => `${what}: ${line}`)

test('at rest: the model, the effort, both windows with their pace and reset, and the context with its tokens', STILL, async ($, on) => {
  await open($, on, { context: context(120_000), rateLimits: [five(34, 2.5), week(45, 84)] } as never)
  const ui = await $.ui.mount(bandAt(120))
  expect(missing(await bandOf(ui), { model: /Opus 5\.5/, effort: /◕/, 'how much of the 5 hours': /5h \S+ 34%/, 'their pace': /5h \S*[┼┽┿]/, 'their reset': /34% \d\d:\d\d/, 'how much of the week': /7d \S+ 45%/, 'its pace': /7d \S*[┼┽┿]/, 'its reset': /45% \w{3}/, context: /Ctx \S+ 30%/, tokens: /120\.0k\/400k/ })).toEqual([])
})

test('the quota: running out and when, used up and until when, about to go unused', STILL, async ($, on) => {
  await open($, on, { context: context(120_000), rateLimits: [five(85, 2.5), week(45, 84)] } as never)
  const ui = await $.ui.mount(bandAt(140))
  expect(missing(await bandOf(ui), { 'when it runs out': /85% ⚠ (\d+ min|out \d\d:\d\d)/, 'when it is back': /↺ \d\d:\d\d/ })).toEqual([])
  await reading($, [five(100, 2.4), week(45, 84)], context(120_000))
  expect(missing(await bandOf(ui), { 'used up': /5h \S+ 100%/, 'until when': /100% (↑\S+ )?↺ \d\d:\d\d/ })).toEqual([])
  await reading($, [five(10, 4), week(46, 30)], context(120_000))
  expect(missing(await bandOf(ui), { 'what will go unused': /◌ ~\d+%/ })).toEqual([])
})

test('the context: the room left near a compaction, and where that is', STILL, async ($, on) => {
  await open($, on, { context: context(325_000), rateLimits: [five(10, 4), week(45, 84)] } as never)
  const ui = await $.ui.mount(bandAt(120))
  expect(missing(await bandOf(ui), { 'room left': /↓15k/, 'where it is compacted': /Ctx \S*[┤┥]/ })).toEqual([])
})

test('the cache: its last minute, and what the next message sends again', STILL, async ($, on) => {
  const { clock } = await open($, on, { context: context(120_000), promptCache: { isWarm: true, expiresAt: NOW + 50_000, ttl: '5m', recacheTokens: 120_000 } } as never)
  const ui = await $.ui.mount(bandAt(120))
  expect(missing(await bandOf(ui), { countdown: /◷ cache 0:\d\d/, 'how much is at stake': /120k/ })).toEqual([])
  await clock.advance(MIN)
  expect(await bandOf(ui)).not.toMatch(/◷/)
})

test('the state of the session: at rest, at work, over, failed, and the tool in use with its time', { timeoutMs: SLOW_MS }, async ($, on) => {
  on('turn.step', async function* () {
    return { turnId: 't1', index: 0, answer: '', toolUses: [{ name: 'Read', input: {} }], stopReason: 'tool_use', usage: null } as never
  })
  const { clock, step, complete } = await open($, on, { context: context(120_000), rateLimits: [five(34, 2.5), week(45, 84)] } as never)
  const ui = await $.ui.mount(bandAt(120))
  const [turn, seen] = [{ turnId: 't1', text: 'hi' } as never, [await bandOf(ui)]]
  await $.turn.start(turn)
  await step()
  await clock.advance(12_100)
  seen.push(await bandOf(ui))
  await complete('answer')
  seen.push(await bandOf(ui))
  await $.turn.start(turn)
  await complete('error')
  seen.push(await bandOf(ui))
  expect(seen.map(line => line.slice(0, 1))).toEqual(['✻', '✽', '✓', '✗'])
  expect(missing(seen[1] ?? '', { 'the tool in use, and its seconds': /Read 1[12]s/, 'both windows': /5h \S+ 34%.*7d \S+ 45%/, context: /Ctx \S+ 30%/ })).toEqual([])
})

// The owner of the band asked for it by its name.
test('another model turns into its name out of particles', { timeoutMs: SLOW_MS }, async ($, on) => {
  on('turn.step', async function* () {
    return { turnId: 't1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as never
  })
  const { ui, clock, step } = await open($, on, { context: context(120_000) } as never)
  await step('claude-sonnet-5-5')
  await clock.advance(480)
  expect(missing(await bandOf(ui), { particles: /[⋆✧✦]/ })).toEqual([])
  await clock.advance(1_000)
  expect(missing(await bandOf(ui), { 'the new name': /Sonnet 5\.5/ })).toEqual([])
})

test('what is at work: agents, one that failed, a command in the background, another session that waits, and their rows', STILL, async ($, on) => {
  storing(on, { 'live:x': peer('api', { status: 'waiting', since: NOW - 6 * MIN }) })
  on('session.id', () => ({ value: 'mine' }))
  on('session.info', () => ({ value: { transcriptPath: '', state: { status: 'idle' } } }) as never)
  const { start, end, clock } = await working($, on, { context: { ...context(120_000) } } as never)
  await start('one')
  await start('two')
  await end('two', 'error')
  await $.tool.run({ tool: 'Bash', command: 'make', description: 'Build the whole thing from the very beginning, slowly', run_in_background: true } as never)
  // the first of the others is found within ten seconds
  await clock.advance(11_000)
  const ui = await $.ui.mount(bandAt(160))
  expect(missing(await bandOf(ui), { agents: /×1/, 'one that failed': /✗1/, 'a command in the background': /▪1/, 'another session, by name and time': /◆ api 6m/ })).toEqual([])
  await ui.press({ key: 'work' })
  await clock.advance(1)
  const rows = (await screenOf(ui)).join('\n')
  expect(missing(rows, { 'the agent at work': /✶ Work one/, 'its model': /Haiku 5\.5/, 'the one that failed': /✗ Work two.*failed/, 'the command, by its whole name': /▪ Build the whole thing from the very beginning, slowly +shell/, 'the other session': /◆ api.*waiting for you/ })).toEqual([])
  // what needs the person is told before what is at work
  expect(rows.search(/◆ api/) < rows.search(/✶ Work one/)).toBe(true)
  await ui.unmount()
})

test('the rows of the context and of the quota', STILL, async ($, on) => {
  storing(on, { 'spend:o': [{ at: NOW - HOUR, model: 'claude-opus-5-5', fresh: 300_000, load: 3_000_000 }, { at: NOW - HOUR, model: 'claude-haiku-4-5', fresh: 100_000, load: 900_000 }] })
  on('session.id', () => ({ value: 'mine' }))
  const { clock } = await working($, on, { context: { tokens: 248_000, window: 400_000, percent: 62, breakdown: FULL }, rateLimits: [five(62, 2.5), week(45, 84)] } as never)
  const ui = await $.ui.mount(bandAt(140))
  const rowsOf = async (key: string): Promise<string> => {
    await ui.press({ key })
    await clock.advance(1)
    const rows = (await screenOf(ui)).slice(2).join('\n')
    await ui.press({ key })
    await clock.advance(1)
    return rows
  }
  expect(missing(await rowsOf('context'), { 'the room left': /↓~/, 'where it is compacted': /┆/, tools: /tools +~\d+k +\S+ ~\d+k/, messages: /messages/, attachments: /attachments/, fixed: /fixed/ })).toEqual([])
  expect(missing(await rowsOf('five_hour'), { 'both windows': /5h +7d/, 'by model, in tokens': /Opus 5\.5[\s\S]*Haiku 4\.5/, 'how much of each window': /Opus 5\.5 +[━╾─]+ +\S+ +[━╾─]+ +\S+/, 'since when': /tokens by model since/ })).toEqual([])
  await ui.unmount()
})

test('the other sessions: what one waits for, that one failed or finished, and this session while it responds', STILL, async ($, on) => {
  const held = storing(on, { 'live:x': peer('api', { status: 'waiting', asks: 'permission', since: NOW - 6 * MIN }), 'live:y': peer('docs', { status: 'finished', since: NOW - 8 * MIN }), 'live:z': peer('cli', { status: 'waiting', since: NOW - 3 * MIN, failedAt: NOW - 3 * MIN }) })
  on('session.id', () => ({ value: 'mine' }))
  on('session.info', () => ({ value: { transcriptPath: '', state: { status: 'idle' } } }) as never)
  const { clock } = await working($, on, { context: context(120_000) } as never)
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  const ui = await $.ui.mount(bandAt(160))
  await ui.press({ key: 'work' })
  await clock.advance(1)
  const rows = (await screenOf(ui)).join('\n')
  expect(missing(rows, { 'one that asks for a permission': /◆ api.*asks for permission/, 'one that failed, and that it is another session': /✗ cli.*failed.*another session/, 'one that finished': /✓ docs.*finished \d\d:\d\d.*another session/, 'this one, by its model': /✶ This session +Opus 5\.5/ })).toEqual([])
  for (const [gone, sign] of [['x', /✗ cli 3m/], ['z', /✓ docs 8m/]] as const) {
    delete held[`live:${gone}`]
    await clock.advance(5_100)
    expect((await screenOf(ui)).join('\n')).toMatch(sign)
  }
  await ui.unmount()
})

test('what another session has at work: how many of each, its workflows with their agents, and its commands, by name', STILL, async ($, on) => {
  const work = [
    { kind: 'workflow', label: 'review-loop', since: NOW - 6 * MIN, over: 1, begun: 3 },
    { kind: 'shell', label: 'Watch the pipeline', since: NOW - 8 * MIN },
    { kind: 'agent', label: 'check types', since: NOW - MIN, model: 'claude-haiku-5-5', flow: 0 },
  ] as const
  storing(on, { 'live:x': peer('api', { isInTurn: false, agents: 1, work: [...work] }) })
  on('session.id', () => ({ value: 'mine' }))
  on('session.info', () => ({ value: { transcriptPath: '', state: { status: 'idle' } } }) as never)
  const { clock } = await working($, on, { context: context(120_000) } as never)
  const ui = await $.ui.mount(bandAt(120))
  await ui.press({ key: 'work' })
  await clock.advance(1)
  const rows = (await screenOf(ui)).join('\n')
  expect(missing(rows, { 'the session': /▸ api +Opus 5\.5/, 'its workflow, and how far it is': /▪ Review-loop +workflow 1\/3 +6m/, 'the agent of that workflow, under it': / {6}✶ Check types +Haiku 5\.5 +1m/, 'its command': /▪ Watch the pipeline +shell +8m/ })).toEqual([])
  await ui.unmount()
  // with no room for a row of each, its own row says how many there are
  const short = await $.ui.mount({ ...BAND, surface: 'terminal', props: { hasSurvey: false, bodyColumns: 120, maxRows: 3 } as never })
  expect(missing((await screenOf(short)).join('\n'), { 'how many of each': /▸ api .*1 agent · 1 workflow · 1 shell/ })).toEqual([])
  await short.unmount()
})

test('a workflow by its phases: the one that is over with what it took, the one it is at with its agents, and the one to come', STILL, async ($, on) => {
  storing(on)
  on('agent.list', () => ({ value: [] }) as never)
  on('tool.run', { tool: 'Workflow' }, () => ({ result: { taskId: 'w1', runId: 'wf_1', workflowName: 'review-loop' } }) as never)
  const { clock, ui, end } = await working($, on, { context: context(120_000) } as never)
  const script = `export const meta = { name: 'review-loop', description: 'x', phases: [{ title: 'Look' }, { title: 'Check' }, { title: 'Sum up' }] }
await agent('a', { label: 'files', phase: 'Look' })
await agent('b', { label: 'types', phase: 'Check' })
return await agent('c', { label: 'report', phase: 'Sum up' })`
  const begin = async (id: string, label: string) => {
    await $.agent.spawn({ prompt: id, description: label, subagentType: 'workflow-subagent', workflow: { runId: 'wf_1', agentIndex: 1 } } as never)
    await $.turn.start({ turnId: id, agentId: id, text: '' } as never)
  }
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await $.tool.run({ tool: 'Workflow', script } as never)
  await begin('a1', 'files')
  await clock.advance(2 * MIN)
  await end('a1')
  await begin('a2', 'types')
  await ui.press({ key: 'work' })
  await clock.advance(1)
  const rows = (await screenOf(ui)).join('\n')
  expect(missing(rows, { 'how far it is': /▪ Review-loop +workflow 1\/2 +2m/, 'the phase that is over, and how long it took': /✓ Look +1\/1 +2m/, 'the one it is at, with its agent': /Check +0\/1\s+✶ Types/, 'the one to come': /\n +Sum up *(\n|$)/ })).toEqual([])
})

test('where the tokens go: what the message took, by whom, what the cache had to take again, and who used the 5 hours', STILL, async ($, on) => {
  storing(on, { 'spend:o': [{ at: NOW, model: 'claude-opus-5-5', fresh: 300_000, load: 3_000_000 }], 'folder:o': { name: 'api' } })
  on('session.id', () => ({ value: 'mine' }))
  on('session.root', () => ({ value: '/home/me/storefront' }))
  on('classic.PostModelSwitch', () => ({}) as never)
  on('turn.step', async function* (_: unknown, e: { turnId: string; agentId?: string }) {
    const usage = { input_tokens: 0, output_tokens: 1_000, cache_read_input_tokens: 40_000, cache_creation_input_tokens: e.agentId ? 20_000 : 210_000 }
    yield { kind: 'stop', stopReason: 'end_turn', usage } as never
    return { turnId: e.turnId, index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage } as never
  })
  const promptCache = { isWarm: true, expiresAt: NOW + HOUR, ttl: '1h', recacheTokens: 248_000, lastMissCauses: ['model_changed'] }
  const { clock, start, step, session } = await working($, on, { context: { tokens: 248_000, window: 400_000, percent: 62, breakdown: FULL }, rateLimits: [five(62, 2.5), week(45, 84)], promptCache } as never)
  session.rows = [{ key: 'model', label: 'Model', kind: 'choice', value: 'opusplan' }]
  await $.classic.PostModelSwitch({ source: 'auto', from_model: 'claude-sonnet-5-5', to_model: 'claude-opus-5-5', requested_model: null, context_tokens: 248_000 } as never)
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await step()
  await start('one')
  for await (const _ of $.turn.step({ turnId: 'one', agentId: 'one', index: 0, model: 'claude-haiku-5-5', messageCount: 1 } as never)) {
    // just drain the stream
  }
  await clock.advance(12 * MIN)
  const ui = await $.ui.mount(bandAt(140))
  const rowsOf = async (key: string): Promise<string> => {
    await ui.press({ key })
    await clock.advance(1)
    const rows = (await screenOf(ui)).slice(2).join('\n')
    await ui.press({ key })
    await clock.advance(1)
    return rows
  }
  expect(missing(await rowsOf('work'), { 'what is new in this message': /this message · 24k new/, 'what the cache had to take again': /\+208k cached again/, 'the new tokens of the agent': /Work one.* 21k$/m })).toEqual([])
  expect(missing(await rowsOf('context'), { 'the cache written again, when, how much and why': /❄ cache written again 12m ago: 208k · model changed/, 'plan mode past 200k tokens': />200k +plan mode goes to Sonnet/ })).toEqual([])
  await ui.unmount()
})
