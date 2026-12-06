/**
 * The Download button and modal (site/src/Download.tsx, 2026-11-24; it replaced the Get the
 * Game page). Every value is read from site-shared/config.ts, never repeated here. The
 * installer, Steam and manual-download links, null and set, are in configStates.test.tsx.
 *
 * What markup can't show: the repo's tests run in Node with no DOM, so showModal(), focus,
 * Escape and the backdrop click are proven in the browser run (build report, "Download modal").
 */
import { DISCORD, DOWNLOAD, URLS } from "meltysite-site-shared/config";
import { discordInviteCode } from "meltysite-site-shared/discordInvite";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { DownloadContent } from "../src/Download.tsx";
import { Home } from "../src/pages/Home.tsx";
import { escapeHtml, resetConfig, withConfig } from "./withConfig.ts";

afterEach(resetConfig);

const noop = () => {};

describe("the Download button on Home", () => {
  const html = renderToStaticMarkup(<Home />);

  it("is a real button, filled, that opens a dialog named by its heading", () => {
    expect(html).toContain('<button type="button" class="big fill" aria-haspopup="dialog">Download</button><dialog class="modal" aria-labelledby="download-title"></dialog>');
  });

  it("has an empty dialog until it opens: none of the modal's text is in the page", () => {
    for (const paragraph of DOWNLOAD.intro) expect(html).not.toContain(escapeHtml(paragraph));
    expect(html).not.toContain("Download the installer");
    expect(html).not.toContain(escapeHtml(DOWNLOAD.manualTitle));
  });
});

describe("the Download modal's content", () => {
  const html = renderToStaticMarkup(<DownloadContent onClose={noop} />);

  it("is headed by its title from config, which names the dialog, with a Close button", () => {
    expect(html).toContain(`<h2 id="download-title">${escapeHtml(DOWNLOAD.title)}</h2><button type="button" class="modal-close">Close</button>`);
  });

  it("shows the text from config, then the installer, Steam, Poverty Caster, and the parts, in that order", () => {
    const parts = [
      '<h2 id="download-title">',
      ...DOWNLOAD.intro.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`),
      "Download the installer",
      '<hr class="rule"/>',
      "Steam version",
      `<span class="sub">${escapeHtml(DOWNLOAD.steamLine)}</span>`,
      `<a class="rowlink" href="${URLS.povertyCaster}" target="_blank" rel="noopener noreferrer"><strong class="ext">Poverty Caster</strong>`,
      `<span class="sub">${escapeHtml(DOWNLOAD.povertyCasterLine)}</span>`,
      `<details><summary class="rowlink"><strong class="fold">${escapeHtml(DOWNLOAD.manualTitle)}</strong><span class="sub">${escapeHtml(DOWNLOAD.manualLine)}</span></summary>`,
      ...[["Game files", URLS.manual.gameFiles], ["CCCaster", URLS.manual.cccaster], ["Concerto", URLS.manual.concerto]].map(
        ([part, href]) => `<a href="${href}" target="_blank" rel="noopener noreferrer"><span class="ext">${part}</span></a>`,
      ),
    ];
    const at = parts.map((p) => html.indexOf(p));
    expect(at.every((i) => i >= 0), JSON.stringify(at)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("has exactly one download button, and the old page's intro and Includes lines are gone", () => {
    expect(html.match(/Download the installer/g)).toHaveLength(1);
    expect(html).not.toContain("One or two lines");
    expect(html).not.toContain("Includes the game");
    expect(html).not.toContain("Buy the game to support the developer.");
  });

  // Compared from the modal body on: React's server renderer writes a <link rel="preload">
  // for each <img> ahead of the markup (the Discord icons); the site's client render does
  // not. Discord is checked with no icons and with an icon on every row, from maps the
  // test sets, not from the generated discordIcons.ts.
  it("shares the modal's frame with the Discord modal: same body, head and Close", async () => {
    const FRAME = '<div class="modal-body"><div class="modal-head"><h2/><button type="button" class="modal-close">Close</button></div>';
    const frame = (s: string) => s.slice(s.indexOf('<div class="modal-body">')).replace(/<h2 id="[^"]*">[^<]*<\/h2>/, "<h2/>");
    expect(frame(html).startsWith(FRAME)).toBe(true);
    const codes = DISCORD.regions.flatMap((region) => region.links.map((link) => discordInviteCode(link.url)!));
    for (const ICONS of [{}, Object.fromEntries(codes.map((code) => [code, `/icons/${code}.png`]))]) {
      const { DiscordContent } = await withConfig({ ICONS });
      expect(frame(renderToStaticMarkup(<DiscordContent onClose={noop} />)).startsWith(FRAME), JSON.stringify(ICONS)).toBe(true);
    }
  });
});
