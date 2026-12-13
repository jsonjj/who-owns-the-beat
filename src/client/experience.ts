import type { Role, Stage } from "../shared/types";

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
  if (
    [
      "orientation",
      "origin",
      "production",
      "remix",
      "listening",
      "history",
    ].includes(stage)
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
