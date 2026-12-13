export const ROLES = [
  "melody",
  "drums",
  "bass",
  "harmony",
  "remix",
  "publishing",
] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_NAMES: Record<Role, string> = {
  melody: "Originator",
  drums: "Beatmaker",
  bass: "Producer",
  harmony: "Harmony Artist",
  remix: "Remixer",
  publishing: "Publisher",
};
export const STAGES = [
  "lobby",
  "orientation",
  "origin_briefing",
  "origin",
  "production_briefing",
  "production",
  "remix_briefing",
  "remix",
  "release_briefing",
  "release",
  "listening",
  "voting_briefing",
  "voting",
  "vote_closed",
  "charts",
  "ownership",
  "history",
  "redesign_briefing",
  "redesign",
  "proposals",
  "aggregate",
  "comparison",
  "closing",
  "ended",
] as const;
export type Stage = (typeof STAGES)[number];
export type TrackKind = "melody" | "drums" | "bass" | "harmony";
export interface Note {
  step: number;
  pitch: number;
  length: number;
  velocity: number;
}
export interface Track {
  kind: TrackKind;
  instrument: string;
  notes: Note[];
  volume: number;
  revision: number;
}
export interface Arrangement {
  sections: {
    tracks: Record<TrackKind, boolean>;
    volumes: Record<TrackKind, number>;
  }[];
  effect: "dry" | "space" | "echo";
  revision: number;
}
export interface Music {
  tracks: Record<TrackKind, Track>;
  arrangement: Arrangement;
  seed: number;
}
export interface Contribution {
  id: string;
  playerId: string | "system";
  role: Role;
  action: string;
  at: number;
  revision: number;
  snapshot?: Music;
}
export interface Player {
  id: string;
  alias: string;
  studioId: string | null;
  roles: Role[];
  preferences: Role[];
  ready: boolean;
  spectator: boolean;
  connected: boolean;
  acknowledged: boolean;
}
export interface Release {
  id: string;
  title: string;
  studioName: string;
  cover: number;
  mood: string;
  credit: "publisher" | "studio" | "contributors";
  acknowledgment: string;
  ownerId: string;
  music: Music;
  lockedAt: number;
}
export type Shares = Record<Role, number>;
export type ControlShares = Shares & { common: number };
export interface Proposal {
  revenue: Shares;
  control: ControlShares;
  credits: Role[];
  community: boolean;
  access: "permission" | "attribution" | "open";
  rationale: string;
  revision: number;
}
export interface Redesign {
  facilitatorId: string;
  draft: Proposal;
  approvals: string[];
  requests: string[];
  submitted: boolean;
  unresolved: boolean;
  excludedReason?: string;
  final?: Proposal;
  suggestions: Record<string, Proposal>;
}
export interface Studio {
  id: string;
  name: string;
  members: string[];
  tracks: Record<TrackKind, Track>;
  arrangement: Arrangement;
  remixCandidates: Arrangement[];
  remixPreferences: Record<string, number>;
  selectedRemix: number;
  drafts: Record<string, Partial<Record<TrackKind, Track>>>;
  direction: {
    title: string;
    cover: number;
    mood: string;
    credit: Release["credit"];
    acknowledgment: string;
  };
  release?: Release;
  history: Contribution[];
  originSnapshot?: Music;
  productionSnapshot?: Music;
  remixSnapshot?: Music;
  redesign?: Redesign;
  feedback: { id: string; playerId: string; text: string; at: number }[];
  creditRequests: string[];
  excludedReason?: string;
}
export interface Ballot {
  playerId: string;
  studioId: string;
  first: string;
  second: string;
}
export interface Result {
  studioId: string;
  rank: number;
  score: { num: string; den: string };
  rawPoints: number;
  prizeCents: number;
  missingSourceStudios: string[];
}
export interface Aggregate {
  revenue: Shares;
  control: ControlShares;
  creditPercent: Shares;
  credits: Role[];
  communityPercent: number;
  community: boolean;
  access: Record<Proposal["access"], number>;
  count: number;
  excluded: string[];
  rawRevenue: Shares;
  rawControl: ControlShares;
}
export interface Allocation {
  playerId: string;
  roles: Role[];
  beforeCents: number;
  afterCents: number;
  beforeControl: number;
  afterControl: number;
  beforeCredit: boolean;
  afterCredit: boolean;
}
export interface Settings {
  name: string;
  formation: "self" | "auto" | "manual";
  roles: "random" | "preferences" | "manual";
  creationMinutes: 4 | 6 | 8 | 10;
  prizes: number[];
  personalListening: boolean;
  listeningRepeats: 1 | 2;
  maxPlayers: number;
}
export interface Clock {
  deadline: number | null;
  paused: boolean;
  remainingMs: number | null;
}
export interface Audit {
  at: number;
  actor: string;
  action: string;
  reason?: string;
}
export interface Room {
  helpRequests?: { playerId: string; at: number }[];
  joinBaseUrl?: string;
  id: string;
  code: string;
  settings: Settings;
  stage: Stage;
  revision: number;
  phaseEpoch: number;
  clock: Clock;
  players: Player[];
  studios: Studio[];
  ballots: Ballot[];
  judging: Ballot[];
  judged: boolean;
  unranked: boolean;
  results: Result[];
  aggregate?: Aggregate;
  listeningOrder: string[];
  playback: {
    studioId: string | null;
    status: "stopped" | "playing" | "paused";
    startedAt: number;
    position: number;
    outputId: string | null;
    generation: number;
  };
  audit: Audit[];
  createdAt: number;
  updatedAt: number;
  closedAt?: number;
  balanceUndo?: { players: Player[]; studios: Studio[] };
}
export type PrincipalKind =
  "host" | "cohost" | "player" | "spectator" | "projector";
