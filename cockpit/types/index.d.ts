export type UsageWindow = {
  kind: string
  percentUsed: number
  resetsAt?: string
  // how much it went up in the last reading, and when (the "↑" stays for one minute)
  rise?: number
  roseAt?: number
}

// context window usage at the last response: input tokens over the model's window size
export type ContextUsage = { tokens: number; window: number; percent: number }

export type Reading = {
  windows: UsageWindow[]
  model: string | null
  effort: string | null
  context?: ContextUsage | null
  // the window Claude Code compacts at, as /context measures it; it can be smaller than the model's
  contextLimit?: number | null
  locale?: string
}

// the model name turning into another one; step counts animation ticks
export type Morph = { from: string; to: string; step: number }

declare module 'claude-code' {
  interface PluginState {
    cockpit: { reading: Reading | null; frame: number; responding: boolean; morph: Morph | null }
  }
}
