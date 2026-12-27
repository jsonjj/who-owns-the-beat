import {
  ROLES,
  STAGES,
  type Aggregate,
  type Allocation,
  type Ballot,
  type ControlShares,
  type Music,
  type Player,
  type Proposal,
  type Result,
  type Room,
  type Settings,
  type Shares,
  type Stage,
  type Studio,
  type Track,
  type Role,
} from "./types";
import {
  addRational,
  compareRational,
  largestRemainder,
  rational,
} from "./math";
export { balanceTeams } from "./teams";

/** Small deterministic PRNG for assignment and original note/noise seeds; never credentials. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let n = state;
    n = Math.imul(n ^ (n >>> 15), n | 1);
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}
export function initialMusic(seed = 1): Music {
  const random = seededRandom(seed);
  const pick = <T>(items: T[]): T => items[Math.floor(random() * items.length)];
  const notes = (
    steps: number[],
    pitch: (step: number, index: number) => number,
    length: number,
    strength = 0.72,
  ) =>
    steps.map((step, index) => ({
      step,
      pitch: pitch(step, index),
      length,
      velocity: Math.round((strength + random() * 0.1 - 0.05) * 100) / 100,
    }));
  // Every groove is original, in the same C minor pentatonic palette and
  // two-bar grid. Vary both the rhythm and pitch instead of just the timbre.
  const twoBars = (patterns: number[][], size: number) => [
    ...pick(patterns),
    ...pick(patterns).map((step) => step + size),
  ];
  const melodySteps = twoBars(
    [
      [0, 2, 4, 7],
      [0, 1, 3, 6],
      [0, 3, 5, 6],
      [0, 2, 3, 5, 7],
      [0, 4, 6],
      [0, 1, 4, 6, 7],
    ],
    8,
  );
  const bassSteps = twoBars(
    [
      [0, 3, 6],
      [0, 2, 5],
      [0, 4, 7],
      [0, 2, 4, 6],
      [0, 5],
      [0, 1, 4, 7],
    ],
    8,
  );
  const kickSteps = twoBars(
    [
      [0, 7, 10],
      [0, 6, 12],
      [0, 3, 10, 15],
      [0, 8, 11],
      [0, 5, 8, 14],
      [0, 7, 12],
    ],
    16,
  );
  const snares = pick([[4, 12], [8], [4, 12, 15]]);
  const hatSteps = twoBars(
    [
      [0, 4, 8, 12],
      [2, 6, 10, 14],
      [0, 2, 4, 6, 8, 10, 12, 14],
      [0, 3, 6, 8, 11, 14],
      [0, 4, 6, 10, 12, 14],
    ],
    16,
  );
  const chords = pick([
    [48, 48, 51, 55],
    [48, 51, 55, 48],
    [48, 55, 51, 58],
    [48, 58, 51, 55],
    [51, 48, 55, 58],
    [48, 55, 58, 48],
    [55, 48, 51, 48],
    [48, 51, 58, 55],
    [51, 58, 48, 55],
    [55, 51, 48, 58],
    [48, 58, 55, 51],
    [58, 51, 55, 48],
  ]);
  const melodyScale = [60, 63, 65, 67, 70];
  const bassScale = [36, 39, 41, 43, 46];
  const tracks: Music["tracks"] = {
    melody: {
      kind: "melody",
      instrument: "keys",
      volume: 0.75,
      revision: 0,
      notes: notes(
        melodySteps,
        (step) => (step % 8 === 0 ? pick([60, 63, 67]) : pick(melodyScale)),
        1,
      ),
    },
    drums: {
      kind: "drums",
      instrument: "kit",
      volume: 0.8,
      revision: 0,
      notes: [
        ...notes(kickSteps, () => 0, 1, 0.85),
        ...notes(
          [...snares, ...snares.map((step) => step + 16)],
          () => pick([1, 1, 4]),
          1,
          0.76,
        ),
        ...notes(hatSteps, () => 2, 1, 0.44),
        ...notes(
          pick([[14, 30], [6, 22], [10, 26], [30], []]),
          () => 3,
          1,
          0.44,
        ),
        ...notes(pick([[11, 27], [7, 19, 31], [15, 29], []]), () => 5, 1, 0.55),
      ],
    },
    bass: {
      kind: "bass",
      instrument: "sub",
      volume: 0.7,
      revision: 0,
      notes: notes(
        bassSteps,
        (step) => (step % 8 === 0 ? pick([36, 39, 43]) : pick(bassScale)),
        1,
        0.76,
      ),
    },
    harmony: {
      kind: "harmony",
      instrument: "pad",
      volume: 0.55,
      revision: 0,
      notes: notes([0, 1, 2, 3], (_s, i) => chords[i], 1, 0.65),
    },
  };
  const section = () => ({
    tracks: { melody: true, drums: true, bass: true, harmony: true },
    volumes: { melody: 1, drums: 1, bass: 1, harmony: 1 },
  });
  return {
    tracks,
    arrangement: {
      sections: [section(), section()],
      effect: "dry",
      revision: 0,
    },
    seed,
  };
}

/** Provide a private starting pattern only for an untouched, empty part.
 * Saved silence and saved drafts are deliberate and must never be replaced. */
