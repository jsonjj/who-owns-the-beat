import { allocateStudio } from "../shared/domain";
import {
  STAGES,
  type Principal,
  type Room,
  type RoomView,
  type StudioView,
} from "../shared/types";
export function roomView(room: Room, p: Principal, baseUrl: string): RoomView {
  const host = p.kind === "host" || p.kind === "cohost";
  const pub = p.kind === "projector" || p.kind === "spectator";
  const index = STAGES.indexOf(room.stage);
  const listening = index >= STAGES.indexOf("listening");
  const reveal = index >= STAGES.indexOf("ownership");
  const proposals = index >= STAGES.indexOf("proposals");
  const aggregate = index >= STAGES.indexOf("aggregate");
  const compare = index >= STAGES.indexOf("comparison");
  const own = room.players.find((x) => x.id === p.playerId);
  const players = room.players.map((x) => ({
    ...x,
    alias: pub
      ? "Participant"
      : host || x.studioId === own?.studioId
        ? x.alias
        : "Participant",
    preferences: host || x.id === own?.id ? x.preferences : [],
    roles: host || x.studioId === own?.studioId || reveal ? x.roles : [],
  }));
  const studios: StudioView[] = room.studios.map((s) => {
    const same = !!own && own.studioId === s.id;
    const publisher = same && own.roles.includes("publishing");
    const view: StudioView = {
      id: s.id,
      name: s.name,
      members: s.members,
      ...(s.excludedReason ? { excludedReason: s.excludedReason } : {}),
    };
    if (host || same) {
      view.tracks = s.tracks;
      view.arrangement = s.arrangement;
      view.direction =
        host || publisher || reveal
          ? s.direction
          : ({
              title: s.direction.title,
              cover: s.direction.cover,
              mood: s.direction.mood,
            } as typeof s.direction);
      view.feedback = s.feedback;
      view.creditRequests =
        host || publisher
          ? s.creditRequests
          : s.creditRequests.filter((id) => id === own?.id);
      if (host) {
        view.drafts = s.drafts;
      }
      if (host || own?.roles.includes("remix") || room.stage === "remix") {
        view.remixCandidates = s.remixCandidates;
        view.remixPreferences = s.remixPreferences;
        view.selectedRemix = s.selectedRemix;
      }
    }
    if (s.release && (host || same || listening)) {
      const { ownerId, credit, acknowledgment, ...safe } = s.release;
      view.release =
        host || reveal ? { ...safe, ownerId, credit, acknowledgment } : safe;
    }
    if (host || same || reveal) {
      view.history = s.history;
      view.originSnapshot = s.originSnapshot;
      view.productionSnapshot = s.productionSnapshot;
      view.remixSnapshot = s.remixSnapshot;
    }
    if (s.redesign && (host || same || proposals)) {
      if (host || same) view.redesign = s.redesign;
      else {
        const r = s.redesign;
        view.redesign = {
          facilitatorId: "",
          draft: r.final || r.draft,
          approvals: [],
          requests: [],
          submitted: r.submitted,
          unresolved: r.unresolved,
          excludedReason: r.excludedReason,
          final: r.final,
          suggestions: {},
        };
      }
    }
    return view;
  });
  const afterCharts = index >= STAGES.indexOf("charts");
  const ballot = room.ballots.find((b) => b.playerId === p.playerId);
  const ownStudio = room.studios.find((s) => s.id === own?.studioId);
  const base = new URL(baseUrl);
  base.hash = `/join?code=${room.code}`;
  return {
    id: room.id,
    code: room.code,
    settings: room.settings,
    stage: room.stage,
    revision: room.revision,
    phaseEpoch: room.phaseEpoch,
    clock: room.clock,
    serverNow: Date.now(),
    players,
    studios,
    me: p,
    ...(host
      ? { helpRequests: room.helpRequests || [] }
      : own && !own.spectator
        ? {
            helpRequests: (room.helpRequests || []).filter(
              (request) => request.playerId === own.id,
            ),
          }
        : {}),
    ...(host || afterCharts ? { results: room.results } : {}),
    ...(room.aggregate && (host || aggregate)
      ? { aggregate: room.aggregate }
      : {}),
    ...(room.aggregate && (host || compare)
      ? {
          allocations: Object.fromEntries(
            room.studios.map((s) => [s.id, allocateStudio(room, s)]),
          ),
        }
      : {}),
    ...(ballot ? { ballot } : {}),
    ballotCount: room.judged ? room.judging.length : room.ballots.length,
    eligibleVoters: room.players.filter(
      (x) =>
        !x.spectator &&
        x.studioId &&
        !room.studios.find((s) => s.id === x.studioId)?.excludedReason,
    ).length,
    listeningOrder: host || listening ? room.listeningOrder : [],
    playback: room.playback,
    ...(host ? { audit: room.audit } : {}),
    joinUrl: base.toString(),
    ...(own && ownStudio ? { ownDrafts: ownStudio.drafts[own.id] || {} } : {}),
    ...(own?.roles.includes("publishing") &&
    ["release_briefing", "release"].includes(room.stage)
      ? {
          publisherRule:
            "In this fictional system, the publisher alone registers 100% ownership and receives all studio revenue. Credits are a separate choice. This is a game rule, not a real contract.",
        }
      : {}),
    judged: room.judged,
    unranked: room.unranked,
  };
}
