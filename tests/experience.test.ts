import { describe, expect, it } from "vitest";
import {
  nextAction,
  practiceSteps,
  playerObjective,
} from "../src/client/experience";

describe("clear next steps", () => {
  it("names the destination instead of a generic next screen", () => {
    expect(nextAction("origin")).toBe("Next: production →");
    expect(nextAction("production_briefing")).toBe("Start production →");
    expect(nextAction("charts")).toBe("Reveal ownership →");
    expect(nextAction("ended")).toBe("Workshop complete");
  });
  it("shortens local practice introductions without skipping outcomes or reveals", () => {
    expect(practiceSteps("lobby")).toBe(3);
    expect(practiceSteps("origin")).toBe(2);
    expect(practiceSteps("production")).toBe(2);
    expect(practiceSteps("listening")).toBe(2);
    for (const stage of [
      "release",
      "charts",
      "ownership",
      "proposals",
      "aggregate",
      "comparison",
    ] as const)
      expect(practiceSteps(stage)).toBe(1);
  });
});

it("gives each role an actionable instruction for the current activity", () => {
  expect(playerObjective("origin", ["publishing"])).toContain(
    "Plan your release",
  );
  expect(playerObjective("production", ["remix"])).toContain("Plan your remix");
  expect(playerObjective("production", ["bass", "harmony", "remix"])).toContain(
    "apply it",
  );
  expect(playerObjective("charts", ["melody"])).toBeNull();
});
