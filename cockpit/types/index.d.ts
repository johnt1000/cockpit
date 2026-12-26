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

// what the main conversation is doing, or how its last response ended, and since when; it drives the icon
export type Activity = { phase: 'idle' | 'working' | 'compacting' | 'done' | 'failed'; since: number }

// work that goes on beside the conversation. `task`: one of a kind only the list of background tasks tells of, as one of a server
export type JobKind = 'agent' | 'shell' | 'monitor' | 'workflow' | 'task'
// the phases of a workflow in their order, and the names its script gives its agents, as the pieces around what is filled in, with the phase of each
export type FlowPlan = { titles: string[]; names: { pieces: string[]; phase: number }[] }
// what one of those phases has had so far: its agents begun and over, since when, when the last of them was over, and the tokens of those
export type FlowPhase = { begun: number; over: number; tokens: number; since?: number; endedAt?: number }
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
  // an agent whose name is the start of what was asked of it: it is for this screen alone
  isPrivate?: boolean
  // of a workflow, and of each of its agents
  runId?: string
  // the agents of a workflow so far: begun, and over. `haltedAt`: when one was stopped, with none begun since
  // `phases`: the same for each phase of its plan, for as long as every agent has its place in one
  run?: { begun: number; over: number; haltedAt?: number; phases?: FlowPhase[] }
  // of a workflow whose script leaves no doubt about them
  plan?: FlowPlan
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
  // the artifacts Claude Code watches for the session, by the last list of background tasks: no job of it
  watches?: number
}

// what fills the context
export type LensPart = 'fixed' | 'attachments' | 'messages' | 'tools'
// `grew`: how much of it came in this response, for the one that brought most
export type Named = { name: string; tokens: number; grew?: number }
export type Lens = {
  parts: Record<LensPart, number>
  // the heaviest names inside two of the parts, heaviest first
  tops: { tools: Named[]; fixed: Named[] }
  window: number
  compactAt: number | null
  // the words of the conversation these parts already count, on the mod's own count: what is said later is told apart by it
  said?: number
  // every tool, by its own name
  calls?: Named[]
  // what each part gained since the response began
  grew?: Record<LensPart, number>
}

// the tokens each model used, one figure for each of the windows, as the sessions of this machine wrote them down
// `rise`: what the longest window gained in the latest burst of work, and `roseAt` when it last grew; told for a minute, as on the band
// `share`: its part of what this machine used of each window, by weight, from 0 to 100; with none, its part of the tokens
export type ModelSpend = { name: string; fresh: number[]; share?: number[]; rise?: number; roseAt?: number }
// `from`: when the longest window began, or when the mod began to write, if later
export type Spend = { windows: string[]; from: number; models: ModelSpend[] }

// tokens by what became of them: `fresh`, read for the first time or written by the model; `again`, what was there before and had to be sent
// anew because the cache of it was lost; `reread`, found in the cache
export type Spending = { fresh: number; again: number; reread: number }
// what one loop of requests took since that message, the conversation (`main`) or an agent. `held`: all it sent with its last request, which the
// next should find in the cache; `all`: what is new since it began, whoever wrote meanwhile; `agents`: how many it is the loop of, none for the
// conversation and for those the engine opens for itself; `isStopped`: that agent was stopped, and did not finish
export type Loop = Spending & { held?: number; all?: number; agents?: number; isStopped?: boolean }
// the last time the cache of the conversation had to be written again, how much of it, and what the person did that brought it, where it is known
export type Miss = { at: number; tokens: number; causes: string[] }
// all of it since the person's last message
export type Turns = { loops: Record<string, Loop>; miss?: Miss | null }

// a tool and what it is used on
// `isPrivate`: the target is words of the model (a description, a search), shown here and never told to other sessions
export type Doing = { tool: string; target: string; isPrivate?: boolean }
// what another open session wrote about itself, kept in $.store while it works or waits, or since its last response failed or ended unseen
// one thing another session has at work, as its rows name it: never what it is doing
export type PeerJob = {
  kind: JobKind
  // of a workflow, its name where that is a plain identifier, and empty otherwise
  label: string
  // since when it is at it, or since when it is known, where nobody saw it start
  since?: number
  isAbout?: boolean
  // what an agent runs on
  model?: string
  // of a workflow: its agents over and begun, and whether it was paused
  over?: number
  begun?: number
  isPaused?: boolean
  // of an agent of a workflow: where that workflow stands in this list
  flow?: number
}
export type Peer = {
  // when it was written
  at: number
  // the folder of its project
  name: string
  model: string | null
  // `finished`: its last response ended well with the person elsewhere, who has not been back since. Up to 0.21 the mod does not know the
  // word, and drops the line that has it
  status: 'busy' | 'waiting' | 'finished'
  // when that status began
  since: number
  // null while it thinks, and with no turn of its own
  doing: Doing | null
  // the main conversation is in a turn, and not only its agents
  isInTurn: boolean
  agents: number
  // its last response failed, and it rests since then. Told as `waiting`, which older versions of the mod know.
  failedAt?: number
  // what it waits for: a permission, or an answer. Only the kind, and never what is asked. With none, nobody knows
  asks?: 'permission' | 'answer'
  // it was the quota, used up, that stopped it, and this is when that comes back
  freeAt?: number
  // a fingerprint of the folder it is open in, which says whether two are in the same one and not which
  place?: string
  // what it has at work beside the conversation. Up to 0.24 the mod does not tell it, and does not read it
  work?: PeerJob[]
}
// a session with something for the person, by the folder of its project: what that is, and since when
export type Call = 'waiting' | 'failed' | 'finished'
export type Waiter = { name: string; since: number; call: Call }

// the rows open under the band, one kind at a time
export type Detail = { kind: 'work'; peers: Peer[] } | { kind: 'context'; lens: Lens } | { kind: 'spend'; spend: Spend }

// a short animation; every frame is worked out from startedAt, so a late or lost tick does no harm
export type Effect =
  // the model name turning into another one
  | { kind: 'model'; id: string; startedAt: number; from: string; to: string }
  // a percentage and its bar moving from one figure to another
  | { kind: 'level'; id: string; startedAt: number; from: number; to: number }
  // a light that crosses an item once: it has just turned into a warning, or its window has just reset
  | { kind: 'glint'; id: string; startedAt: number }

declare module 'claude-code' {
  interface PluginState {
    cockpit: {
      reading: Reading | null
      activity: Activity
      effects: Effect[]
      work: Work
      detail: Detail | null
      // the other sessions with something for the person: of all there are, those of the most pressing kind
      waiters: Waiter[]
      // how many other sessions work in the very folder of this one
      neighbors: number
      // turned off with /cockpit
      isOff: boolean
      // context tokens on screen while they climb ahead of the last measurement
      live: number | null
      // the hours of work of the last week, with enough of them counted
      rhythm: Rhythm | null
      // the tokens of each loop since the person's last message
      turns: Turns
      // bumped to redraw the band
      tick: number
    }
  }
}
