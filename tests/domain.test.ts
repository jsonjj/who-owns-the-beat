import { describe, expect, it } from "vitest";
import {
  aggregateProposals,
  allocateStudio,
  durationFor,
  initialMusic,
  presetProposal,
  roleAssignments,
  scoreRoom,
  stageNext,
  validateProposal,
} from "../src/shared/domain";
import { balanceTeams } from "../src/shared/teams";
import {
  largestRemainder,
  rational,
  addRational,
  compareRational,
} from "../src/shared/math";
import {
  ROLES,
  STAGES,
  type Player,
  type Room,
  type Studio,
} from "../src/shared/types";

const player = (id: string, studioId: string | null = null): Player => ({
  id,
  alias: id,
  studioId,
  roles: [],
  preferences: [],
  ready: false,
  spectator: false,
  connected: true,
  acknowledged: false,
});
const studio = (id: string, members: string[] = []): Studio =>
  ({
    id,
    name: id,
    members,
    release: {
      id: `release-${id}`,
      title: id,
      studioName: id,
      cover: 0,
      mood: "",
      credit: "publisher",
      acknowledgment: "",
      ownerId: members.at(-1) ?? "",
      music: {} as never,
      lockedAt: 1,
    },
  }) as unknown as Studio;
function room(sizes: number[]): Room {
  const studios: Studio[] = [],
    players: Player[] = [];
  sizes.forEach((size, i) => {
    const id = String.fromCharCode(97 + i);
    const members = Array.from({ length: size }, (_, j) =>
      player(`${id}${j}`, id),
    );
    players.push(...members);
    studios.push(
      studio(
        id,
        members.map((p) => p.id),
      ),
    );
  });
  return {
    id: "room",
    revision: 7,
    players,
    studios,
    ballots: [],
    judging: [],
    judged: false,
    unranked: false,
    settings: {
      roles: "random",
      formation: "self",
      prizes: [150000, 100000, 50000],
    },
  } as unknown as Room;
}

describe("exact arithmetic", () => {
  it("reduces rational values and compares without floating point", () => {
    expect(rational(4n, 6n)).toEqual({ num: 2n, den: 3n });
    expect(addRational(rational(1n, 3n), rational(1n, 6n))).toEqual({
      num: 1n,
      den: 2n,
    });
    expect(
      compareRational(
        rational(9007199254740993n, 9007199254740994n),
        rational(9007199254740992n, 9007199254740993n),
      ),
    ).toBe(1);
  });
  it("allocates every cent by fractional remainder then declared key order", () => {
    expect(largestRemainder(2, [1, 1, 1])).toEqual([1, 1, 0]);
    expect(largestRemainder(7, [1, 2, 3])).toEqual([1, 2, 4]);
    expect(largestRemainder(0, [0, 0])).toEqual([0, 0]);
    expect(() => largestRemainder(1, [0, 0])).toThrow();
  });
});

describe("roles and timing", () => {
  it.each([4, 5, 6])(
    "assigns all six responsibilities exactly once for %i people",
    (n) => {
      const members = Array.from({ length: n }, (_, i) => player(String(i)));
      const assignments = roleAssignments(members, "random", 42);
      expect(Object.values(assignments).flat().sort()).toEqual(
        [...ROLES].sort(),
      );
      expect(
        Object.values(assignments).find((r) => r.includes("publishing")),
      ).toEqual(["publishing"]);
      expect(
        Object.values(assignments)
          .map((r) => r.length)
          .sort(),
      ).toEqual(
        n === 4 ? [1, 1, 1, 3] : n === 5 ? [1, 1, 1, 1, 2] : [1, 1, 1, 1, 1, 1],
      );
      expect(roleAssignments(members, "random", 42)).toEqual(assignments);
    },
  );
  it("maximizes stated role preferences across combined roles", () => {
    const members = Array.from({ length: 4 }, (_, i) => player(String(i)));
    members[0].preferences = ["publishing"];
    members[1].preferences = ["melody"];
    members[2].preferences = ["drums"];
    members[3].preferences = ["bass", "harmony", "remix"];
    expect(roleAssignments(members, "preferences", 42)).toEqual({
      "0": ["publishing"],
      "1": ["melody"],
      "2": ["drums"],
      "3": ["bass", "harmony", "remix"],
    });
  });
  it("validates manually supplied exact combinations", () => {
    const members = Array.from({ length: 4 }, (_, i) => player(String(i)));
    expect(() => roleAssignments(members, "manual", 1)).toThrow();
    members.forEach(
      (p, i) =>
        (p.roles = [
          ...(
            [
              ["melody"],
              ["drums"],
              ["bass", "harmony", "remix"],
              ["publishing"],
            ] as const
          )[i],
        ]),
    );
    expect(roleAssignments(members, "manual", 1)["2"]).toEqual([
      "bass",
      "harmony",
      "remix",
    ]);
  });
  it("gives timers only to active phases and never advances via time", () => {
    expect(
      ["origin", "production", "remix", "release"].map((s) =>
        durationFor(s as never, 8),
      ),
    ).toEqual([90000, 210000, 120000, 60000]);
    expect(durationFor("voting", 8)).toBe(60000);
    expect(durationFor("redesign", 8)).toBe(180000);
    expect(durationFor("origin_briefing", 8)).toBeNull();
    for (let i = 0; i < STAGES.length - 1; i++)
      expect(stageNext(STAGES[i])).toBe(STAGES[i + 1]);
    expect(stageNext("ended")).toBe("ended");
  });
  it("creates independent deterministic original starter music", () => {
    const a = initialMusic(17),
      b = initialMusic(17);
    expect(a).toEqual(b);
    a.tracks.melody.notes[0].pitch = 99;
    expect(b.tracks.melody.notes[0].pitch).not.toBe(99);
    expect(b.arrangement.sections).toHaveLength(2);
    expect(Object.values(b.tracks).every((t) => t.notes.length > 0)).toBe(true);
  });
});

