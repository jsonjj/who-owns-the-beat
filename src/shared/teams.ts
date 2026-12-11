import type { BalancePlan, Room } from "./types";

type Candidate = {
  groups: string[][];
  ids: string[];
  pairs: number;
  retained: number;
  changes: number;
  imbalance: number;
  key: string;
};
const feasible = (n: number) => n === 0 || (n >= 4 && n !== 7);
const compare = (a: Candidate, b: Candidate) =>
  b.pairs - a.pairs ||
  b.retained - a.retained ||
  a.changes - b.changes ||
  a.imbalance - b.imbalance ||
  a.key.localeCompare(b.key);

/** Exact partitions for <=12 players; deterministic greedy + local swaps thereafter.
 * Primary objective: retained pairs of existing friends; then moved people,
 * created/deleted studios, size variance, stable IDs. This is a heuristic above 12.
 * The function only produces a preview; callers check revision before applying.
 */
export function balanceTeams(room: Room): BalancePlan {
  const players = room.players
    .filter((p) => !p.spectator)
    .sort((a, b) => a.id.localeCompare(b.id));
  const n = players.length;
  if (!feasible(n) || n < 4)
    return {
      teams: [],
      moves: [],
      feasible: false,
      reason:
        n < 4
          ? "At least four participants are needed for a live studio. Use solo practice or recruit participants."
          : "Seven participants cannot form studios of four to six. Recruit one more, or explicitly keep one participant unassigned/spectating.",
      revision: room.revision,
    };
  const studioIds = new Set(room.studios.map((s) => s.id));
  const origin = new Map(
    players.map((p) => [
      p.id,
      p.studioId && studioIds.has(p.studioId) ? p.studioId : null,
    ]),
  );
  const byId = new Map(players.map((p) => [p.id, p]));
  const activeGroups = room.studios.map((s) => ({
    id: s.id,
    members: players.filter((p) => origin.get(p.id) === s.id).map((p) => p.id),
  }));
  if (
    activeGroups
      .filter((g) => g.members.length)
      .every((g) => g.members.length >= 4 && g.members.length <= 6) &&
    players.every((p) => origin.get(p.id))
  ) {
    return {
      teams: activeGroups
        .filter((g) => g.members.length)
        .map((g) => ({
          id: g.id,
          name: room.studios.find((s) => s.id === g.id)!.name,
          members: g.members,
        })),
      moves: [],
      feasible: true,
      revision: room.revision,
    };
  }
  const existing = room.studios.map((s) => s.id).sort();
  const pairScore = (groups: string[][]) =>
    groups.reduce((sum, group) => {
      const counts = new Map<string, number>();
      for (const id of group) {
        const source = origin.get(id);
        if (source) counts.set(source, (counts.get(source) ?? 0) + 1);
      }
      return (
        sum + [...counts.values()].reduce((s, c) => s + (c * (c - 1)) / 2, 0)
      );
    }, 0);
  const newId = (index: number) => {
    let id = `balanced-${index + 1}`;
    while (studioIds.has(id)) id = `new-${id}`;
    return id;
  };
  const evaluate = (input: string[][]): Candidate => {
    const groups = input
        .map((g) => [...g].sort())
        .sort((a, b) => a.join("|").localeCompare(b.join("|"))),
      k = groups.length;
    // Match roster identities to maximize players who keep their studio ID.
    // Exact for the small partition search; large games use deterministic greedy matching.
    const counts = groups.map(
      (group) =>
        new Map(
          existing.map((id) => [
            id,
            group.filter((p) => origin.get(p) === id).length,
          ]),
        ),
    );
    let ids: string[] = [],
      retained = -1;
    if (k <= 3) {
      const candidates = existing.filter(
        (id) =>
          counts.some((c) => (c.get(id) ?? 0) > 0) || existing.indexOf(id) < k,
      );
      const needed = Math.min(k, existing.length);
      function assign(
        i: number,
        current: string[],
        used: Set<string>,
        score: number,
      ): void {
        if (i === k) {
          if (used.size !== needed) return;
          const key = current.join("|");
          if (score > retained || (score === retained && key < ids.join("|"))) {
            ids = current;
            retained = score;
          }
          return;
        }
        for (const id of candidates)
          if (!used.has(id))
            assign(
              i + 1,
              [...current, id],
              new Set([...used, id]),
              score + (counts[i].get(id) ?? 0),
            );
        if (k - needed > current.filter((id) => !existing.includes(id)).length)
          assign(i + 1, [...current, newId(i)], used, score);
      }
      assign(0, [], new Set(), 0);
    } else {
      ids = groups.map((_, i) => newId(i));
      const assigned = new Set<number>(),
        used = new Set<string>();
      const options = groups
        .flatMap((_, index) =>
          existing.map((id) => ({
            index,
            id,
            count: counts[index].get(id) ?? 0,
          })),
        )
        .sort(
          (a, b) =>
            b.count - a.count || a.id.localeCompare(b.id) || a.index - b.index,
        );
      for (const option of options)
        if (!assigned.has(option.index) && !used.has(option.id)) {
          ids[option.index] = option.id;
          assigned.add(option.index);
          used.add(option.id);
        }
      retained = groups.reduce(
        (sum, _g, i) => sum + (counts[i].get(ids[i]) ?? 0),
        0,
      );
    }
    const ordered = groups
      .map((members, i) => ({ id: ids[i], members }))
      .sort((a, b) => a.id.localeCompare(b.id));
    return {
      groups: ordered.map((g) => g.members),
      ids: ordered.map((g) => g.id),
      pairs: pairScore(groups),
      retained,
      changes: Math.abs(k - existing.length),
      imbalance:
        k * groups.reduce((sum, g) => sum + g.length * g.length, 0) - n * n,
      key: ordered.map((g) => `${g.id}:${g.members.join(",")}`).join(";"),
    };
  };
  let best: Candidate | undefined;
  const consider = (groups: string[][]) => {
    const pairs = pairScore(groups);
    if (best && pairs < best.pairs) return;
    const candidate = evaluate(groups);
    if (!best || compare(candidate, best) < 0) best = candidate;
  };
  if (n <= 12) {
    function partition(remaining: string[], groups: string[][]): void {
      if (!remaining.length) {
        consider(groups);
        return;
      }
      const first = remaining[0],
        rest = remaining.slice(1);
      for (let size = 4; size <= 6; size++)
        if (size <= remaining.length && feasible(remaining.length - size)) {
          function choose(start: number, chosen: string[]): void {
            if (chosen.length === size - 1) {
              const members = [first, ...chosen],
                selected = new Set(members);
              partition(
                remaining.filter((id) => !selected.has(id)),
                [...groups, members],
              );
              return;
            }
            for (
              let index = start;
              index <= rest.length - (size - 1 - chosen.length);
              index++
            )
              choose(index + 1, [...chosen, rest[index]]);
          }
          choose(0, []);
        }
    }
    partition(
      players.map((p) => p.id),
      [],
    );
  } else {
    const original = activeGroups
      .filter((g) => g.members.length)
      .map((g) => g.members);
    const unassigned = players
      .filter((p) => !origin.get(p.id))
      .map((p) => [p.id]);
    const orders = [...original, ...unassigned];
    // Enumerate every feasible target-size multiset, keeping capacity fixed at 4–6.
    for (let six = 0; six * 6 <= n; six++)
      for (let five = 0; five * 5 + six * 6 <= n; five++) {
        const left = n - five * 5 - six * 6;
        if (left % 4) continue;
        const sizes = [
          ...Array<number>(six).fill(6),
          ...Array<number>(five).fill(5),
          ...Array<number>(left / 4).fill(4),
        ];
        for (let variant = 0; variant < 2; variant++) {
          const sources = [...orders].sort((a, b) =>
            variant === 0
              ? b.length - a.length || a[0].localeCompare(b[0])
              : a[0].localeCompare(b[0]),
          );
          const groups = sizes.map(() => [] as string[]);
          for (const source of sources) {
            const remaining = [...source];
            while (remaining.length) {
              const options = groups
                .map((group, i) => ({
                  i,
                  space: sizes[i] - group.length,
                  friends: group.filter(
                    (id) =>
                      origin.get(id) &&
                      origin.get(id) === origin.get(remaining[0]),
                  ).length,
                }))
                .filter((x) => x.space > 0)
                .sort(
                  (a, b) =>
                    b.friends - a.friends ||
                    Math.min(b.space, remaining.length) -
                      Math.min(a.space, remaining.length) ||
                    a.space - b.space ||
                    a.i - b.i,
                );
              const target = options[0],
                take = remaining.splice(0, target.space);
              groups[target.i].push(...take);
            }
          }
          // Best-improvement pair swaps preserve feasibility and increase friendship retention.
          for (let round = 0; round < 8; round++) {
            let gain = 0,
              swap: number[] | undefined;
            for (let a = 0; a < groups.length; a++)
              for (let b = a + 1; b < groups.length; b++)
                for (let x = 0; x < groups[a].length; x++)
                  for (let y = 0; y < groups[b].length; y++) {
                    const px = origin.get(groups[a][x]),
                      py = origin.get(groups[b][y]);
                    if (px === py) continue;
                    const friends = (
                      group: string[],
                      source: string | null | undefined,
                      except: number,
                    ) =>
                      source
                        ? group.filter(
                            (id, i) =>
                              i !== except && origin.get(id) === source,
                          ).length
                        : 0;
                    const delta =
                      friends(groups[a], py, x) +
                      friends(groups[b], px, y) -
                      friends(groups[a], px, x) -
                      friends(groups[b], py, y);
                    if (delta > gain) {
                      gain = delta;
                      swap = [a, b, x, y];
                    }
                  }
            if (!swap) break;
            const [a, b, x, y] = swap;
            [groups[a][x], groups[b][y]] = [groups[b][y], groups[a][x]];
          }
          consider(groups);
        }
      }
  }
  if (!best)
    throw new Error(
      "No valid team partition was found despite feasible participant count",
    );
  const teams = best.groups.map((members, i) => ({
    id: best!.ids[i],
    name:
      room.studios.find((s) => s.id === best!.ids[i])?.name ??
      `Studio ${i + 1}`,
    members,
  }));
  const moves = teams.flatMap((team) =>
    team.members
      .filter((id) => byId.get(id)!.studioId !== team.id)
      .map((playerId) => ({
        playerId,
        from: byId.get(playerId)!.studioId,
        to: team.id,
        reason: origin.get(playerId)
          ? "Preserve as many existing studio friendships as possible while forming groups of four to six."
          : "Assign an unassigned participant to a valid studio.",
      })),
  );
  return { teams, moves, feasible: true, revision: room.revision };
}
