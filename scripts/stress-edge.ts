/**
 * Real Socket.IO edge/reconnect test using isolated loopback server + temporary
 * SQLite database, synthetic aliases, and ephemeral setup credential.
 * Usage: npx tsx scripts/stress-edge.ts [30|60|90] (default 90)
 * Not a browser/audio hardware test. No production server or data is touched.
 */
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { io, type Socket } from "socket.io-client";
import { createGameServer } from "../src/server/app";
import { initialMusic } from "../src/shared/domain";
import {
  ROLES,
  type Ack,
  type RoomView,
  type Session,
} from "../src/shared/types";

type Client = { session: Session; socket: Socket; readonly view: RoomView };
type CommandOptions = { id?: string; epoch?: number; revision?: number };
const playerCount = Number(process.argv[2] ?? 90);
assert(
  [30, 60, 90].includes(playerCount),
  "Usage: npx tsx scripts/stress-edge.ts [30|60|90]",
);
const sizes = Array.from({ length: playerCount / 5 }, (_, i) => 4 + (i % 3));
const dir = await mkdtemp(join(tmpdir(), "beat-qa-edge-"));
const setupSecret = crypto.randomUUID();
const game = await createGameServer({
  dbPath: join(dir, "rooms.sqlite"),
  setupSecret,
});
const sockets: Client[] = [],
  latencies: number[] = [],
  checks: string[] = [];
