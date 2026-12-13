import { expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { auditContrast } from "./contrast";
import { mkdirSync, writeFileSync } from "node:fs";

export async function auditScreen(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await auditContrast(page, name, true);
  const metrics = await page.evaluate(() => {
    const visible = (e: Element) => {
      const r = e.getBoundingClientRect();
      return (
        r.width > 0 &&
        r.height > 0 &&
        getComputedStyle(e).visibility !== "hidden"
      );
    };
    const controls = [
      ...document.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"),
    ]
      .filter(visible)
      .map((e) => {
        const r = e.getBoundingClientRect();
        return {
          label: e.getAttribute("aria-label") || e.innerText.trim(),
          width: Math.round(r.width),
          height: Math.round(r.height),
          font: parseFloat(getComputedStyle(e).fontSize),
          primary: e.classList.contains("primary"),
        };
      });
    const text = [
      ...document.querySelectorAll(
        "main p, main h1, main h2, main h3, main label, main .caption",
      ),
    ]
      .filter(visible)
      .map((e) => ({
        text: (e.textContent || "").trim().slice(0, 120),
        font: parseFloat(getComputedStyle(e).fontSize),
      }))
      .filter((e) => e.text.length > 0);
    return {
      viewport: innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
      controls,
      text,
      words: (document.querySelector("main")?.innerText || "")
        .trim()
        .split(/\s+/)
        .filter(Boolean).length,
    };
  });
  const axe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  const violations = axe.violations.map((v) => ({
    id: v.id,
    nodes: v.nodes.map((n) => ({
      target: n.target,
      summary: n.failureSummary,
    })),
  }));
  const issues = metrics.controls.filter(
    (c) =>
      c.width < 48 ||
      c.height < 48 ||
      c.font < 15 ||
      (c.primary && c.height < 56),
  );
  const smallText = metrics.text.filter((t) => t.font < 14);
  const dir = "test-results/usability";
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    dir + "/" + name + ".json",
    JSON.stringify({ ...metrics, issues, smallText, violations }, null, 2),
  );
  await page.screenshot({ path: dir + "/" + name + ".png", fullPage: true });
  expect
    .soft(metrics.scrollWidth, name + " has horizontal overflow")
    .toBeLessThanOrEqual(metrics.viewport + 1);
  expect.soft(issues, name + " small interactive controls").toEqual([]);
  expect.soft(smallText, name + " small content text").toEqual([]);
  expect.soft(violations, name + " accessibility").toEqual([]);
}
