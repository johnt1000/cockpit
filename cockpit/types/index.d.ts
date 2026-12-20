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

// the last quota reading of any open session, kept in $.store
export type SharedQuota = { at: number; windows: { kind: string; percentUsed: number; resetsAt?: string }[] }

export type Reading = {
  windows: UsageWindow[]
  model: string | null
  effort: string | null
  context?: ContextUsage | null
  // the window Claude Code compacts at, as /context measures it; it can be smaller than the model's
  contextLimit?: number | null
  // the token count automatic compaction runs at; null when it is off
  compactAt?: number | null
  // the exact total at the end of the last turn, and how much that turn added
  endedAt?: number | null
  growth?: number | null
  locale?: string
  // the highest alert level (70 or 90) already announced for each item
  alerted?: Record<string, number>
  // when the prompt cache expires, in $.clock.now()'s milliseconds
  cacheExpiresAt?: number | null
  // what a request would cache again once it expires, and the same figure after it did
  recacheTokens?: number | null
  coldTokens?: number | null
  // when the quota on show was read, by this session or by another one
  readAt?: number
  // a response came with no quota window: this account has none to show
  hasNoQuota?: boolean
}

// what the main conversation is doing, and since when; it drives the icon
export type Activity = { phase: 'idle' | 'working' | 'compacting' | 'done' | 'failed'; since: number }

// work handed to agents (the Agent tool, a workflow), from the first one started until the session rests
export type Crew = {
  since: number
  // every agent started, and the ones in a turn now
  known: string[]
  running: string[]
  // the quota when it began, to tell how much it went up meanwhile
  from: UsageWindow[]
}

// the band turned over: what filled the context at that moment
export type LensPart = 'fixed' | 'attachments' | 'messages' | 'tools'
export type Lens = {
  openedAt: number
  parts: Record<LensPart, number>
  // the tool that takes the most
  top: { name: string; tokens: number } | null
  window: number
  compactAt: number | null
}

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
      crew: Crew | null
      lens: Lens | null
      // turned off with /cockpit
      isOff: boolean
      // context tokens on screen while they climb ahead of the last measurement
      live: number | null
      // bumped to redraw the band
      tick: number
    }
  }
}
