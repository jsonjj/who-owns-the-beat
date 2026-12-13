import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync } from "node:fs";

async function accessible(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    results.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      nodes: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
}
async function fits(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
}
function evidence(name: string) {
  mkdirSync("docs/qa-screenshots", { recursive: true });
  return "docs/qa-screenshots/" + name + ".png";
}
async function practice(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "More get started options" }).click();
  await page.getByRole("button", { name: /Explore on your own/ }).click();
  await page.getByRole("button", { name: "Start solo practice →" }).click();
  await expect(page.locator(".practice-banner")).toBeVisible();
  await page.getByRole("button", { name: "Start making music →" }).click();
}
async function openEditorTools(page: Page) {
  const editor = page.getByRole("region", { name: "Originator editor" });
  await editor
    .getByRole("button", { name: "More make your part options" })
    .click();
  await editor.getByRole("button", { name: /More editing tools/ }).click();
  return editor;
}

test("landing has accessible forms and fits desktop, portrait and landscape", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /WHO OWNS THE BEAT/i }),
  ).toBeVisible();
  await expect(page.getByLabel("Room code", { exact: true })).toBeVisible();
  await accessible(page);
  await fits(page);
  await page.screenshot({ path: evidence("landing-desktop"), fullPage: true });
  await page.setViewportSize({ width: 360, height: 800 });
  await fits(page);
  await accessible(page);
  await page.screenshot({ path: evidence("landing-mobile"), fullPage: true });
  await page.setViewportSize({ width: 640, height: 360 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await fits(page);
  await accessible(page);
  expect(errors).toEqual([]);
});

test("host creates room, name-only invitation joins, studio recovery and read-only projector work", async ({
  browser,
  page: host,
}) => {
  await host.goto("/");
  await host
    .getByRole("button", { name: "Host a workshop", exact: true })
    .click();
  await host.getByLabel("Host setup secret").fill("test-host-secret");
  await host.getByLabel("Workshop name").fill("Synthetic browser rehearsal");
  await host.getByRole("button", { name: "Create workshop →" }).click();
  await expect(
    host.getByRole("heading", { name: "Bring everyone together" }),
  ).toBeVisible();
  const code = (await host.locator(".room-code:visible").innerText()).trim();
  expect(code).toMatch(/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/);
  const qr = host.getByRole("img", { name: "QR code to join room " + code });
  await expect(qr).toBeVisible();
  expect(await qr.getAttribute("src")).toMatch(/^data:image\/png;base64,/);
  const joinUrl = await host
    .locator(".join-card:visible a")
    .getAttribute("href");
  expect(joinUrl).toContain(code);
  expect(joinUrl).not.toMatch(/token|secret/i);
  const context = await browser.newContext({
    viewport: { width: 360, height: 800 },
  });
  const player = await context.newPage();
  await player.goto(joinUrl!);
  await expect(player.getByLabel("Room code", { exact: true })).toHaveCount(0);
  await expect(player.getByText("Room " + code, { exact: true })).toBeVisible();
  await player.getByLabel("Your alias").fill("Synthetic player");
  await player.getByRole("button", { name: "Enter the room →" }).click();
  await expect(
    player.getByRole("heading", { name: "Find your people" }),
  ).toBeVisible();
  await player
    .locator("form:visible")
    .getByLabel("New studio name")
    .fill("Browser Beats");
  await player
    .getByRole("button", { name: "Create studio", exact: true })
    .click();
  await expect(
    player.getByRole("heading", { name: "Your studio is set" }),
  ).toBeVisible();
  await host
    .getByRole("button", { name: "Review and balance studios →" })
    .click();
  await expect(
    host.getByRole("heading", { name: "Browser Beats" }),
  ).toBeVisible();
  await expect(
    host
      .locator(".member-list:visible")
      .getByText("Synthetic player", { exact: false }),
  ).toBeVisible();
  await player.getByRole("button", { name: "I’m ready", exact: true }).click();
  await expect(
    player.getByRole("button", { name: "Ready ✓ · keep exploring" }),
  ).toBeVisible();
  await player.reload();
  await expect(
    player.getByRole("heading", { name: "Browser Beats" }),
  ).toBeVisible();
  await fits(player);
  await accessible(player);
  await host
    .getByRole("button", { name: "More set up the room options" })
    .click();
  await host
    .getByRole("button", { name: /Open a projector or co-host/ })
    .click();
  await host.getByRole("button", { name: "Create projector link" }).click();
  const link = host.getByRole("link", { name: "Open invited window →" });
  await expect(link).toBeVisible();
  const projectorUrl = await link.getAttribute("href");
  expect(projectorUrl).toContain("#/projector?invite=");
  const displayContext = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
  });
  const display = await displayContext.newPage();
  await display.goto(projectorUrl!);
  await expect(display.locator(".room-code:visible")).toHaveText(code);
  await expect(
    display.getByRole("button", { name: /Make Teams Fair/ }),
  ).toHaveCount(0);
  await expect(
    display.getByRole("region", { name: "Host controls" }),
  ).toHaveCount(0);
  await fits(display);
  await accessible(display);
  await display.screenshot({
    path: evidence("projector-lobby"),
    fullPage: true,
  });
  await displayContext.close();
  await context.close();
});

