/**
 * Render smoke test with react-dom/server (already a dependency): the toolbar
 * and a move card render to the markup the page depends on. It runs no
 * effects and no fetch; the browser check covers those, including the character
 * field, which the toolbar mounts in an effect.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { FrameDataItem, Move } from "../shared/types.ts";
import { MoveCard } from "../web/src/components/MoveCard.tsx";
import { ToolBar } from "../web/src/components/ToolBar.tsx";
import { groupCharacters, imageUrl } from "../web/src/model.ts";

const items: FrameDataItem[] = ["Crescent_Moon", "Half_Moon", "Full_Moon"].map((moon) => ({
  character_name: "Akiha_Tohno",
  moon,
  moves: [{ input: "5A" }],
}));
items.push({ character_name: "Len", moon: "Full_Moon", moves: [] });
const characters = groupCharacters(items, []);
const akiha = characters[0]!;
const noop = vi.fn();

describe("ToolBar", () => {
  const html = renderToStaticMarkup(
    <ToolBar characters={characters} character={akiha} moon="Half_Moon" query="5a" onCharacter={noop} onMoon={noop} onQuery={noop} />,
  );

  // Corrected 2026-11-25 (dispatch, tool bars compact): Noah took the visible "Frame data" label
  // out of the bar; the page's h1 stays, for assistive technology, visually hidden.
  it("has character field, moon radios and search, in that order, and the page's h1 visually hidden", () => {
    const order = ["char-select", "moons", "search"].map((cls) => html.indexOf(`class="${cls}`));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html).toContain('value="5a"');
    const h1 = html.match(/<h1[\s>][^>]*>?([^<]*)<\/h1>/g) ?? [];
    expect(h1).toHaveLength(1);
    expect(h1[0]).toMatch(/class="[^"]*\bsr-only\b/);
    expect(h1[0]).toMatch(/>Frame data</);
  });

  it("leaves the character field's inside to the combobox: no <select>, an empty host", () => {
    // The field is built by the shared combobox in an effect, which static rendering doesn't run.
    expect(html).not.toContain("<select");
    expect(html).toContain('<div class="char-select"></div>');
  });

  it("shows the moons in the order C, F, H", () => {
    const at = ["C", "F", "H"].map((letter) => html.indexOf(`<span class="moon-letter">${letter}</span>`));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    const values = [...html.matchAll(/<input[^>]*value="(\w+_Moon)"/g)].map((m) => m[1]);
    expect(values).toEqual(["Crescent_Moon", "Full_Moon", "Half_Moon"]);
  });

  it("shows each moon as icon + letter, with the full name as its accessible name and tooltip", () => {
    for (const [name, letter] of [["Crescent Moon", "C"], ["Half Moon", "H"], ["Full Moon", "F"]] as const) {
      expect(html).toContain(`title="${name}"`);
      expect(html).toContain(`aria-label="${name}"`);
      expect(html).toContain(`<span class="moon-letter">${letter}</span>`);
    }
    expect(html.match(/<img class="moon-icon"[^>]*alt=""/g)).toHaveLength(3);
    expect(html).not.toContain(">Crescent<");
    const checked = html.match(/<input[^>]*checked=""[^>]*>/g) ?? [];
    expect(checked).toHaveLength(1);
    expect(checked[0]).toContain('value="Half_Moon"');
  });
});

describe("MoveCard", () => {
  const card = (image: unknown) =>
    renderToStaticMarkup(<MoveCard id="m" label="5A" move={{ input: "5A", first_active: "5", alts: ["5AA"], ...(image === undefined ? {} : { image: image as string }) }} />);

  it("renders an http(s) image as an img with no referrer", () => {
    const html = card("https://example.com/5a.png");
    expect(html).toContain('src="https://example.com/5a.png"');
    expect(html).toContain('referrerPolicy="no-referrer"');
  });

  it("loads the picture from the address imageUrl gives, not the stored one", () => {
    const stored = "https://wiki.gbl.gg/images/a/ab/5a.png";
    const asked = imageUrl({ image: stored })!;
    expect(asked).not.toBe(stored);
    const html = card(stored);
    expect(html).toContain(`src="${asked}"`);
    expect(html).not.toContain(stored);
    expect(html).toContain('loading="lazy"');
    expect(html).toContain('decoding="async"');
  });

  it("shows a non-URL image value as text, never as an img or link", () => {
    const html = card("C-Akiha5A.png");
    expect(html).toContain("C-Akiha5A.png");
    expect(html).toContain("not a web address");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<a ");
    expect(card("javascript:alert(1)")).not.toMatch(/<img|<a /);
  });

  it("says there is no image when the field is missing or empty", () => {
    expect(card(undefined)).toContain("No hitbox image");
    expect(card("")).toContain("No hitbox image");
  });

  it("renders fields, empty ones as a muted dash with a spoken 'none'", () => {
    const html = card(undefined);
    expect(html).toContain("<dt>First active</dt><dd>5</dd>");
    expect(html).toMatch(/<dt>Recovery<\/dt><dd class="empty"><span aria-hidden="true">—<\/span><span class="sr-only">none<\/span><\/dd>/);
  });

  it("draws a field the page doesn't know that holds a list of strings as chips", () => {
    const html = renderToStaticMarkup(<MoveCard id="m" label="5A" move={{ input: "5A", made_up_list: ["One", "Two"] }} />);
    expect(html).toContain('<li class="chip">One</li><li class="chip">Two</li>');
  });

  it("shows no alts and no row for them: a move with alts renders as the same move without", () => {
    const base = { input: "Made-up", first_active: "5", image: "https://example.com/m.png" };
    const render = (move: Move) => renderToStaticMarkup(<MoveCard id="m" label="Made-up" move={move} />);
    const without = render(base);
    for (const alts of [["Alt-one-xyz", "Alt-two-xyz"], []]) {
      const html = render({ ...base, alts });
      expect(html).toBe(without);
      expect(html).not.toContain("xyz");
      expect(html).not.toMatch(/<dt>Alt/);
    }
  });
});
