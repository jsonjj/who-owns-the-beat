import { randomId } from "../shared/id";
import {
  addPlayer,
  mutateRoom,
  musicOf,
  newRoom,
  newStudio,
} from "../server/engine";
import { roomView } from "../server/views";
import {
  ROLES,
  STAGES,
  type Ack,
  type Command,
  type Principal,
  type Room,
  type RoomView,
  type Stage,
} from "../shared/types";
import { initialMusic } from "../shared/domain";
const KEY = "who-owns-the-beat:solo-practice:v1";
/** Explicit, local-only practice. Never activated after a live connection failure. */
export function startPractice(
  onView: (view: RoomView) => void,
): (
  type: string,
  payload?: Record<string, unknown>,
  entityRevision?: number,
) => Promise<Ack> {
  let room: Room & { practice?: boolean; visited?: Stage[] };
  try {
    room = JSON.parse(localStorage.getItem(KEY) || "null");
    if (!room?.practice) throw new Error("New practice");
  } catch {
    room = newRoom({ name: "Solo practice studio" });
    room.practice = true;
    const player = addPlayer(room, "You (practice)");
    const studio = newStudio("Your practice studio");
    player.roles = [...ROLES];
    player.studioId = studio.id;
    player.connected = true;
    studio.members = [player.id];
    studio.tracks = initialMusic(musicOf(studio).seed).tracks;
    studio.history.push({
      id: randomId(),
      playerId: "system",
      role: "melody",
      action: "Explicit practice starter music",
      at: Date.now(),
      revision: 0,
      snapshot: musicOf(studio),
    });
    room.studios = [studio];
    room.unranked = true;
  }
  // A browser reload creates a new audio engine/output. Do not retain a phantom
  // playing state or a device ID belonging to a previous page.
  room.playback.status = "stopped";
  room.playback.position = 0;
  room.playback.outputId = null;
  room.playback.generation++;
  const principal: Principal = {
    id: "solo-practice-host",
    kind: "host",
    roomId: room.id,
    playerId: room.players[0].id,
  };
  function emit() {
    room.visited = Array.from(new Set([...(room.visited || []), room.stage]));
    localStorage.setItem(KEY, JSON.stringify(room));
    const view = roomView(room, principal, window.location.href);
    view.settings.name = "Solo practice · local device only";
    view.practiceVisited = room.visited;
    onView(view);
  }
  queueMicrotask(emit);
  return async (type, payload = {}, entityRevision) => {
    try {
      if (type === "practice.reset") {
        localStorage.removeItem(KEY);
        window.location.hash = "/";
        window.location.reload();
        return { ok: true };
      }
      if (type === "practice.goto") {
        const target = payload.stage as Stage;
        const allowed: Stage[] = [
          "origin",
          "production",
          "remix",
          "release",
          "listening",
          "ownership",
          "history",
          "redesign",
        ];
        if (!allowed.includes(target) || !room.visited?.includes(target))
          throw new Error(
            "Choose an activity you have already reached in this practice.",
          );
        if (["origin", "production", "remix", "release"].includes(target)) {
          for (const studio of room.studios) {
            delete studio.release;
            delete studio.redesign;
          }
          room.results = [];
          delete room.aggregate;
          room.ballots = [];
          room.judging = [];
          room.visited = (room.visited || []).filter(
            (stage) => STAGES.indexOf(stage) <= STAGES.indexOf(target),
          );
        }
        if (target === "redesign")
          for (const studio of room.studios)
            if (studio.redesign) {
              delete studio.redesign.final;
              studio.redesign.submitted = false;
              studio.redesign.approvals = [];
            }
        room.stage = target;
        room.phaseEpoch++;
        room.clock = { deadline: null, paused: false, remainingMs: null };
        for (const player of room.players) {
          player.ready = false;
          player.acknowledged = false;
        }
        room.playback.status = "stopped";
        room.playback.position = 0;
        room.playback.generation++;
        emit();
        return { ok: true };
      }
      const next = structuredClone(room);
      const command: Command = {
        id: randomId(),
        type,
        phaseEpoch: next.phaseEpoch,
        payload,
        entityRevision,
      };
      const ack = mutateRoom(next, principal, command);
      if (type === "room.delete") {
        localStorage.removeItem(KEY);
        window.location.hash = "/";
        window.location.reload();
        return ack;
      }
      room = next;
      emit();
      return ack;
    } catch (error) {
      return {
        ok: false,
        error:
          error instanceof Error ? error.message : "Practice command failed.",
      };
    }
  };
}
