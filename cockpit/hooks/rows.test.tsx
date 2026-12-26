import { expect, test } from 'claude-code/testing'

import type { Work } from '../types'
import { cellWidth, timeLabel } from './band'
import { demoFrame, sceneTime } from './demo'
import { MESSAGES } from './i18n'
import { imageExcess, lensCells, lensOf, lensRows, rowGaps, spanWidth, toolName } from './lens'
import { isSamePeer, livePeers, readPeer } from './peers'
import { spendRows } from './spend'
import { agent, BAND, bandAt, breakdown, doing, FULL, HAIKU, HOUR, linesOf, MIN, NOW, open, peer, plain, ROOM, screenOf, SLOW_MS, storing, usageOf, working } from './testing'
import { NONE, age, clean, doingOf, ended, forgiven, noticeEnd, rejoined, settled, shellLabel, started, workRows } from './work'

// ---------- the rows under the band ----------
// The test kit cannot press a key at the prompt, so these open them with a click: the shortcuts are checked in a live session.

test('the lens tells apart what fills the context, and its parts add up to the total', () => {
  const lens = lensOf(FULL)
  expect(lens?.parts).toEqual({ fixed: 32_000, attachments: 20_000, messages: 46_000, tools: 150_000 })
  expect(lens?.tops.tools).toEqual([{ name: 'search_threads', tokens: 90_000 }, { name: 'Bash', tokens: 60_000 }])
  expect(lens?.tops.fixed).toEqual([{ name: 'System tools', tokens: 14_000 }, { name: 'Memory files', tokens: 9_500 }])
  // counted above or below the total: every part is scaled to it
  expect(lensOf(breakdown({ tools: 75_000, messages: 23_000, attachments: 10_000 }))?.parts).toEqual(lens?.parts)
  const over = lensOf(breakdown({ tools: 300_000, messages: 132_000, attachments: 0 }))
  expect(over?.parts).toEqual({ fixed: 32_000, attachments: 0, messages: 66_000, tools: 150_000 })
  expect(lensOf(breakdown())?.parts).toEqual({ fixed: 32_000, attachments: 0, messages: 216_000, tools: 0 })
  expect(lensOf(undefined)).toBe(null)
  expect(toolName('a_tool_with_a_very_long_name')).toBe('a_tool_with_a_v…')
})

test('an image weighs what it takes, not the length of its data', () => {
  const image = (length: number) => ({ type: 'image', source: { type: 'base64', data: 'x'.repeat(length) } })
  const excess = imageExcess([
    { content: [{ type: 'text', text: 'look' }, image(406_000)] },
    { content: [{ type: 'tool_use', id: 't1', name: 'Bash' }] },
    { content: [{ type: 'tool_result', tool_use_id: 't1', content: [image(86_000), image(40)] }, { type: 'tool_result', tool_use_id: 't2', content: 'ok' }] },
  ])
  expect([...excess]).toEqual([['', 100_000], ['Bash', 20_000]])
  // the same conversation as without the two images
  const full = FULL as unknown as { messageBreakdown: { toolCallsByType: { name: string; resultTokens: number }[] } }
  const inside = full.messageBreakdown
  const swollen = { ...full, messageBreakdown: { ...inside, userMessageTokens: 100_000, toolResultTokens: 170_000, toolCallsByType: inside.toolCallsByType.map(one => (one.name === 'Bash' ? { ...one, resultTokens: 80_000 } : one)) } }
  expect(lensOf(swollen as never, excess)).toEqual(lensOf(FULL))
  expect(lensOf(swollen as never)?.parts.messages).toBe(93_857)
})

test('the context rows: the bar with the room left, then each part with its heaviest names', () => {
  const lens = lensOf(FULL)
  if (!lens) throw new Error('no lens')
  expect(plain(lensRows(lens, MESSAGES.en, 100, 7))).toEqual([
    '  ░░░▒▒▓▓▓▓▓███████████████···········┆···  ↓~119k',
    '  █ tools        ~150k  search_threads ~90k · Bash ~60k',
    '  ▓ messages      ~46k',
    '  ▒ attachments   ~20k',
    '  ░ fixed         ~32k  System tools ~14k · Memory files ~10k',
  ])
  expect(plain(lensRows(lens, MESSAGES.en, 46, 2))[1]).toBe('  █ tools        ~150k  search_threads ~90k')
  expect(lensRows(lens, MESSAGES.en, 46, 2).length).toBe(2)
  // compaction off, or already passed: no figure to give
  expect(plain(lensRows({ ...lens, compactAt: null }, MESSAGES.en, 100, 1))[0]).not.toContain('↓')
  expect(plain(lensRows({ ...lens, compactAt: 200_000 }, MESSAGES.en, 100, 1))[0]).not.toContain('↓')

  for (const tools of [0, 1, 500, 90_000, 400_000])
    for (let length = 12; length <= 40; length++) {
      const cells = lensCells({ window: 400_000, parts: { fixed: 3, attachments: 0, messages: 1, tools } }, length)
      expect(cells.reduce((n, one) => n + one, 0)).toBe(length)
      expect(cells.every((one, i) => one >= ([3, 0, 1, tools][i] ? 1 : 0))).toBe(true)
    }
})

