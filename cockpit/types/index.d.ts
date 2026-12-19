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
  locale?: string
}

declare module 'claude-code' {
  interface PluginState {
    cockpit: { reading: Reading | null; frame: number; responding: boolean }
  }
}
