import { randomId } from "../shared/id";
import { z } from "zod";
import {
  initialMusic,
  roleAssignments,
  balanceTeams,
  scoreRoom,
  aggregateProposals,
  presetProposal,
  validateProposal,
  durationFor,
  stageNext,
} from "../shared/domain";
import {
  ROLES,
  type Ack,
  type Command,
  type Music,
  type Player,
  type Principal,
  type Role,
  type Room,
  type Settings,
  type Studio,
  type TrackKind,
} from "../shared/types";
import {
  arrangementSchema,
  name,
  settingsSchema,
  shortText,
  validTrack,
} from "./validation";
const uid = () => randomId();
const clone = <T>(v: T): T => structuredClone(v);
export function newRoom(input: Partial<Settings> = {}): Room {
  const settings = settingsSchema.parse(input);
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const now = Date.now();
  return {
    id: uid(),
    code: Array.from(bytes, (b) => alphabet[b % alphabet.length]).join(""),
    settings,
    stage: "lobby",
    revision: 0,
    phaseEpoch: 0,
    clock: { deadline: null, paused: false, remainingMs: null },
    players: [],
    studios: [],
    ballots: [],
    judging: [],
    judged: false,
    unranked: false,
    results: [],
    listeningOrder: [],
    playback: {
      studioId: null,
      status: "stopped",
      startedAt: 0,
      position: 0,
      outputId: null,
      generation: 0,
    },
    audit: [],
    createdAt: now,
    updatedAt: now,
  };
}
export function newStudio(studioName: string): Studio {
  const music = initialMusic(Date.now() % 2147483647);
  for (const track of Object.values(music.tracks)) track.notes = [];
  return {
    id: uid(),
    name: name.parse(studioName),
    members: [],
    tracks: music.tracks,
    arrangement: music.arrangement,
    remixCandidates: [clone(music.arrangement), clone(music.arrangement)],
    remixPreferences: {},
    selectedRemix: 0,
    drafts: {},
    direction: {
      title: "Untitled beat",
      cover: 0,
      mood: "Together",
      credit: "studio",
      acknowledgment: "",
    },
    history: [],
    feedback: [],
    creditRequests: [],
  };
}
export function addPlayer(
  room: Room,
  alias: string,
  preferences: Role[] = [],
  spectator = false,
): Player {
  if (room.players.length >= room.settings.maxPlayers)
    throw new Error("This room is full. Ask the host for help.");
  if (room.stage === "ended") throw new Error("This workshop has ended.");
  const p: Player = {
    id: uid(),
    alias: name.parse(alias),
    preferences,
    studioId: null,
    roles: [],
    ready: false,
    spectator: spectator || room.stage !== "lobby",
    connected: false,
    acknowledged: false,
  };
  room.players.push(p);
  return p;
}
export function musicOf(s: Studio): Music {
  return {
    tracks: clone(s.tracks),
    arrangement: clone(s.arrangement),
    seed: parseInt(s.id.replace(/-/g, "").slice(0, 7), 16) || 1,
  };
}
function requireThat(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function audit(room: Room, p: Principal, action: string, reason?: string) {
  room.audit.push({
    at: Date.now(),
    actor: p.playerId || p.kind,
    action,
    ...(reason ? { reason } : {}),
  });
}
function studioFor(room: Room, p: Principal) {
  const player = room.players.find((x) => x.id === p.playerId);
  const studio = room.studios.find((x) => x.id === player?.studioId);
  requireThat(
    player && studio && !player.spectator,
    "Join a studio before using this control.",
  );
  return { player, studio };
}
function hostOnly(p: Principal) {
  requireThat(
    p.kind === "host" || p.kind === "cohost",
    "Only the host or co-host can do this.",
  );
}
function active(room: Room, stages: string[]) {
  requireThat(
    stages.includes(room.stage),
    "This control is locked in the current phase.",
  );
  requireThat(
    !room.clock.paused,
    "The host paused the activity. Your draft is safe; resume when the host continues.",
  );
}
function lobby(room: Room) {
  requireThat(
    room.stage === "lobby",
    "Teams are locked. Ask the host for a replacement.",
  );
}
function record(
  room: Room,
  p: Principal,
  s: Studio,
  role: Role,
  action: string,
  snapshot = true,
) {
  s.history.push({
    id: uid(),
    playerId: p.playerId || "system",
    role,
    action,
    at: Date.now(),
    revision: room.revision + 1,
    ...(snapshot ? { snapshot: musicOf(s) } : {}),
  });
}
function move(room: Room, pid: string, sid: string | null) {
  const p = room.players.find((p) => p.id === pid);
  requireThat(p && !p.spectator, "Choose an eligible participant.");
  const target = room.studios.find((s) => s.id === sid);
  if (sid)
    requireThat(
      target && target.members.length < 6,
      "This studio is full (maximum six).",
    );
  for (const s of room.studios) s.members = s.members.filter((x) => x !== pid);
  if (target) target.members.push(pid);
  p.studioId = sid;
  p.ready = false;
}
function validRoster(room: Room) {
  const participants = room.players.filter((p) => !p.spectator);
  requireThat(
    participants.length >= 4,
    "Live studios need four to six people. Use practice for fewer than four.",
  );
  requireThat(
    participants.every((p) => p.studioId),
    "Assign all competing participants to a valid studio, or mark them as spectators.",
  );
  const teams = room.studios.filter((s) => s.members.length);
  requireThat(
    teams.every((s) => s.members.length >= 4 && s.members.length <= 6),
    "Every competing studio needs four to six people. Use Make Teams Fair to preview a valid lineup.",
  );
  requireThat(teams.length > 0, "Create a studio first.");
}
function validRoles(room: Room) {
  for (const s of room.studios) {
    if (!s.members.length) continue;
    const ps = room.players.filter((p) => s.members.includes(p.id));
    requireThat(
      ROLES.every((r) => ps.filter((p) => p.roles.includes(r)).length === 1),
      "Assign each of the six responsibilities exactly once.",
    );
    requireThat(
      ps.every(
        (p) =>
          p.roles.length > 0 &&
          (!p.roles.includes("publishing") || p.roles.length === 1),
      ),
      "Every person needs a responsibility; publisher must be separate from creative roles.",
    );
    const sizes = ps
      .map((p) => p.roles.length)
      .sort()
      .join(",");
    const expected =
      ps.length === 4
        ? "1,1,1,3"
        : ps.length === 5
          ? "1,1,1,1,2"
          : "1,1,1,1,1,1";
    requireThat(
      sizes === expected,
      "Use the required responsibility combinations for this studio size.",
    );
    for (const p of ps) {
      if (p.roles.length === 3)
        requireThat(
          ["bass", "harmony", "remix"].every((r) =>
            p.roles.includes(r as Role),
          ),
          "Four-person studios combine bass, harmony, and remix.",
        );
      if (p.roles.length === 2)
        requireThat(
          p.roles.includes("bass") && p.roles.includes("harmony"),
          "Five-person studios combine bass and harmony.",
        );
    }
  }
}
function setPhase(room: Room, next: Room["stage"]) {
  room.stage = next;
  room.phaseEpoch++;
  const d = durationFor(next, room.settings.creationMinutes);
  room.clock = {
    deadline: d === null ? null : Date.now() + d,
    paused: false,
    remainingMs: null,
  };
  for (const p of room.players) {
    p.ready = false;
    p.acknowledged = false;
  }
  room.playback.status = "stopped";
  room.playback.position = 0;
  room.playback.generation++;
}
function fallbackTracks(room: Room, p: Principal, reason: string) {
  for (const s of room.studios) {
    if (!s.members.length) continue;
    const fallback = initialMusic(musicOf(s).seed);
    for (const kind of ["melody", "drums", "bass", "harmony"] as TrackKind[]) {
      if (room.stage === "origin" && kind !== "melody") continue;
      if (!s.tracks[kind].notes.length) {
        const owner = room.players.find(
          (p) => s.members.includes(p.id) && p.roles.includes(kind),
        );
        const draft = owner && s.drafts[owner.id]?.[kind];
        if (owner && draft?.notes.length) {
          s.tracks[kind] = {
            ...clone(draft),
            revision: s.tracks[kind].revision + 1,
          };
          s.history.push({
            id: uid(),
            playerId: owner.id,
            role: kind,
            action: "Host saved last valid private draft",
            at: Date.now(),
            revision: room.revision + 1,
            snapshot: musicOf(s),
          });
        } else {
          s.tracks[kind] = {
            ...clone(fallback.tracks[kind]),
            revision: s.tracks[kind].revision + 1,
          };
          s.history.push({
            id: uid(),
            playerId: "system",
            role: kind,
            action: `Original starter fallback: ${reason}`,
            at: Date.now(),
            revision: room.revision + 1,
            snapshot: musicOf(s),
          });
        }
      }
    }
    if (room.stage === "origin" && !s.originSnapshot)
      s.originSnapshot = musicOf(s);
    if (room.stage === "production") s.productionSnapshot = musicOf(s);
  }
  audit(room, p, "Closed with confirmed missing-work recovery", reason);
}
function ensureAudible(s: Studio) {
  requireThat(
    s.arrangement.sections.some((sec) =>
      (Object.keys(sec.tracks) as TrackKind[]).some(
        (k) =>
          sec.tracks[k] &&
          sec.volumes[k] > 0 &&
          s.tracks[k].volume > 0 &&
          s.tracks[k].notes.length > 0,
      ),
    ),
    "This arrangement is silent. Include at least one audible track.",
  );
}
function publish(room: Room, p: Principal, s: Studio, reason?: string) {
  requireThat(!s.release, "This studio already published its release.");
  ensureAudible(s);
  const owner = room.players.find(
    (p) => s.members.includes(p.id) && p.roles.includes("publishing"),
  );
  requireThat(owner, "Assign a publisher first.");
  s.release = {
    id: uid(),
    title: s.direction.title,
    studioName: s.name,
    cover: s.direction.cover,
    mood: s.direction.mood,
    credit: s.direction.credit,
    acknowledgment: s.direction.acknowledgment,
    ownerId: owner.id,
    music: musicOf(s),
    lockedAt: Date.now(),
  };
  record(
    room,
    p,
    s,
    "publishing",
    reason
      ? `Host published on behalf of assigned publisher: ${reason}`
      : "Published fictional release",
  );
}
function next(room: Room, p: Principal, data: Record<string, unknown>) {
  hostOnly(p);
  requireThat(room.stage !== "ended", "This room has ended.");
  const confirmed = data.confirm === true;
  const reason = shortText.parse(data.reason || "Host confirmed phase closure");
  const practice = (room as Room & { practice?: boolean }).practice;
  if (room.stage === "lobby") {
    if (!practice) validRoster(room);
    room.studios = room.studios.filter((s) => s.members.length);
    if (!practice) {
      if (room.settings.roles !== "manual") {
        for (const s of room.studios) {
          const ps = room.players.filter((p) => s.members.includes(p.id));
          const roles = roleAssignments(
            ps,
            room.settings.roles,
            musicOf(s).seed,
          );
          for (const player of ps) player.roles = roles[player.id];
        }
      }
      validRoles(room);
    }
    room.unranked = room.studios.length < 2;
    room.judged = room.studios.length === 2;
  }
  if (["origin", "production"].includes(room.stage)) {
    const missing = room.studios.some((s) =>
      (room.stage === "origin"
        ? ["melody"]
        : ["melody", "drums", "bass", "harmony"]
      ).some((k) => !s.tracks[k as TrackKind].notes.length),
    );
    requireThat(
      !missing || confirmed,
      "Some required tracks are missing. Confirm closure to save valid drafts or use clearly attributed original starters.",
    );
    if (missing) fallbackTracks(room, p, reason);
    for (const s of room.studios) {
      if (room.stage === "origin" && !s.originSnapshot)
        s.originSnapshot = musicOf(s);
      if (room.stage === "production") s.productionSnapshot = musicOf(s);
    }
  }
  if (room.stage === "remix") {
    for (const s of room.studios) {
      try {
        ensureAudible(s);
      } catch {
        requireThat(
          confirmed,
          "A studio has an all-muted remix. Confirm an original full-mix fallback or let them fix it.",
        );
        s.arrangement = clone(initialMusic().arrangement);
        s.history.push({
          id: uid(),
          playerId: "system",
          role: "remix",
          action: `Full-mix fallback: ${reason}`,
          at: Date.now(),
          revision: room.revision + 1,
          snapshot: musicOf(s),
        });
      }
      s.remixSnapshot = musicOf(s);
    }
  }
  if (room.stage === "release") {
    const missing = room.studios.filter((s) => !s.release);
    requireThat(
      !missing.length || confirmed,
      "Some releases are unpublished. Confirm publishing on behalf of the recorded publishers, or extend.",
    );
    for (const s of missing) publish(room, p, s, reason);
    const seed = room.createdAt % 2147483647;
    room.listeningOrder = room.studios
      .filter((s) => s.release && !s.excludedReason)
      .map((s) => s.id)
      .sort((a, b) => seededOrder(a, seed) - seededOrder(b, seed));
    requireThat(room.listeningOrder.length > 0, "No playable releases.");
  }
  if (room.stage === "listening") {
    requireThat(
      room.listeningOrder.length > 0,
      "No valid release is available.",
    );
  }
  if (room.stage === "voting") {
    const eligible = room.players.filter(
      (p) =>
        !p.spectator &&
        p.studioId &&
        room.studios.some((s) => s.id === p.studioId && !s.excludedReason),
    );
    const missing = eligible.length - room.ballots.length;
    requireThat(
      room.unranked || room.judged || missing === 0 || confirmed,
      `${missing} ballots are missing. Extend or explicitly confirm excluding missing ballots.`,
    );
    requireThat(
      room.unranked ||
        (room.judged ? room.judging.length > 0 : room.ballots.length > 0),
      "No valid ballots. Choose unranked mode or ask the authorized judges to vote.",
    );
    room.results = scoreRoom(room);
    requireThat(
      room.unranked || room.results.some((r) => r.rank > 0),
      "There is not enough independent voting data. Collect ballots from another studio, or choose judging/unranked mode.",
    );
  }
  if (room.stage === "history") {
    for (const s of room.studios) {
      if (s.redesign) continue;
      const ps = room.players.filter((p) => s.members.includes(p.id));
      const candidates = ps.filter((p) => !p.roles.includes("publishing"));
      const facilitator =
        candidates[
          seededOrder(s.id, room.createdAt) % Math.max(candidates.length, 1)
        ] || ps[0];
      s.redesign = {
        facilitatorId: facilitator.id,
        draft: presetProposal("equal-role", ps),
        approvals: [],
        requests: [],
        submitted: false,
        unresolved: false,
        suggestions: {},
      };
    }
  }
  if (room.stage === "redesign") {
    const missing = room.studios.filter(
      (s) => !s.redesign?.submitted && !s.redesign?.excludedReason,
    );
    requireThat(
      !missing.length,
      "Studios have not submitted. Extend, explicitly include an unresolved draft, or exclude each missing proposal with a reason.",
    );
    for (const s of room.studios) {
      const r = s.redesign;
      if (r?.submitted) r.final = clone(validateProposal(r.draft));
    }
  }
  if (room.stage === "proposals") {
    const aggregate = aggregateProposals(room.studios);
    requireThat(
      aggregate,
      "No submitted proposals. Return to redesign, or close the session.",
    );
    room.aggregate = aggregate;
  }
  setPhase(room, stageNext(room.stage));
  audit(room, p, `Advanced to ${room.stage}`, reason);
  if ((room.stage as string) === "ended") room.closedAt = Date.now();
}
function seededOrder(s: string, seed: number) {
  let h = seed >>> 0;
  for (const ch of s) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0;
  return h;
}
export function mutateRoom(room: Room, p: Principal, command: Command): Ack {
  requireThat(p.roomId === room.id, "This session belongs to another room.");
  requireThat(
    !["projector", "spectator"].includes(p.kind),
    "This is a read-only session.",
  );
  requireThat(
    command.phaseEpoch === room.phaseEpoch,
    "The phase changed. Review the current screen and try again.",
  );
  const data = command.payload;
  let result: unknown;
  switch (command.type) {
    case "studio.create": {
      lobby(room);
      if (p.kind !== "host" && p.kind !== "cohost")
        requireThat(
          room.settings.formation === "self",
          "The host is assigning studios.",
        );
      requireThat(room.studios.length < 30, "Maximum studio count reached.");
      const s = newStudio(name.parse(data.name));
      room.studios.push(s);
      if (p.kind === "player" && p.playerId) move(room, p.playerId, s.id);
      break;
    }
    case "studio.rename": {
      hostOnly(p);
      lobby(room);
      const s = room.studios.find((s) => s.id === data.studioId);
      requireThat(s, "Studio not found.");
      s.name = name.parse(data.name);
      break;
    }
    case "studio.remove": {
      hostOnly(p);
      lobby(room);
      const s = room.studios.find((s) => s.id === data.studioId);
      requireThat(s && !s.members.length, "Only empty studios can be removed.");
      room.studios = room.studios.filter((x) => x !== s);
      break;
    }
    case "studio.join": {
      lobby(room);
      requireThat(
        p.kind === "player" && p.playerId,
        "Spectators cannot join competing studios.",
      );
      requireThat(
        room.settings.formation === "self",
        "Ask the host to assign your studio.",
      );
      const player = room.players.find((x) => x.id === p.playerId);
      if (player?.studioId === data.studioId) break;
      move(room, p.playerId, z.string().parse(data.studioId));
      break;
    }
    case "player.move": {
      hostOnly(p);
      lobby(room);
      move(
        room,
        z.string().parse(data.playerId),
        data.studioId === null ? null : z.string().parse(data.studioId),
      );
      break;
    }
    case "player.spectate": {
      hostOnly(p);
      lobby(room);
      const player = room.players.find((x) => x.id === data.playerId);
      requireThat(player, "Participant not found.");
      for (const s of room.studios)
        s.members = s.members.filter((id) => id !== player.id);
      player.studioId = null;
      player.roles = [];
      player.spectator = data.spectator !== false;
      break;
    }
    case "studio.merge": {
      hostOnly(p);
      lobby(room);
      const from = room.studios.find((s) => s.id === data.fromId),
        to = room.studios.find((s) => s.id === data.toId);
      requireThat(from && to && from !== to, "Choose two different studios.");
      requireThat(
        from.members.length + to.members.length <= 6,
        "Merge would exceed six. Use Make Teams Fair to preview a reorganization.",
      );
      for (const id of [...from.members]) move(room, id, to.id);
      room.studios = room.studios.filter((s) => s !== from);
      break;
    }
    case "balance.preview": {
      hostOnly(p);
      lobby(room);
      result = balanceTeams(room);
      break;
    }
    case "balance.apply": {
      hostOnly(p);
      lobby(room);
      const plan = balanceTeams(room);
      const supplied = data.plan as { revision?: number } | undefined;
      requireThat(
        plan.feasible,
        "This participant count cannot form valid studios. Recruit another player, mark a participant as spectator, or use practice.",
      );
      requireThat(
        supplied?.revision === plan.revision,
        "The lobby changed. Preview the lineup again.",
      );
      room.balanceUndo = {
        players: clone(room.players),
        studios: clone(room.studios),
      };
      room.studios = plan.teams.map((t) => {
        const old =
          room.studios.find((s) => s.id === t.id) || newStudio(t.name);
        return { ...old, id: t.id, name: t.name, members: t.members };
      });
      for (const player of room.players) {
        player.studioId =
          room.studios.find((s) => s.members.includes(player.id))?.id || null;
        player.ready = false;
      }
      audit(room, p, "Accepted fair team lineup");
      break;
    }
    case "balance.undo": {
      hostOnly(p);
      lobby(room);
      requireThat(room.balanceUndo, "No team proposal is available to undo.");
      requireThat(
        room.players.length === room.balanceUndo.players.length,
        "People joined after the lineup changed. Preview a new lineup instead.",
      );
      room.players = room.balanceUndo.players;
      room.studios = room.balanceUndo.studios;
      delete room.balanceUndo;
      break;
    }
    case "roles.assign": {
      hostOnly(p);
      requireThat(
        ["lobby", "orientation"].includes(room.stage),
        "Roles can only be edited before creation starts.",
      );
      const mapping = z
        .record(z.string(), z.array(z.enum(ROLES)).max(6))
        .parse(data.assignments);
      for (const player of room.players)
        if (mapping[player.id]) player.roles = mapping[player.id];
      validRoles(room);
      audit(room, p, "Assigned roles manually");
      break;
    }
    case "help.request": {
      const player = room.players.find((x) => x.id === p.playerId);
      requireThat(
        player && !player.spectator,
        "Only participants can request host help.",
      );
      room.helpRequests = [
        ...(room.helpRequests || []).filter((r) => r.playerId !== player.id),
        { playerId: player.id, at: Date.now() },
      ];
      break;
    }
    case "help.resolve": {
      hostOnly(p);
      const playerId = z.string().parse(data.playerId);
      room.helpRequests = (room.helpRequests || []).filter(
        (r) => r.playerId !== playerId,
      );
      break;
    }
    case "player.ready":
    case "player.ack": {
      const player = room.players.find((x) => x.id === p.playerId);
      requireThat(
        player && !player.spectator,
        "Only participants can mark readiness.",
      );
      if (command.type === "player.ready") {
        if (data.expectedPhaseEpoch !== undefined)
          requireThat(
            data.expectedPhaseEpoch === room.phaseEpoch,
            "The activity changed. Review your current task.",
          );
        player.ready = z.boolean().parse(data.ready);
      } else player.acknowledged = true;
      break;
    }
    case "phase.next":
      next(room, p, data);
      break;
    case "phase.pause": {
      hostOnly(p);
      const clock = room.clock;
      if (clock.paused) {
        clock.deadline =
          clock.remainingMs === null ? null : Date.now() + clock.remainingMs;
        clock.remainingMs = null;
        clock.paused = false;
      } else {
        clock.remainingMs =
          clock.deadline === null ? null : clock.deadline - Date.now();
        clock.deadline = null;
        clock.paused = true;
      }
      audit(
        room,
        p,
        clock.paused
          ? "Paused countdown and editing"
          : "Resumed countdown and editing",
      );
      break;
    }
    case "phase.extend": {
      hostOnly(p);
      const seconds = z.number().int().min(1).max(3600).parse(data.seconds);
      if (room.clock.paused)
        room.clock.remainingMs = (room.clock.remainingMs || 0) + seconds * 1000;
      else
        room.clock.deadline =
          (room.clock.deadline || Date.now()) + seconds * 1000;
      audit(room, p, `Extended by ${seconds} seconds`);
      break;
    }
    case "track.save": {
      active(room, ["origin", "production"]);
      const { player, studio } = studioFor(room, p);
      const kind = z
        .enum(["melody", "drums", "bass", "harmony"])
        .parse(data.kind);
      requireThat(
        player.roles.includes(kind),
        "You can edit only your assigned source track.",
      );
      const track = validTrack(data.track);
      requireThat(track.kind === kind, "Track kind mismatch.");
      const share = data.share === true;
      requireThat(
        !share || room.stage === "production" || kind === "melody",
        "Only the originator shares music during Origin; other drafts stay private.",
      );
      const previous = share
        ? studio.tracks[kind]
        : studio.drafts[player.id]?.[kind];
      if (command.entityRevision !== undefined)
        requireThat(
          command.entityRevision === (previous?.revision || 0),
          "A newer version is saved. Reload it before applying this draft.",
        );
      track.revision = (previous?.revision || 0) + 1;
      if (share) {
        studio.tracks[kind] = track;
        // A shared save consumes this player's saved working draft for this part.
        // Never remove another player's draft or any historical checkpoint.
        if (studio.drafts[player.id]) delete studio.drafts[player.id][kind];
        record(room, p, studio, kind, "Applied source track");
        if (
          room.stage === "origin" &&
          kind === "melody" &&
          !studio.originSnapshot
        )
          studio.originSnapshot = musicOf(studio);
      } else {
        studio.drafts[player.id] ||= {};
        studio.drafts[player.id][kind] = track;
      }
      // Finish the source task atomically with its accepted save. Combined-role
      // players are not ready until their other assigned source parts are saved.
      player.ready =
        data.finish === true &&
        player.roles
          .filter((role): role is TrackKind =>
            ["melody", "drums", "bass", "harmony"].includes(role),
          )
          .every((role) =>
            room.stage === "origin" && role !== "melody"
              ? (studio.drafts[player.id]?.[role]?.revision ?? 0) > 0
              : studio.tracks[role].revision > 0,
          );
      break;
    }
    case "arrangement.save": {
      active(room, ["origin", "production", "remix"]);
      const { player, studio } = studioFor(room, p);
      requireThat(
        player.roles.includes("remix"),
        "Only the remixer edits arrangement candidates.",
      );
      const a = arrangementSchema.parse(data.arrangement);
      const candidate = z
        .number()
        .int()
        .min(0)
        .max(1)
        .parse(data.candidate ?? 0);
      const old = studio.remixCandidates[candidate];
      if (command.entityRevision !== undefined)
        requireThat(
          command.entityRevision === old.revision,
          "A newer arrangement is saved. Reload it.",
        );
      a.revision = old.revision + 1;
      studio.remixCandidates[candidate] = a;
      if (room.stage === "remix" && studio.selectedRemix === candidate) {
        studio.arrangement = clone(a);
        record(room, p, studio, "remix", "Updated non-destructive arrangement");
      }
      break;
    }
    case "remix.vote": {
      active(room, ["remix"]);
      const { player, studio } = studioFor(room, p);
      studio.remixPreferences[player.id] = z
        .number()
        .int()
        .min(0)
        .max(1)
        .parse(data.candidate);
      break;
    }
    case "remix.select": {
      active(room, ["remix"]);
      const { player, studio } = studioFor(room, p);
      requireThat(
        player.roles.includes("remix"),
        "The remixer makes the final selection; team preferences are advisory.",
      );
      const c = z.number().int().min(0).max(1).parse(data.candidate);
      studio.arrangement = clone(studio.remixCandidates[c]);
      ensureAudible(studio);
      studio.selectedRemix = c;
      record(room, p, studio, "remix", `Selected candidate ${c + 1}`);
      break;
    }
    case "branding.save": {
      active(room, ["origin", "production", "remix", "release"]);
      const { player, studio } = studioFor(room, p);
      requireThat(
        player.roles.includes("publishing"),
        "The publisher manages release branding.",
      );
      requireThat(!studio.release, "Published release is immutable.");
      studio.direction = {
        title: name.parse(data.title),
        cover: z.number().int().min(0).max(11).parse(data.cover),
        mood: name.parse(data.mood),
        credit: z
          .enum(["publisher", "studio", "contributors"])
          .parse(data.credit),
        acknowledgment: shortText.parse(data.acknowledgment || ""),
      };
      record(
        room,
        p,
        studio,
        "publishing",
        "Updated fictional release metadata",
        false,
      );
      break;
    }
    case "feedback.send": {
      if (room.stage === "lobby") {
        const player = room.players.find((x) => x.id === p.playerId);
        requireThat(
          player && !player.spectator,
          "Only participants can request host help.",
        );
        audit(
          room,
          p,
          `Host help requested by ${player.alias}`,
          name.max(180).parse(data.text),
        );
        break;
      }
      active(room, ["origin", "production", "remix", "release", "redesign"]);
      const { player, studio } = studioFor(room, p);
      studio.feedback.push({
        id: uid(),
        playerId: player.id,
        text: name.max(180).parse(data.text),
        at: Date.now(),
      });
      if (studio.feedback.length > 60) studio.feedback.shift();
      break;
    }
    case "credit.request": {
      active(room, ["origin", "production", "remix", "release"]);
      const { player, studio } = studioFor(room, p);
      if (!studio.creditRequests.includes(player.id))
        studio.creditRequests.push(player.id);
      break;
    }
    case "release.publish": {
      active(room, ["release"]);
      const { player, studio } = studioFor(room, p);
      requireThat(
        player.roles.includes("publishing"),
        "Only the assigned publisher can publish.",
      );
      publish(room, p, studio);
      break;
    }
    case "release.exclude": {
      hostOnly(p);
      requireThat(
        ["listening", "voting_briefing"].includes(room.stage),
        "Releases must be excluded before voting opens.",
      );
      const s = room.studios.find((s) => s.id === data.studioId);
      requireThat(s, "Studio not found.");
      s.excludedReason = name.parse(data.reason);
      room.listeningOrder = room.listeningOrder.filter((id) => id !== s.id);
      const count = room.listeningOrder.length;
      room.unranked = count < 2;
      room.judged = count === 2;
      audit(room, p, `Excluded ${s.name} from ranking`, s.excludedReason);
      break;
    }
    case "vote.save":
    case "judging.save": {
      active(room, ["voting"]);
      requireThat(!room.unranked, "This workshop is unranked.");
      let playerId = p.id,
        studioId = "judge";
      if (command.type === "judging.save") {
        hostOnly(p);
        requireThat(room.judged, "This room is using participant voting.");
      } else {
        requireThat(
          !room.judged,
          "With two studios, authorized hosts judge or use unranked mode.",
        );
        const own = studioFor(room, p);
        playerId = own.player.id;
        studioId = own.studio.id;
        requireThat(
          p.kind === "player" && !own.studio.excludedReason,
          "Only eligible participants vote.",
        );
      }
      const ids = room.studios
        .filter((s) => s.release && !s.excludedReason)
        .map((s) => s.id);
      const first = z.string().parse(data.first),
        second = z.string().parse(data.second);
      requireThat(
        first !== second &&
          first !== studioId &&
          second !== studioId &&
          ids.includes(first) &&
          ids.includes(second),
        "Rank two different eligible studios other than your own.",
      );
      const list =
        command.type === "judging.save" ? room.judging : room.ballots;
      const ballot = { playerId, studioId, first, second };
      const idx = list.findIndex((b) => b.playerId === playerId);
      if (idx >= 0) list[idx] = ballot;
      else list.push(ballot);
      break;
    }
    case "mode.unranked": {
      hostOnly(p);
      requireThat(
        [
          "lobby",
          "orientation",
          "listening",
          "voting_briefing",
          "voting",
        ].includes(room.stage),
        "Ranking is already finalized.",
      );
      room.unranked = true;
      audit(room, p, "Selected unranked workshop");
      break;
    }
    case "mode.judged": {
      hostOnly(p);
      requireThat(
        ["listening", "voting_briefing", "voting"].includes(room.stage),
        "Judging can only be selected before vote close.",
      );
      room.judged = true;
      room.unranked = false;
      room.ballots = [];
      audit(room, p, "Selected authorized host/co-host judging");
      break;
    }
    case "audio.output": {
      hostOnly(p);
      room.playback.outputId = z.string().max(80).parse(data.outputId);
      room.playback.status = "stopped";
      room.playback.generation++;
      break;
    }
    case "playback.control": {
      hostOnly(p);
      requireThat(
        ["listening", "history", "ownership", "closing"].includes(room.stage),
        "Classroom audio is available during listening/history/reveal.",
      );
      const action = z
        .enum(["play", "pause", "stop", "next", "previous"])
        .parse(data.action);
      const pb = room.playback;
      if (data.outputId) pb.outputId = z.string().max(80).parse(data.outputId);
      if (data.studioId) {
        requireThat(
          room.listeningOrder.includes(String(data.studioId)),
          "Choose a released studio.",
        );
        if (pb.studioId !== data.studioId) pb.position = 0;
        pb.studioId = String(data.studioId);
      }
      if (!pb.studioId) pb.studioId = room.listeningOrder[0] || null;
      if (action === "next" || action === "previous") {
        const i = room.listeningOrder.indexOf(pb.studioId || "");
        pb.studioId =
          room.listeningOrder[
            (i + (action === "next" ? 1 : -1) + room.listeningOrder.length) %
              room.listeningOrder.length
          ];
        pb.position = 0;
        pb.status = "stopped";
      }
      if (action === "pause") {
        pb.position +=
          pb.status === "playing" ? (Date.now() - pb.startedAt) / 1000 : 0;
        pb.status = "paused";
      }
      if (action === "stop") {
        pb.position = 0;
        pb.status = "stopped";
      }
      if (action === "play") {
        if (data.position !== undefined)
          pb.position = z.number().min(0).max(22).parse(data.position);
        pb.startedAt = Date.now();
        pb.status = "playing";
      }
      pb.generation++;
      break;
    }
    case "settings.update": {
      hostOnly(p);
      lobby(room);
      room.settings = settingsSchema.parse({ ...room.settings, ...data });
      break;
    }
    case "redesign.save": {
      active(room, ["redesign"]);
      const { player, studio } = studioFor(room, p);
      const r = studio.redesign;
      requireThat(
        r && r.facilitatorId === player.id,
        "Only your design facilitator edits the shared draft. Send a suggestion instead.",
      );
      if (command.entityRevision !== undefined)
        requireThat(
          command.entityRevision === r.draft.revision,
          "A newer proposal is saved. Reload it before editing.",
        );
      const proposal = validateProposal(data.proposal);
      proposal.revision = r.draft.revision + 1;
      r.draft = proposal;
      r.approvals = [];
      r.requests = [];
      r.submitted = false;
      r.unresolved = false;
      break;
    }
    case "redesign.suggest": {
      active(room, ["redesign"]);
      const { player, studio } = studioFor(room, p);
      requireThat(studio.redesign, "Redesign is not initialized.");
      studio.redesign.suggestions[player.id] = validateProposal(data.proposal);
      break;
    }
    case "redesign.approve": {
      active(room, ["redesign"]);
      const { player, studio } = studioFor(room, p);
      const r = studio.redesign;
      requireThat(r, "Redesign is not initialized.");
      if (command.entityRevision !== undefined)
        requireThat(
          command.entityRevision === r.draft.revision,
          "This draft changed. Read the new proposal before approving.",
        );
      r.approvals = r.approvals.filter((id) => id !== player.id);
      r.requests = r.requests.filter((id) => id !== player.id);
      if (data.approve === true) r.approvals.push(player.id);
      else {
        r.requests.push(player.id);
        r.submitted = false;
      }
      break;
    }
    case "redesign.submit": {
      active(room, ["redesign"]);
      const { player, studio } = studioFor(room, p);
      const r = studio.redesign;
      requireThat(
        r && r.facilitatorId === player.id,
        "Only the design facilitator submits the shared proposal.",
      );
      requireThat(
        r.approvals.length >= Math.floor(studio.members.length / 2) + 1,
        "A majority of all eligible studio members must approve this revision.",
      );
      validateProposal(r.draft);
      r.submitted = true;
      break;
    }
    case "redesign.override":
    case "redesign.exclude": {
      hostOnly(p);
      active(room, ["redesign"]);
      const s = room.studios.find((s) => s.id === data.studioId);
      requireThat(s?.redesign, "Choose a studio proposal.");
      const reason = name.parse(data.reason);
      if (command.type === "redesign.override") {
        validateProposal(s.redesign.draft);
        s.redesign.submitted = true;
        s.redesign.unresolved = true;
        delete s.redesign.excludedReason;
      } else {
        s.redesign.submitted = false;
        s.redesign.excludedReason = reason;
      }
      audit(room, p, `${command.type}: ${s.name}`, reason);
      break;
    }
    case "redesign.reopen": {
      hostOnly(p);
      requireThat(
        room.stage === "proposals" && !room.aggregate,
        "Proposals can only reopen before aggregate finalization.",
      );
      for (const s of room.studios) {
        if (s.redesign) {
          delete s.redesign.final;
          s.redesign.submitted = false;
          s.redesign.approvals = [];
          s.redesign.requests = [];
        }
      }
      setPhase(room, "redesign");
      audit(room, p, "Reopened redesign before aggregate finalization");
      break;
    }
    case "role.reassign": {
      hostOnly(p);
      requireThat(
        [
          "orientation",
          "origin_briefing",
          "origin",
          "production_briefing",
          "production",
          "remix_briefing",
          "remix",
          "release_briefing",
          "release",
        ].includes(room.stage),
        "Roles cannot change after releases lock.",
      );
      const old = room.players.find((x) => x.id === data.replaceId),
        replacement = room.players.find((x) => x.id === data.playerId);
      requireThat(
        old && replacement && old !== replacement && old.studioId,
        "Choose a recorded role holder and replacement.",
      );
      const s = room.studios.find((s) => s.id === old.studioId)!;
      requireThat(
        !s.release,
        "Cannot change the publisher of an immutable release.",
      );
      requireThat(
        replacement.spectator || replacement.studioId === old.studioId,
        "Replacement must be a spectator or studio member.",
      );
      const reason = name.parse(data.reason);
      if (replacement.studioId === old.studioId) {
        const roles = old.roles;
        old.roles = replacement.roles;
        replacement.roles = roles;
      } else {
        replacement.roles = old.roles;
        replacement.studioId = old.studioId;
        replacement.spectator = false;
        old.roles = [];
        old.studioId = null;
        old.spectator = true;
        s.members = s.members.map((id) =>
          id === old.id ? replacement.id : id,
        );
      }
      validRoles(room);
      audit(
        room,
        p,
        `Explicit role replacement ${old.alias} -> ${replacement.alias}`,
        reason,
      );
      break;
    }
    case "room.end": {
      hostOnly(p);
      requireThat(data.confirm === true, "Confirm ending this session.");
      setPhase(room, "ended");
      room.closedAt = Date.now();
      audit(room, p, "Ended session");
      break;
    }
    case "room.delete": {
      requireThat(
        p.kind === "host",
        "Only the primary host can delete a session.",
      );
      requireThat(
        data.confirm === true,
        "Confirm permanent deletion of this local session.",
      );
      result = { delete: true };
      break;
    }
    case "invite.create": {
      requireThat(
        p.kind === "host",
        "Only the primary host can issue access invitations.",
      );
      z.enum(["cohost", "projector"]).parse(data.kind);
      break;
    }
    case "invite.revoke": {
      requireThat(
        p.kind === "host",
        "Only the primary host can revoke co-hosts.",
      );
      break;
    }
    default:
      throw new Error(
        "Unknown command. Refresh the app to use the current version.",
      );
  }
  room.revision++;
  room.updatedAt = Date.now();
  return {
    ok: true,
    revision: room.revision,
    ...(result !== undefined ? { data: result } : {}),
  };
}