test('the list of background tasks has the last word, but for what it does not name', () => {
  const w: Work = {
    ...NONE,
    jobs: [agent('listed'), agent('gone'), agent('ofRun', 0, { runId: 'wf_1' }), agent('child', 0, { parentId: 'listed' }), agent('orphan', 0, { parentId: 'gone' }), agent('new', 99_000), { id: 'sh', kind: 'shell', label: 'sh', startedAt: 0 }],
  }
  const list = [
    { id: 'listed', type: 'subagent', description: 'x' },
    { id: 'run', type: 'workflow', description: 'x' },
    { id: 'unheard', type: 'shell', description: 'a  server' },
    { id: 'unknown', type: 'subagent', description: 'x' },
  ]
  expect(settled(w, list, 100_000).jobs.map(j => j.id)).toEqual(['listed', 'ofRun', 'child', 'new', 'run', 'unheard'])
  expect(settled(w, list, 100_000).jobs[5]).toEqual({ id: 'unheard', kind: 'shell', label: 'a server', startedAt: null, seenAt: 100_000 })
  expect(settled(w, [], 100_000).jobs.map(j => j.id)).toEqual(['new'])
})

test('a shell goes by its description or its program, and never by its command', () => {
  const secret = 'curl -H "Authorization: Bearer abc123" https://example.com'
  expect(shellLabel('Local dev  server', 'npm run dev')).toBe('Local dev server')
  expect(shellLabel(undefined, 'npm run dev')).toBe('npm')
  expect(shellLabel(secret, secret)).toBe('curl')
  expect(shellLabel('', 'TOKEN=abc123 NAME="a b" npm start')).toBe('npm')
  expect(shellLabel('', 'TOKEN=abc123')).toBe('')
  // what is not written plainly has no name, in PowerShell as in any shell: a piece of a value could be taken for the program
  for (const command of ['$env:TOKEN="abc123"; npm run dev', "$env:TOKEN='abc 123'; npm run dev", '(TOKEN=abc123 npm run dev)', "TOKEN=$'abc 123' npm run dev", 'TOKEN=abc\\ 123 npm run dev', '& "C:\\Program Files\\node\\node.exe" abc123'])
    expect(shellLabel('', command)).toBe('')
  expect(shellLabel(undefined, undefined)).toBe('')
  // the same for one that only the list of background tasks tells of
  expect(settled(NONE, [{ id: 's', type: 'shell', description: secret, command: secret }], 0).jobs[0]?.label).toBe('curl')
})

test('a value set before the program never names a shell, in whatever way it is written', () => {
  // as for a command typed with !, whose description is the command itself
  const named = (command: string) => shellLabel(command, command)
  const values = ['abc123', '"abc 123"', "'abc 123'", '"abc \\"123\\" x"', "$'abc 123'", 'abc\\ 123', '$(echo abc 123)', '`echo abc 123`', 'abc"123 x"', '"abc"123', "'abc'\\''123 x'"]
  for (const value of values)
    for (const command of [`KEY=${value} npm start`, `A=1 KEY=${value} npm start`, `(KEY=${value} npm start)`, `KEY+=${value} npm start`, `keys[0]=${value} npm start`, `KEY=${value}; npm start`, `KEY=${value}\nnpm start`, `KEY=${value}`])
      expect(`${command} -> ${named(command)}`).toMatch(/ -> (npm)?$/)
  // what is written plainly keeps its name
  expect(['NODE_ENV=test PORT=3000 node server.js', 'KEY=$OTHER ./run.sh --x', 'KEY= ~/bin/serve', '/usr/local/bin/python3 -m http.server', '$HOME/bin/watch x', 'C:\\tools\\serve.exe x'].map(named)).toEqual(['node', './run.sh', '~/bin/serve', '/usr/local/bin/python3', '$HOME/bin/watch', 'C:\\tools\\serve.exe'])
})

test('the notice of an end is read once, and never from anything but a notice', () => {
  const notice = (status: string) => `<task-notification>\n<task-id>b1</task-id>\n<status>${status}</status>\n<summary>failed</summary>\n</task-notification>`
  expect(noticeEnd(notice('completed'))).toEqual({ id: 'b1', outcome: 'done' })
  expect(noticeEnd(notice('failed'))).toEqual({ id: 'b1', outcome: 'failed' })
  expect(noticeEnd(notice('killed'))).toEqual({ id: 'b1', outcome: 'stopped' })
  expect(noticeEnd(notice('running'))).toBe(null)
  expect(noticeEnd('<task-notification>\n<task-id>m1</task-id>\n<event>x</event>')).toBe(null)
  expect(noticeEnd(`look at this: ${notice('failed')}`)).toBe(null)
  const one = started(NONE, { id: 'b1', kind: 'shell', label: 'tests', startedAt: 0 }, 0, [])
  const after = ended(one, 'b1', 'failed', 5)
  expect(after.failed).toEqual([{ id: 'b1', kind: 'shell', label: 'tests', at: 5, model: undefined, ms: 5, tokens: 0 }])
  expect(after.done).toBe(undefined)
  expect(ended(one, 'b1', 'stopped', 5)).toEqual({ ...NONE })
  expect(ended({ ...one, done: [{ id: 'old', kind: 'agent', label: 'old', at: -60_000 }] }, 'b1', 'done', 5).done?.map(it => it.id)).toEqual(['b1'])
  expect(ended(after, 'b1', 'failed', 6)).toBe(after)
  expect(forgiven(NONE)).toBe(NONE)
  // an agent of a workflow takes its shells along; any other leaves them running
  const tree: Work = { ...NONE, jobs: [agent('a'), agent('b', 0, { parentId: 'a' }), { id: 's', kind: 'shell', label: 's', startedAt: 0, parentId: 'a' }] }
  expect(ended(tree, 'a', 'done', 1).jobs.map(j => j.id)).toEqual(['b', 's'])
  const run = { ...tree, jobs: tree.jobs.map(j => (j.id === 'a' ? { ...j, runId: 'wf_1' } : j)) }
  expect(ended(run, 'a', 'done', 1).jobs.map(j => j.id)).toEqual(['b'])
})

