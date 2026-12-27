import { expect, it } from "vitest";
import {
  aggregateProposals,
  allocateStudio,
  initialMusic,
  presetProposal,
  roleAssignments,
  seededRandom,
  scoreRoom,
} from "../src/shared/domain";
import { balanceTeams } from "../src/shared/teams";
import { largestRemainder } from "../src/shared/math";
import {
  ROLES,
  type Room,
  type Studio,
  type Player,
} from "../src/shared/types";

function makeRoom(origins: (string | null)[]): Room {
  const players = origins.map(
    (studioId, i) =>
      ({
        id: `p${String(i).padStart(2, "0")}`,
        alias: `Alias ${i}`,
        studioId,
        roles: [],
        preferences: [],
        spectator: false,
        connected: true,
        ready: false,
        acknowledged: false,
      }) as Player,
  );
  const studios = [
    ...new Set(origins.filter((id): id is string => id !== null)),
  ]
    .sort()
    .map(
      (id) =>
        ({
          id,
          name: id,
          members: players.filter((p) => p.studioId === id).map((p) => p.id),
          release: { ownerId: "", credit: "contributors" },
        }) as unknown as Studio,
    );
  return {
    players,
    studios,
    revision: 1,
    settings: { prizes: [150001, 100001, 50001] },
    ballots: [],
    judging: [],
    results: [],
    unranked: false,
    judged: false,
  } as unknown as Room;
}
function quality(
  room: Room,
  groups: { id: string; members: string[] }[],
): [number, number] {
  let pairs = 0,
    retained = 0;
  for (const g of groups) {
    const members = g.members.map((id) =>
      room.players.find((p) => p.id === id)!,
    );
    retained += members.filter((p) => p.studioId === g.id).length;
    for (let a = 0; a < members.length; a++)
      for (let b = a + 1; b < members.length; b++)
        if (members[a].studioId && members[a].studioId === members[b].studioId)
          pairs++;
  }
  return [pairs, retained];
}
it("matches an independent exhaustive eight-player partition oracle for every binary friend grouping", () => {
  for (let origins = 0; origins < 256; origins++) {
    const room = makeRoom(
      Array.from({ length: 8 }, (_, i) => (origins & (1 << i) ? "a" : "b")),
    );
    let optimum: [number, number] = [-1, -1];
    for (let mask = 0; mask < 256; mask++) {
      if (mask.toString(2).replaceAll("0", "").length !== 4) continue;
      for (const swap of [false, true]) {
        const g = [
          {
            id: swap ? "a" : "b",
            members: room.players
              .filter((_, i) => mask & (1 << i))
              .map((p) => p.id),
          },
          {
            id: swap ? "b" : "a",
            members: room.players
              .filter((_, i) => !(mask & (1 << i)))
              .map((p) => p.id),
          },
        ];
        // A missing studio is represented by a newly created ID, so none of its members can be retained.
        const q = quality(room, g);
        if (q[0] > optimum[0] || (q[0] === optimum[0] && q[1] > optimum[1]))
          optimum = q;
      }
    }
    expect(quality(room, balanceTeams(room).teams)).toEqual(optimum);
  }
});
it("preserves assignment invariants for randomly scattered groups, spectators and stale empty studios", () => {
  const rng = seededRandom(617);
  for (let trial = 0; trial < 30; trial++) {
    const n = 13 + Math.floor(rng() * 48),
      room = makeRoom(
        Array.from({ length: n }, () =>
          rng() < 0.2 ? null : `g${Math.floor(rng() * Math.ceil(n / 5))}`,
        ),
      );
    room.studios.push({
      id: "empty",
      name: "Empty",
      members: [],
    } as unknown as Studio);
    room.players.push({
      id: "spectator",
      spectator: true,
      studioId: null,
    } as Player);
    const before = structuredClone(room),
      plan = balanceTeams(room);
    expect(plan.feasible).toBe(true);
    expect(
      plan.teams.every((g) => g.members.length >= 4 && g.members.length <= 6),
    ).toBe(true);
    expect(plan.teams.flatMap((g) => g.members).sort()).toEqual(
      room.players
        .filter((p) => !p.spectator)
        .map((p) => p.id)
        .sort(),
    );
    expect(room).toEqual(before);
  }
});
it("conserves arbitrary integer totals in largest remainder allocations", () => {
  const rng = seededRandom(921);
  for (let i = 0; i < 1000; i++) {
    const total = Math.floor(rng() * 1_000_000),
      weights = Array.from(
        { length: 1 + Math.floor(rng() * 12) },
        () => Math.floor(rng() * 10000) + 1,
      ),
      values = largestRemainder(total, weights),
      sum = weights.reduce((a, b) => a + b, 0);
    expect(values.reduce((a, b) => a + b, 0)).toBe(total);
    values.forEach((value, j) => {
      const exact = (total * weights[j]) / sum;
      expect(value).toBeGreaterThanOrEqual(Math.floor(exact));
      expect(value).toBeLessThanOrEqual(Math.ceil(exact));
    });
  }
});
it("supports equal-person allocations and aggregate role-first money conservation for mixed four/five/six studios", () => {
  const room = makeRoom([]);
  room.players = [];
  room.studios = [];
  for (const n of [4, 5, 6]) {
    const studioId = `s${n}`,
      members = Array.from(
        { length: n },
        (_, i) =>
          ({
            id: `${studioId}p${i}`,
            alias: "Example",
            roles: [],
            preferences: [],
            studioId,
            spectator: false,
          }) as unknown as Player,
      );
    const roles = roleAssignments(members, "random", n);
    members.forEach((p) => (p.roles = roles[p.id]));
    const proposal = presetProposal("equal-people", members),
      owner = members.find((p) => p.roles.includes("publishing"))!;
    const s = {
      id: studioId,
      name: studioId,
      members: members.map((p) => p.id),
      release: { ownerId: owner.id, credit: "contributors" },
      redesign: { submitted: true, final: proposal },
    } as unknown as Studio;
    room.studios.push(s);
    room.players.push(...members);
    room.results.push({ studioId, prizeCents: 150001 } as never);
    const totals = members.map((p) =>
      p.roles.reduce((sum, role) => sum + proposal.revenue[role], 0),
    );
    expect(Math.max(...totals) - Math.min(...totals)).toBeLessThanOrEqual(1);
  }
  room.aggregate = aggregateProposals(room.studios)!;
  expect(
    ROLES.reduce((sum, role) => sum + room.aggregate!.revenue[role], 0),
  ).toBe(10000);
  for (const studio of room.studios) {
    const allocations = allocateStudio(room, studio);
    expect(allocations.reduce((sum, p) => sum + p.afterCents, 0)).toBe(150001);
    expect(allocations.reduce((sum, p) => sum + p.beforeCents, 0)).toBe(150001);
    expect(allocations.every((p) => p.beforeCredit && p.afterCredit)).toBe(
      true,
    );
  }
});
it("keeps exact rational ties and configured proportional prize money across randomized complete ballots", () => {
  const rng = seededRandom(188);
  for (let trial = 0; trial < 30; trial++) {
    const room = makeRoom(
      Array.from({ length: 24 }, (_, i) => String(Math.floor(i / 6))),
    );
    for (const player of room.players) {
      const others = room.studios
        .filter((s) => s.id !== player.studioId)
        .map((s) => s.id)
        .sort(() => rng() - 0.5);
      room.ballots.push({
        playerId: player.id,
        studioId: player.studioId!,
        first: others[0],
        second: others[1],
      });
    }
    const results = scoreRoom(room);
    expect(results.reduce((sum, r) => sum + r.prizeCents, 0)).toBe(300003);
    expect(
      results.every(
        (r) => r.missingSourceStudios.length === 0 && BigInt(r.score.den) > 0n,
      ),
    ).toBe(true);
  }
});
it("starters stay inside their canonical scale and grid across arbitrary seeds", () => {
  for (let seed = 0; seed < 100; seed++) {
    const music = initialMusic(seed);
    for (const [kind, track] of Object.entries(music.tracks))
      for (const note of track.notes) {
        expect(note.step).toBeGreaterThanOrEqual(0);
        expect(note.step).toBeLessThan(
          kind === "drums" ? 32 : kind === "harmony" ? 4 : 16,
        );
        if (kind === "melody" || kind === "bass")
          expect([0, 3, 5, 7, 10]).toContain(note.pitch % 12);
        expect(note.velocity).toBeGreaterThan(0);
        expect(note.velocity).toBeLessThanOrEqual(1);
      }
  }
});
