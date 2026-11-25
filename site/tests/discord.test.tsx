/**
 * The Discord button and modal (site/src/Discord.tsx), rendered to markup. Every value is
 * read from DISCORD in site-shared/config.ts, or from a config the test sets
 * (withConfig.ts), never repeated here, so editing the servers needs no test edit.
 *
 * What markup can't show: the repo's tests run in Node with no DOM, so showModal(), focus,
 * Escape, the backdrop click and the arrow keys are proven in the browser run instead
 * (build report, "Discord modal").
 */
import { DISCORD } from "meltysite-site-shared/config";
import { discordInviteCode } from "meltysite-site-shared/discordInvite";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { DiscordContent } from "../src/Discord.tsx";
import { Home } from "../src/pages/Home.tsx";
import { escapeHtml, resetConfig, withConfig } from "./withConfig.ts";

afterEach(resetConfig);

const noop = () => {};
const OUT = 'target="_blank" rel="noopener noreferrer"';
const allLinks = (regions: typeof DISCORD.regions) => regions.flatMap((region) => region.links);

/** Each tabpanel's markup, in order. */
function panels(html: string): string[] {
  return [...html.matchAll(/<div role="tabpanel"[^>]*>(.*?)<\/div>(?=<div role="tabpanel"|<\/div>)/g)].map((m) => m[0]);
}

describe("the Discord button on Home", () => {
  const html = renderToStaticMarkup(<Home />);

  it("is a real button, outlined, with no outside-link arrow, that opens a dialog", () => {
    expect(html).toContain('<button type="button" class="big" aria-haspopup="dialog">Discord</button>');
    expect(html).not.toMatch(/class="ext">Discord/);
  });

  it("has a closed dialog with no content: the invite links aren't in the page until it opens", () => {
    expect(html).toMatch(/<dialog class="modal" aria-labelledby="discord-title"><\/dialog>/);
    for (const link of allLinks(DISCORD.regions)) expect(html).not.toContain(link.url);
    expect(html).not.toContain(escapeHtml(DISCORD.intro[0]!));
  });
});

describe("the modal's content", () => {
  const html = renderToStaticMarkup(<DiscordContent onClose={noop} />);

  it("is named by its heading from config, and has a Close button", () => {
    expect(html).toContain(`<h2 id="discord-title">${escapeHtml(DISCORD.title)}</h2><button type="button" class="modal-close">Close</button>`);
  });

  it("shows the main text from config, paragraph by paragraph, before the tabs", () => {
    const at = DISCORD.intro.map((paragraph) => html.indexOf(`<p>${escapeHtml(paragraph)}</p>`));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(at.at(-1)!).toBeLessThan(html.indexOf('role="tablist"'));
  });

  it("has one tab per region, in config order, the first selected and the only one in the Tab order", () => {
    const tabs = [...html.matchAll(/<button type="button" role="tab" ([^>]*)>([^<]*)<\/button>/g)];
    expect(tabs.map((m) => m[2])).toEqual(DISCORD.regions.map((region) => escapeHtml(region.name)));
    tabs.forEach(([, attrs], index) => {
      expect(attrs).toContain(`id="discord-tab-${index}"`);
      expect(attrs).toContain(`aria-controls="discord-panel-${index}"`);
      expect(attrs).toContain(`aria-selected="${index === 0}"`);
      expect(attrs).toContain(`tabindex="${index === 0 ? 0 : -1}"`);
    });
    expect(html).toContain('<div class="tabs" role="tablist" aria-label="Regions">');
  });

  it("gives each region a panel labelled by its tab, showing only the first", () => {
    const all = panels(html);
    expect(all).toHaveLength(DISCORD.regions.length);
    all.forEach((panel, index) => {
      expect(panel).toContain(`id="discord-panel-${index}" aria-labelledby="discord-tab-${index}"`);
      expect(panel.includes("hidden")).toBe(index !== 0);
    });
  });

  // Every other invite gets an icon, from a map the test sets (not the generated one), so
  // rows with and without an icon are both checked whatever discordIcons.ts holds.
  it("lists each region's links in its panel: icon if mapped, label, the handle if any, and the invite in a new tab", async () => {
    const codes = [...new Set(allLinks(DISCORD.regions).map((link) => discordInviteCode(link.url)!))];
    const ICONS = Object.fromEntries(codes.filter((_, i) => i % 2 === 0).map((code) => [code, `/icons/${code}.png`]));
    const { DiscordContent: Content } = await withConfig({ ICONS });
    const all = panels(renderToStaticMarkup(<Content onClose={noop} />));
    const row = /<a class="rowlink(?: with-icon)?" href="([^"]*)" ([^>]*)>(?:<img class="row-icon" src="([^"]*)" alt="" width="40" height="40"\/><span class="row-text">)?<strong class="ext">([^<]*)<\/strong>(?:<span class="sub">([^<]*)<\/span>)?(?:<\/span>)?<\/a>/g;
    DISCORD.regions.forEach((region, index) => {
      const rows = [...all[index]!.matchAll(row)];
      expect(rows.map((m) => [m[3], m[4], m[5], m[1]])).toEqual(
        region.links.map((link) => [ICONS[discordInviteCode(link.url)!], escapeHtml(link.label), link.handle, link.url]),
      );
      for (const match of rows) expect(match[2]).toBe(OUT);
    });
    expect(Object.keys(ICONS).length).toBeGreaterThan(0);
    expect(Object.keys(ICONS).length).toBeLessThan(codes.length);
  });
});

describe("the modal follows whatever the config holds", () => {
  it("makes a tab and a panel for each region set, with handles only where given", async () => {
    const DISCORD_TEST = {
      title: "A Heading",
      intro: ["First paragraph.", "Second & last."],
      regions: [
        { name: "Region A", links: [{ label: "Server one", url: "https://a.example/1" }] },
        { name: "Region B", links: [{ label: "Server two", handle: "#chan", url: "https://b.example/2" }, { label: "Server three", url: "https://b.example/3" }] },
      ],
    };
    const { DiscordContent: Content } = await withConfig({ DISCORD: DISCORD_TEST });
    const html = renderToStaticMarkup(<Content onClose={noop} />);
    expect([...html.matchAll(/role="tab"[^>]*>([^<]*)</g)].map((m) => m[1])).toEqual(["Region A", "Region B"]);
    expect(html).toContain("<p>Second &amp; last.</p>");
    expect(html).toContain('<h2 id="discord-title">A Heading</h2>');
    expect(html).toContain(`<a class="rowlink" href="https://b.example/2" ${OUT}><strong class="ext">Server two</strong><span class="sub">#chan</span></a>`);
    expect(html).toContain(`<a class="rowlink" href="https://b.example/3" ${OUT}><strong class="ext">Server three</strong></a>`);
    expect(html).toContain(`<a class="rowlink" href="https://a.example/1" ${OUT}><strong class="ext">Server one</strong></a>`);
  });
});