// Only Claude Code itself can swap a conversation: the crossing itself is checked in a live session.
test('what was at work crosses a /clear, but for what ended meanwhile', () => {
  const before: Work = { ...NONE, jobs: [agent('a'), agent('over'), { id: 's', kind: 'shell', label: 's', startedAt: 0 }], from: [], since: 5 }
  const after = rejoined({ ...NONE, jobs: [agent('a', 9), agent('new', 9)] }, before, job => job.id !== 'over')
  expect(after).toEqual({ jobs: [{ id: 's', kind: 'shell', label: 's', startedAt: 0 }, agent('a', 9), agent('new', 9)], failed: [], from: [], since: 5 })
})

test('what an agent is doing: the tool and its target, never the command', () => {
  expect(doingOf([{ name: 'Bash', input: { command: 'curl -H "Authorization: x"', description: 'Call the API' } }])).toEqual({ tool: 'Bash', target: 'Call the API', isPrivate: true })
  expect(doingOf([{ name: 'Bash', input: { command: 'secret' } }])).toEqual({ tool: 'Bash', target: '' })
  expect(doingOf([{ name: 'Read', input: { file_path: '/a/b/band.ts' } }, { name: 'Grep' }, { name: 'Grep' }])).toEqual({ tool: 'Read', target: 'band.ts (+2)' })
  expect(doingOf([{ name: 'WebFetch', input: { url: 'https://user:pass@docs.python.org:443/3/?q=1' } }])).toEqual({ tool: 'WebFetch', target: 'docs.python.org' })
  expect(doingOf([{ name: 'SubagentHandback' }])).toBe(null)
  expect(clean('a\n\tb\u0007 🚀 c')).toBe('a b c')
  // an accent written apart, as a file system may keep it, takes no cell of its own
  expect(clean('sessa\u0303o').length).toBe(6)
  expect([12_000, 9 * MIN, 65 * MIN, 49 * 60 * MIN].map(age)).toEqual(['12s', '9m', '1h05', '2d'])
})

const BUSY: Work = {
  ...NONE,
  failed: [{ id: 'f', kind: 'agent', label: 'check:api', at: NOW, model: HAIKU, ms: 65_000, tokens: 9_000 }],
  jobs: [agent('parent', NOW - 12 * MIN), agent('inner', NOW - 2 * MIN, { parentId: 'parent', model: HAIKU }), agent('review:types', NOW - 9 * MIN, { model: 'claude-opus-5-5' }), { id: 's', kind: 'shell', label: 'Dev server', startedAt: NOW - 22 * MIN }],
  done: [{ id: 'd', kind: 'agent', label: 'read the API', at: NOW - 30_000, model: HAIKU, ms: 61_000, tokens: 18_000 }, { id: 'old', kind: 'agent', label: 'long gone', at: NOW - 61_000 }],
}
const BUSY_PULSE = new Map([
  ['parent', doing('Agent inner', NOW - 8 * MIN, 12_000)],
  ['inner', doing(null, NOW - 1_000, 18_000)],
  ['review:types', doing('Bash Run unit tests', NOW - 6 * MIN, 84_000)],
])

test('the work rows: failures, the quiet ones, the rest, and what has just finished', () => {
  const view = workRows(BUSY, BUSY_PULSE, [], MESSAGES.en, NOW, 100, 10)
  const at = (ms: number) => timeLabel(ms, NOW, MESSAGES.en)
  expect(plain(view.rows)).toEqual([
    `  ✗ Check:api     Haiku 5.5  failed ${at(NOW)}                       1m     9k`,
    '  ⚠ Review:types  Opus 5.5   Bash   Run unit tests · 6m         9m    84k',
    '  ✶ Parent                   Agent  inner · 8m                 12m    12k',
    '  ✶ Inner         Haiku 5.5  thinking                           2m    18k',
    '  ▪ Dev server               shell                             22m',
    `  ✓ Read the API  Haiku 5.5  finished ${at(NOW - 30_000)}                     1m    18k`,
  ])
  // what needs the person stands apart, where there is room to spare
  expect(view.breaks).toEqual([0, 1])
  const { rows } = view
  expect(rows[1]?.find(one => one.text.includes('6m'))?.color).toBe('warning')
  // one that waits for an agent of its own is not quiet
  expect(rows[2]?.find(one => one.text.includes('8m'))?.color).toBe(undefined)
  // only a figure well above the others stands out
  expect(rows.map(row => row.some(one => one.isBold))).toEqual([false, true, false, false, false, false])
  const even = new Map(BUSY.jobs.map(j => [j.id, doing(null, NOW, 33_000)]))
  expect(workRows(BUSY, even, [], MESSAGES.en, NOW, 100, 10).rows.some(row => row.some(one => one.isBold))).toBe(false)
  expect(plain(workRows(NONE, BUSY_PULSE, [], MESSAGES.en, NOW, 90, 7).rows)).toEqual(['  nothing running'])
  // the model is the first to go
  const narrow = plain(workRows(BUSY, BUSY_PULSE, [], MESSAGES.en, NOW, 64, 10).rows)
  expect(narrow[1]).toBe('  ⚠ Review:types  Bash   Run unit tests · 6m         9m    84k')
})

