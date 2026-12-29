import type { Role, Stage } from "../shared/types";

export function chooseRank(
  ballot: { first: string; second: string },
  id: string,
  rank: "first" | "second",
) {
  const other = rank === "first" ? "second" : "first";
  return {
    ...ballot,
    [rank]: id,
    [other]: ballot[other] === id ? ballot[rank] : ballot[other],
  };
}

/** Pin the edited share; explicitly balance the other buckets proportionally. */
export function rebalance<T extends Record<string, number>>(
  shares: T,
  key: keyof T,
  amount: number,
): T {
  const value = Math.max(0, Math.min(10000, Math.round(amount)));
  const keys = Object.keys(shares).filter((k) => k !== key);
  if (!keys.length) return { ...shares, [key]: 10000 };
  const total = keys.reduce((sum, k) => sum + shares[k], 0);
  const exact = keys.map(
    (k) => (10000 - value) * (total ? shares[k] / total : 1 / keys.length),
  );
  const values = exact.map(Math.floor);
  const order = keys
    .map((_, i) => i)
    .sort((a, b) => exact[b] - values[b] - (exact[a] - values[a]) || a - b);
  const remainder = 10000 - value - values.reduce((a, b) => a + b, 0);
  for (let i = 0; i < remainder; i++) values[order[i]]++;
  return {
    ...shares,
    [key]: value,
    ...Object.fromEntries(keys.map((k, i) => [k, values[i]])),
  };
}

export function beatPage(
  kind: "melody" | "drums" | "bass" | "harmony",
  page: number,
  compact: boolean,
) {
  const total = kind === "drums" ? 32 : kind === "harmony" ? 4 : 16;
  const count = compact ? 4 : kind === "drums" ? 8 : kind === "harmony" ? 4 : 8;
  const pages = Math.ceil(total / count);
  return {
    start: Math.max(0, Math.min(pages - 1, page)) * count,
    count,
    pages,
  };
}

export function chapter(stage: Stage) {
  if (["lobby", "orientation"].includes(stage)) return 0;
  if (
    ["origin_briefing", "origin", "production_briefing", "production"].includes(
      stage,
    )
  )
    return 1;
  if (["remix_briefing", "remix"].includes(stage)) return 2;
  if (["release_briefing", "release"].includes(stage)) return 3;
  if (
    [
      "listening",
      "voting_briefing",
      "voting",
      "vote_closed",
      "charts",
    ].includes(stage)
  )
    return 4;
  if (["ownership", "history"].includes(stage)) return 5;
  return 6;
}

/** Labels describe the action's destination; the server still owns every transition. */
export function nextAction(stage: Stage): string {
  const labels: Record<Stage, string> = {
    lobby: "Assign roles →",
    orientation: "Introduce the melody →",
    origin_briefing: "Start melody →",
    origin: "Next: production →",
    production_briefing: "Start production →",
    production: "Next: remix →",
    remix_briefing: "Start remix →",
    remix: "Next: release →",
    release_briefing: "Start release →",
    release: "Start listening →",
    listening: "Explain voting →",
    voting_briefing: "Open voting →",
    voting: "Close voting →",
    vote_closed: "Show the charts →",
    charts: "Reveal ownership →",
    ownership: "Show contributions →",
    history: "Introduce redesign →",
    redesign_briefing: "Start redesign →",
    redesign: "Show studio proposals →",
    proposals: "Combine the proposals →",
    aggregate: "Compare the results →",
    comparison: "Start the discussion →",
    closing: "Finish workshop →",
    ended: "Workshop complete",
  };
  return labels[stage];
}

/** Only the explicitly local practice UI may traverse its introductory screens in one click. */
export function practiceSteps(stage: Stage): number {
  if (stage === "lobby") return 3;
  if (stage === "listening") return 4;
  if (
    ["orientation", "origin", "production", "remix", "history"].includes(stage)
  )
    return 2;
  return 1;
}

/** A short instruction that never tells someone to use tools their role cannot edit. */
export function playerObjective(stage: Stage, roles: Role[]): string | null {
  const sourceRole = roles.some((role) =>
    ["melody", "drums", "bass", "harmony"].includes(role),
  );
  if (stage === "origin") {
    if (roles.includes("melody"))
      return "Tap the squares to make a melody. Preview it, then share it with your studio.";
    if (sourceRole)
      return "Try out your part. Save a private draft to use when production starts.";
    if (roles.includes("remix"))
      return "Listen to the melody. Open Plan your remix to try an arrangement.";
    return "Choose a title and cover in Plan your release. You’ll publish later.";
  }
  if (stage === "production") {
    if (sourceRole)
      return "Make your part, listen, then apply it to your studio.";
    if (roles.includes("remix"))
      return "Listen to the evolving track. Open Plan your remix to try a build or drop.";
    return "Open Plan your release to choose a title and cover with your teammates.";
  }
  if (stage === "remix")
    return roles.includes("remix")
      ? "Shape the first and second halves. Listen, then choose your final remix."
      : "Listen to both remix versions and choose your favorite.";
  if (stage === "release")
    return roles.includes("publishing")
      ? "Give your track a title and cover, choose the credit, then publish."
      : "Listen to your finished track. Ask for credit if you need to.";
  return null;
}

/** Estimate at the observed pace, not the configured countdown. Omit noisy samples. */
export function estimateRemainingSeconds(
  done: number,
  total: number,
  startDone: number,
  elapsedMs: number,
): number | null {
  const completed = done - startDone;
  if (total <= done || completed < 2 || elapsedMs < 5000 || elapsedMs > 600000)
    return null;
  const seconds = ((total - done) * elapsedMs) / completed / 1000;
  return Number.isFinite(seconds) && seconds > 0 && seconds <= 1800
    ? Math.ceil(seconds)
    : null;
}
