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
  type Ack,
  type Command,
  type Principal,
  type Room,
  type RoomView,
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
  let room: Room & { practice?: boolean };
  try {
    room = JSON.parse(localStorage.getItem(KEY) || "null");
    if (!room?.practice || room.stage === "ended")
      throw new Error("New practice");
  } catch {
    room = newRoom({ name: "Solo practice studio" });
    room.practice = true;
    const player = addPlayer(room, "You (practice)");
    const studio = newStudio("Your practice studio");
    player.roles = [...ROLES];
    player.studioId = studio.id;
    player.connected = true;
    studio.members = [player.id];
    studio.tracks = initialMusic().tracks;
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
  const principal: Principal = {
    id: "solo-practice-host",
    kind: "host",
    roomId: room.id,
    playerId: room.players[0].id,
  };
  function emit() {
    localStorage.setItem(KEY, JSON.stringify(room));
    const view = roomView(room, principal, window.location.href);
    view.settings.name = "Solo practice · local device only";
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