const PEERS = [
  peer('tools', { model: 'claude-sonnet-5-5', doing: { tool: 'Edit', target: 'search.ts' }, agents: 2 }),
  peer('cms', { isInTurn: false, agents: 1, since: NOW - 2 * MIN }),
  peer('storefront', { status: 'waiting', since: NOW - 12 * MIN }),
]

test('the other sessions that wait for the person come before anything else, and those at work after the work of this one', () => {
  const live = livePeers(PEERS, NOW)
  const view = workRows(NONE, new Map(), live, MESSAGES.en, NOW, 100, 10)
  expect(plain(view.rows)).toEqual([
    '  ◆ storefront  Opus 5.5    waiting for you                   12m',
    '  ▸ tools       Sonnet 5.5  Edit  search.ts · 2 agents         4m',
    '  ▸ cms         Opus 5.5    1 agent                            2m',
  ])
  expect(view.breaks).toEqual([0, 1])
  // with much to show, they still keep their rows
  const full = workRows(CROWD, CROWD_PULSE, live, MESSAGES.en, NOW, 120, 10)
  expect(full.rows.length).toBe(10)
  const lines = plain(full.rows)
  expect(lines[0]).toBe('  16 agents · 2 other sessions at work')
  // the one that waits, three of those that failed, what there is room for, and both at work
  expect(lines.slice(1).map(line => line.trim()[0])).toEqual(['◆', '✗', '✗', '✗', '⚠', '⚠', '▸', '▸', '+'])
  expect(lines[9]).toBe('  +15')
  expect(full.breaks).toEqual([0, 5, 1])
})

test('the agents of another session, counted in words, take the model off no row: they have a shorter form', () => {
  const work: Work = { ...NONE, jobs: [agent('a', NOW - 3 * MIN, { label: 'Search the docs for timeouts', model: HAIKU })] }
  const others = [peer('tools', { doing: { tool: 'NotebookEdit', target: 'plan.ipynb' }, agents: 2 })]
  const rows = plain(workRows(work, new Map([['a', doing('Read checkout.ts', NOW, 48_000)]]), others, MESSAGES.en, NOW, 83, 10).rows)
  expect([rows.some(row => row.includes('Haiku 5.5')), rows.some(row => /plan.* · ×2 /.test(row))]).toEqual([true, true])
})

test('on a terminal of 80 columns the rows of the demo keep the file another session is on, and its agents, in every language', () => {
  const at = sceneTime('rows')
  for (const [locale, t] of Object.entries(MESSAGES)) {
    const { jobs, pulse, open: shown } = demoFrame(at, NOW, t, locale)
    // Claude Code keeps five columns for itself
    const lines = plain(workRows(jobs, pulse, shown?.kind === 'work' ? shown.peers : [], t, NOW + at, 75, 10).rows)
    // in words where they fit, with the sign of the band where they do not, and never cut
    // the row of the session at work: one that has finished can end in "· ▸" as well
    expect(`${locale} ${lines.find(line => line.startsWith('  ▸'))}`).toMatch(/ {2}Edit +search\.ts · [^…]*2[^…]* 4m$/)
  }
})

test('a session gone silent does not count, and neither does what cannot be read', () => {
  expect(livePeers([peer('a', { at: NOW - 80_000 }), null, peer('b', { at: NOW - 70_000 })], NOW).map(one => one.name)).toEqual(['b'])
  expect(readPeer(peer('a'))).toEqual(peer('a'))
  for (const broken of [null, 'x', {}, { ...peer('a'), status: 'idle' }, { ...peer('a'), doing: {} }, { ...peer('a'), at: 'now' }]) expect(readPeer(broken)).toBe(null)
  expect(isSamePeer(peer('a'), peer('a', { at: 5 }))).toBe(true)
  expect(isSamePeer(peer('a'), peer('a', { agents: 1 }))).toBe(false)
})

const CROWD: Work = {
  ...NONE,
  failed: Array.from({ length: 4 }, (_, i) => ({ id: `f${i}`, kind: 'agent' as const, label: `audit:失敗${i}`, at: NOW })),
  jobs: Array.from({ length: 16 }, (_, i) => agent(`a${i}`, NOW - i * MIN, { label: `audit the ${'very '.repeat(i)}long module ${i}` })),
}
const CROWD_PULSE = new Map(CROWD.jobs.map((j, i) => [j.id, doing(i % 3 ? `Bash ${'実行する '.repeat(i)}` : null, NOW - i * 30_000, i * 70_000)]))

