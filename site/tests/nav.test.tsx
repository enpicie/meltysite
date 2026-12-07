/**
 * The shared sidebar (site-shared/SiteNav.tsx), rendered to markup: order and groups,
 * the current page, outside links, and the phone menu's wiring.
 */
import * as fs from "node:fs";
import { SiteNav } from "meltysite-site-shared/SiteNav";
import { SITE_NAME, SITUATION_TOOL_NAME, URLS, WORDMARK, type PageId } from "meltysite-site-shared/config";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { ALL_SET, escapeHtml, resetConfig, withConfig } from "./withConfig.ts";

const nav = (current: PageId) => renderToStaticMarkup(<SiteNav current={current} />);

/** The sidebar's list as a flat sequence: each entry's text, or "---" for a rule. */
function sequence(html: string): string[] {
  const list = html.slice(html.indexOf('<nav class="sidelinks"'));
  return [...list.matchAll(/<hr class="siderule"\/>|<(?:a|span) class="navlink[^"]*"[^>]*>([^<]*)<\/(?:a|span)>/g)].map((m) => m[1] ?? "---");
}

/** The attributes of the entry with this text, as one string. */
function entry(html: string, label: string): string {
  const match = html.match(new RegExp(`<(a|span) (class="navlink[^>]*)>${label}</\\1>`));
  if (!match) throw new Error(`no entry "${label}"`);
  return `${match[1]} ${match[2]}`;
}

describe("SiteNav", () => {
  it("lists the logo, then the site sections, a rule, the tools, a rule, and the outside links", () => {
    const html = nav("home");
    expect(html.indexOf('class="logo"')).toBeLessThan(html.indexOf('class="sidelinks"'));
    // The logo is the wordmark image, named by the site name in config (CSS puts it at the top
    // of the phone bar and at the foot of the wide sidebar); other names are tried in
    // configStates.test.tsx.
    expect(html).toContain(
      `<a class="logo" href="/"><img src="${WORDMARK.src}" alt="${escapeHtml(SITE_NAME)}" width="${WORDMARK.width}" height="${WORDMARK.height}"/></a>`,
    );
    expect(sequence(html)).toEqual([
      "Home", "Learn Melty", "Events",
      "---",
      "Frame data", "Sprite viewer", "Current Codle", SITUATION_TOOL_NAME,
      "---",
      "Watch Melty", "Match Database", "Wiki",
    ]);
  });

  it("links each site page root-absolute, with a trailing slash", () => {
    const html = nav("home");
    expect(entry(html, "Home")).toContain('href="/"');
    expect(entry(html, "Learn Melty")).toContain('href="/learn/"');
    expect(entry(html, "Events")).toContain('href="/events/"');
    expect(entry(html, "Frame data")).toContain('href="/frame-data/"');
    expect(entry(html, "Sprite viewer")).toContain('href="/sprite-viewer/"');
    expect(entry(html, "Current Codle")).toContain('href="/current-codle/"');
    expect(entry(html, SITUATION_TOOL_NAME)).toContain('href="/situation-tool/"');
  });

  it("links the sprite viewer like any other site page: in the tab, no arrow", () => {
    const attrs = entry(nav("home"), "Sprite viewer");
    expect(attrs).toBe('a class="navlink" href="/sprite-viewer/"');
  });

  it("opens outside links in a new tab with the arrow mark and no opener or referrer", () => {
    const html = nav("home");
    for (const [label, href] of [["Watch Melty", URLS.watchMelty], ["Match Database", URLS.matchDatabase], ["Wiki", URLS.wiki]]) {
      const attrs = entry(html, label!);
      expect(attrs).toContain('class="navlink ext"');
      expect(attrs).toContain(`href="${href}"`);
      expect(attrs).toContain('target="_blank"');
      expect(attrs).toContain('rel="noopener noreferrer"');
    }
    // Site links stay in the tab, Events with them (it frames melty.here).
    expect(entry(html, "Learn Melty")).not.toContain("target=");
    expect(entry(html, "Events")).toBe('a class="navlink" href="/events/"');
  });

  it.each([
    ["home", "Home"],
    ["learn", "Learn Melty"],
    ["events", "Events"],
    ["frame-data", "Frame data"],
    ["sprite-viewer", "Sprite viewer"],
    ["current-codle", "Current Codle"],
    ["situation-tool", SITUATION_TOOL_NAME],
  ] as const)("marks %s as the current page, and nothing else", (page, label) => {
    const html = nav(page);
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(entry(html, label)).toContain('aria-current="page"');
  });

  it("has a Menu button that controls the list, closed to start", () => {
    const html = nav("home");
    expect(html).toMatch(/<button type="button" class="menu" aria-expanded="false" aria-controls="site-links">Menu<\/button>/);
    expect(html).toContain('<nav class="sidelinks" id="site-links" aria-label="Site">');
    expect(html).toContain('<aside class="side">');
  });
});

describe("SiteNav's Wiki entry", () => {
  afterEach(resetConfig);

  it("links to whatever URLS.wiki holds, not today's address", async () => {
    for (const wiki of ["https://wiki.example/", "https://other.example/w/Page?x=1&y=2"]) {
      const { SiteNav } = await withConfig({ URLS: { ...ALL_SET.URLS, wiki } });
      const attrs = entry(renderToStaticMarkup(<SiteNav current="home" />), "Wiki");
      expect(attrs).toBe(`a class="navlink ext" href="${escapeHtml(wiki)}" target="_blank" rel="noopener noreferrer"`);
      resetConfig();
    }
  });

  // withConfig maps sidebar entries to the override by matching today's value, so it can't
  // tell `href: URLS.wiki` from the same address typed in. This reads config.ts for that.
  it("takes its href from URLS.wiki, and the address is written once", () => {
    const config = fs.readFileSync(new URL("../../site-shared/config.ts", import.meta.url), "utf8");
    expect(config).toMatch(/label:\s*"Wiki",\s*href:\s*URLS\.wiki\b/);
    expect(config.split(JSON.stringify(URLS.wiki)).length - 1).toBe(1);
  });
});