export function editorStarterTrack(track: Track, seed: number): Track {
  if (track.revision !== 0 || track.notes.length) return track;
  return { ...track, notes: initialMusic(seed).tracks[track.kind].notes };
}

const roleGroups = (n: number): Role[][] =>
  n === 4
    ? [["melody"], ["drums"], ["bass", "harmony", "remix"], ["publishing"]]
    : n === 5
      ? [["melody"], ["drums"], ["bass", "harmony"], ["remix"], ["publishing"]]
      : ROLES.map((role) => [role]);
export function roleAssignments(
  members: Player[],
  mode: Settings["roles"],
  seed: number,
): Record<string, Role[]> {
  if (
    members.length < 4 ||
    members.length > 6 ||
    new Set(members.map((p) => p.id)).size !== members.length ||
    members.some((p) => p.spectator)
  )
    throw new Error("Studios need four to six unique participating members");
  const groups = roleGroups(members.length),
    canonical = (roles: Role[]) =>
      ROLES.filter((role) => roles.includes(role)).join(",");
  if (mode === "manual") {
    const expected = groups.map(canonical).sort();
    if (
      members
        .map((p) => canonical(p.roles))
        .sort()
        .join("|") !== expected.join("|") ||
      members.flatMap((p) => p.roles).length !== 6
    )
      throw new Error(
        "Manual roles must preserve the exact responsibility combinations",
      );
    return Object.fromEntries(members.map((p) => [p.id, [...p.roles]]));
  }
  const random = seededRandom(seed),
    order = [...members].sort((a, b) => a.id.localeCompare(b.id));
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  let best: Role[][] = groups,
    bestScore = -1;
  function assign(remaining: Role[][], chosen: Role[][], score: number): void {
    if (!remaining.length) {
      if (score > bestScore) {
        bestScore = score;
        best = chosen;
      }
      return;
    }
    const p = order[chosen.length];
    remaining.forEach((roles, i) => {
      const preference = roles.reduce((sum, role) => {
        const rank = p.preferences.indexOf(role);
        return sum + (rank < 0 ? 0 : 6 - rank);
      }, 0);
      assign(
        remaining.filter((_, j) => j !== i),
        [...chosen, roles],
        score + preference,
      );
    });
  }
  if (mode === "preferences") assign(groups, [], 0);
  return Object.fromEntries(order.map((p, i) => [p.id, [...best[i]]]));
}
export function durationFor(stage: Stage, minutes: number): number | null {
  const timings: Record<number, number[]> = {
    4: [45, 105, 60, 30],
    6: [60, 150, 90, 60],
    8: [90, 210, 120, 60],
    10: [90, 270, 150, 90],
  };
  const index = ["origin", "production", "remix", "release"].indexOf(stage);
  if (index >= 0) {
    if (!timings[minutes]) throw new Error("Unsupported creation duration");
    return timings[minutes][index] * 1000;
  }
  return stage === "voting" ? 60000 : stage === "redesign" ? 180000 : null;
}
export function stageNext(stage: Stage): Stage {
  const index = STAGES.indexOf(stage);
  if (index < 0) throw new Error("Unknown game stage");
  return STAGES[Math.min(index + 1, STAGES.length - 1)];
}