export interface Principal {
  id: string;
  kind: PrincipalKind;
  roomId: string;
  playerId?: string;
}
export interface StudioView {
  id: string;
  name: string;
  members: string[];
  tracks?: Studio["tracks"];
  arrangement?: Arrangement;
  drafts?: Studio["drafts"];
  direction?: Studio["direction"];
  release?: Omit<Release, "ownerId" | "credit" | "acknowledgment"> &
    Partial<Pick<Release, "ownerId" | "credit" | "acknowledgment">>;
  history?: Contribution[];
  originSnapshot?: Music;
  productionSnapshot?: Music;
  remixSnapshot?: Music;
  remixCandidates?: Arrangement[];
  remixPreferences?: Record<string, number>;
  selectedRemix?: number;
  redesign?: Redesign;
  feedback?: Studio["feedback"];
  creditRequests?: string[];
  excludedReason?: string;
}
export interface RoomView {
  practiceVisited?: Stage[];
  helpRequests?: { playerId: string; at: number }[];
  audioDevices?: {
    id: string;
    label: string;
    kind: "host" | "cohost" | "projector";
  }[];
  id: string;
  code: string;
  settings: Settings;
  stage: Stage;
  revision: number;
  phaseEpoch: number;
  clock: Clock;
  serverNow: number;
  players: Player[];
  studios: StudioView[];
  me: Principal;
  results?: Result[];
  aggregate?: Aggregate;
  allocations?: Record<string, Allocation[]>;
  ballot?: Ballot;
  ballotCount: number;
  eligibleVoters: number;
  listeningOrder: string[];
  playback: Room["playback"];
  audit?: Audit[];
  joinUrl: string;
  ownDrafts?: Partial<Record<TrackKind, Track>>;
  publisherRule?: string;
  balance?: BalancePlan;
  judged: boolean;
  unranked: boolean;
}
export interface BalancePlan {
  teams: { id: string; name: string; members: string[] }[];
  moves: {
    playerId: string;
    from: string | null;
    to: string;
    reason: string;
  }[];
  feasible: boolean;
  reason?: string;
  revision: number;
}
export interface Command {
  id: string;
  type: string;
  phaseEpoch: number;
  entityRevision?: number;
  payload: Record<string, unknown>;
}
export interface Ack {
  ok: boolean;
  error?: string;
  code?: string;
  revision?: number;
  data?: unknown;
}
export interface Session {
  token: string;
  roomId: string;
  code: string;
  kind: PrincipalKind;
  playerId?: string;
}