describe("studio-normalized score and prize allocation", () => {
  it("weights small and large source studios equally with exact rational scores", () => {
    const r = room([4, 6, 5]);
    r.ballots = [
      ...r.players
        .filter((p) => p.studioId === "a")
        .map((p) => ({
          playerId: p.id,
          studioId: "a",
          first: "b",
          second: "c",
        })),
      ...r.players
        .filter((p) => p.studioId === "b")
        .map((p) => ({
          playerId: p.id,
          studioId: "b",
          first: "c",
          second: "a",
        })),
      { playerId: "c0", studioId: "c", first: "a", second: "b" },
    ];
    const result = scoreRoom(r);
    expect(result.map((x) => [x.studioId, x.score])).toEqual(
      ["a", "b", "c"].map((id) => [id, { num: "3", den: "2" }]),
    );
    expect(result.map((x) => x.rank)).toEqual([1, 1, 1]);
    expect(result.map((x) => x.prizeCents)).toEqual([100000, 100000, 100000]);
  });
  it("awards distinct positive proportional prizes in a three-studio workshop", () => {
    const r = room([4, 4, 4]);
    r.ballots = r.players.map((p) => {
      const index = Number(p.id.slice(1));
      const first =
        p.studioId === "a"
          ? index === 3
            ? "c"
            : "b"
          : p.studioId === "b"
            ? "a"
            : index === 3
              ? "b"
              : "a";
      const second = ["a", "b", "c"].find(
        (id) => id !== p.studioId && id !== first,
      )!;
      return { playerId: p.id, studioId: p.studioId!, first, second };
    });
    const result = scoreRoom(r);
    expect(
      result.map((x) => [x.studioId, x.rank, x.rawPoints, x.prizeCents]),
    ).toEqual([
      ["a", 1, 15, 125000],
      ["b", 2, 12, 100000],
      ["c", 3, 9, 75000],
    ]);
    expect(result.reduce((sum, x) => sum + x.prizeCents, 0)).toBe(300000);
  });
  it("pays every scored studio in larger workshops, not only the top three", () => {
    const r = room([4, 4, 4, 4, 4, 4]);
    r.judged = true;
    r.judging = ["b", "c", "d", "e", "f"].map((second, i) => ({
      playerId: `judge-${i}`,
      studioId: "",
      first: "a",
      second,
    }));
    const result = scoreRoom(r);
    expect(result.find((x) => x.studioId === "a")?.prizeCents).toBe(200000);
    expect(
      result.filter((x) => x.studioId !== "a").map((x) => x.prizeCents),
    ).toEqual([20000, 20000, 20000, 20000, 20000]);
    expect(result.reduce((sum, x) => sum + x.prizeCents, 0)).toBe(300000);
  });
  it("allocates proportional money in a six-studio student vote with dominant support", () => {
    const r = room([4, 4, 4, 4, 4, 4]);
    r.ballots = r.players.map((p) => {
      const first = p.studioId === "a" ? "b" : "a";
      const other = r.studios
        .map((s) => s.id)
        .filter((id) => id !== p.studioId && id !== first);
      const second = other[Number(p.id.slice(1)) % other.length];
      return { playerId: p.id, studioId: p.studioId!, first, second };
    });
    const result = scoreRoom(r);
    expect(result[0]).toMatchObject({
      studioId: "a",
      rawPoints: 40,
      prizeCents: 166667,
    });
    expect(result.every((x) => x.prizeCents > 0)).toBe(true);
    expect(result.reduce((sum, x) => sum + x.prizeCents, 0)).toBe(300000);
  });
  it("allocates zero to a zero-score studio and conserves odd cents", () => {
    const r = room([4, 4, 4, 4, 4]);
    r.settings.prizes = [100, 0, 1];
    r.judged = true;
    r.judging = [{ playerId: "judge", studioId: "", first: "a", second: "b" }];
    expect(scoreRoom(r).map((x) => x.prizeCents)).toEqual([67, 34, 0, 0, 0]);
  });
  it("discloses missing source studios and averages only eligible ballots", () => {
    const r = room([4, 4, 4]);
    r.ballots = [
      { playerId: "a0", studioId: "a", first: "b", second: "c" },
      { playerId: "b0", studioId: "b", first: "a", second: "c" },
    ];
    const results = scoreRoom(r);
    expect(results.find((x) => x.studioId === "a")).toMatchObject({
      score: { num: "2", den: "1" },
      missingSourceStudios: ["c"],
    });
    expect(results.find((x) => x.studioId === "c")).toMatchObject({
      score: { num: "1", den: "1" },
      missingSourceStudios: [],
    });
  });
  it("splits the full pot for tied judged studios", () => {
    const r = room([4, 4]);
    r.judged = true;
    r.judging = [
      { playerId: "host", studioId: "", first: "a", second: "b" },
      { playerId: "cohost", studioId: "", first: "b", second: "a" },
    ];
    expect(scoreRoom(r).map((x) => [x.rank, x.prizeCents])).toEqual([
      [1, 150000],
      [1, 150000],
    ]);
  });
  it("does not rank when a candidate has no eligible source data", () => {
    const r = room([4, 4, 4]);
    r.ballots = [{ playerId: "a0", studioId: "a", first: "b", second: "c" }];
    expect(scoreRoom(r).every((x) => x.rank === 0 && x.prizeCents === 0)).toBe(
      true,
    );
  });
  it("does not invent rankings when no valid votes exist", () => {
    const r = room([4, 4, 4]);
    expect(scoreRoom(r).every((x) => x.rank === 0 && x.prizeCents === 0)).toBe(
      true,
    );
    r.ballots = [
      { playerId: "a0", studioId: "a", first: "a", second: "b" },
      { playerId: "intruder", studioId: "a", first: "b", second: "c" },
    ];
    expect(scoreRoom(r).every((x) => x.rank === 0)).toBe(true);
  });
});

