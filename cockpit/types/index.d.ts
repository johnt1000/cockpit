export type UsageWindow = {
  kind: string
  percentUsed: number
  resetsAt?: string
  // how much it went up in the last reading, and when (the "↑" stays for one minute)
  rise?: number
  roseAt?: number
  // nobody read this figure: the window was over by the clock, at `resetWas`
  isAssumed?: boolean
  resetWas?: string
  // the last readings of a window that can run out in a burst, oldest first
  recent?: Seen[]
}

// what a window stood at, and when
export type Seen = { at: number; percent: number }

// the ten-minute slots of the last week in which some session of this machine made a request, and since when they are counted.
// `trail`: what the week stood at over the last day, as any session read it, oldest first
export type Rhythm = { since: number; slots: number[]; trail?: Seen[] }

// context window usage at the last response: input tokens over the model's window size.
// Right after a compaction, a rewind or a resume it is an estimate, until the next response measures it.
export type ContextUsage = { tokens: number; window: number; percent: number; isEstimate?: boolean }

// the last quota reading of any open session, kept in $.store
// `isDated`: `at` is when the figures were read. Up to 0.15.0 nothing says so, and before that version it could be any later moment.
export type SharedQuota = { at: number; isDated?: true; windows: Pick<UsageWindow, 'kind' | 'percentUsed' | 'resetsAt' | 'isAssumed' | 'resetWas'>[] }

// a level of a quota window that some session already told the person about, kept in $.store until the window resets
export type Told = { kind: string; resetsAt: string; level: number }

// a wake-up of the session: when, and whether it comes again after that. What it brings is not kept.
// `isLoop`: the next turn of a loop that paces itself, which the person cancels with Esc. `schedule`: of one that repeats, by which its next
// time is known when no list comes.
export type Wake = { at: number; isRecurring?: boolean; isLoop?: boolean; schedule?: string }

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
  // what the last few turns added, oldest first: how many more fit goes by them
  growths?: number[]
  // what the last request left in the prompt cache: the rest of the context goes out for the first time with the next one
  cached?: number | null
  // the size of the window before the last change of it, and when that was
  windowWas?: { size: number; at: number } | null
  // the setting is `opusplan` and plan mode is on, as Claude Code told of it
  isPlanOn?: boolean
  locale?: string
  // the alert level each item stands at: 70, 80 for a window on course to run out, 90
  alerted?: Record<string, number>
  // when the prompt cache expires, in $.clock.now()'s milliseconds
  cacheExpiresAt?: number | null
  // how long before that the countdown starts
  cacheCountMs?: number
  // what a request would cache again once it expires, and the same figure after it did
  recacheTokens?: number | null
  coldTokens?: number | null
  // the model that wrote that cache: the one the last request of the conversation went to
  cachedBy?: string | null
  // the models the next message can go to, as of one chosen since the last; a bare family, as `sonnet`, stands for every version of it
  switchedTo?: string[] | null
  // when the quota on show was read, by this session or by another one
  readAt?: number
  // a response came with no quota window: this account has none to show
  hasNoQuota?: boolean
  // what another session read last, shown until this one has a figure of its own. It may be of another account.
  lastKnown?: SharedQuota | null
  // what the first message of a conversation brought back caches again, as Claude Code says when it resumes
  resumedTokens?: number | null
  // the wake-ups this session has scheduled for itself, the next one first
  wakes?: Wake[]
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
  // since when it has been known, for one of those
  seenAt?: number
  // what an agent runs on
  model?: string
  // of a workflow, and of each of its agents
  runId?: string
  // the agents of a workflow so far: begun, and over
  run?: { begun: number; over: number }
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
  // what each part gained since the rows were last looked at
  grew?: Record<LensPart, number>
}

// the tokens each model used, one figure for each of the windows, as the sessions of this machine wrote them down
// `rise`: what the longest window gained in the latest burst of work, and `roseAt` when it last grew; told for a minute, as on the band
// `share`: its part of what this machine used of each window, by weight, from 0 to 100; with none, its part of the tokens
export type ModelSpend = { name: string; fresh: number[]; share?: number[]; rise?: number; roseAt?: number }
// `from`: when the longest window began, or when the mod began to write, if later
// `mine`: the part of this session in what this machine used of the 5-hour window, by weight, from 0 to 100; null with nothing used
export type Spend = { windows: string[]; from: number; models: ModelSpend[]; mine?: number | null }

// a tool and what it is used on
// `isPrivate`: the target is words of the model (a description, a search), shown here and never told to other sessions
export type Doing = { tool: string; target: string; isPrivate?: boolean }
// what another open session wrote about itself, kept in $.store while it works or waits, or since its last response failed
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
  // its last response failed, and it rests since then. Told as `waiting`, which older versions of the mod know.
  failedAt?: number
  // it was the quota, used up, that stopped it, and this is when that comes back
  freeAt?: number
  // a fingerprint of the folder it is open in, which says whether two are in the same one and not which
  place?: string
}
// a session stopped until the person acts, by the folder of its project, and since when
export type Waiter = { name: string; since: number }

// the rows open under the band, one kind at a time
export type Detail = { kind: 'work'; peers: Peer[] } | { kind: 'context'; lens: Lens } | { kind: 'spend'; spend: Spend }

// a short animation; every frame is worked out from startedAt, so a late or lost tick does no harm
export type Effect =
  // the model name turning into another one
  | { kind: 'model'; id: string; startedAt: number; from: string; to: string }
  // a percentage and its bar moving from one figure to another
  | { kind: 'level'; id: string; startedAt: number; from: number; to: number }
  // a light that crosses an item once: it has just turned into a warning
  | { kind: 'glint'; id: string; startedAt: number }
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
      // the other sessions stopped until the person acts, by the folder of their project
      waiters: Waiter[]
      // how many other sessions work in the very folder of this one
      neighbors: number
      // turned off with /cockpit
      isOff: boolean
      // context tokens on screen while they climb ahead of the last measurement
      live: number | null
      // the hours of work of the last week, with enough of them counted
      rhythm: Rhythm | null
      // bumped to redraw the band
      tick: number
    }
  }
}
