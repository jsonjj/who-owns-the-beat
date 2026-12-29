import { test, expect, type Page } from "@playwright/test";
import { auditScreen } from "./usability";
import { auditContrast } from "./contrast";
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
/** Unlike Playwright's isVisible(), this verifies that each control is fully
 * within the visible viewport and not clipped by a scroll container. */
async function inViewport(page: Page, selector: string) {
  await expect
    .poll(
      async () =>
        page.evaluate((selector) => {
          const elements = Array.from(
            document.querySelectorAll<HTMLElement>(selector),
          ).filter((e) => e.getClientRects().length && !e.closest("[hidden]"));
          const problems: string[] = [];
          for (const e of elements) {
            const r = e.getBoundingClientRect();
            let top = 0,
              left = 0,
              right = innerWidth,
              bottom = innerHeight;
            for (let p = e.parentElement; p; p = p.parentElement) {
              const s = getComputedStyle(p),
                b = p.getBoundingClientRect();
              if (["auto", "scroll", "hidden", "clip"].includes(s.overflowY)) {
                top = Math.max(top, b.top);
                bottom = Math.min(bottom, b.bottom);
              }
              if (["auto", "scroll", "hidden", "clip"].includes(s.overflowX)) {
                left = Math.max(left, b.left);
                right = Math.min(right, b.right);
              }
            }
            if (
              r.top < top - 2 ||
              r.bottom > bottom + 2 ||
              r.left < left - 2 ||
              r.right > right + 2
            )
              problems.push(
                (e.getAttribute("aria-label") || e.innerText).trim(),
              );
          }
          return elements.length ? problems : ["No visible elements"];
        }, selector),
      {
        message: "Essential controls must fit without scrolling: " + selector,
        timeout: 3000,
      },
    )
    .toEqual([]);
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
  await expect(
    page.getByRole("region", { name: "Try the Melody tutorial" }),
  ).toBeVisible();
  await inViewport(page, ".learn-card button");
  await page.screenshot({ path: evidence("beginner-tutorial-mobile") });
  await page.getByRole("button", { name: "Example square 2" }).click();
  await expect(
    page.getByRole("button", { name: "Example square 2" }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Start editing →" }).click();
}
async function openEditorTools(page: Page) {
  const editor = page.getByRole("region", { name: "Originator editor" });
  await editor.getByRole("button", { name: "Edit tools", exact: true }).click();
  return editor;
}

test("landing has accessible forms and fits desktop, portrait and landscape", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Try solo practice" }),
  ).toBeVisible();
  await auditScreen(page, "landing-desktop");
  await expect(
    page.getByRole("heading", { name: /WHO OWNS THE BEAT/i }),
  ).toBeVisible();
  await expect(page.getByLabel("Room code", { exact: true })).toBeVisible();
  await accessible(page);
  await fits(page);
  await page.screenshot({ path: evidence("landing-desktop"), fullPage: true });
  await page.setViewportSize({ width: 360, height: 800 });
  await auditScreen(page, "landing-mobile");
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
  await host.setViewportSize({ width: 320, height: 740 });
  await host.goto("/");
  await host
    .getByRole("button", { name: "Host a workshop", exact: true })
    .click();
  await host.getByLabel("Host setup secret").fill("test-host-secret");
  await host.getByLabel("Workshop name").fill("Synthetic browser rehearsal");
  await host.screenshot({
    path: "test-results/phone/setup.png",
    fullPage: true,
  });
  await fits(host);
  await auditContrast(host, "host-setup-filled", true);
  await host.getByRole("button", { name: "Create workshop →" }).click();
  await expect(
    host.getByRole("heading", { name: "Bring everyone together" }),
  ).toBeVisible();
  await host.screenshot({
    path: "test-results/phone/invite.png",
    fullPage: true,
  });
  await fits(host);
  await expect(host.locator(".local-warning:visible")).toBeVisible();
  await host.getByRole("button", { name: "Presenter checklist →" }).click();
  await expect(
    host.getByRole("heading", { name: "Presenter checklist" }),
  ).toBeVisible();
  await expect(
    host.getByText("Local only — use a shared network address", {
      exact: true,
    }),
  ).toBeVisible();
  await host
    .getByLabel(
      "I have a plan for studios of 4–6 and accessible participation.",
    )
    .check();
  await expect(host.getByText("1 of 4 checked", { exact: true })).toBeVisible();
  await host.getByRole("button", { name: "▶ Test sound" }).click();
  await expect(
    host.getByText("Audio enabled on this host", { exact: true }),
  ).toBeVisible();
  await host.getByRole("button", { name: "■ Stop test" }).click();
  await auditScreen(host, "host-preflight-mobile");
  await host.reload();
  await host.getByRole("button", { name: "Presenter checklist →" }).click();
  await expect(
    host.getByLabel(
      "I have a plan for studios of 4–6 and accessible participation.",
    ),
  ).toBeChecked();
  await host.getByRole("button", { name: "← Run workshop" }).click();
  await host.getByRole("button", { name: "Room setup ↓" }).click();
  await expect(host.locator(".room-code:visible")).toBeInViewport();
  await auditContrast(host, "host-invite", true);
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
  await player.screenshot({
    path: "test-results/phone/join.png",
    fullPage: true,
  });
  await fits(player);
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
  // A player may request help even before music creation starts.
  await player.getByText("Help & options", { exact: true }).click();
  await player.getByRole("button", { name: "Ask the host for help" }).click();
  await expect(
    player.getByRole("button", { name: "Help requested ✓" }),
  ).toBeDisabled();
  await player.reload();
  await expect(player.locator(".connection")).toHaveText("Connected");
  await player.getByText("Help & options", { exact: true }).click();
  await expect(
    player.getByRole("button", { name: "Help requested ✓" }),
  ).toBeDisabled();
  await host
    .getByRole("button", {
      name: /Check studios needing attention.*1 help request/,
    })
    .click();
  await expect(
    host.getByRole("heading", { name: "Players asking for help (1)" }),
  ).toBeVisible();
  await expect(host.locator(".attention-row")).toContainText("Browser Beats");
  await host.getByRole("button", { name: /All studios \(/ }).click();
  const studioSearch = host.getByRole("searchbox", {
    name: "Find a studio or participant",
  });
  await studioSearch.fill("no studio matches this");
  await expect(
    host.getByText("No matching studios.", { exact: false }),
  ).toBeVisible();
  await studioSearch.fill("Synthetic player");
  await expect(host.getByText("Showing 1 of 1 studios.")).toBeVisible();
  await studioSearch.clear();
  await host.getByRole("button", { name: /Needs attention \(/ }).click();
  await expect(host.getByText("Showing 1 of 1 studios.")).toBeVisible();

  await host.getByRole("button", { name: "Helped ✓" }).click();
  await expect(
    player.getByRole("button", { name: "Ask the host for help" }),
  ).toBeEnabled();
  await player.getByText("Help & options", { exact: true }).click();
  await host.getByRole("button", { name: "← Run workshop" }).click();
  await expect(host.locator(".host-live-status")).toContainText(
    "Help requests",
  );

  await auditScreen(player, "live-player-lobby");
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
  await auditContrast(host, "host-projector-invitation", true);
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
  await auditScreen(display, "projector-lobby");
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
  await page.setViewportSize({ width: 320, height: 740 });
  await practice(page);
  await auditScreen(page, "solo-small-phone");
  await inViewport(
    page,
    ".beat-grid button.note, .compact-tools button, .editor-actions button",
  );
  await page.screenshot({ path: evidence("beginner-editor-320") });
  const editor = page.getByRole("region", { name: "Originator editor" });
  await expect(editor).toBeVisible();
  const note = editor.getByRole("button", {
    name: "C, square 1",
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
  await note.focus();
  await page.keyboard.press("Control+Shift+z");
  await expect(note).toHaveAttribute(
    "aria-pressed",
    before === "true" ? "false" : "true",
  );
  await page.keyboard.press("Control+z");
  await expect(note).toHaveAttribute("aria-pressed", before!);
  await openEditorTools(page);
  await auditContrast(page, "editor-tools", true);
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
  const saveOnly = editor.getByRole("button", {
    name: "Save only",
    exact: true,
  });
  const later = editor.getByRole("button", { name: "Later section" });
  await expect(saveOnly).toHaveAttribute("data-guide", "true");
  await saveOnly.click();
  await expect(later).toHaveAttribute("data-guide", "true");
  while (await later.isEnabled()) await later.click();
  await expect(editor.locator(".editor-actions .primary")).toHaveAttribute(
    "data-guide",
    "true",
  );
  const back = editor.getByRole("button", { name: "Earlier section" });
  while (await back.isEnabled()) await back.click();
  await note.click();
  await expect(saveOnly).toHaveAttribute("data-guide", "true");
  await note.click();
  const rect = await note.boundingBox();
  expect(rect!.width).toBeGreaterThanOrEqual(44);
  expect(rect!.height).toBeGreaterThanOrEqual(44);
  await editor.getByRole("button", { name: "Later section" }).click();
  await expect(note).toHaveCount(0);
  await editor.getByRole("button", { name: "Earlier section" }).click();
  await editor.getByRole("button", { name: "Try a sample" }).click();
  await openEditorTools(page);
  await editor.getByRole("button", { name: "Change sound" }).click();
  await auditContrast(page, "editor-sound-picker", true);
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
  await page.getByText("Help & options", { exact: true }).click();
  await page.getByRole("button", { name: "Role guide" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await auditContrast(page, "role-guide-dialog", true);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Help & options", { exact: true })).toBeFocused();
  await page.getByText("Help & options", { exact: true }).click();
  await page.getByRole("button", { name: "♫ Audio", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await auditContrast(page, "audio-settings-dialog", true);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.setViewportSize({ width: 640, height: 360 });
  await fits(page);
  await accessible(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page
    .locator(".task-pages")
    .evaluateAll((els) => els.forEach((e) => (e.scrollTop = 0)));
  await inViewport(
    page,
    ".beat-grid button.note, .compact-tools button, .editor-actions button",
  );
  await page.screenshot({ path: evidence("beginner-editor-desktop") });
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
  const code = page.getByLabel("Room code", { exact: true });
  await code.fill(" abc 234 ");
  await expect(code).toHaveValue("ABC234");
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
  await page.setViewportSize({ width: 360, height: 800 });
  await practice(page);
  const save = page.getByRole("button", {
    name: "Save & next →",
    exact: true,
  });
  await expect(
    page.getByRole("region", { name: "Originator editor" }),
  ).toBeVisible();
  await expect(page.getByLabel("Release title")).not.toBeVisible();
  await expect(page.getByLabel("New note strength")).not.toBeVisible();
  await auditScreen(page, "solo-01-melody");
  const hash = await page.evaluate(() => location.hash);
  await page.getByRole("link", { name: "Skip to activity" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main-content")).toBeFocused();
  expect(await page.evaluate(() => location.hash)).toBe(hash);
  await page.getByText("Help & options", { exact: true }).click();
  await page.getByRole("button", { name: "Enable audio", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "♫ Audio", exact: true }),
  ).toBeVisible();
  await page.getByText("Help & options", { exact: true }).click();
  await page.getByRole("button", { name: "Try a sample", exact: true }).click();
  await page.screenshot({
    path: evidence("focused-editor-mobile"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Save only", exact: true }).click();
  await expect(
    page.getByText("Saved. Keep editing.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Originator editor" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("region", { name: "Originator editor" }),
  ).toBeVisible();
  await save.click();
  for (const role of ["Beatmaker", "Producer", "Harmony Artist"]) {
    // Each missing instrument becomes the next visible task, not an additional panel.
    await expect(
      page.getByRole("region", { name: role + " editor" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Start editing →" }).click();
    await page.setViewportSize({ width: 320, height: 740 });
    await inViewport(
      page,
      ".beat-grid button.note, .chord-sections select, .compact-tools button, .editor-actions button",
    );
    await page.screenshot({
      path: evidence(
        "beginner-" + role.toLowerCase().replaceAll(" ", "-") + "-320",
      ),
    });
    await page.setViewportSize({ width: 360, height: 800 });
    await auditScreen(
      page,
      "solo-02-" + role.toLowerCase().replaceAll(" ", "-"),
    );
    await page
      .getByRole("button", { name: "Try a sample", exact: true })
      .click();
    if (role === "Beatmaker") {
      await page
        .getByRole("button", { name: "Save only", exact: true })
        .click();
      await expect(
        page.getByText("Saved. Keep editing.", { exact: true }),
      ).toBeVisible();
      await page.reload();
      await expect(
        page.getByRole("region", { name: "Beatmaker editor" }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Start editing →" }),
      ).toHaveCount(0);
    }
    await save.click();
  }
  await expect(
    page.getByRole("heading", { name: "Choose which sounds play" }),
  ).toBeVisible();
  await auditScreen(page, "solo-03-remix");
  const drums = page.getByRole("button", { name: "Drums first half" });
  const original = await drums.getAttribute("aria-pressed");
  await drums.click();
  await expect(drums).toHaveAttribute(
    "aria-pressed",
    original === "true" ? "false" : "true",
  );
  await page
    .locator(".mix-board:visible")
    .getByRole("button", { name: "Undo" })
    .click();
  await expect(drums).toHaveAttribute("aria-pressed", original!);
  await page
    .getByRole("button", { name: "All sounds on", exact: true })
    .click();
  for (const button of await page
    .locator(".mix-board:visible button[aria-pressed]")
    .all())
    await button.click();
  await expect(save).toBeDisabled();
  await expect(page.getByText(/Silent mix/)).toBeVisible();
  await page
    .getByRole("button", { name: "Start quiet, then add drums" })
    .click();
  await page.getByRole("button", { name: "Save only", exact: true }).click();
  await expect(
    page.getByText("Saved. Keep editing.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Choose which sounds play" }),
  ).toBeVisible();
  await save.click();
  await page.getByLabel("Release title").fill("Solo test track");
  await auditScreen(page, "solo-04-release-identity");
  await inViewport(page, ".task-footer button");
  // Exercise each available cover on the actual review screen.
  for (let i = 1; i <= 6; i++) {
    await page.getByRole("button", { name: "Geometric cover " + i }).click();
    await page.getByRole("button", { name: "Next: choose credits →" }).click();
    await page
      .getByRole("button", { name: "Review release →", exact: true })
      .click();
    await auditContrast(page, "release-cover-" + i);
    await page
      .getByRole("button", { name: "Edit title & cover", exact: true })
      .click();
  }
  await page.getByRole("button", { name: "Geometric cover 3" }).click();
  await page.getByRole("button", { name: "Next: choose credits →" }).click();
  await auditScreen(page, "solo-05-release-credit");
  await page.getByLabel("Public release credit").selectOption("contributors");
  await page
    .getByRole("button", { name: "Review release →", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "▶ Listen to this track" }),
  ).toBeVisible();
  await auditScreen(page, "solo-06-release-review");
  await inViewport(page, ".task-footer button");
  await page.getByRole("button", { name: "Edit credits", exact: true }).click();
  await expect(page.getByLabel("Public release credit")).toHaveValue(
    "contributors",
  );
  await page
    .getByRole("button", { name: "Review release →", exact: true })
    .click();
  await page.getByRole("button", { name: "Publish & lock release" }).click();
  await expect(
    page.getByRole("heading", { name: "Your finished track." }),
  ).toBeVisible();
  await auditScreen(page, "solo-07-listening");
  // Solo transport must survive a reload without retaining a stale output ID.
  await page.getByRole("button", { name: "▶ Play track" }).click();
  await expect(page.getByRole("button", { name: "Pause track" })).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "▶ Play track" }),
  ).toBeVisible();
  await page.evaluate(() => {
    const key = "who-owns-the-beat:solo-practice:v1";
    if (JSON.parse(localStorage.getItem(key)!).playback.outputId !== null)
      throw new Error("Stale audio output after reload");
  });
  await page.getByRole("button", { name: "▶ Play track" }).click();
  await expect(page.getByRole("button", { name: "Pause track" })).toBeVisible();
  await page.getByRole("button", { name: "Pause track" }).click();
  await expect(
    page.getByRole("button", { name: "Resume track" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Resume track" }).click();
  await page.getByRole("button", { name: "Stop track" }).click();
  await expect(
    page.getByRole("button", { name: "▶ Play track" }),
  ).toBeVisible();
  await page.getByTestId("advance-phase").click();
  await expect(page.locator(".chart-list")).toBeVisible();
  await auditScreen(page, "solo-08-charts");
  await page.getByTestId("advance-phase").click();
  await expect(
    page.getByRole("heading", { name: "Who owns the beat?", exact: true }),
  ).toBeVisible();
  await auditScreen(page, "solo-09-ownership");
  await page.getByTestId("advance-phase").click();
  await expect(
    page.getByRole("button", { name: "▶ First melody" }),
  ).toBeEnabled();
  await expect(page.getByLabel("Explore a studio")).toHaveCount(0);
  await expect(page.locator(".practice-options")).toHaveCount(0);
  await auditScreen(page, "solo-10-history");
  await page.getByTestId("advance-phase").click();
  await expect(
    page.getByRole("heading", { name: "Choose your studio’s plan" }),
  ).toBeVisible();
  await auditScreen(page, "solo-11-quick-plan");
  await page
    .getByRole("button", { name: "Compare plans before choosing" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Three rules, three different choices" }),
  ).toBeVisible();
  await expect(page.locator(".plan-compare-option:visible")).toHaveCount(3);
  await auditScreen(page, "solo-redesign-plan-guide");
  await page
    .getByRole("button", { name: "Back without changing my draft" })
    .click();
  await page.getByRole("button", { name: /Share equally/ }).click();
  await expect(
    page.getByText("Private plan · share to start voting"),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Your proposed outcome" }),
  ).toBeVisible();
  await expect(page.locator(".impact-payout:visible")).toContainText(
    "$1,500.00",
  );
  await auditScreen(page, "solo-11-quick-review");
  await page.getByRole("button", { name: "1 Money" }).click();
  await expect(
    page.getByRole("button", { name: "Equal people", exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId("advance-phase")).toHaveCount(0);
  await auditScreen(page, "solo-11-money");
  await expect(page.locator(".person-shares strong:visible")).toContainText(
    "$1,500.00",
  );
  await page.getByRole("button", { name: "Equal people", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Equal people", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await auditScreen(page, "solo-12-money-selected");
  await page.getByRole("button", { name: "Next: choose control →" }).click();
  await auditScreen(page, "solo-13-control");
  await page
    .getByRole("button", { name: "All contributors", exact: true })
    .click();
  await page.getByLabel("Reuse policy").selectOption("attribution");
  await page.getByRole("button", { name: "Next: choose credit →" }).click();
  await auditScreen(page, "solo-14-credit");
  await page.getByRole("button", { name: "Credit everyone" }).click();
  await page.getByRole("button", { name: "Review our plan →" }).click();
  await auditScreen(page, "solo-15-redesign-review");
  await page.getByRole("button", { name: "Share & approve my plan" }).click();
  await page.getByRole("button", { name: "Submit & continue →" }).click();
  await expect(
    page.getByRole("heading", { name: "All studio proposals." }),
  ).toBeVisible();
  await auditScreen(page, "solo-16-proposals");
  for (const name of ["aggregate", "comparison", "closing", "ended"]) {
    await page.getByTestId("advance-phase").click();
    await auditScreen(page, "solo-17-" + name);
  }
  await expect(
    page.getByRole("heading", { name: "Take the question with you." }),
  ).toBeVisible();
  await fits(page);
  await accessible(page);
  await expect(page.getByTestId("advance-phase")).toHaveCount(0);
  await page.getByText("Help & options", { exact: true }).click();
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
  await page.getByText("Help & options", { exact: true }).click();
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
  await page.setViewportSize({ width: 360, height: 800 });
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
  await auditContrast(page, "host-workshop-options", true);
  await page.getByRole("button", { name: "Set fictional prizes" }).click();
  await auditContrast(page, "host-prize-settings", true);
  await page
    .getByRole("button", { name: "Back to workshop options →" })
    .click();
  await page.getByRole("button", { name: "Listening settings" }).click();
  await auditContrast(page, "host-listening-settings", true);
  await fits(page);
  await accessible(page);
});
