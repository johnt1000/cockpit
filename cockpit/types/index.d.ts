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

// a level of a quota window that some session already told the person about, kept in $.store until the window resets
export type Told = { kind: string; resetsAt: string; level: number }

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

// work that goes on beside the conversation
export type JobKind = 'agent' | 'shell' | 'monitor' | 'workflow'
export type Job = {
  // the agent's id, or the task id of a shell, a monitor or a workflow
  id: string
  kind: JobKind
  label: string
  // null when only the list of background tasks told of it
  startedAt: number | null
  // what an agent runs on
  model?: string
  // an agent of a workflow
  runId?: string
  // the agent that started it, when one did
  parentId?: string
}
// work that is over: when it ended, how long it took, and the tokens of an agent
export type Ended = { id: string; kind: JobKind; label: string; at: number; model?: string; ms?: number; tokens?: number }
export type Work = {
  jobs: Job[]
  // since the person's last message, newest first
  failed: Ended[]
  // what finished well a moment ago, newest first
  done?: Ended[]
  // the quota when the first agent began, to tell how much it went up meanwhile; null with no agents
  from: UsageWindow[] | null
  // when the agents now at work began
  since: number
}

// what fills the context
export type LensPart = 'fixed' | 'attachments' | 'messages' | 'tools'
export type Named = { name: string; tokens: number }
export type Lens = {
  parts: Record<LensPart, number>
  // the heaviest names inside two of the parts, heaviest first
  tops: { tools: Named[]; fixed: Named[] }
  window: number
  compactAt: number | null
  // the words of the conversation these parts already count, on the mod's own count: what is said later is told apart by it
  said?: number
}

// the tokens each model used, one figure for each of the windows, as the sessions of this machine wrote them down
// `rise`: what the longest window gained in the latest burst of work, and `roseAt` when it last grew; told for a minute, as on the band
export type ModelSpend = { name: string; fresh: number[]; rise?: number; roseAt?: number }
// `from`: when the longest window began, or when the mod began to write, if later
export type Spend = { windows: string[]; from: number; models: ModelSpend[] }

// a tool and what it is used on
// `isPrivate`: the target is words of the model (a description, a search), shown here and never told to other sessions
export type Doing = { tool: string; target: string; isPrivate?: boolean }
// what another open session wrote about itself, kept in $.store while it works or waits
export type Peer = {
  // when it was written
  at: number
  // the folder of its project
  name: string
  model: string | null
  status: 'busy' | 'waiting'
  // when that status began
  since: number
  // null while it thinks, and with no turn of its own
  doing: Doing | null
  // the main conversation is in a turn, and not only its agents
  isInTurn: boolean
  agents: number
}

// the rows open under the band, one kind at a time
export type Detail = { kind: 'work'; peers: Peer[] } | { kind: 'context'; lens: Lens } | { kind: 'spend'; spend: Spend }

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
      work: Work
      detail: Detail | null
      // how many other sessions wait for the person
      waiting: number
      // turned off with /cockpit
      isOff: boolean
      // context tokens on screen while they climb ahead of the last measurement
      live: number | null
      // bumped to redraw the band
      tick: number
    }
  }
}
