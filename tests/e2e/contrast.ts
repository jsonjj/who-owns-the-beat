import { expect, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

/** Check rendered text, including disabled controls which axe normally exempts.
 * Account for transparent surfaces and ancestor opacity, not just the element's
 * own background. Artwork overlays are inspected separately in screenshots. */
export async function contrastReport(page: Page) {
  return page.evaluate(() => {
    type Color = [number, number, number, number];
    const rgba = (value: string): Color => {
      const parts = value.match(/[\d.]+/g)?.map(Number) || [];
      return [parts[0] || 0, parts[1] || 0, parts[2] || 0, parts[3] ?? 1];
    };
    const over = (fg: Color, bg: Color): Color => {
      const a = fg[3] + bg[3] * (1 - fg[3]);
      if (!a) return [0, 0, 0, 0];
      return [0, 1, 2]
        .map((i) => (fg[i] * fg[3] + bg[i] * bg[3] * (1 - fg[3])) / a)
        .concat(a) as Color;
    };
    const light = (c: Color) =>
      c
        .slice(0, 3)
        .map((v) => {
          const n = v / 255;
          return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
        })
        .reduce((l, v, i) => l + v * [0.2126, 0.7152, 0.0722][i], 0);
    const ratio = (a: Color, b: Color) =>
      (Math.max(light(a), light(b)) + 0.05) /
      (Math.min(light(a), light(b)) + 0.05);
    const rows: {
      text: string;
      selector: string;
      ratio: number;
      foreground: string;
      background: string;
      disabled: boolean;
      state: string;
    }[] = [];
    let unmeasured = 0;
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_ELEMENT,
    );
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node as HTMLElement;
      const style = getComputedStyle(el);
      if (
        !el.getClientRects().length ||
        style.visibility !== "visible" ||
        el.closest("[hidden], [aria-hidden='true'], .sr-only")
      )
        continue;
      if (el.classList.contains("skip-link") && document.activeElement !== el)
        continue;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 1 || rect.height <= 1) continue;
      const ownText = Array.from(el.childNodes)
        .filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => n.textContent || "")
        .join(" ")
        .trim();
      const field =
        el instanceof HTMLInputElement ||
        el instanceof HTMLTextAreaElement ||
        el instanceof HTMLSelectElement;
      const control =
        field &&
        !["checkbox", "range", "hidden", "radio"].includes(
          (el as HTMLInputElement).type,
        );
      const placeholder =
        control &&
        el instanceof HTMLInputElement &&
        !el.value &&
        !!el.placeholder;
      const text =
        ownText ||
        (control
          ? placeholder
            ? el.placeholder
            : el instanceof HTMLSelectElement
              ? el.selectedOptions[0]?.text || ""
              : el instanceof HTMLInputElement && el.type === "password"
                ? el.value
                  ? "[password]"
                  : ""
                : (el as HTMLInputElement).value || ""
          : "");
      if (!text) continue;
      const foreground = placeholder
        ? getComputedStyle(el, "::placeholder").color
        : style.color;
      const parents: HTMLElement[] = [];
      let current: HTMLElement | null = el;
      while (current) {
        parents.push(current);
        current = current.parentElement;
      }
      // Render the two pixel cases, with and without foreground text, from
      // the innermost box out. Apply group opacity before compositing.
      let bg: Color = [0, 0, 0, 0],
        fg: Color = rgba(foreground);
      let unknown = false;
      for (const parent of parents) {
        const s = getComputedStyle(parent);
        const background = rgba(s.backgroundColor);
        if (s.backgroundImage !== "none" && bg[3] < 1) unknown = true;
        bg = over(bg, background);
        fg = over(fg, background);
        const opacity = Number(s.opacity);
        bg[3] *= opacity;
        fg[3] *= opacity;
      }
      if (unknown || bg[3] < 0.999) {
        unmeasured++;
        continue;
      }
      const button = el.closest("button");
      let value = ratio(fg, bg);
      // Conservatively test text against the darkest region of geometric
      // artwork as well as the plain cover color.
      const orbit = el.closest(".cover")?.querySelector(".cover-orbits");
      if (orbit) {
        const ornament = getComputedStyle(orbit);
        const tint = rgba(ornament.color);
        tint[3] *= Number(ornament.opacity);
        const shaded = over(tint, bg);
        const shadedRatio = ratio(fg, shaded);
        if (shadedRatio < value) {
          bg = shaded;
          value = shadedRatio;
        }
      }
      rows.push({
        text:
          control && !placeholder && !(el instanceof HTMLSelectElement)
            ? "[" + (el as HTMLInputElement).type + " value]"
            : text.slice(0, 100),
        selector:
          el.tagName.toLowerCase() +
          (typeof el.className === "string" && el.className
            ? "." + el.className.trim().replace(/\s+/g, ".")
            : ""),
        ratio: value,
        foreground,
        background: "rgb(" + bg.slice(0, 3).map(Math.round).join(", ") + ")",
        disabled:
          !!button?.disabled || (control && (el as HTMLInputElement).disabled),
        state: el.matches(":hover")
          ? "hover"
          : el.matches(":focus-visible")
            ? "focus"
            : "rest",
      });
    }
    return { rows, unmeasured, failures: rows.filter((r) => r.ratio < 4.5) };
  });
}

export async function auditContrast(
  page: Page,
  name: string,
  includeStates = false,
) {
  const capture = async (suffix: string) => {
    const report = await contrastReport(page);
    mkdirSync("test-results/contrast", { recursive: true });
    writeFileSync(
      "test-results/contrast/" + name + suffix + ".json",
      JSON.stringify(report, null, 2),
    );
    expect
      .soft(
        report.failures.map((r) => ({
          ...r,
          ratio: Math.round(r.ratio * 100) / 100,
        })),
        name + suffix + " text contrast below 4.5:1",
      )
      .toEqual([]);
  };
  await capture("");
  if (!includeStates) return;
  // Force the actual CSS pseudo states in Chromium, without clicking controls,
  // mutating app state, or depending on the position of a moving pointer.
  const cdp = await page.context().newCDPSession(page);
  let ids: number[] = [];
  try {
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    await page.evaluate(() => {
      for (const el of document.querySelectorAll(
        "button, a, input, textarea, select, summary",
      )) {
        if (
          el.getClientRects().length &&
          getComputedStyle(el).visibility === "visible"
        )
          el.setAttribute("data-contrast-probe", "");
      }
    });
    const { root } = await cdp.send("DOM.getDocument");
    const result = await cdp.send("DOM.querySelectorAll", {
      nodeId: root.nodeId,
      selector: "[data-contrast-probe]",
    });
    ids = result.nodeIds;
    for (const [suffix, states] of [
      ["-hover", ["hover"]],
      ["-focus", ["focus", "focus-visible"]],
      ["-active", ["hover", "active"]],
    ] as const) {
      await Promise.all(
        ids.map((nodeId) =>
          cdp.send("CSS.forcePseudoState", {
            nodeId,
            forcedPseudoClasses: [...states],
          }).catch((error: Error) => {
            // Responsive overflow controls may disappear during layout.
            if (!error.message.includes("Could not find node with given id"))
              throw error;
          }),
        ),
      );
      await page.waitForTimeout(180);
      await capture(suffix);
    }
  } finally {
    await Promise.all(
      ids.map((nodeId) =>
        cdp
          .send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: [] })
          .catch(() => undefined),
      ),
    );
    await cdp.detach();
    await page.evaluate(() =>
      document
        .querySelectorAll("[data-contrast-probe]")
        .forEach((el) => el.removeAttribute("data-contrast-probe")),
    );
    await page.waitForTimeout(180);
  }
}
