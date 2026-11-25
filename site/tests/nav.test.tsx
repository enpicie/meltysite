/**
 * The shared sidebar (site-shared/SiteNav.tsx), rendered to markup: order and groups,
 * the current page, outside links, and the phone menu's wiring.
 */
import { SiteNav } from "meltysite-site-shared/SiteNav";
import { SITE_NAME, URLS, type PageId } from "meltysite-site-shared/config";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { escapeHtml } from "./withConfig.ts";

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
    // The logo is whatever the site name in config is (CSS shows it in capitals); other
    // names are tried in configStates.test.tsx.
    expect(html).toContain(`<a class="logo" href="/">${escapeHtml(SITE_NAME)}</a>`);
    expect(sequence(html)).toEqual([
      "Home", "Learn Melty", "Events",
      "---",
      "Frame data", "Sprite viewer",
      "---",
      "Watch Melty", "Match Database",
    ]);
  });

  it("links each site page root-absolute, with a trailing slash", () => {
    const html = nav("home");
    expect(entry(html, "Home")).toContain('href="/"');
    expect(entry(html, "Learn Melty")).toContain('href="/learn/"');
    expect(entry(html, "Events")).toContain('href="/events/"');
    expect(entry(html, "Frame data")).toContain('href="/frame-data/"');
    expect(entry(html, "Sprite viewer")).toContain('href="/sprite-viewer/"');
  });

  it("links the sprite viewer like any other site page: in the tab, no arrow", () => {
    const attrs = entry(nav("home"), "Sprite viewer");
    expect(attrs).toBe('a class="navlink" href="/sprite-viewer/"');
  });

  it("opens outside links in a new tab with the arrow mark and no opener or referrer", () => {
    const html = nav("home");
    for (const [label, href] of [["Watch Melty", URLS.watchMelty], ["Match Database", URLS.matchDatabase]]) {
      const attrs = entry(html, label!);
      expect(attrs).toContain('class="navlink ext"');
      expect(attrs).toContain(`href="${href}"`);
      expect(attrs).toContain('target="_blank"');
      expect(attrs).toContain('rel="noopener noreferrer"');
    }
    // Site links stay in the tab.
    expect(entry(html, "Learn Melty")).not.toContain("target=");
  });

  it.each([
    ["home", "Home"],
    ["learn", "Learn Melty"],
    ["events", "Events"],
    ["frame-data", "Frame data"],
    ["sprite-viewer", "Sprite viewer"],
  ] as const)("marks %s as the current page, and nothing else", (page, label) => {
    const html = nav(page);
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(entry(html, label)).toContain('aria-current="page"');
  });

  it("marks nothing on Get the Game, which isn't a sidebar item", () => {
    expect(nav("get")).not.toContain("aria-current");
  });

  it("has a Menu button that controls the list, closed to start", () => {
    const html = nav("home");
    expect(html).toMatch(/<button type="button" class="menu" aria-expanded="false" aria-controls="site-links">Menu<\/button>/);
    expect(html).toContain('<nav class="sidelinks" id="site-links" aria-label="Site">');
    expect(html).toContain('<aside class="side">');
  });
});
