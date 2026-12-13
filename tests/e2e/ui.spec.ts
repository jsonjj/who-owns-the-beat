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
  return `docs/qa-screenshots/${name}.png`;
}

test("landing has accessible forms and fits desktop and a 360px phone", async ({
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

test("real host creates a room, independent player joins by link, and read-only projector opens", async ({
  browser,
  page: host,
}) => {
  await host.goto("/");
  await host
    .getByRole("button", { name: "Host a workshop", exact: true })
    .click();
  await host.getByLabel("Host setup secret").fill("test-host-secret");
  await host.getByLabel("Workshop name").fill("Synthetic browser rehearsal");
  await host
    .getByRole("button", { name: "Create workshop →", exact: true })
    .click();
  await expect(
    host.getByRole("heading", { name: /Find your people/ }),
  ).toBeVisible();
  const code = (await host.locator(".room-code").innerText()).trim();
  expect(code).toMatch(/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/);
  const qr = host.getByRole("img", { name: `QR code to join room ${code}` });
  await expect(qr).toBeVisible();
  expect(await qr.getAttribute("src")).toMatch(/^data:image\/png;base64,/);
  const joinUrl = await host.locator(".join-card a").getAttribute("href");
  expect(joinUrl).toContain(code);
  expect(joinUrl).not.toMatch(/token|secret/i);
  const context = await browser.newContext({
    viewport: { width: 360, height: 800 },
  });
  const player = await context.newPage();
  await player.goto(joinUrl!);
  await expect(player.getByLabel("Room code", { exact: true })).toHaveValue(
    code,
  );
  await player.getByLabel("Your alias").fill("Synthetic player");
  await player.getByRole("button", { name: "Enter the room →" }).click();
  await expect(
    player.getByRole("heading", { name: /Find your people/ }),
  ).toBeVisible();
  await player.getByLabel("New studio name").fill("Browser Beats");
  await player
    .getByRole("button", { name: "Create studio", exact: true })
    .click();
  await expect(
    host.getByRole("heading", { name: "Browser Beats", exact: true }),
  ).toBeVisible();
  await expect(
    host
      .locator(".member-list")
      .getByText("Synthetic player", { exact: false })
      .first(),
  ).toBeVisible();
  await player.getByRole("button", { name: "I’m ready", exact: true }).click();
  await expect(
    player.getByRole("button", {
      name: "Ready ✓ · keep exploring",
      exact: true,
    }),
  ).toBeVisible();
  await player.reload();
  await expect(
    player.getByRole("heading", { name: "Browser Beats", exact: true }),
  ).toBeVisible();
  await fits(player);
  await host
    .getByRole("button", { name: "Create projector link", exact: true })
    .click();
  const projectorUrl = await host
    .locator("p.notice a")
    .last()
    .getAttribute("href");
  expect(projectorUrl).toContain("#/projector?invite=");
  const displayContext = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
  });
  const display = await displayContext.newPage();
  await display.goto(projectorUrl!);
  await expect(display.locator(".room-code")).toHaveText(code);
  await expect(
    display.getByRole("button", {
      name: "Make Teams Fair · preview",
      exact: true,
    }),
  ).toHaveCount(0);
  await expect(display.getByText("Host controls", { exact: true })).toHaveCount(
    0,
  );
  await fits(display);
  await accessible(display);
  await display.screenshot({
    path: evidence("projector-lobby"),
    fullPage: true,
  });
  await displayContext.close();
  await context.close();
});

test("explicit solo practice exercises real sequencer editing and audio controls on a phone", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Try solo practice ↗", exact: true })
    .click();
  await expect(page.locator(".practice-banner")).toBeVisible();
  await page
    .getByRole("button", { name: "Start making music →", exact: true })
    .click();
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
  await editor.getByText("More sound & editing tools", { exact: true }).click();
  await editor.getByRole("button", { name: "Redo", exact: true }).click();
  await editor.getByText("More sound & editing tools", { exact: true }).click();
  await editor
    .getByRole("button", { name: "Simple starter", exact: true })
    .click();
  await editor
    .getByRole("combobox", { name: "Sound", exact: true })
    .selectOption("bell");
  await editor
    .getByRole("button", { name: "Preview my edits", exact: false })
    .click();
  await expect(
    page
      .getByRole("button", { name: /Stop local audio|Stop all local audio/ })
      .first(),
  ).toBeVisible();
  await page
    .getByRole("button", { name: /Stop local audio|Stop all local audio/ })
    .first()
    .click();
  await editor
    .getByRole("button", { name: "Share first melody", exact: true })
    .click();
  await expect(editor.getByRole("status")).toContainText(/Shared|Saved/);
  await fits(page);
  await accessible(page);
  await page.screenshot({
    path: evidence("solo-editor-mobile"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Role guide", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Role guide", exact: true }),
  ).toBeFocused();
  await page.setViewportSize({ width: 640, height: 360 });
  await fits(page);
  await accessible(page);
  expect(errors).toEqual([]);
});