/** Invalid/foreign/duplicate ballots are ignored defensively; authoritative command validation rejects them before storage. */
export function scoreRoom(room: Room): Result[] {
  const studios = room.studios
    .filter((s) => s.release && !s.excludedReason)
    .sort((a, b) => a.id.localeCompare(b.id));
  const eligible = new Set(studios.map((s) => s.id));
  const base = (): Result[] =>
    studios.map((s) => ({
      studioId: s.id,
      rank: 0,
      score: { num: "0", den: "1" },
      rawPoints: 0,
      prizeCents: 0,
      missingSourceStudios: [],
    }));
  if (studios.length < 2 || room.unranked) return base();
  const seen = new Set<string>();
  const judged = room.judged;
  const ballots = (judged ? room.judging : room.ballots).filter((b) => {
    if (
      seen.has(b.playerId) ||
      !eligible.has(b.first) ||
      !eligible.has(b.second) ||
      b.first === b.second
    )
      return false;
    if (!judged) {
      const p = room.players.find((p) => p.id === b.playerId && !p.spectator);
      if (
        !p ||
        p.studioId !== b.studioId ||
        !eligible.has(b.studioId) ||
        b.first === b.studioId ||
        b.second === b.studioId
      )
        return false;
    }
    seen.add(b.playerId);
    return true;
  });
  if (
    !ballots.length ||
    (!judged &&
      (studios.length === 2 ||
        new Set(ballots.map((b) => b.studioId)).size < 2))
  )
    return base();
  const points = (candidate: string, rows: Ballot[]) =>
    rows.reduce(
      (sum, b) =>
        sum + (b.first === candidate ? 2 : b.second === candidate ? 1 : 0),
      0,
    );
  const rows = studios
    .map((s) => {
      let score = rational(0n),
        missing: string[] = [];
      if (judged)
        score = rational(BigInt(points(s.id, ballots)), BigInt(ballots.length));
      else {
        const sources = studios.filter((source) => source.id !== s.id),
          available = sources.map((source) => ({
            id: source.id,
            rows: ballots.filter((b) => b.studioId === source.id),
          }));
        missing = available
          .filter((source) => !source.rows.length)
          .map((source) => source.id);
        const present = available.filter((source) => source.rows.length);
        for (const source of present)
          score = addRational(
            score,
            rational(
              BigInt(points(s.id, source.rows)),
              BigInt(source.rows.length),
            ),
          );
        if (present.length)
          score = rational(score.num, score.den * BigInt(present.length));
      }
      return {
        studioId: s.id,
        score,
        rawPoints: points(s.id, ballots),
        missing,
      };
    })
    .sort(
      (a, b) =>
        -compareRational(a.score, b.score) ||
        a.studioId.localeCompare(b.studioId),
    );
  // The legacy three-element prize setting now represents one shared pot.
  // Preserve exact normalized voting weights, including unequal source sizes.
  const pot = room.settings.prizes.reduce((sum, value) => sum + value, 0);
  const totalScore = rows.reduce(
    (sum, row) => addRational(sum, row.score),
    rational(0n),
  );
  if (totalScore.num === 0n) return base();
  const quotas = rows.map(({ score }) =>
    rational(
      BigInt(pot) * score.num * totalScore.den,
      score.den * totalScore.num,
    ),
  );
  const cents = quotas.map((q) => Number(q.num / q.den));
  const remainderOrder = quotas
    .map((q, i) => ({ i, remainder: rational(q.num % q.den, q.den) }))
    .sort(
      (a, b) =>
        -compareRational(a.remainder, b.remainder) ||
        rows[a.i].studioId.localeCompare(rows[b.i].studioId),
    );
  const left = pot - cents.reduce((sum, value) => sum + value, 0);
  for (let i = 0; i < left; i++) cents[remainderOrder[i].i]++;
  const results: Result[] = [];
  let rank = 1;
  rows.forEach((row, i) => {
    if (i > 0 && compareRational(rows[i - 1].score, row.score) !== 0)
      rank = i + 1;
    results.push({
      studioId: row.studioId,
      rank,
      score: { num: String(row.score.num), den: String(row.score.den) },
      rawPoints: row.rawPoints,
      prizeCents: cents[i],
      missingSourceStudios: row.missing,
    });
  });
  return results;
}
const shares = (values: number[]): Shares =>
  Object.fromEntries(ROLES.map((role, i) => [role, values[i]])) as Shares;
