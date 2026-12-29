import { describe, expect, it } from "vitest";
import {
  nextAction,
  practiceSteps,
  playerObjective,
  chooseRank,
  rebalance,
  beatPage,
  estimateRemainingSeconds,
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
    expect(practiceSteps("listening")).toBe(4);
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

it("swaps ranked choices and never duplicates a candidate", () => {
  expect(chooseRank({ first: "a", second: "b" }, "b", "first")).toEqual({
    first: "b",
    second: "a",
  });
  expect(chooseRank({ first: "a", second: "b" }, "c", "second")).toEqual({
    first: "a",
    second: "c",
  });
});

it("keeps balanced allocations exact without assigning the remainder to a publisher", () => {
  const result = rebalance({ a: 3334, b: 3333, c: 3333 }, "a", 5000);
  expect(result).toEqual({ a: 5000, b: 2500, c: 2500 });
  expect(
    Object.values(rebalance({ a: 10000, b: 0, c: 0 }, "a", 0)).reduce(
      (a, b) => a + b,
      0,
    ),
  ).toBe(10000);
  expect(rebalance({ a: 0, b: 10000 }, "a", 11000)).toEqual({ a: 10000, b: 0 });
  expect(
    Object.values(rebalance({ a: 10000, b: 0, c: 0, d: 0 }, "a", 9998)).reduce(
      (a, b) => a + b,
      0,
    ),
  ).toBe(10000);
});

it("pages every note exactly once on a phone without shrinking tap targets", () => {
  for (const kind of ["melody", "drums", "bass", "harmony"] as const) {
    const first = beatPage(kind, 0, true);
    const pages = Array.from({ length: first.pages }, (_, page) =>
      beatPage(kind, page, true),
    );
    expect(
      pages.flatMap((p) =>
        Array.from({ length: p.count }, (_, i) => p.start + i),
      ),
    ).toEqual(
      Array.from(
        { length: kind === "drums" ? 32 : kind === "harmony" ? 4 : 16 },
        (_, i) => i,
      ),
    );
    expect(first.count).toBeLessThanOrEqual(4);
  }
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

it("omits inapplicable solo ballots while keeping charts before the ownership reveal", () => {
  expect(practiceSteps("listening")).toBe(4);
});

it("only estimates remaining time from sufficient observed progress", () => {
  expect(estimateRemainingSeconds(4, 10, 0, 20000)).toBe(30);
  expect(estimateRemainingSeconds(1, 10, 0, 20000)).toBeNull();
  expect(estimateRemainingSeconds(10, 10, 0, 20000)).toBeNull();
  expect(estimateRemainingSeconds(5, 10, 0, 100)).toBeNull();
  expect(estimateRemainingSeconds(1, 10, 3, 20000)).toBeNull();
});
