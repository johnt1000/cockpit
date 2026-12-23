import type { EngineInterface } from 'claude-code'

// Whether the person is at this terminal. Not every one says.
export async function focusOf($: EngineInterface): Promise<'focused' | 'blurred' | 'unknown'> {
  try {
    return (await $.state.get({ plugin: 'engine', key: 'focus' })).value ?? 'unknown'
  } catch {
    return 'unknown'
  }
}
