import { request as httpRequest } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { io, type Socket } from "socket.io-client";
import { createGameServer } from "../src/server/app";
import type { RoomView, Session } from "../src/shared/types";
const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
});
async function fixture(dbPath = ":memory:") {
  const game = await createGameServer({
    dbPath,
    setupSecret: "test-host-secret",
    allowedOrigins: ["http://localhost"],
  });
  await new Promise<void>((r) => game.http.listen(0, "127.0.0.1", r));
  const a = game.http.address();
  const url = `http://127.0.0.1:${typeof a === "object" && a ? a.port : 0}`;
  closers.push(() => game.close());
  const request = async (path: string, body: unknown, token?: string) => {
    const r = await fetch(url + path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });
    return { status: r.status, body: await r.json() };
  };
  const create = await request(
    "/api/rooms",
    { name: "Test workshop" },
    "test-host-secret",
  );
  return { game, url, request, host: create.body as Session };
}
async function connect(url: string, s: Session) {
  const socket = io(url, {
    auth: { token: s.token },
    transports: ["websocket"],
    forceNew: true,
  });
  closers.unshift(async () => {
    socket.disconnect();
  });
  let state: RoomView;
  await new Promise<void>((resolve, reject) => {
    socket.on("room:state", (v) => {
      state = v;
      resolve();
    });
    socket.on("connect_error", reject);
  });
  return {
    socket,
    get state() {
      return state!;
    },
  };
}
function command(
  socket: Socket,
  state: RoomView,
  type: string,
  payload: Record<string, unknown> = {},
  id = crypto.randomUUID(),
) {
  return socket.emitWithAck("room:command", {
    id,
    type,
    phaseEpoch: state.phaseEpoch,
    payload,
  });
}
describe("authoritative server", () => {
  it("requires host credentials and produces credential-free join URLs", async () => {
    const f = await fixture();
    expect((await f.request("/api/rooms", {})).status).toBe(401);
    const h = await connect(f.url, f.host);
    expect(h.state.joinUrl).toContain(h.state.code);
    expect(h.state.joinUrl).not.toContain(f.host.token);
  });
  it("recovers one participant and rejects privileged commands and premature transitions", async () => {
    const f = await fixture();
    const j = await f.request("/api/join", {
      code: f.host.code,
      alias: "River",
    });
    const p = await connect(f.url, j.body);
    expect((await command(p.socket, p.state, "phase.next")).ok).toBe(false);
    expect(
      (await f.request("/api/resume", { token: j.body.token })).body.playerId,
    ).toBe(j.body.playerId);
    const h = await connect(f.url, f.host);
    expect((await command(h.socket, h.state, "phase.next")).ok).toBe(false);
  });
  it("deduplicates accepted commands and prevents changed-payload replay", async () => {
    const f = await fixture();
    const h = await connect(f.url, f.host);
    const id = crypto.randomUUID();
    expect(
      (
        await command(
          h.socket,
          h.state,
          "studio.create",
          { name: "Moon Studio" },
          id,
        )
      ).ok,
    ).toBe(true);
    expect(
      (
        await command(
          h.socket,
          h.state,
          "studio.create",
          { name: "Moon Studio" },
          id,
        )
      ).ok,
    ).toBe(true);
    expect(h.state.studios).toHaveLength(1);
    expect(
      (
        await command(
          h.socket,
          h.state,
          "studio.create",
          { name: "Different" },
          id,
        )
      ).ok,
    ).toBe(false);
  });
  it("enforces max-six capacity atomically under racing joins", async () => {
    const f = await fixture();
    const h = await connect(f.url, f.host);
    await command(h.socket, h.state, "studio.create", { name: "Moon" });
    const studio = h.state.studios[0].id;
    const ps = await Promise.all(
      Array.from({ length: 7 }, async (_, i) => {
        const j = await f.request("/api/join", {
          code: f.host.code,
          alias: `Player ${i}`,
        });
        return connect(f.url, j.body);
      }),
    );
    const replies = await Promise.all(
      ps.map((p) =>
        command(p.socket, p.state, "studio.join", { studioId: studio }),
      ),
    );
    expect(replies.filter((r) => r.ok)).toHaveLength(6);
    await expect.poll(() => h.state.studios[0].members.length).toBe(6);
  });
});

it("keeps participant join URLs fixed when an unauthenticated join forges the Host header", async () => {
  const f = await fixture();
  const h = await connect(f.url, f.host);
  const initial = h.state.joinUrl;
  const status = await new Promise<number>((resolve, reject) => {
    const req = httpRequest(
      f.url + "/api/join",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Host: "attacker.invalid",
        },
      },
      (res) => {
        res.resume();
        res.on("end", () => resolve(res.statusCode || 0));
      },
    );
    req.on("error", reject);
    req.end(JSON.stringify({ code: f.host.code, alias: "Synthetic visitor" }));
  });
  expect(status).toBe(201);
  await expect.poll(() => h.state.players.length).toBe(1);
  expect(h.state.joinUrl).toBe(initial);
});

it("acknowledges permanent deletion before disconnecting and revoking room sessions", async () => {
  const f = await fixture();
  const h = await connect(f.url, f.host);
  const ack = await h.socket.timeout(1000).emitWithAck("room:command", {
    id: crypto.randomUUID(),
    type: "room.delete",
    phaseEpoch: h.state.phaseEpoch,
    payload: { confirm: true },
  });
  expect(ack.ok).toBe(true);
  expect(f.game.store.get(f.host.roomId)).toBeUndefined();
  expect((await f.request("/api/resume", { token: f.host.token })).status).toBe(
    401,
  );
});

it("registers named classroom audio devices privately and rejects participant registration", async () => {
  const f = await fixture();
  const h = await connect(f.url, f.host);
  const joined = await f.request("/api/join", {
    code: f.host.code,
    alias: "Device privacy test",
  });
  const player = await connect(f.url, joined.body);
  expect(
    (
      await command(player.socket, player.state, "audio.register", {
        outputId: "participant-output",
        label: "Projector",
      })
    ).ok,
  ).toBe(false);
  expect(
    (
      await command(h.socket, h.state, "audio.register", {
        outputId: "host-output-test",
        label: "Host laptop",
      })
    ).ok,
  ).toBe(true);
  await new Promise((r) => setTimeout(r, 50));
  expect(
    (
      h.state as RoomView & { audioDevices?: { label: string }[] }
    ).audioDevices?.map((d) => d.label),
  ).toContain("Host laptop");
  expect(JSON.stringify(player.state)).not.toContain("host-output-test");
  expect((await command(player.socket, player.state, "help.request")).ok).toBe(
    true,
  );
  await new Promise((r) => setTimeout(r, 50));
  expect(
    (
      h.state as RoomView & { helpRequests?: { playerId: string }[] }
    ).helpRequests?.some((r) => r.playerId === joined.body.playerId),
  ).toBe(true);
  expect(player.state.helpRequests?.map((r) => r.playerId)).toEqual([
    joined.body.playerId,
  ]);
  const other = await f.request("/api/join", {
    code: f.host.code,
    alias: "Other participant",
  });
  const peer = await connect(f.url, other.body);
  expect(peer.state.helpRequests).toEqual([]);
  expect(
    (
      await command(h.socket, h.state, "help.resolve", {
        playerId: joined.body.playerId,
      })
    ).ok,
  ).toBe(true);
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(player.state.helpRequests).toEqual([]);
  expect(h.state.helpRequests).toEqual([]);
});
