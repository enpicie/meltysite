/**
 * The Download button and modal (site/src/Download.tsx, 2026-11-24; it replaced the Get the
 * Game page). Every value is read from site-shared/config.ts, never repeated here. The
 * installer, Steam and manual-download links, null and set, are in configStates.test.tsx.
 *
 * What markup can't show: the repo's tests run in Node with no DOM, so showModal(), focus,
 * Escape and the backdrop click are proven in the browser run (build report, "Download modal").
 */
import { DOWNLOAD } from "meltysite-site-shared/config";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DiscordContent } from "../src/Discord.tsx";
import { DownloadContent } from "../src/Download.tsx";
import { Home } from "../src/pages/Home.tsx";
import { escapeHtml } from "./withConfig.ts";

const noop = () => {};

describe("the Download button on Home", () => {
  const html = renderToStaticMarkup(<Home />);

  it("is a real button, filled, that opens a dialog named by its heading", () => {
    expect(html).toContain('<button type="button" class="big fill" aria-haspopup="dialog">Download</button><dialog class="modal" aria-labelledby="download-title"></dialog>');
  });

  it("has an empty dialog until it opens: none of the modal's text is in the page", () => {
    for (const paragraph of DOWNLOAD.intro) expect(html).not.toContain(escapeHtml(paragraph));
    expect(html).not.toContain("Download the installer");
    expect(html).not.toContain("Installer not working?");
  });
});

describe("the Download modal's content", () => {
  const html = renderToStaticMarkup(<DownloadContent onClose={noop} />);

  it("is headed by its title from config, which names the dialog, with a Close button", () => {
    expect(html).toContain(`<h2 id="download-title">${escapeHtml(DOWNLOAD.title)}</h2><button type="button" class="modal-close">Close</button>`);
  });

  it("shows the text from config, then the installer, Steam, and the parts, in that order", () => {
    const parts = [
      '<h2 id="download-title">',
      ...DOWNLOAD.intro.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`),
      "Download the installer",
      '<hr class="rule"/>',
      "Steam version",
      `<span class="sub">${escapeHtml(DOWNLOAD.steamLine)}</span>`,
      "<details><summary>Installer not working? Download the parts yourself</summary>",
      ...["Game files", "CCCaster", "Concerto"].map((part) => `<span class="ext">${part}</span>`),
      "Extract them into the same folder.",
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

  it("shares the modal's frame with the Discord modal: same body, head and Close", () => {
    const discord = renderToStaticMarkup(<DiscordContent onClose={noop} />);
    const frame = (s: string) => s.replace(/<h2 id="[^"]*">[^<]*<\/h2>/, "<h2/>").slice(0, s.indexOf("Close") + 20);
    expect(frame(html).startsWith('<div class="modal-body"><div class="modal-head"><h2/><button type="button" class="modal-close">Close</button></div>')).toBe(true);
    expect(frame(discord).startsWith('<div class="modal-body"><div class="modal-head"><h2/><button type="button" class="modal-close">Close</button></div>')).toBe(true);
  });
});