test('twenty at once give seven rows, and neither view is ever wider or taller than its room', { timeoutMs: SLOW_MS }, () => {
  expect(plain(workRows(CROWD, CROWD_PULSE, [], MESSAGES.en, NOW, 120, 7).rows).length).toBe(7)
  expect(plain(workRows(CROWD, CROWD_PULSE, [], MESSAGES.en, NOW, 120, 7).rows)[6]).toBe('  +15')
  expect(plain(workRows(CROWD, CROWD_PULSE, [], MESSAGES.en, NOW, 120, 1).rows)).toEqual([`  ✗ Audit:失敗0  failed ${timeLabel(NOW, NOW, MESSAGES.en)}`])
  expect(workRows(CROWD, CROWD_PULSE, [], MESSAGES.en, NOW, 120, 0).rows).toEqual([])
  const lens = lensOf(FULL)
  if (!lens) throw new Error('no lens')
  const tooBig: string[] = []
  for (const t of Object.values(MESSAGES))
    // each width of a narrow terminal, and of a wide one some: this is the slowest of the tests
    for (let columns = 0; columns <= 160; columns += columns < 60 ? 1 : 3)
      for (const limit of [1, 4, 10]) {
        const views = [
          lensRows(lens, t, columns, limit),
          ...[CROWD, BUSY, NONE].map(w => workRows(w, CROWD_PULSE, w === BUSY ? [] : PEERS, t, NOW, columns, limit).rows),
        ]
        if (views.some(rows => rows.length > limit || rows.some(row => spanWidth(row) > columns))) tooBig.push(`${limit} rows, ${columns} columns`)
      }
  expect(tooBig).toEqual([])
})

test('a click on the context opens its rows and closes them; they stay, and follow the context', { timeoutMs: SLOW_MS }, async ($, on) => {
  const { clock, text, session } = await open($, on, { context: { tokens: 248_000, window: 400_000, percent: 62, breakdown: FULL }, rateLimits: [{ kind: 'five_hour', percentUsed: 10 }] })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const click = async (key: string) => {
    await ui.press({ key })
    await clock.advance(1)
  }
  await click('context')
  expect(await text(/tools/)).toBe(' tools        ~150k')
  // the band stays on top
  expect(await text(/400k$/)).toBe('248.0k/400k')
  expect(await text(/^5h$/)).toBe('5h')
  await clock.advance(HOUR)
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  expect(await text(/tools/)).toBe(' tools        ~150k')

  const more = { tokens: 248_000, window: 400_000, percent: 62, breakdown: breakdown({ tools: 190_000, messages: 20_000, attachments: 0 }) }
  session.context = more as never
  await $.session.measure({ changed: ['context'], context: more, rateLimits: [] } as never)
  expect(await text(/tools/)).toBe(' tools     ~195k')
  await click('context')
  expect(await text(/tools/)).toBe(undefined)
  await ui.unmount()

  // a native button there
  const desktop = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await desktop.find({ type: 'Button' })).toBeFalsy()
  await desktop.unmount()
})

test('an agent that failed is told until the person writes again, not until a notice wakes Claude', async ($, on) => {
  const { text, start, end } = await working($, on)
  await start('a1')
  await start('a2')
  await end('a1', 'error')
  expect(await text(/×/)).toBe('×1')
  expect(await text(/✗/)).toBe('✗1')
  await end('a2', 'aborted')
  expect(await text(/×/)).toBe(undefined)
  expect(await text(/✗/)).toBe('✗1')
  for (const kind of ['task-notification', 'peer-send-message', 'scheduled-trigger']) await $.prompt.submit({ text: 'x', wait: false, origin: { kind } } as never)
  await $.turn.start({ turnId: 't1', text: '<agent-message from="a2">' } as never)
  expect(await text(/✗/)).toBe('✗1')
  await $.prompt.submit({ text: 'go on', wait: false, origin: { kind: 'composer' } } as never)
  expect(await text(/✗/)).toBe(undefined)
})

test('a command left in the background by PowerShell, the shell of Windows, is followed from the start as one of Bash is', async ($, on) => {
  on('tool.run', { tool: /^PowerShell$/ }, () => ({ result: { stdout: '', stderr: '', backgroundTaskId: 'ps1' } }) as never)
  const { text, clock } = await working($, on)
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await $.turn.start({ turnId: 't1', text: 'hi' } as never)
  await $.tool.run({ tool: 'PowerShell', tool_use_id: 'u1', command: 'npm run dev', description: 'Local dev server', run_in_background: true } as never)
  await ui.press({ key: 'work' })
  await clock.advance(5_000)
  // drawn once a second, by the clock of the animations: up to a second late
  expect([await text(/shell/), await text(/^Local dev/), await text(/^ +[45]s$/)].map(one => one?.trim())).toEqual(['shell', 'Local dev server', expect.stringMatching(/^[45]s$/)])
  await ui.unmount()
})