test("hash navigation refreshes join prefill and host form without a page reload", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(() => {
    location.hash = "/join?code=ABC234";
  });
  await expect(page.getByLabel("Room code", { exact: true })).toHaveValue(
    "ABC234",
  );
  await page.reload();
  await expect(page.getByLabel("Room code", { exact: true })).toHaveValue(
    "ABC234",
  );
  await page.evaluate(() => {
    location.hash = "/host";
  });
  await expect(
    page.getByLabel("Host setup secret", { exact: true }),
  ).toBeVisible();
});

test("practice focuses on one task with optional tools and one-click audio", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Try solo practice ↗", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Start making music →", exact: true })
    .click();
  const editor = page.getByRole("region", { name: "Originator editor" });
  await expect(editor).toBeVisible();
  await expect(page.locator(".host-controls")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Make the drop yours.", exact: true }),
  ).not.toBeVisible();
  await expect(
    page.getByLabel("Release title", { exact: true }),
  ).not.toBeVisible();
  await expect(
    page.getByLabel("New note strength", { exact: true }),
  ).not.toBeVisible();
  await expect(
    editor.getByRole("button", { name: "Simple starter", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Enable audio", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "♫ Audio", exact: true }),
  ).toBeVisible();
  await editor.getByText("More sound & editing tools", { exact: true }).click();
  await expect(
    editor.getByLabel("New note strength", { exact: true }),
  ).toBeVisible();
  await editor.getByLabel("New note strength", { exact: true }).fill("0.6");
  await editor.getByText("More sound & editing tools", { exact: true }).click();
  await editor
    .getByRole("button", { name: "Simple starter", exact: true })
    .click();
  await editor
    .getByRole("button", { name: "Share first melody", exact: true })
    .click();
  await expect(editor.getByRole("status")).toContainText(
    "Shared with your studio",
  );
  await expect(
    page.getByRole("button", { name: "Share in Production", exact: true }),
  ).toHaveCount(0);
  expect(
    await page.evaluate(() => document.documentElement.scrollHeight),
  ).toBeLessThan(2200);
  const skipLink = page.locator(".skip-link");
  await expect(skipLink).toHaveCSS("clip-path", "inset(50%)");
  await skipLink.focus();
  await expect(skipLink).toHaveCSS("clip-path", "none");
  await editor
    .getByRole("button", { name: "Simple starter", exact: true })
    .click();
  await fits(page);
  await accessible(page);
  await page.screenshot({
    path: evidence("focused-editor-mobile"),
    fullPage: true,
  });
  await page.getByText("Practice options", { exact: true }).click();
  page.once("dialog", (dialog) => void dialog.accept());
  await page
    .getByRole("button", { name: "Start over practice", exact: true })
    .click();
  await expect(page.getByLabel("Room code", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Try solo practice ↗", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Start making music →", exact: true }),
  ).toBeVisible();
});

test("host setup starts with essentials and retains optional workshop settings", async ({
  page,
}) => {
  await page.goto("/#/host");
  await expect(
    page.getByLabel("Host setup secret", { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Workshop name", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Creation time", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Team formation", exact: true }),
  ).not.toBeVisible();
  await page.getByText("Workshop options", { exact: true }).click();
  await expect(
    page.getByRole("combobox", { name: "Team formation", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Team formation", exact: true })
    .selectOption("auto");
  await page
    .getByRole("combobox", { name: "Role assignment", exact: true })
    .selectOption("preferences");
  await fits(page);
  await accessible(page);
});
