/**
 * The bar's layout rules, read from the page's stylesheet by what applies at a window width
 * (tests/helpers/css.ts), not by how the CSS is written. Added 2026-11-25 (dispatch, frame
 * data's search shrinks). They hold the relationships that keep the bar on one row above the
 * phone layout; the real widths are a browser measurement (the build record carries them), so
 * no pixel figure is asserted here.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { px, Sheet } from "./helpers/css.ts";

const sheet = new Sheet(readFileSync(new URL("../web/src/styles.css", import.meta.url), "utf8"));

// The phone layout's cut-off is whichever breakpoint gives the bar its own rules; above it the
// bar is the desktop one. Checked just above the cut-off and well above it.
const toolbarAt = (w: number) => JSON.stringify([...sheet.at(".toolbar", w)].sort());
const phone = Math.max(...sheet.maxWidths().filter((w) => toolbarAt(w) !== toolbarAt(w + 1)));
const desktop = [phone + 1, phone * 3];
const shrink = (selector: string, width: number) => Number(sheet.at(selector, width).get("flex-shrink") ?? 1);

describe("frame data's bar above the phone layout", () => {
  it("finds the phone cut-off in the stylesheet", () => {
    expect(Number.isFinite(phone)).toBe(true);
  });

  it("keeps its controls on one row: the bar does not wrap (the phone's still does)", () => {
    for (const w of desktop) expect(sheet.at(".toolbar", w).get("flex-wrap") ?? "nowrap", `at ${w}px`).toBe("nowrap");
    expect(sheet.at(".toolbar", phone).get("flex-wrap")).toBe("wrap");
  });

  it("lets the search go narrower than its preferred width, down to a floor above nothing", () => {
    for (const w of desktop) {
      const search = sheet.at(".search", w);
      expect(shrink(".search", w), `at ${w}px`).toBeGreaterThan(0);
      const floor = search.get("min-width");
      expect(floor, `the search has a floor at ${w}px`).toBeDefined();
      expect(px(floor!)).toBeGreaterThan(0);
      expect(px(floor!)).toBeLessThan(px(search.get("flex-basis")!));
    }
  });

  it("gives way at the search before the character field or the moons", () => {
    for (const w of desktop) {
      for (const selector of [".char-select", ".moons"]) {
        const rules = sheet.at(selector, w);
        const min = rules.get("min-width");
        const basis = rules.get("flex-basis") ?? "auto";
        const holds = shrink(selector, w) === 0 || (min !== undefined && basis !== "auto" && px(min) >= px(basis));
        expect(holds, `${selector} at ${w}px`).toBe(true);
      }
    }
  });

  it("removes nothing: every control of the bar stays shown at every width", () => {
    for (const w of [phone, ...desktop]) {
      for (const selector of [".toolbar", ".char-select", ".moons", ".moon", ".moon-face", ".search", ".search input"]) {
        const rules = sheet.at(selector, w);
        expect(rules.get("display"), `${selector} at ${w}px`).not.toBe("none");
        expect(rules.get("visibility") ?? "visible", `${selector} at ${w}px`).toBe("visible");
      }
    }
  });
});

describe("frame data's bar height", () => {
  // The bar publishes its measured height as --toolbar-h (ToolBar.tsx). If the bar also took its
  // own height from that, it could never get shorter after being taller (requirement 9).
  it("is as tall as its contents: no height of the bar comes from --toolbar-h", () => {
    const heights = sheet.everywhere(".toolbar").filter(([prop]) => /(^|-)(height|block-size)$/.test(prop));
    for (const [prop, value] of heights) expect(value, prop).not.toMatch(/var\(\s*--toolbar-h\b/);
  });

  it("still keeps the skip-link target (the moves pane) clear of the bar via --toolbar-h", () => {
    for (const w of desktop) {
      const pane = sheet.at(".moves-pane", w);
      const margin = pane.get("scroll-margin-top") ?? pane.get("scroll-margin-block-start") ?? pane.get("scroll-margin");
      expect(margin, `at ${w}px`).toMatch(/var\(\s*--toolbar-h\b/);
    }
  });
});