test("phone sequencer keeps one task, accessible controls and recovered private edits", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 360, height: 800 });
  await practice(page);
  const editor = page.getByRole("region", { name: "Originator editor" });
  await expect(editor).toBeVisible();
  const note = editor.getByRole("button", {
    name: "C, bar 1, step 1",
    exact: true,
  });
  const before = await note.getAttribute("aria-pressed");
  await note.focus();
  await page.keyboard.press("Space");
  await expect(note).toHaveAttribute(
    "aria-pressed",
    before === "true" ? "false" : "true",
  );
  await editor.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(note).toHaveAttribute("aria-pressed", before!);
  await openEditorTools(page);
  await expect(note).not.toBeVisible();
  await editor.getByRole("button", { name: "Redo", exact: true }).click();
  await editor.getByLabel("New note strength").fill("0.6");
  await editor.getByRole("button", { name: "Back to my part →" }).click();
  await expect(note).toHaveAttribute(
    "aria-pressed",
    before === "true" ? "false" : "true",
  );
  await page.reload();
  await expect(note).toHaveAttribute(
    "aria-pressed",
    before === "true" ? "false" : "true",
  );
  const rect = await note.boundingBox();
  expect(rect!.width).toBeGreaterThanOrEqual(44);
  expect(rect!.height).toBeGreaterThanOrEqual(44);
  await editor.getByRole("button", { name: "Next beats" }).click();
  await expect(note).toHaveCount(0);
  await editor.getByRole("button", { name: "Previous beats" }).click();
  await editor.getByRole("button", { name: "Simple starter" }).click();
  await editor.getByRole("button", { name: "Change sound" }).click();
  await expect(note).not.toBeVisible();
  await editor
    .getByRole("combobox", { name: "Sound", exact: true })
    .selectOption("bell");
  await editor.getByRole("button", { name: "Back to my part →" }).click();
  await editor.getByRole("button", { name: "▶ Listen", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "■ Stop local audio" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "■ Stop local audio" }).click();
  await fits(page);
  await accessible(page);
  await page.screenshot({
    path: evidence("solo-editor-mobile"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Role guide" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Role guide" })).toBeFocused();
  await page.setViewportSize({ width: 640, height: 360 });
  await fits(page);
  await accessible(page);
  await page.setViewportSize({ width: 1100, height: 850 });
  await fits(page);
  await accessible(page);
  await page.screenshot({
    path: evidence("focused-editor-desktop"),
    fullPage: true,
  });
  expect(errors).toEqual([]);
});

test("hash navigation switches to alias-only join and host setup without a reload", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(() => {
    location.hash = "/join?code=ABC234";
  });
  await expect(page.getByText("Room ABC234", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Room code", { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Room ABC234", { exact: true })).toBeVisible();
  await page.evaluate(() => {
    location.hash = "/host";
  });
  await expect(
    page.getByLabel("Host setup secret", { exact: true }),
  ).toBeVisible();
});

