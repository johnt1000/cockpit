export type UsageWindow = {
  kind: string
  percentUsed: number
  resetsAt?: string
  // how much it went up in the last reading, and when (the "↑" stays for one minute)
  rise?: number
  roseAt?: number
}

// context window usage at the last response: input tokens over the model's window size.
// Right after a compaction, a rewind or a resume it is an estimate, until the next response measures it.
export type ContextUsage = { tokens: number; window: number; percent: number; isEstimate?: boolean }

export type Reading = {
  windows: UsageWindow[]
  model: string | null
  effort: string | null
  context?: ContextUsage | null
  // the window Claude Code compacts at, as /context measures it; it can be smaller than the model's
  contextLimit?: number | null
  locale?: string
  // the highest alert level (70 or 90) already announced for each item
  alerted?: Record<string, number>
  // when the prompt cache expires, in $.clock.now()'s milliseconds
  cacheExpiresAt?: number | null
  // a response came with no quota window: this account has none to show
  hasNoQuota?: boolean
}

// what the main conversation is doing, and since when; it drives the icon
export type Activity = { phase: 'idle' | 'working' | 'compacting' | 'done' | 'failed'; since: number }

// a short animation; every frame is worked out from startedAt, so a late or lost tick does no harm
export type Effect =
  // the model name turning into another one
  | { kind: 'model'; id: string; startedAt: number; from: string; to: string }
  // a percentage and its bar moving from one figure to another
  | { kind: 'level'; id: string; startedAt: number; from: number; to: number }
  // an item that crossed an alert level
  | { kind: 'blink'; id: string; startedAt: number }
  // a quota window that has just reset
  | { kind: 'fresh'; id: string; startedAt: number }

declare module 'claude-code' {
  interface PluginState {
    cockpit: {
      reading: Reading | null
      activity: Activity
      effects: Effect[]
      // context tokens on screen while they climb ahead of the last measurement
      live: number | null
      // bumped to redraw the band
      tick: number
    }
  }
}