test('the work rows open with a click, follow what runs, and give way to the context', { timeoutMs: SLOW_MS }, async ($, on) => {
  on('turn.step', async function* () {
    const usage = { input_tokens: 1_000, cache_read_input_tokens: 20_000, cache_creation_input_tokens: 0, output_tokens: 500 }
    return { turnId: 'a1', index: 0, answer: '', toolUses: [{ name: 'Read', input: { file_path: '/x/band.ts' } }], stopReason: 'tool_use', usage } as never
  })
  const { text, clock, start, end } = await working($, on)
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const click = async (key: string) => {
    await ui.press({ key })
    await clock.advance(1)
  }
  await start('a1')
  await $.tool.run({ tool: 'Bash', tool_use_id: 'u1', command: 'npm run dev', description: 'Local dev server', run_in_background: true } as never)
  expect(await text(/×/)).toBe('×1')
  await click('work')
  expect(await text(/^Work a1/)).toBe('Work a1         ')
  expect(await text(/^Local dev/)).toBe('Local dev server')
  for await (const _ of $.turn.step({ turnId: 'a1', agentId: 'a1', index: 0, model: 'haiku', messageCount: 1 } as never)) {
    // just drain the stream
  }
  await clock.advance(61_000)
  expect((await text(/band\.ts/))?.trimEnd()).toBe('band.ts · 1m')
  expect(await text(/^ +2k$/)).toBe('     2k')

  await click('context')
  expect(await text(/^Work a1/)).toBe(undefined)
  expect(await text(/tools/)).toBe(' tools        ~150k')
  await click('work')
  expect(await text(/tools/)).toBe(undefined)

  // the shell outlives the agents, and the count stays to close the rows with a click
  await end('a1')
  await $.session.state({ status: 'idle' } as never)
  // the shell is still there; the agent stays for a minute, as finished
  expect(await text(/×|✓1/)).toBe(undefined)
  expect(await text(/^ +2k$/)).toBe('     2k')
  expect(await text(/^Work a1/)).toBe('Work a1         ')
  expect(await text(/^finished/)).toMatch(/^finished /)
  await clock.advance(61_000)
  expect(await text(/^Work a1/)).toBe(undefined)
  expect(await text(/^Local dev/)).toBe('Local dev server')
  await $.session.append({ door: 'queue', origin: { kind: 'engine' }, uuid: 'q1', message: { type: 'user', role: 'user', content: [{ type: 'text', text: '<task-notification>\n<task-id>sh1</task-id>\n<status>completed</status>' }] } } as never)
  await clock.advance(1)
  expect(await text(/last message/)).toBe('  last message · 2k new')
  // the agent left its row: one of all that finished says so, with what they took
  expect(await text(/agent finished/)).toBe('1 agent finished')
  // with nothing left to tell, the rows close by themselves
  await clock.advance(61_500)
  expect(await text(/nothing/)).toBe('  nothing running · last message · 2k new')
  expect(await text(/×/)).toBe(undefined)
  expect(await text(/agent finished/)).toBe('1 agent finished')
  // what the agent took is still to be read, however long ago it was over
  await clock.advance(10 * 60_000)
  expect(await text(/agent finished/)).toBe('1 agent finished')
  // the next message takes that row along, and once its turn is over there is nothing left to tell
  await $.prompt.submit({ text: 'go on', wait: false, origin: { kind: 'composer' } } as never)
  await $.turn.start({ turnId: 't2', text: 'go on' } as never)
  await clock.advance(1_000)
  expect(await text(/agent finished/)).toBe(undefined)
  await $.turn.complete({ turnId: 't2', reason: 'answer', isAborted: false, answer: '', durationMs: 1 })
  await clock.advance(6_000)
  expect(await text(/nothing/)).toBe(undefined)
  await ui.unmount()
})

test('a short terminal gives the rows less room, and they never ask for more', async ($, on) => {
  const { start } = await working($, on)
  for (let i = 0; i < 20; i++) await start(`a${i}`)
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal', props: { hasSurvey: false, maxRows: 5, bodyColumns: 80 } as never })
  await ui.press({ key: 'work' })
  expect((await ui.find({ type: 'Text', text: /^ {2}\+/ }))?.text).toBe('  +18')
  await ui.unmount()
  // the least a terminal of 24 rows was seen to give
  const least = await $.ui.mount({ ...BAND, surface: 'terminal', props: { hasSurvey: false, maxRows: 2, bodyColumns: 80 } as never })
  expect((await least.find({ type: 'Text', text: /^Work a0/ }))?.text).toBe('Work a0')
  expect(await least.find({ type: 'Text', text: /^Work a1|^ {2}\+/ })).toBeFalsy()
  await least.unmount()
})

for (const reason of ['clear', 'resume'])
  test(`agents at work outlive a /${reason}`, async ($, on) => {
    const { text, start, end } = await working($, on)
    await start('a1')
    await start('a2')
    await end('a2', 'error')
    await $.session.end({ reason, sessionId: 's1', resume: {} } as never)
    expect(await text(/×/)).toBe('×1')
    expect(await text(/✗/)).toBe(undefined)
    await end('a1')
    expect(await text(/×/)).toBe(undefined)
  })