test("solo journey saves every part, publishes, redesigns, finishes and safely revisits", async ({
  page,
}) => {
  test.setTimeout(120000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await practice(page);
  const save = page.getByRole("button", {
    name: "Save & continue →",
    exact: true,
  });
  await expect(
    page.getByRole("region", { name: "Originator editor" }),
  ).toBeVisible();
  await expect(page.getByLabel("Release title")).not.toBeVisible();
  await expect(page.getByLabel("New note strength")).not.toBeVisible();
  await page.getByRole("button", { name: "Enable audio", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "♫ Audio", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Simple starter", exact: true })
    .click();
  await page.screenshot({
    path: evidence("focused-editor-mobile"),
    fullPage: true,
  });
  await save.click();
  for (const role of ["Beatmaker", "Producer", "Harmony Artist"]) {
    // Each missing instrument becomes the next visible task, not an additional panel.
    await expect(
      page.getByRole("region", { name: role + " editor" }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Simple starter", exact: true })
      .click();
    await save.click();
  }
  await expect(
    page.getByRole("heading", { name: "Shape the two halves" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Build then drop" }).click();
  await save.click();
  await page.getByLabel("Release title").fill("Solo test track");
  await page.getByRole("button", { name: "Geometric cover 3" }).click();
  await page.getByRole("button", { name: "Next: choose credits →" }).click();
  await page.getByLabel("Public release credit").selectOption("contributors");
  await page
    .getByRole("button", { name: "Review release →", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "▶ Listen to this track" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Publish & lock release" }).click();
  await expect(
    page.getByRole("heading", { name: "Hear every studio." }),
  ).toBeVisible();
  await page.getByTestId("advance-phase").click();
  await page.getByTestId("advance-phase").click();
  await expect(
    page.getByRole("heading", { name: "Who owns the beat?", exact: true }),
  ).toBeVisible();
  await page.getByTestId("advance-phase").click();
  await expect(
    page.getByRole("button", { name: "▶ First melody" }),
  ).toBeEnabled();
  await page.getByTestId("advance-phase").click();
  await page.getByRole("button", { name: "Equal people", exact: true }).click();
  await page.getByRole("button", { name: "Use this allocation" }).click();
  await page.getByRole("button", { name: "Next: choose control →" }).click();
  await page.getByRole("button", { name: "All contributors" }).click();
  await page.getByRole("button", { name: "Use this allocation" }).click();
  await page.getByRole("button", { name: "Next: choose credit →" }).click();
  await page.getByRole("button", { name: "Credit everyone" }).click();
  await page.getByRole("button", { name: "Review our plan →" }).click();
  await page.getByRole("button", { name: "Share & approve my plan" }).click();
  await page.getByRole("button", { name: "Submit & continue →" }).click();
  await expect(
    page.getByRole("heading", { name: "All studio proposals." }),
  ).toBeVisible();
  for (let i = 0; i < 4; i++) await page.getByTestId("advance-phase").click();
  await expect(
    page.getByRole("heading", { name: "Take the question with you." }),
  ).toBeVisible();
  await fits(page);
  await accessible(page);
  await page
    .getByRole("button", { name: "Practice menu", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Create the origin", exact: true })
    .click();
  await expect(
    page.getByRole("region", { name: "Originator editor" }),
  ).toBeVisible();
  await expect(page.getByLabel("Release title")).not.toBeVisible();
  await page
    .getByRole("button", { name: "Practice menu", exact: true })
    .click();
  page.once("dialog", (d) => void d.accept());
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Start fresh practice" })
    .click();
  await expect(page.getByLabel("Room code", { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test("host setup starts with essentials and keeps workshop options in a separate screen", async ({
  page,
}) => {
  await page.goto("/#/host");
  await expect(page.getByLabel("Host setup secret")).toBeVisible();
  await expect(page.getByLabel("Workshop name")).toBeVisible();
  await expect(page.getByLabel("Creation time")).toBeVisible();
  await expect(page.getByLabel("Team formation")).not.toBeVisible();
  await page
    .getByRole("button", { name: "Workshop options", exact: true })
    .click();
  await expect(page.getByLabel("Host setup secret")).not.toBeVisible();
  await page.getByLabel("Team formation").selectOption("auto");
  await page.getByLabel("Role assignment").selectOption("preferences");
  await fits(page);
  await accessible(page);
});
