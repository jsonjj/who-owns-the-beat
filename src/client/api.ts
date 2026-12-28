import { randomId } from "../shared/id";
import { io, type Socket } from "socket.io-client";
import type { Ack, Command, RoomView, Session } from "../shared/types";
export type Send = (
  type: string,
  payload?: Record<string, unknown>,
  entityRevision?: number,
) => Promise<Ack>;
export const backend = () =>
  localStorage.getItem("beat.backend") || location.origin;
export const sessionKey = () => `beat.session:${backend()}`;
export function getSession(): Session | null {
  try {
    return JSON.parse(
      sessionStorage.getItem(sessionKey()) ||
        localStorage.getItem(sessionKey()) ||
        "null",
    );
  } catch {
    return null;
  }
}
export function saveSession(session: Session) {
  sessionStorage.setItem(sessionKey(), JSON.stringify(session));
  localStorage.setItem(sessionKey(), JSON.stringify(session));
  location.hash = `/room/${session.roomId}`;
}
export function clearSession() {
  sessionStorage.removeItem(sessionKey());
  localStorage.removeItem(sessionKey());
}
export function setBackend(value: string) {
  const url = new URL(value);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw Error("Use a server origin, such as https://music.example.org.");
  if (location.protocol === "https:" && url.protocol !== "https:")
    throw Error("A secure page needs an HTTPS backend.");
  localStorage.setItem("beat.backend", url.origin);
}
export async function request<T>(
  path: string,
  body: unknown,
  secret?: string,
): Promise<T> {
  const response = await fetch(`${backend()}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(secret ? { Authorization: `Bearer ${secret}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = await response
    .json()
    .catch(() => ({ error: "The server did not return a valid response." }));
  if (!response.ok)
    throw Error(data.error || `Request failed (${response.status}).`);
  return data as T;
}
export function connect(
  session: Session,
  onView: (view: RoomView) => void,
  onStatus: (value: string) => void,
  onDeleted?: () => void,
  onRevoked?: (reason: string) => void,
) {
  let latest: RoomView | undefined;
  const socket: Socket = io(backend(), {
    auth: { token: session.token },
    transports: ["websocket", "polling"],
    reconnection: true,
  });
  socket.on("connect", () => onStatus("Syncing room…"));
  socket.on("room:deleted", () => onDeleted?.());
  socket.on("session:revoked", (data: { reason?: string } | string) =>
    onRevoked?.(
      typeof data === "string"
        ? data
        : data?.reason ||
            "This session was revoked by the host. Ask the host for a new access credential.",
    ),
  );
  socket.on("disconnect", () => {
    latest = undefined;
    onStatus("Reconnecting · private drafts stay on this device");
  });
  socket.on("connect_error", (error: Error) =>
    onStatus(`Connection error · ${error.message}`),
  );
  socket.on("room:state", (view: RoomView) => {
    latest = view;
    onView(view);
    onStatus("Connected");
  });
  const send: Send = async (type, payload = {}, entityRevision) => {
    if (!socket.connected || !latest)
      return {
        ok: false,
        error: "Wait for the room to reconnect and sync before trying again.",
      };
    const command: Command = {
      id: randomId(),
      type,
      phaseEpoch: latest?.phaseEpoch ?? 0,
      payload,
      ...(entityRevision === undefined ? {} : { entityRevision }),
    };
    return new Promise<Ack>((resolve) =>
      socket
        .timeout(8000)
        .emit("room:command", command, (error: Error | null, ack: Ack) =>
          resolve(
            error
              ? {
                  ok: false,
                  error:
                    "The server did not confirm this action. Reconnect and check the latest version before retrying.",
                }
              : ack,
          ),
        ),
    );
  };
  return {
    send,
    close: () => {
      socket.disconnect();
    },
  };
}
export async function downloadExport(session: Session) {
  const response = await fetch(
    `${backend()}/api/rooms/${session.roomId}/export`,
    { headers: { Authorization: `Bearer ${session.token}` } },
  );
  if (!response.ok) throw Error("Export was not available.");
  downloadBlob(await response.blob(), `who-owns-the-beat-${session.code}.json`);
}
export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