test('an agent at work breathes with the band, one still for long stops, and only what is wrong has a color', () => {
  // a stuck agent has a sign of its own: the breath of the others passes through every icon
  const view = workRows(BUSY, BUSY_PULSE, [], MESSAGES.en, NOW, 100, 10, '✻')
  const marks = view.rows.map(row => row[1])
  expect(marks.map(one => one?.text)).toEqual(['✗', '⚠', '✻', '✻', '▪', '✓'])
  expect(marks[1]?.color).toBe('warning')
  // what is alive is lit
  expect([marks[2]?.color, marks[2]?.isDim]).toEqual([undefined, undefined])
  expect(view.rows[1]?.find(one => one.text.includes('Opus'))?.isDim).toBe(true)
  // a folder keeps its name as it is
  expect(plain(workRows(NONE, new Map(), [peer('cms')], MESSAGES.en, NOW, 100, 10).rows)[0]).toMatch(/^ {2}▸ cms /)
})

test('the rows of the models stand side by side for both windows, and never ask for more room than there is', { timeoutMs: SLOW_MS }, () => {
  const some = { windows: ['five_hour', 'seven_day'], from: NOW, models: [{ name: 'Opus 5.5', fresh: [310_000, 4_200_000] }, { name: 'Fable 5.2', fresh: [0, 2_000_000] }] }
  expect(linesOf(spendRows(some, MESSAGES.en, NOW, 100, 7)).slice(1)).toEqual([
    '                 5h              7d          ',
    '    Opus 5.5     ━━━━━━  310k    ━━━━──  4.2M',
    '    Fable 5.2    ──────     0    ━━────    2M',
  ])
  expect(linesOf(spendRows(some, MESSAGES.en, NOW, 40, 3))).toEqual(['                   5h      7d', '    Opus 5.5     310k    4.2M', '    Fable 5.2       0      2M'])
  // the share of one model alone is the whole: two full bars would read as two windows used up
  expect(linesOf(spendRows({ ...some, models: some.models.slice(0, 1) }, MESSAGES.en, NOW, 100, 7)).slice(1)).toEqual(['                  5h      7d', '    Opus 5.5    310k    4.2M'])

  const models = Array.from({ length: 9 }, (_, i) => ({ name: `Model ${i}`, fresh: [i * 1_000, 10 ** (9 - i)] }))
  // one check at the end: tens of thousands of them take longer than a test may
  const tooBig: string[] = []
  for (const t of Object.values(MESSAGES)) {
    for (const count of [0, 1, 3, 9]) {
      for (const rows of [0, 1, 2, 3, 4, 7]) {
        for (let columns = 0; columns <= 120; columns += 1) {
          const drawn = spendRows({ windows: some.windows, from: NOW, models: models.slice(0, count) }, t, NOW, columns, rows)
          if (drawn.length > rows || drawn.some(row => spanWidth(row) > columns)) tooBig.push(`${count} models, ${rows} rows, ${columns} columns`)
        }
      }
    }
  }
  expect(tooBig).toEqual([])
  expect(linesOf(spendRows({ ...some, models }, MESSAGES.en, NOW, 100, 7)).at(-1)).toBe('  +5')
})

test('how long an agent has been stuck outlasts its tokens and its age, and is never cut into another figure', { timeoutMs: SLOW_MS }, () => {
  const crew = { ...NONE, jobs: [agent('Search the docs for the limits', NOW - 13 * MIN), agent('Review the change', NOW - 2 * MIN)] }
  const steps = new Map([['Search the docs for the limits', doing('WebFetch docs.example.com', NOW - 12 * MIN, 90_000)], ['Review the change', doing('Read checkout.ts', NOW - 5_000, 48_000)]])
  const others = [peer('tools', { doing: { tool: 'Edit', target: 'search.ts' }, agents: 2 })]
  const at = (columns: number) => plain(workRows(crew, steps, others, MESSAGES.en, NOW, columns, 10).rows)
  // a terminal of 60 columns, and one of 80
  expect(at(55)).toEqual(['  ⚠ Search the docs for t…  WebFetch  docs.examp… · 12m', '  ✶ Review the change       Read      checkout.ts', '  ▸ tools                   Edit      search.ts · ×2'])
  expect(at(75)[0]).toBe('  ⚠ Search the docs for the lim…  WebFetch  docs.examp… · 12m    13m    90k')
  const cut: string[] = []
  for (let columns = 12; columns <= 120; columns++) for (const line of at(columns)) if (/ · (?!12m|2 agents|×2)/.test(line.replace(/^ {2}2 agents.*$/, '')) || cellWidth(line) > columns) cut.push(`${columns} ${line}`)
  expect(cut).toEqual([])
})

test('what a model gained is told whole or not at all', () => {
  const some = { windows: ['five_hour', 'seven_day'], from: NOW, models: [{ name: 'Opus 5.5', fresh: [310_000, 4_200_000], rise: 12_000, roseAt: NOW }] }
  const seen = new Set<string>()
  for (let columns = 20; columns <= 80; columns++) for (const line of linesOf(spendRows(some, MESSAGES.en, NOW, columns, 7))) seen.add(/↑.*/.exec(line)?.[0] ?? '')
  expect([...seen].sort()).toEqual(['', '↑12k'])
  // and for a minute after it last grew
  expect(linesOf(spendRows(some, MESSAGES.en, NOW + MIN, 100, 7)).some(line => line.includes('↑'))).toBe(false)
})