const CONTROL = [...ROLES, "common"] as const;
export function presetProposal(
  kind: "equal-role" | "equal-people" | "creator" | "publisher" | "community",
  players: Player[],
): Proposal {
  let revenue = shares(
    largestRemainder(
      10000,
      ROLES.map(() => 1),
    ),
  );
  if (kind === "creator") revenue = shares([4000, 1500, 1500, 1500, 1000, 500]);
  if (kind === "publisher") revenue = shares([500, 500, 500, 500, 500, 7500]);
  if (kind === "equal-people") {
    const members = players
      .filter((p) => !p.spectator && p.roles.length)
      .sort((a, b) => a.id.localeCompare(b.id));
    if (!members.length)
      throw new Error("Assign studio roles before choosing equal people");
    const all = members.flatMap((p) => p.roles);
    if (
      all.length !== 6 ||
      new Set(all).size !== 6 ||
      all.some((role) => !ROLES.includes(role))
    )
      throw new Error("Each responsibility needs exactly one member");
    revenue = shares(ROLES.map(() => 0));
    const amounts = largestRemainder(
      10000,
      members.map(() => 1),
    );
    members.forEach((p, i) => {
      const ordered = ROLES.filter((role) => p.roles.includes(role)),
        parts = largestRemainder(
          amounts[i],
          ordered.map(() => 1),
        );
      ordered.forEach((role, j) => (revenue[role] = parts[j]));
    });
  }
  return {
    revenue,
    control: {
      ...revenue,
      common: 0,
      ...(kind === "community"
        ? { ...shares(ROLES.map(() => 0)), common: 10000 }
        : {}),
    },
    credits: [...ROLES],
    community: kind === "community",
    access:
      kind === "publisher"
        ? "permission"
        : kind === "community"
          ? "open"
          : "attribution",
    rationale: "",
    revision: 0,
  };
}
export function validateProposal(proposal: unknown): Proposal {
  if (!proposal || typeof proposal !== "object" || Array.isArray(proposal))
    throw new Error("A proposal must be an object");
  const p = proposal as Record<string, unknown>,
    expected = [
      "revenue",
      "control",
      "credits",
      "community",
      "access",
      "rationale",
      "revision",
    ];
  if (Object.keys(p).some((k) => !expected.includes(k)))
    throw new Error("Unknown proposal field");
  const checkShares = (value: unknown, keys: readonly string[]) => {
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw new Error("Allocation shares required");
    const data = value as Record<string, unknown>;
    if (
      Object.keys(data).length !== keys.length ||
      Object.keys(data).some((k) => !keys.includes(k)) ||
      keys.some(
        (k) =>
          !Number.isInteger(data[k]) ||
          Number(data[k]) < 0 ||
          Number(data[k]) > 10000,
      ) ||
      keys.reduce((sum, k) => sum + Number(data[k]), 0) !== 10000
    )
      throw new Error("Shares must be whole basis points totaling 10000");
  };
  checkShares(p.revenue, ROLES);
  checkShares(p.control, CONTROL);
  if (
    !Array.isArray(p.credits) ||
    p.credits.some((role) => !ROLES.includes(role)) ||
    new Set(p.credits).size !== p.credits.length
  )
    throw new Error("Choose each credit responsibility at most once");
  if (
    typeof p.community !== "boolean" ||
    !["permission", "attribution", "open"].includes(String(p.access)) ||
    typeof p.rationale !== "string" ||
    p.rationale.length > 600 ||
    Array.from(p.rationale).some(
      (char) => char < " " && !["\t", "\n", "\r"].includes(char),
    ) ||
    !Number.isSafeInteger(p.revision) ||
    Number(p.revision) < 0
  )
    throw new Error("Invalid proposal metadata");
  return structuredClone(proposal) as Proposal;
}
export function aggregateProposals(studios: Studio[]): Aggregate | null {
  const included = studios.filter(
    (s) =>
      s.redesign?.submitted && s.redesign.final && !s.redesign.excludedReason,
  );
  if (!included.length) return null;
  const proposals = included.map((s) => validateProposal(s.redesign!.final));
  const rawRevenue = shares(
    ROLES.map((role) => proposals.reduce((sum, p) => sum + p.revenue[role], 0)),
  );
  const rawControl = Object.fromEntries(
    CONTROL.map((role) => [
      role,
      proposals.reduce((sum, p) => sum + p.control[role], 0),
    ]),
  ) as ControlShares;
  const revenue = shares(
    largestRemainder(
      10000,
      ROLES.map((role) => rawRevenue[role]),
    ),
  );
  const controlAmounts = largestRemainder(
    10000,
    CONTROL.map((role) => rawControl[role]),
  );
  const control = Object.fromEntries(
    CONTROL.map((role, i) => [role, controlAmounts[i]]),
  ) as ControlShares;
  const creditPercent = shares(
    ROLES.map(
      (role) =>
        (proposals.filter((p) => p.credits.includes(role)).length * 100) /
        proposals.length,
    ),
  );
  const communityPercent =
    (proposals.filter((p) => p.community).length * 100) / proposals.length;
  const access = Object.fromEntries(
    (["permission", "attribution", "open"] as const).map((value) => [
      value,
      (proposals.filter((p) => p.access === value).length * 100) /
        proposals.length,
    ]),
  ) as Aggregate["access"];
  return {
    revenue,
    control,
    creditPercent,
    credits: ROLES.filter((role) => creditPercent[role] >= 50),
    communityPercent,
    community: communityPercent >= 50,
    access,
    count: proposals.length,
    excluded: studios.filter((s) => !included.includes(s)).map((s) => s.id),
    rawRevenue,
    rawControl,
  };
}
export function allocateStudio(room: Room, studio: Studio): Allocation[] {
  const members = studio.members
    .map((id) => room.players.find((p) => p.id === id))
    .filter((p): p is Player => !!p);
  const prize =
    room.results.find((result) => result.studioId === studio.id)?.prizeCents ??
    0;
  const model = room.aggregate;
  const amounts = model
    ? largestRemainder(
        prize,
        ROLES.map((role) => model.revenue[role]),
      )
    : ROLES.map(() => 0);
  if (model) {
    const roles = members.flatMap((p) => p.roles);
    if (roles.length !== 6 || new Set(roles).size !== 6)
      throw new Error("Allocation requires complete responsibility ownership");
  }
  return members.map((p) => {
    const owner = p.id === studio.release?.ownerId;
    return {
      playerId: p.id,
      roles: [...p.roles],
      beforeCents: owner ? prize : 0,
      afterCents: p.roles.reduce(
        (sum, role) => sum + amounts[ROLES.indexOf(role)],
        0,
      ),
      beforeControl: owner ? 10000 : 0,
      afterControl: p.roles.reduce(
        (sum, role) => sum + (model?.control[role] ?? 0),
        0,
      ),
      beforeCredit:
        studio.release?.credit === "publisher" ? owner : !!studio.release,
      afterCredit: p.roles.some((role) => model?.credits.includes(role)),
    };
  });
}
