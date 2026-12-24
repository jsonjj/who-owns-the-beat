import { test, expect } from "@playwright/test";
import { auditContrast } from "./contrast";
import { mkdirSync } from "node:fs";

test("published practice entry remains readable before and after a saved game", async ({
  page,
}) => {
  await page.goto("http://127.0.0.1:3101/who-owns-the-beat/");
  const start = page.getByRole("button", { name: "Start solo practice →" });
  await expect(start).toBeVisible();
  await auditContrast(page, "pages-new-practice");
  await start.click();
  await page.getByText("Help & options", { exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Leave practice" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Leave practice" }).click();
  const resume = page.getByRole("button", { name: "Continue my practice →" });
  await expect(resume).toBeVisible();
  await expect(page.locator(".resume-info:visible")).toContainText(
    "Step 1 of 7",
  );
  await expect(
    page.getByRole("button", { name: "Start fresh practice" }),
  ).toBeVisible();
  await page.mouse.move(0, 0);
  await auditContrast(page, "pages-saved-practice");
  await resume.hover();
  await page.waitForTimeout(180);
  await auditContrast(page, "pages-saved-practice-hover");
  await page.mouse.move(0, 0);
  await resume.focus();
  await page.waitForTimeout(180);
  await auditContrast(page, "pages-saved-practice-focus");
  await page.setViewportSize({ width: 360, height: 800 });
  await page.mouse.move(0, 0);
  await auditContrast(page, "pages-saved-practice-mobile");
  mkdirSync("docs/qa-screenshots", { recursive: true });
  await page.screenshot({
    path: "docs/qa-screenshots/pages-saved-practice.png",
    fullPage: true,
  });
});
