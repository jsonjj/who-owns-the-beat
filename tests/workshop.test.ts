import { afterEach, expect, it } from "vitest";
import { io, type Socket } from "socket.io-client";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createGameServer } from "../src/server/app";
import { initialMusic, presetProposal } from "../src/shared/domain";
import {
  ROLES,
  type Ack,
  type Command,
  type Role,
  type RoomView,
  type Session,
  type Stage,
  type TrackKind,
} from "../src/shared/types";

interface Client {
  socket: Socket;
  session: Session;
  state: RoomView;
  wait: (predicate: (v: RoomView) => boolean) => Promise<RoomView>;
}
const cleanup: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const fn of cleanup.splice(0)) await fn();
});
async function connect(url: string, session: Session): Promise<Client> {
  const socket = io(url, {
    auth: { token: session.token },
    transports: ["websocket"],
    forceNew: true,
    autoConnect: false,
    reconnection: false,
  });
  let state: RoomView | undefined;
  socket.on("room:state", (value: RoomView) => {
    state = value;
  });
  const client: Client = {
    socket,
    session,
    get state() {
      if (!state) throw new Error("No authoritative snapshot received");
      return state;
    },
    set state(value) {
      state = value;
    },
    wait(predicate) {
      return new Promise((resolve, reject) => {
        if (state && predicate(state)) {
          resolve(state);
          return;
        }
        const timer = setTimeout(() => {
          socket.off("room:state", onState);
          reject(
            new Error("Timed out waiting for an authoritative room snapshot"),
          );
        }, 8000);
        const onState = (value: RoomView) => {
          if (predicate(value)) {
            clearTimeout(timer);
            socket.off("room:state", onState);
            resolve(value);
          }
        };
        socket.on("room:state", onState);
      });
    },
  };
  cleanup.unshift(async () => {
    socket.disconnect();
  });
  const first = client.wait(() => true);
  socket.connect();
  await first;
  return client;
}
async function command(
  client: Client,
  type: string,
  payload: Record<string, unknown> = {},
  entityRevision?: number,
): Promise<Ack> {
  const data: Command = {
    id: crypto.randomUUID(),
    type,
    phaseEpoch: client.state.phaseEpoch,
    payload,
    ...(entityRevision === undefined ? {} : { entityRevision }),
  };
  return client.socket
    .timeout(8000)
    .emitWithAck("room:command", data) as Promise<Ack>;
}
async function accept(
  client: Client,
  type: string,
  payload: Record<string, unknown> = {},
  revision?: number,
) {
  const ack = await command(client, type, payload, revision);
  expect(ack, `${type}: ${ack.error ?? ""}`).toMatchObject({ ok: true });
  return ack;
}
async function start(dbPath: string) {
  const server = await createGameServer({
    dbPath,
    setupSecret: "fixture-only-secret",
  });
  await new Promise<void>((resolve) =>
    server.http.listen(0, "127.0.0.1", resolve),
  );
  cleanup.unshift(() => server.close());
  const address = server.http.address();
  if (!address || typeof address === "string")
    throw new Error("Expected ephemeral test port");
  const url = `http://127.0.0.1:${address.port}`;
  return { server, url };
}
async function post(url: string, path: string, body: unknown, token?: string) {
  const response = await fetch(url + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}
const ownStudio = (client: Client) =>
  client.state.studios.find(
    (s) =>
      s.id ===
      client.state.players.find((p) => p.id === client.session.playerId)
        ?.studioId,
  )!;

it("runs mixed 4/5/6 studios through real sockets, persistent recovery, staged reveals and majority redesign", async () => {
  const directory = await mkdtemp(join(tmpdir(), "beat-workshop-"));
  cleanup.push(() => rm(directory, { recursive: true, force: true }));
  const dbPath = join(directory, "session.sqlite");
  let fixture = await start(dbPath);
  const created = await post(
    fixture.url,
    "/api/rooms",
    { name: "Synthetic workshop", roles: "preferences" },
    "fixture-only-secret",
  );
  expect(created.status).toBe(201);
  const hostSession = created.body as Session;
  let host = await connect(fixture.url, hostSession);
  const invite = await accept(host, "invite.create", { kind: "projector" });
  const redeemed = await post(fixture.url, "/api/invites/redeem", {
    invite: (invite.data as { invite: string }).invite,
  });
  const projector = await connect(fixture.url, redeemed.body as Session);
  expect(projector.state.joinUrl).not.toContain(hostSession.token);
  expect(
    (await command(projector, "studio.create", { name: "Forbidden" })).ok,
  ).toBe(false);
  for (const n of [4, 5, 6])
    await accept(host, "studio.create", { name: `Studio ${n}` });
  const studioIds = host.state.studios.map((s) => s.id),
    groups: Client[][] = [];
  for (let index = 0; index < 3; index++) {
    const members: Client[] = [];
    for (let member = 0; member < index + 4; member++) {
      const response = await post(fixture.url, "/api/join", {
        code: hostSession.code,
        alias: `Test ${index}-${member}`,
        preferences: [ROLES[member]],
      });
      expect(response.status).toBe(201);
      const client = await connect(fixture.url, response.body as Session);
      await accept(client, "studio.join", { studioId: studioIds[index] });
      members.push(client);
    }
    groups.push(members);
  }
  const players = groups.flat();
  const foreign = await post(
    fixture.url,
    "/api/rooms",
    { name: "Other room" },
    "fixture-only-secret",
  );
  const otherHost = await connect(fixture.url, foreign.body as Session);
  expect(
    (
      await command(otherHost, "player.move", {
        playerId: players[0].session.playerId,
        studioId: studioIds[0],
      })
    ).ok,
  ).toBe(false);
  expect(otherHost.state.players).toHaveLength(0);
  const next = async (expected: Stage) => {
    await accept(host, "phase.next");
    expect(host.state.stage).toBe(expected);
    await Promise.all(players.map((p) => p.wait((v) => v.stage === expected)));
    await projector.wait((v) => v.stage === expected);
  };
  await next("orientation");
  for (const group of groups) {
    const members = group[0].state.players.filter((p) =>
      ownStudio(group[0]).members.includes(p.id),
    );
    expect(members.flatMap((p) => p.roles).sort()).toEqual([...ROLES].sort());
    expect(members.find((p) => p.roles.includes("publishing"))!.roles).toEqual([
      "publishing",
    ]);
  }
  const holder = (group: Client[], role: Role) =>
    group.find((client) =>
      client.state.players
        .find((p) => p.id === client.session.playerId)!
        .roles.includes(role),
    )!;
  const music = initialMusic(43);
  expect(
    (
      await command(holder(groups[0], "melody"), "track.save", {
        kind: "melody",
        track: music.tracks.melody,
        share: true,
      })
    ).ok,
  ).toBe(false);
  await next("origin_briefing");
  await next("origin");
  expect(host.state.clock.deadline! - Date.now()).toBeGreaterThan(85000);
  for (const group of groups) {
    const drums = holder(group, "drums"),
      melody = holder(group, "melody");
    await accept(
      drums,
      "track.save",
      { kind: "drums", track: music.tracks.drums, share: false },
      0,
    );
    expect(drums.state.ownDrafts?.drums?.notes.length).toBeGreaterThan(0);
    const teammate = group.find((p) => p !== drums)!;
    expect(ownStudio(teammate).drafts).toBeUndefined();
    expect(teammate.state.ownDrafts?.drums).toBeUndefined();
    expect(ownStudio(teammate).tracks!.drums.notes).toHaveLength(0);
    await accept(
      melody,
      "track.save",
      { kind: "melody", track: music.tracks.melody, share: true },
      0,
    );
    await teammate.wait(
      (v) =>
        v.studios.find((s) => s.id === studioIds[groups.indexOf(group)])?.tracks
          ?.melody.revision === 1,
    );
    expect(ownStudio(teammate).originSnapshot?.tracks.melody.notes).toEqual(
      music.tracks.melody.notes,
    );
  }
  expect(
    projector.state.studios.every(
      (s) => s.tracks === undefined && s.history === undefined,
    ),
  ).toBe(true);
  expect(
    groups[0][0].state.studios.find((s) => s.id === studioIds[1])!.tracks,
  ).toBeUndefined();
  // A recovered/expired server deadline is advisory: it neither advances nor locks work.
  const expired = fixture.server.store.get(hostSession.roomId)!;
  expired.clock.deadline = Date.now() - 15000;
  fixture.server.store.save(expired);
  const overtimeOriginator = holder(groups[0], "melody");
  await accept(
    overtimeOriginator,
    "track.save",
    { kind: "melody", track: music.tracks.melody, share: false },
    0,
  );
  expect(overtimeOriginator.state.stage).toBe("origin");
  expect(overtimeOriginator.state.clock.deadline).toBeLessThan(Date.now());
  await next("production_briefing");
  await next("production");
  await accept(host, "phase.pause");
  await holder(groups[0], "melody").wait((v) => v.clock.paused);
  expect(
    (
      await command(holder(groups[0], "melody"), "track.save", {
        kind: "melody",
        track: music.tracks.melody,
        share: true,
      })
    ).ok,
  ).toBe(false);
  const remaining = host.state.clock.remainingMs!;
  await accept(host, "phase.extend", { seconds: 15 });
  expect(host.state.clock.remainingMs).toBe(remaining + 15000);
  await accept(host, "phase.pause");
  await Promise.all(players.map((p) => p.wait((v) => !v.clock.paused)));
  // Exercise the actual atomic server command rather than a client-only mock.
  const combined = holder(groups[0], "bass");
  const ready = () =>
    combined.state.players.find((p) => p.id === combined.session.playerId)!
      .ready;
  expect(ready()).toBe(false);
  expect(
    (
      await command(
        combined,
        "track.save",
        { kind: "bass", track: music.tracks.bass, share: true, finish: true },
        99,
      )
    ).ok,
  ).toBe(false);
  expect(ready()).toBe(false);
  await accept(
    combined,
    "track.save",
    { kind: "bass", track: music.tracks.bass, share: true, finish: true },
    0,
  );
  expect(ready()).toBe(false);
  await accept(
    combined,
    "track.save",
    { kind: "harmony", track: music.tracks.harmony, share: true, finish: true },
    0,
  );
  expect(ready()).toBe(true);
  expect(combined.state.ownDrafts?.bass).toBeUndefined();
  expect(combined.state.ownDrafts?.harmony).toBeUndefined();
  expect(
    (
      await command(combined, "player.ready", {
        ready: false,
        expectedPhaseEpoch: combined.state.phaseEpoch - 1,
      })
    ).ok,
  ).toBe(false);
  expect(ready()).toBe(true);
  await Promise.all(
    groups.flatMap((group) =>
      (["melody", "drums", "bass", "harmony"] as TrackKind[]).map(
        async (kind) => {
          if (group === groups[0] && (kind === "bass" || kind === "harmony"))
            return;
          const track = structuredClone(music.tracks[kind]);
          if (kind === "melody") track.notes[0].pitch = 70;
          await accept(
            holder(group, kind),
            "track.save",
            { kind, track, share: true },
            kind === "melody" ? 1 : 0,
          );
        },
      ),
    ),
  );
  expect(
    (
      await command(holder(groups[0], "drums"), "track.save", {
        kind: "melody",
        track: music.tracks.melody,
        share: true,
        studioId: studioIds[1],
      })
    ).ok,
  ).toBe(false);
  expect(
    (
      await command(
        holder(groups[0], "melody"),
        "track.save",
        { kind: "melody", track: music.tracks.melody, share: true },
        0,
      )
    ).ok,
  ).toBe(false);
  expect(
    ownStudio(groups[0][0]).originSnapshot!.tracks.melody.notes[0].pitch,
  ).toBe(music.tracks.melody.notes[0].pitch);
  await next("remix_briefing");
  await next("remix");
  expect(
    (
      await command(holder(groups[0], "melody"), "track.save", {
        kind: "melody",
        track: music.tracks.melody,
        share: true,
      })
    ).ok,
  ).toBe(false);
  const production = structuredClone(
    ownStudio(groups[0][0]).productionSnapshot,
  );
  for (const group of groups) {
    const remix = holder(group, "remix"),
      arrangement = structuredClone(music.arrangement);
    arrangement.sections[0].tracks.harmony = false;
    arrangement.effect = "space";
    await accept(remix, "arrangement.save", { candidate: 1, arrangement }, 0);
    await accept(group[0], "remix.vote", { candidate: 1 });
    await accept(remix, "remix.select", { candidate: 1 });
  }
  expect(ownStudio(groups[0][0]).productionSnapshot).toEqual(production);
  await next("release_briefing");
  await next("release");
  expect(holder(groups[0], "publishing").state.publisherRule).toContain("100%");
  expect(holder(groups[0], "melody").state.publisherRule).toBeUndefined();
  expect(projector.state.publisherRule).toBeUndefined();
  for (const group of groups) {
    const publisher = holder(group, "publishing");
    await accept(publisher, "branding.save", {
      title: `Original ${groups.indexOf(group) + 1}`,
      cover: groups.indexOf(group),
      mood: "Bright",
      credit: "contributors",
      acknowledgment: "All six responsibilities",
    });
    await accept(publisher, "release.publish");
    expect((await command(publisher, "release.publish")).ok).toBe(false);
  }
  expect(
    (await command(holder(groups[0], "melody"), "release.publish")).ok,
  ).toBe(false);
  await next("listening");
  expect(
    projector.state.studios.every(
      (s) =>
        s.release &&
        s.release.ownerId === undefined &&
        s.release.credit === undefined &&
        s.release.acknowledgment === undefined,
    ),
  ).toBe(true);
  expect(projector.state.results).toBeUndefined();
  await accept(host, "audio.output", { outputId: "classroom-test" });
  await accept(host, "playback.control", {
    action: "play",
    studioId: studioIds[0],
  });
  expect(host.state.playback.status).toBe("playing");
  await accept(host, "playback.control", { action: "pause" });
  expect(host.state.playback.status).toBe("paused");
  await next("voting_briefing");
  await next("voting");
  expect(
    (
      await command(groups[0][0], "vote.save", {
        first: studioIds[0],
        second: studioIds[1],
      })
    ).ok,
  ).toBe(false);
  expect(
    (
      await command(groups[0][0], "vote.save", {
        first: studioIds[1],
        second: studioIds[1],
      })
    ).ok,
  ).toBe(false);
  await Promise.all(
    players.map(async (player) => {
      const own = ownStudio(player).id,
        others = studioIds.filter((id) => id !== own);
      await accept(player, "vote.save", {
        first: others[0],
        second: others[1],
      });
    }),
  );
  await accept(groups[0][0], "vote.save", {
    first: studioIds[2],
    second: studioIds[1],
  });
  await expect.poll(() => host.state.ballotCount).toBe(15);
  expect(projector.state.ballot).toBeUndefined();
  expect(projector.state.results).toBeUndefined();
  expect(groups[0][1].state.ballot?.playerId).toBe(
    groups[0][1].session.playerId,
  );
  await next("vote_closed");
  expect(projector.state.results).toBeUndefined();
  expect(
    (
      await command(groups[0][0], "vote.save", {
        first: studioIds[1],
        second: studioIds[2],
      })
    ).ok,
  ).toBe(false);
  await next("charts");
  expect(projector.state.results).toHaveLength(3);
  expect(
    projector.state.studios.every(
      (s) =>
        s.release?.ownerId === undefined && s.release?.credit === undefined,
    ),
  ).toBe(true);
  await next("ownership");
  expect(
    projector.state.studios.every(
      (s) => s.release?.ownerId && s.release.credit === "contributors",
    ),
  ).toBe(true);
  await next("history");
  expect(
    projector.state.studios.every(
      (s) =>
        s.history?.length &&
        s.originSnapshot &&
        s.productionSnapshot &&
        s.remixSnapshot,
    ),
  ).toBe(true);
  // Full restart preserves independent opaque host/player credentials and immutable releases.
  const frozen = structuredClone(host.state.studios.map((s) => s.release)),
    savedResults = structuredClone(host.state.results);
  players.forEach((p) => p.socket.disconnect());
  host.socket.disconnect();
  projector.socket.disconnect();
  otherHost.socket.disconnect();
  await fixture.server.close();
  fixture = await start(dbPath);
  host = await connect(fixture.url, hostSession);
  for (const player of players) {
    const response = await post(fixture.url, "/api/resume", {
      token: player.session.token,
    });
    expect(response.status).toBe(200);
    const replacement = await connect(fixture.url, player.session);
    player.socket = replacement.socket;
    Object.defineProperty(player, "state", { get: () => replacement.state });
    player.wait = replacement.wait;
  }
  const projected = await connect(fixture.url, redeemed.body as Session);
  projector.socket = projected.socket;
  Object.defineProperty(projector, "state", { get: () => projected.state });
  projector.wait = projected.wait;
  expect(host.state.stage).toBe("history");
  expect(host.state.results).toEqual(savedResults);
  expect(host.state.studios.map((s) => s.release)).toEqual(frozen);
  await next("redesign_briefing");
  await next("redesign");
  for (const group of groups) {
    const id = ownStudio(group[0]).id,
      design = ownStudio(group[0]).redesign!;
    const facilitator = group.find(
      (p) => p.session.playerId === design.facilitatorId,
    )!;
    expect(facilitator).toBeDefined();
    expect(
      facilitator.state.players.find(
        (p) => p.id === facilitator.session.playerId,
      )!.roles,
    ).not.toContain("publishing");
    const members = facilitator.state.players.filter((p) =>
      ownStudio(facilitator).members.includes(p.id),
    );
    const proposal = presetProposal(
      group.length === 4
        ? "equal-people"
        : group.length === 5
          ? "creator"
          : "community",
      members,
    );
    const nonfacilitator = group.find((p) => p !== facilitator)!;
    expect(
      (await command(nonfacilitator, "redesign.save", { proposal })).ok,
    ).toBe(false);
    await accept(nonfacilitator, "redesign.suggest", { proposal });
    await accept(facilitator, "redesign.save", { proposal }, 0);
    await accept(group[0], "redesign.approve", { approve: true }, 1);
    await accept(facilitator, "redesign.save", { proposal }, 1);
    expect(ownStudio(facilitator).redesign!.approvals).toEqual([]);
    expect(
      (await command(group[0], "redesign.approve", { approve: true }, 1)).ok,
    ).toBe(false);
    expect((await command(facilitator, "redesign.submit")).ok).toBe(false);
    const threshold = Math.floor(group.length / 2) + 1;
    for (const voter of group.slice(0, threshold))
      await accept(voter, "redesign.approve", { approve: true }, 2);
    await accept(facilitator, "redesign.submit");
    expect(ownStudio(facilitator).redesign!.submitted).toBe(true);
    await expect
      .poll(
        () =>
          host.state.studios.find((s) => s.id === id)!.redesign!.approvals
            .length,
      )
      .toBe(threshold);
  }
  await next("proposals");
  expect(projector.state.studios.every((s) => s.redesign?.final)).toBe(true);
  expect(projector.state.aggregate).toBeUndefined();
  expect(
    projector.state.studios.every((s) => s.redesign!.approvals.length === 0),
  ).toBe(true);
  await next("aggregate");
  expect(projector.state.aggregate!.count).toBe(3);
  expect(
    Object.values(projector.state.aggregate!.revenue).reduce(
      (a, b) => a + b,
      0,
    ),
  ).toBe(10000);
  expect(
    Object.values(projector.state.aggregate!.control).reduce(
      (a, b) => a + b,
      0,
    ),
  ).toBe(10000);
  expect(projector.state.allocations).toBeUndefined();
  expect((await command(host, "redesign.reopen")).ok).toBe(false);
  await next("comparison");
  for (const [studioId, allocations] of Object.entries(
    projector.state.allocations!,
  )) {
    const prize = projector.state.results!.find(
      (r) => r.studioId === studioId,
    )!.prizeCents;
    expect(allocations.reduce((sum, p) => sum + p.beforeCents, 0)).toBe(prize);
    expect(allocations.reduce((sum, p) => sum + p.afterCents, 0)).toBe(prize);
    expect(allocations.filter((p) => p.beforeControl === 10000)).toHaveLength(
      1,
    );
    expect(allocations.every((p) => p.beforeCredit)).toBe(true);
  }
  expect(
    projector.state.results!.reduce((sum, r) => sum + r.prizeCents, 0),
  ).toBe(250000);
  await next("closing");
  await next("ended");
  expect(host.state.stage).toBe("ended");
}, 60000);

it("scopes invitations, recovery, origins and exports to independent authenticated principals", async () => {
  const fixture = await start(":memory:");
  const created = await post(
    fixture.url,
    "/api/rooms",
    { name: "Security fixture" },
    "fixture-only-secret",
  );
  const host = await connect(fixture.url, created.body as Session);
  const issue = async (kind: "cohost" | "projector") => {
    const ack = await accept(host, "invite.create", { kind });
    return (ack.data as { invite: string }).invite;
  };
  const cohostInvite = await issue("cohost"),
    redeemed = await post(fixture.url, "/api/invites/redeem", {
      invite: cohostInvite,
    });
  expect(redeemed.status).toBe(200);
  expect(
    (await post(fixture.url, "/api/invites/redeem", { invite: cohostInvite }))
      .status,
  ).toBe(400);
  const cohost = await connect(fixture.url, redeemed.body as Session);
  await accept(cohost, "studio.create", { name: "Co-host studio" });
  expect((await command(cohost, "invite.create", { kind: "cohost" })).ok).toBe(
    false,
  );
  expect((await command(cohost, "room.delete", { confirm: true })).ok).toBe(
    false,
  );
  const projectionInvite = await issue("projector"),
    projectionSession = await post(fixture.url, "/api/invites/redeem", {
      invite: projectionInvite,
    }),
    projection = await connect(fixture.url, projectionSession.body as Session);
  const joined = await post(fixture.url, "/api/join", {
      code: host.session.code,
      alias: "Synthetic alias",
    }),
    player = await connect(fixture.url, joined.body as Session);
  expect(
    (
      await command(player, "roles.assign", {
        assignments: { [player.session.playerId!]: ["publishing"] },
      })
    ).ok,
  ).toBe(false);
  for (const type of [
    "phase.next",
    "phase.pause",
    "settings.update",
    "studio.create",
    "player.move",
  ])
    expect(
      (
        await command(projection, type, {
          name: "Forbidden",
          playerId: player.session.playerId,
          studioId: host.state.studios[0].id,
        })
      ).ok,
    ).toBe(false);
  const malformed = await post(fixture.url, "/api/join", {
    code: host.session.code,
    alias: "<script>alert(1)</script>",
  });
  expect(malformed.status).toBe(400);
  expect(
    (
      await post(fixture.url, "/api/join", {
        code: host.session.code,
        alias: "A".repeat(40000),
      })
    ).status,
  ).toBe(413);
  const deniedExport = await fetch(
    `${fixture.url}/api/rooms/${host.session.roomId}/export`,
    { headers: { Authorization: `Bearer ${player.session.token}` } },
  );
  expect(deniedExport.status).toBe(403);
  const exportResponse = await fetch(
    `${fixture.url}/api/rooms/${host.session.roomId}/export`,
    { headers: { Authorization: `Bearer ${host.session.token}` } },
  );
  const exported = await exportResponse.json();
  expect(exportResponse.status).toBe(200);
  expect(JSON.stringify(exported)).not.toContain("Synthetic alias");
  expect(JSON.stringify(exported)).not.toContain(player.session.token);
  const rejectedOrigin = await fetch(`${fixture.url}/api/health`, {
    headers: { Origin: "https://unapproved.invalid" },
  });
  expect(rejectedOrigin.status).toBe(403);
  const foreign = io(fixture.url, {
    auth: { token: player.session.token },
    transports: ["websocket"],
    extraHeaders: { Origin: "https://unapproved.invalid" },
    forceNew: true,
    reconnection: false,
  });
  cleanup.unshift(async () => {
    foreign.disconnect();
  });
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Foreign WebSocket origin was not rejected")),
      5000,
    );
    foreign.once("connect_error", () => {
      clearTimeout(timer);
      resolve();
    });
    foreign.once("connect", () => {
      clearTimeout(timer);
      reject(new Error("Foreign WebSocket origin connected"));
    });
  });
  const recovered = await post(
    fixture.url,
    "/api/recover",
    {
      playerId: player.session.playerId,
      reason: "Synthetic second-device rehearsal",
    },
    host.session.token,
  );
  expect(recovered.status).toBe(200);
  expect(recovered.body.token).not.toBe(player.session.token);
  expect(
    (await post(fixture.url, "/api/resume", { token: player.session.token }))
      .status,
  ).toBe(401);
  const replacement = await connect(fixture.url, recovered.body as Session);
  expect(
    replacement.state.players.filter((p) => p.id === player.session.playerId),
  ).toHaveLength(1);
  await accept(host, "invite.revoke");
  await expect.poll(() => cohost.socket.connected).toBe(false);
  await expect.poll(() => projection.socket.connected).toBe(false);
  expect(
    (await post(fixture.url, "/api/resume", { token: cohost.session.token }))
      .status,
  ).toBe(401);
  const rows = fixture.server.store.db
    .prepare("SELECT hash,body FROM sessions")
    .all();
  expect(JSON.stringify(rows)).not.toContain(host.session.token);
  expect(JSON.stringify(rows)).not.toContain(recovered.body.token);
}, 20000);
