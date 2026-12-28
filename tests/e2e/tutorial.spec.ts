import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("optional silent introduction teaches pattern editing and saving without joining a room", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/")) requests.push(request.url());
  });
  await page.goto("/#/join?code=ABC234");
  await page.getByLabel("Your alias").fill("New player");
  await page
    .getByRole("button", { name: "Try the quick interactive tour" })
    .click();

  const tour = page.getByRole("region", {
    name: "Interactive workshop introduction",
  });
  await expect(tour).toBeVisible();
  const pad = tour.getByRole("button", { name: "Kick, beat 2", exact: true });
  await pad.focus();
  await page.keyboard.press("Space");
  await expect(pad).toHaveAttribute("aria-pressed", "true");
  await expect(tour.getByRole("status")).toContainText("5 hits selected");
  await tour
    .getByRole("button", { name: "Preview pattern (visual only)", exact: true })
    .click();
  await expect(tour.getByRole("status")).toContainText("pattern repeats");
  await expect(
    tour.getByRole("button", { name: "Stop visual preview", exact: true }),
  ).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(321);

  const axe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    axe.violations.map((violation) => ({
      id: violation.id,
      nodes: violation.nodes.map((node) => node.target),
    })),
  ).toEqual([]);

  await tour.getByRole("button", { name: "Next: save your work →" }).click();
  await tour.getByRole("button", { name: "Save only", exact: true }).click();
  await expect(tour.getByRole("status")).toContainText("Saved");
  await tour.getByRole("button", { name: "Clap, beat 1", exact: true }).click();
  await expect(tour.getByRole("status")).toContainText("Unsaved changes");
  await tour.getByRole("button", { name: "Finish example ✓" }).click();
  await expect(tour.getByRole("status")).toContainText("Ready!");
  await tour.getByRole("button", { name: "Next: play together →" }).click();
  await tour.getByRole("button", { name: "Each participant" }).click();
  await expect(tour.getByRole("status")).toContainText("Not quite");
  await tour.getByRole("button", { name: "The host" }).click();
  await expect(tour.getByRole("status")).toContainText("Exactly");
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(321);

  await tour.getByRole("button", { name: "Restart tutorial" }).click();
  await expect(
    tour.getByRole("heading", { name: "Tap a pattern" }),
  ).toBeVisible();
  await expect(
    tour.getByRole("button", { name: "Kick, beat 2" }),
  ).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "← Get started" }).click();
  await expect(page.getByLabel("Your alias")).toHaveValue("New player");
  await expect(page.getByText("Room ABC234")).toBeVisible();
  expect(requests).toEqual([]);
});
