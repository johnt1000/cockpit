import { expect, test } from 'claude-code/testing'

import { demoFrame, demoLength } from './demo'
import { MESSAGES } from './i18n'
import { five, NOW, open, reading, ROOM, screenOf, SLOW_MS, storing, week, working } from './testing'

// What the band does no more often than it has to, and what it leaves out.

const lineOf = async (ui: any): Promise<string> => ((await screenOf(ui)).at(-1) ?? '').replace(/\u00a0/g, ' ')
const say = ($: any) => $.turn.start({ turnId: 't1', text: 'hi' })

test('once an effect is over the clock of a response is back to one step a second', { timeoutMs: SLOW_MS }, async ($, on) => {
  let looks = 0
  on('state.get', { plugin: 'cockpit', key: 'effects' }, (_: unknown, e: unknown, next: any) => {
    looks += 1
    return next(e)
  })
  storing(on)
  const { clock } = await working($, on, { context: ROOM })
  await say($)
  await reading($, [five(20), week(40)])
  await reading($, [five(40), week(40)])
  await clock.advance(3_000)
  looks = 0
  await clock.advance(10_000)
  // some looks are for a drawing
  expect(looks > 0 && looks <= 24).toBe(true)
})

test('a compaction in the middle of a turn leaves the tool before it off the band', { timeoutMs: SLOW_MS }, async ($, on) => {
  on('turn.step', async function* () {
    return { turnId: 't1', index: 0, answer: '', toolUses: [{ name: 'Bash', input: {} }], stopReason: 'tool_use', usage: null } as never
  })
  let finish = () => {}
  const gate = new Promise<void>(resolve => {
    finish = resolve
  })
  on('session.compact', async () => {
    await gate
    return { messages: [{ role: 'user', text: 'hi', toolUses: [], toolResults: [] }] } as never
  })
  const { ui, clock, step } = await open($, on, { context: ROOM })
  await say($)
  await step()
  await clock.advance(12_000)
  expect(await lineOf(ui)).toMatch(/Bash 1[12]s/)
  const compaction = $.session.compact({ trigger: 'auto', messages: [{ role: 'user', text: 'hi', toolUses: [], toolResults: [] }] } as never)
  await clock.advance(5_000)
  expect(await lineOf(ui)).toMatch(/compacting/)
  expect(await lineOf(ui)).not.toMatch(/Bash/)
  finish()
  await compaction
})

test('the scene of a response in the demo ends with its sign', () => {
  const phases: string[] = []
  for (let ms = 0; ms < demoLength(true); ms += 500) {
    const { state, caption } = demoFrame(ms, NOW, MESSAGES.en, 'en', true)
    if (caption.includes(MESSAGES.en.demo.response) && phases.at(-1) !== state.phase) phases.push(state.phase)
  }
  expect(phases).toEqual(['working', 'done'])
})