describe("redesign proposals and allocations", () => {
  it("distinguishes equal people from equal responsibilities for combined roles", () => {
    const r = room([4]);
    const roles = roleAssignments(r.players, "random", 1);
    r.players.forEach((p) => (p.roles = roles[p.id]));
    const equal = presetProposal("equal-people", r.players);
    expect(ROLES.reduce((sum, role) => sum + equal.revenue[role], 0)).toBe(
      10000,
    );
    for (const p of r.players)
      expect(p.roles.reduce((sum, role) => sum + equal.revenue[role], 0)).toBe(
        2500,
      );
    expect(equal.revenue).not.toEqual(
      presetProposal("equal-role", r.players).revenue,
    );
  });
  it("rejects negative, fractional, unknown or nonsumming shares and unsafe text", () => {
    const p = presetProposal("equal-role", []);
    expect(validateProposal(p)).toEqual(p);
    for (const revenue of [
      { ...p.revenue, melody: -1 },
      { ...p.revenue, melody: 1.5 },
      { ...p.revenue, other: 1 },
    ])
      expect(() => validateProposal({ ...p, revenue })).toThrow();
    expect(() =>
      validateProposal({ ...p, rationale: "x".repeat(601) }),
    ).toThrow();
    expect(() =>
      validateProposal({ ...p, credits: ["melody", "melody"] }),
    ).toThrow();
  });
  it("averages studios equally, rounds both systems independently and includes credit ties", () => {
    const r = room([4, 6]);
    const a = presetProposal("creator", []),
      b = presetProposal("community", []);
    a.credits = ["melody"];
    b.credits = ["publishing"];
    r.studios.forEach(
      (s, i) =>
        (s.redesign = {
          submitted: true,
          unresolved: false,
          final: i ? b : a,
        } as never),
    );
    const agg = aggregateProposals(r.studios)!;
    expect(agg.count).toBe(2);
    expect(Object.values(agg.revenue).reduce((a, b) => a + b, 0)).toBe(10000);
    expect(Object.values(agg.control).reduce((a, b) => a + b, 0)).toBe(10000);
    expect(agg.rawRevenue.melody).toBe(a.revenue.melody + b.revenue.melody);
    expect(agg.credits).toEqual(["melody", "publishing"]);
    expect(agg.creditPercent.melody).toBe(50);
    expect(agg.control.common).toBe(5000);
  });
  it("includes host-confirmed unresolved submitted finals unless explicitly excluded", () => {
    const r = room([4]);
    r.studios[0].redesign = {
      submitted: true,
      unresolved: true,
      final: presetProposal("publisher", []),
    } as never;
    expect(aggregateProposals(r.studios)).toMatchObject({
      count: 1,
      revenue: { publishing: 7500 },
    });
    (
      r.studios[0].redesign as unknown as { excludedReason?: string }
    ).excludedReason = "Host excluded without consensus";
    expect(aggregateProposals(r.studios)).toBeNull();
  });
  it("includes studios excluded from music ranking when their redesign proposal is valid", () => {
    const r = room([4]);
    r.studios[0].excludedReason = "Audio release withdrawn";
    r.studios[0].redesign = {
      submitted: true,
      unresolved: false,
      final: presetProposal("equal-role", []),
    } as never;
    expect(aggregateProposals(r.studios)).toMatchObject({
      count: 1,
      excluded: [],
    });
  });
  it("excludes missing proposals rather than treating them as zeros", () => {
    const r = room([4, 4]);
    expect(aggregateProposals(r.studios)).toBeNull();
    r.studios[0].redesign = {
      submitted: true,
      unresolved: false,
      final: presetProposal("equal-role", []),
    } as never;
    expect(aggregateProposals(r.studios)).toMatchObject({
      count: 1,
      excluded: ["b"],
    });
  });
  it("rounds to roles first then combines persons and conserves cents and control", () => {
    const r = room([4]);
    const assignments = roleAssignments(r.players, "random", 13);
    r.players.forEach((p) => (p.roles = assignments[p.id]));
    const publisher = r.players.find((p) => p.roles.includes("publishing"))!;
    r.studios[0].release!.ownerId = publisher.id;
    r.results = [{ studioId: "a", prizeCents: 2 } as never];
    r.studios[0].redesign = {
      submitted: true,
      unresolved: false,
      final: presetProposal("equal-role", []),
    } as never;
    r.aggregate = aggregateProposals(r.studios)!;
    const allocations = allocateStudio(r, r.studios[0]);
    expect(allocations.reduce((s, p) => s + p.afterCents, 0)).toBe(2);
    expect(allocations.reduce((s, p) => s + p.beforeCents, 0)).toBe(2);
    expect(
      allocations.find((p) => p.roles.includes("melody"))!.afterCents,
    ).toBe(1);
    expect(allocations.find((p) => p.roles.includes("drums"))!.afterCents).toBe(
      1,
    );
    expect(allocations.find((p) => p.playerId === publisher.id)).toMatchObject({
      beforeCents: 2,
      beforeControl: 10000,
      beforeCredit: true,
    });
    expect(allocations.reduce((s, p) => s + p.afterControl, 0)).toBe(10000);
  });
});

