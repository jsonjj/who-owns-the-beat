import { expect, test } from "@playwright/test";

test("studio motion and pattern readout follow the real game and respect reduced motion", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("http://127.0.0.1:3101/who-owns-the-beat/");
  await expect(page.locator(".record-art")).toHaveCSS(
    "animation-name",
    "studio-record",
  );
  await page.getByRole("button", { name: "Start solo practice →" }).click();
  await expect(page.locator(".signal-rail .rail-disc")).toHaveCSS(
    "animation-name",
    "studio-record",
  );
  await expect(page.locator(".signal-rail .current")).toContainText("Join");
  await page.getByRole("button", { name: "Start making music →" }).click();
  await expect(page.locator(".signal-rail .current")).toContainText("Create");
  await page.getByRole("button", { name: "Start editing →" }).click();
  const editor = page.getByRole("region", { name: "Originator editor" });
  const meter = editor.locator(".readout-count");
  const pads = editor.locator(".beat-grid button.note");
  const current = async () => {
    const active = await pads.evaluateAll(
      (buttons) =>
        buttons.filter((b) => b.getAttribute("aria-pressed") === "true").length,
    );
    return `${active}/${await pads.count()} ACTIVE`;
  };
  await expect(meter).toHaveText(await current());
  await pads.first().click();
  await expect(meter).toHaveText(await current());
  await editor.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(meter).toHaveText(await current());
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator(".signal-rail .rail-disc")).toHaveCSS(
    "animation-name",
    "none",
  );
  await page.setViewportSize({ width: 320, height: 740 });
  await expect(page.locator(".signal-rail")).not.toBeVisible();
  await expect(editor.locator(".studio-readout")).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    )
    .toBe(true);
  await page.setViewportSize({ width: 812, height: 375 });
  await expect(editor.locator(".task-pages:visible").last()).toHaveCSS(
    "overflow-y",
    "visible",
  );
  await pads.last().click();
  await editor.getByRole("button", { name: "Save only", exact: true }).click();
  await expect(editor.locator(".save-status:visible")).toContainText("Saved.");
});

test("the six-row drum grid fits a classroom laptop with all essential controls visible", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("http://127.0.0.1:3101/who-owns-the-beat/");
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Start solo practice →");
  await click("Start making music →");
  await click("Start editing →");
  await click("Try a sample");
  await click("Save & next →");
  await click("Start editing →");
  await expect(
    page.getByRole("region", { name: "Beatmaker editor" }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const controls = [
          ...document.querySelectorAll<HTMLElement>(
            ".beat-grid button.note, .compact-tools button, .editor-actions button",
          ),
        ].filter((el) => el.getClientRects().length && !el.closest("[hidden]"));
        return controls
          .filter((el) => {
            const r = el.getBoundingClientRect();
            let top = 0,
              bottom = innerHeight,
              left = 0,
              right = innerWidth;
            for (let p = el.parentElement; p; p = p.parentElement) {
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
            return (
              r.top < top - 2 ||
              r.bottom > bottom + 2 ||
              r.left < left - 2 ||
              r.right > right + 2
            );
          })
          .map((el) => el.getAttribute("aria-label") || el.textContent);
      }),
    )
    .toEqual([]);
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    )
    .toBe(true);
  await click("Try a sample");
  await click("Save & next →");
  await expect(
    page.getByRole("region", { name: "Producer editor" }),
  ).toBeVisible();
});

test("rotating record stays below the landing text", async ({ page }) => {
  await page.goto("http://127.0.0.1:3101/who-owns-the-beat/");
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  for (const width of [320, 390, 700, 701, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const clearance = await page.locator(".hero-copy").evaluate((hero) => {
      const record = hero.querySelector<HTMLElement>(".record-art")!;
      const top = record.offsetTop;
      return (
        top -
        (hero.querySelector(".hero-facts")!.getBoundingClientRect().bottom -
          hero.getBoundingClientRect().top)
      );
    });
    expect(clearance, "record clearance at " + width).toBeGreaterThanOrEqual(0);
    await page
      .locator(".hero-copy")
      .screenshot({ path: "test-results/hero-" + width + ".png" });
  }
});