test('the rows breathe only where there is room to spare', () => {
  const view = (rows: number, breaks: number[]) => ({ rows: Array.from({ length: rows }, () => []), breaks })
  expect(rowGaps(view(5, [0, 1]), 9)).toEqual([1, 1, 0, 0, 0])
  expect(rowGaps(view(5, [0, 3, 1]), 2)).toEqual([1, 0, 0, 1, 0])
  expect(rowGaps(view(3, [0, 1]), 1)).toEqual([1, 0, 0])
  expect(rowGaps(view(3, [0, 1]), 0)).toEqual([0, 0, 0])
  expect(rowGaps(view(1, [0, 1]), -1)).toEqual([0])
  expect(rowGaps(view(1, [0, 1]), 2)).toEqual([1])
  expect(rowGaps(view(0, [0, 1]), 9)).toEqual([])
})

test('a model at work breathes in the rows of what each model used, with the line of the band', () => {
  const some = { windows: ['five_hour', 'seven_day'], from: NOW, models: [{ name: 'Opus 5.5', fresh: [310_000, 4_200_000] }, { name: 'Haiku 5.5', fresh: [90_000, 900_000] }] }
  const lines = linesOf(spendRows(some, MESSAGES.en, NOW, 100, 7, 'Opus 5.5', new Set(['Haiku 5.5']), '✶')).slice(2)
  expect(lines).toEqual(['    Opus 5.5     ━━━━╾─  310k    ━━━━━─  4.2M', '  ✶ Haiku 5.5    ━╾────   90k    ━─────  900k'])
})

test('rows closed from elsewhere while they are measured open at the next press', { options: { animations: false } }, async ($, on) => {
  const held = storing(on)
  const { clock, session } = await open($, on, { context: { ...ROOM, breakdown: FULL } })
  const ui = await $.ui.mount(bandAt(120))
  const press = async () => {
    await ui.press({ key: 'context' })
    await clock.advance(1)
    return (await screenOf(ui)).length
  }
  let release: () => void = () => {}
  session.hold = new Promise<void>(resolve => {
    release = resolve
  })
  const first = press()
  await clock.settle()
  // turned off in another window, and on again
  for (const isOff of [true, false]) {
    held.isOff = isOff
    await clock.advance(31_000)
  }
  session.hold = undefined
  release()
  expect(await first).toBe(2)
  expect((await press()) > 2).toBe(true)
  expect(await press()).toBe(2)
  await ui.unmount()
})

test('past the window Claude Code tells, the rows of the context are of the window of the model, with no mark of where it compacts', { options: { animations: false } }, async ($, on) => {
  storing(on)
  const base = breakdown() as unknown as { categories: { id: string; tokens: number }[] }
  // a conversation of 788k, against a window that is said to be 400k
  const past = { ...base, totalTokens: 788_000, categories: base.categories.map(one => (one.id === 'messages' ? { ...one, tokens: 755_500 } : one)) }
  const { clock } = await open($, on, { context: { tokens: 788_000, window: 1_000_000, percent: 79, breakdown: past } } as never)
  const ui = await $.ui.mount(bandAt(100))
  await ui.press({ key: 'context' })
  await clock.advance(1)
  const screen = (await screenOf(ui)).join('\n')
  expect([screen.includes('fixed'), screen.includes('┆'), screen.includes('↓')]).toEqual([true, false, false])
  await ui.unmount()
})

test('the row of an agent names the model its requests ask for, which can leave the one it was started with', { options: { animations: false } }, async ($, on) => {
  on('turn.step', async function* (_: unknown, e: { turnId: string; index: number }) {
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: usageOf(1_000, 0) } as never
  })
  const { clock, start, end } = await working($, on)
  const ui = await $.ui.mount(bandAt(120))
  await start('a1')
  await ui.press({ key: 'work' })
  await clock.advance(1)
  const row = async () => (await screenOf(ui)).find(line => line.includes('Work a1'))?.replace(/ +/g, ' ')
  expect(await row()).toMatch(/^ ✶ Work a1 Haiku 5\.5 /)
  for await (const _ of $.turn.step({ turnId: 'a1', agentId: 'a1', index: 0, model: 'claude-sonnet-5', messageCount: 1 } as never)) {
    // just drain the stream
  }
  expect(await row()).toMatch(/^ ✶ Work a1 Sonnet 5 /)
  // and it is told so once it is over
  await end('a1')
  expect(await row()).toMatch(/^ ✓ Work a1 Sonnet 5 finished /)
  await ui.unmount()
})

test('a control character in a name leaves a blank, and not a terminal without the band', { options: { animations: false }, timeoutMs: SLOW_MS }, async ($, on) => {
  const held = storing(on, { 'live:a': peer('shop\u0007', { model: 'gate\u001bway', doing: { tool: 'Re\u0007ad', target: 'a.ts' } }) })
  on('session.id', () => ({ value: 'mine' }))
  const { clock } = await working($, on)
  const ui = await $.ui.mount(bandAt(120))
  await ui.press({ key: 'work' })
  await clock.advance(1)
  const line = async (word: RegExp) => (await screenOf(ui)).find(one => word.test(one))
  expect(await line(/^✻/)).toMatch(/^✻ Opus 5\.5/)
  expect(await line(/shop/)).toMatch(/▸ shop +gate way +Re ad +a\.ts/)
  delete held['live:a']
  await ui.unmount()
})