describe("fair formation", () => {
  it("preserves existing valid friend groups without mutations", () => {
    const r = room([4, 6, 5]),
      original = structuredClone(r);
    const plan = balanceTeams(r);
    expect(plan.feasible).toBe(true);
    expect(plan.moves).toEqual([]);
    expect(plan.teams.map((t) => t.members)).toEqual(
      r.studios.map((s) => s.members),
    );
    expect(r).toEqual(original);
  });
  it("honestly rejects seven participants and spectator count does not affect feasibility", () => {
    const r = room([6]);
    r.players.push(player("extra"));
    r.players.push({ ...player("spectator"), spectator: true });
    expect(balanceTeams(r)).toMatchObject({ feasible: false, revision: 7 });
  });
  it("turns five plus two into valid four plus four only after enough participants join", () => {
    const r = room([5, 2]);
    expect(balanceTeams(r).feasible).toBe(false);
    r.players.push(player("new"));
    const plan = balanceTeams(r);
    expect(plan.feasible).toBe(true);
    expect(plan.teams.map((t) => t.members.length).sort()).toEqual([4, 4]);
    expect(new Set(plan.teams.flatMap((t) => t.members)).size).toBe(8);
  });
  it("maintains feasibility, deterministic membership, and unique assignment for all counts to sixty", () => {
    for (let n = 4; n <= 60; n++) {
      const r = room([]);
      r.players = Array.from({ length: n }, (_, i) => player(`p${i}`));
      const a = balanceTeams(r),
        b = balanceTeams(r);
      expect(a).toEqual(b);
      if (n === 7) {
        expect(a.feasible).toBe(false);
        continue;
      }
      expect(a.feasible).toBe(true);
      expect(
        a.teams.every((t) => t.members.length >= 4 && t.members.length <= 6),
      ).toBe(true);
      expect(a.teams.flatMap((t) => t.members).sort()).toEqual(
        r.players.map((p) => p.id).sort(),
      );
    }
  });
});