const started = performance.now();
async function poll(
  predicate: () => boolean | undefined,
  label: string,
  ms = 20000,
) {
  const stop = Date.now() + ms;
  while (Date.now() < stop) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, 40));
  }
  throw new Error("TIMEOUT: " + label);
}
try {
  await new Promise<void>((r, reject) => {
    game.http.once("error", reject);
    game.http.listen(0, "127.0.0.1", r);
  });
  const address = game.http.address();
  assert(address && typeof address !== "string");
  const url = "http://127.0.0.1:" + address.port;
  async function post<T>(
    path: string,
    body: unknown,
    token?: string,
  ): Promise<{ status: number; data: T }> {
    const r = await fetch(url + path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: JSON.stringify(body),
    });
    const data = (await r.json()) as T;
    return { status: r.status, data };
  }
  async function connect(session: Session): Promise<Client> {
    const socket = io(url, {
      auth: { token: session.token },
      transports: ["websocket"],
      forceNew: true,
      autoConnect: false,
      reconnection: false,
    });
    let current: RoomView;
    const c: Client = {
      session,
      socket,
      get view() {
        return current;
      },
    };
    sockets.push(c);
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("first snapshot timeout")),
        15000,
      );
      socket.on("room:state", (v: RoomView) => {
        current = v;
        clearTimeout(timer);
        resolve();
      });
      socket.once("connect_error", (e) => {
        clearTimeout(timer);
        reject(e);
      });
      socket.connect();
    });
    return c;
  }
  async function raw(
    c: Client,
    type: string,
    payload: Record<string, unknown> = {},
    options: CommandOptions = {},
  ): Promise<Ack> {
    const before = performance.now();
    const ack = (await c.socket
      .timeout(20000)
      .emitWithAck("room:command", {
        id: options.id || crypto.randomUUID(),
        type,
        phaseEpoch: options.epoch ?? c.view.phaseEpoch,
        payload,
        ...(options.revision === undefined
          ? {}
          : { entityRevision: options.revision }),
      })) as Ack;
    latencies.push(performance.now() - before);
    return ack;
  }
  async function ok(
    c: Client,
    t: string,
    p: Record<string, unknown> = {},
    o: CommandOptions = {},
  ) {
    const a = await raw(c, t, p, o);
    assert(a.ok, t + ": " + a.error);
    return a;
  }
  const made = await post<Session>(
    "/api/rooms",
    {
      name: "QA edge " + playerCount,
      maxPlayers: playerCount + 1,
      roles: "preferences",
    },
    setupSecret,
  );
  assert.equal(made.status, 201);
  const host = await connect(made.data);
  for (let i = 0; i < sizes.length; i++)
    await ok(host, "studio.create", { name: "QA Studio " + (i + 1) });
  const studios = host.view.studios.map((s) => s.id);
  const participants = await Promise.all(
    Array.from({ length: playerCount }, async (_, i) => {
      const j = await post<Session>("/api/join", {
        code: made.data.code,
        alias: "QA" + (i + 1),
        preferences: [ROLES[i % ROLES.length]],
      });
      assert.equal(j.status, 201);
      return connect(j.data);
    }),
  );
  const spec = await post<Session>("/api/join", {
    code: made.data.code,
    alias: "QA-Observer",
    spectator: true,
  });
  assert.equal(spec.status, 201);
  const observer = await connect(spec.data);
  const excessive = await post<{ error: string }>("/api/join", {
    code: made.data.code,
    alias: "QA-OverCapacity",
  });
  assert.notEqual(excessive.status, 201);
  assert.match(excessive.data.error, /full/i);
  checks.push("Room capacity rejects next join; spectator is read-only");
  assert.equal(
    (await raw(observer, "studio.join", { studioId: studios[0] })).ok,
    false,
  );
  assert.equal((await raw(host, "phase.next")).ok, false);
  const assignments = sizes.flatMap((n, i) =>
    Array<string>(n).fill(studios[i]),
  );
  await Promise.all(
    participants.map((c, i) =>
      ok(c, "studio.join", { studioId: assignments[i] }),
    ),
  );
  await poll(
    () => host.view.studios.every((s, i) => s.members.length === sizes[i]),
    "mixed studio membership",
  );
  const fullStudio = studios[2],
    outsider = participants[0];
  assert.equal(
    (await raw(outsider, "studio.join", { studioId: fullStudio })).ok,
    false,
  );
  assert.equal(host.view.studios[0].members.length, 4);
  checks.push(
    playerCount +
      " concurrent team joins across 4/5/6 teams; overfull move rejected, membership intact; incomplete roster rejects start",
  );
  // Already connected duplicate tabs, then disconnect primary: presence stays connected.
  const duplicateIndices = Array.from(
    { length: playerCount / 3 },
    (_, i) => i * 3,
  );
  const duplicates = await Promise.all(
    duplicateIndices.map((i) => connect(participants[i].session)),
  );
  duplicateIndices.forEach((i) => participants[i].socket.disconnect());
  await new Promise((r) => setTimeout(r, 150));
  await poll(
    () =>
      host.view.players.filter((p) => !p.spectator).every((p) => p.connected),
    "duplicate-tab presence",
  );
  duplicateIndices.forEach((i, j) => (participants[i] = duplicates[j]));
  // All competing players disconnect concurrently, then resume same identity.
  const saved = participants.map((p) => p.session);
  participants.forEach((p) => p.socket.disconnect());
  await poll(
    () =>
      host.view.players
        .filter((p) => saved.some((s) => s.playerId === p.id))
        .every((p) => !p.connected),
    "wave offline presence",
  );
  const resumed = await Promise.all(
    saved.map(async (s) => {
      const j = await post<Session>("/api/resume", { token: s.token });
      assert.equal(j.status, 200);
      assert.equal(j.data.playerId, s.playerId);
      return connect(j.data);
    }),
  );
  resumed.forEach((p, i) => (participants[i] = p));
  await poll(
    () =>
      host.view.players.filter((p) => !p.spectator).every((p) => p.connected),
    "wave resumed presence",
  );
  assert.equal(host.view.players.length, playerCount + 1);
  checks.push(
    duplicateIndices.length +
      " duplicate tabs preserve presence; " +
      playerCount +
      " concurrent disconnect/resume cycles preserve identities and reconnect presence",
  );
  const requesters = participants.filter((_, i) => i % 2 === 0);
  await Promise.all(requesters.map((c) => ok(c, "help.request")));
  await poll(
    () => host.view.helpRequests?.length === requesters.length,
    "host help list",
  );
  await poll(
    () =>
      participants.every(
        (c, i) => (c.view.helpRequests?.length ?? 0) === (i % 2 === 0 ? 1 : 0),
      ),
    "own-only help state",
  );
  assert(observer.view.helpRequests === undefined);
  for (const c of requesters)
    assert.equal(c.view.helpRequests?.[0]?.playerId, c.session.playerId);
  // Avoid intentionally exceeding each host's normal 60-command/sec protection.
  await new Promise((r) => setTimeout(r, 1100));
  await Promise.all(
    requesters.map((c) =>
      ok(host, "help.resolve", { playerId: c.session.playerId }),
    ),
  );
  await poll(
    () =>
      host.view.helpRequests?.length === 0 &&
      participants.every((c) => c.view.helpRequests?.length === 0),
    "help resolve broadcasts",
  );
  checks.push(
    requesters.length +
      " simultaneous help requests; only own request visible to players, hidden from spectator; host resolves all",
  );
  // Concurrent duplicate command id applies exactly one stage change.
  const startEpoch = host.view.phaseEpoch,
    id = crypto.randomUUID();
  const [a, b] = await Promise.all([
    raw(host, "phase.next", {}, { id, epoch: startEpoch }),
    raw(host, "phase.next", {}, { id, epoch: startEpoch }),
  ]);
  assert(a.ok && b.ok);
  await poll(
    () =>
      host.view.phaseEpoch === startEpoch + 1 &&
      participants.every((c) => c.view.phaseEpoch === startEpoch + 1),
    "phase dedup and broadcasts",
  );
  assert.equal(
    (
      await raw(
        host,
        "phase.next",
        {},
        { id: crypto.randomUUID(), epoch: startEpoch },
      )
    ).ok,
    false,
  );
  for (let i = 0; i < sizes.length; i++) {
    const p = host.view.players.filter((p) => p.studioId === studios[i]);
    const roles = p.flatMap((p) => p.roles).sort();
    assert.deepEqual(roles, [...ROLES].sort());
    const composition = p
      .map((p) => p.roles.length)
      .sort()
      .join(",");
    assert.equal(
      composition,
      ["1,1,1,3", "1,1,1,1,2", "1,1,1,1,1,1"][sizes[i] - 4],
    );
    assert.equal(
      p.find((p) => p.roles.includes("publishing"))?.roles.length,
      1,
    );
  }
  for (const c of participants) {
    const own = host.view.players.find((p) => p.id === c.session.playerId);
    assert(own);
    for (const s of c.view.studios) {
      if (s.id === own.studioId) {
        assert(s.tracks);
        assert(!s.drafts);
      } else {
        assert(!s.tracks && !s.drafts && !s.history && !s.arrangement);
        assert(
          c.view.players
            .filter((p) => p.studioId === s.id)
            .every(
              (p) =>
                p.alias === "Participant" &&
                p.roles.length === 0 &&
                p.preferences.length === 0,
            ),
        );
      }
    }
  }
  assert(
    observer.view.players.every(
      (p) =>
        p.alias === "Participant" &&
        p.roles.length === 0 &&
        p.preferences.length === 0,
    ),
  );
  checks.push(
    "Concurrent duplicate phase command applied once; stale phase rejected; exact role combinations and team/data privacy",
  );
  for (let i = 0; i < 2; i++) {
    await ok(host, "phase.next");
    const e = host.view.phaseEpoch;
    await poll(
      () => participants.every((c) => c.view.phaseEpoch === e),
      "next phase snapshots",
    );
  }
  assert.equal(host.view.stage, "origin");
  const music = initialMusic(73);
  const members = host.view.players.filter((p) => !p.spectator);
  const who = (id: string) => {
    const c = participants.find((c) => c.session.playerId === id);
    assert(c);
    return c;
  };
  const holders = members.filter((p) => p.roles.includes("melody"));
  // Every studio's melody receives two simultaneously conflicting updates.
  await Promise.all(
    holders.map(async (p) => {
      const c = who(p.id),
        track = music.tracks.melody;
      const rr = await Promise.all([
        raw(
          c,
          "track.save",
          { kind: "melody", track, share: true, finish: true },
          { revision: 0 },
        ),
        raw(
          c,
          "track.save",
          {
            kind: "melody",
            track: initialMusic(99).tracks.melody,
            share: true,
            finish: true,
          },
          { revision: 0 },
        ),
      ]);
      assert.equal(rr.filter((a) => a.ok).length, 1);
      assert.match(rr.find((a) => !a.ok)?.error ?? "", /newer version/i);
    }),
  );
  await poll(
    () => host.view.studios.every((s) => s.tracks?.melody.revision === 1),
    "winning revisions",
  );
  const combined = members.find((p) => p.roles.length === 3);
  assert(combined);
  const combo = who(combined.id);
  const noShare = await raw(
    combo,
    "track.save",
    { kind: "bass", track: music.tracks.bass, share: true },
    { revision: 0 },
  );
  assert(!noShare.ok);
  await ok(
    combo,
    "track.save",
    { kind: "bass", track: music.tracks.bass, share: false, finish: true },
    { revision: 0 },
  );
  await poll(
    () =>
      host.view.studios.find((s) => s.id === combined.studioId)?.drafts?.[
        combined.id
      ]?.bass?.revision === 1,
    "first private draft",
  );
  assert.equal(
    host.view.players.find((p) => p.id === combined.id)?.ready,
    false,
  );
  await ok(
    combo,
    "track.save",
    {
      kind: "harmony",
      track: music.tracks.harmony,
      share: false,
      finish: true,
    },
    { revision: 0 },
  );
  await poll(
    () => host.view.players.find((p) => p.id === combined.id)?.ready,
    "combined source readiness",
  );
  for (const c of participants.filter((c) => c !== combo)) {
    assert(!c.view.ownDrafts?.bass && !c.view.ownDrafts?.harmony);
    assert(c.view.studios.every((s) => !s.drafts));
  }
  assert.equal(
    (
      await raw(
        combo,
        "track.save",
        { kind: "melody", track: music.tracks.melody, share: true },
        { revision: 1 },
      )
    ).ok,
    false,
  );
  checks.push(
    holders.length +
      " simultaneous edit conflicts correctly reject stale revisions; private source drafts isolated; combined-role finish requires both sources; unauthorized source edits rejected",
  );
  const sorted = latencies.slice().sort((a, b) => a - b);
  console.log(
    JSON.stringify(
      {
        status: "PASS",
        players: playerCount,
        spectators: 1,
        studios: sizes,
        checks,
        commands: latencies.length,
        p50Ms: Math.round(sorted[Math.floor(sorted.length * 0.5)]),
        p95Ms: Math.round(sorted[Math.floor(sorted.length * 0.95)]),
        maxMs: Math.round(sorted.at(-1)!),
        seconds: Math.round((performance.now() - started) / 100) / 10,
      },
      null,
      2,
    ),
  );
} finally {
  for (const c of sockets) c.socket.disconnect();
  await game.close();
  await rm(dir, { recursive: true, force: true });
}
