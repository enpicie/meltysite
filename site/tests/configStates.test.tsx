/**
 * What the views and the sidebar do with config values, both ways: an undecided (null)
 * URL renders in its place as plain text, a set one renders as a link to exactly that
 * address; the logo shows whatever SITE_NAME is; the home art appears only when set.
 * Each test picks its own values (withConfig.ts), so it holds whatever config.ts holds.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { ALL_NULL, ALL_SET, escapeHtml, resetConfig, withConfig } from "./withConfig.ts";

afterEach(resetConfig);

const OUT = 'target="_blank" rel="noopener noreferrer"';

describe("the site name", () => {
  it.each(["Melty Blood AACC", "Some New Name", "Tom & Jerry's <Melty>"])("shows %j as the logo", async (name) => {
    const { SiteNav } = await withConfig({ SITE_NAME: name });
    expect(renderToStaticMarkup(<SiteNav current="home" />)).toContain(`<a class="logo" href="/">${escapeHtml(name)}</a>`);
  });
});

describe("Home", () => {
  it("has no art while none is set, so the stage is plain dark", async () => {
    const { Home } = await withConfig({ HOME_ART: { landscape: null, portrait: null } });
    const html = renderToStaticMarkup(<Home />);
    expect(html).not.toContain("<picture");
    // Oracle corrected 2026-11-25: the logo is an <img> now, so "no art" means no decorative
    // (alt="") image, rather than no image at all.
    expect(html).not.toContain('alt=""');
    expect(html.match(/<img[\s>]/g)).toHaveLength(1);
  });

  it("puts the art behind the title once it is set", async () => {
    const { Home } = await withConfig({ HOME_ART: { landscape: "/art/wide.jpg", portrait: "/art/tall.jpg" } });
    const html = renderToStaticMarkup(<Home />);
    expect(html).toMatch(/class="stage home-stage gutter"><picture class="stage-art">.*srcSet="\/art\/tall.jpg".*src="\/art\/wide.jpg".*<\/picture><h1 class="home-logo">/);
  });
});

describe("the home logo", () => {
  it.each([
    { src: "/logo.png", alt: "Melty Blood Actress Again Current Code", width: 933, height: 332 },
    { src: "/other/mark.webp", alt: "Tom & Jerry's <Logo>", width: 400, height: 100 },
  ])("draws $src as the page's one h1, with its alt text and size", async (logo) => {
    const { Home } = await withConfig({ HOME_LOGO: logo });
    const html = renderToStaticMarkup(<Home />);
    expect(html).toContain(`<h1 class="home-logo"><img src="${escapeHtml(logo.src)}" alt="${escapeHtml(logo.alt)}" width="${logo.width}" height="${logo.height}"/></h1>`);
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
  });
});

describe("the Download modal", () => {
  const noop = () => {};

  it("renders every undecided URL in place as plain text, with no link anywhere", async () => {
    const { DownloadContent } = await withConfig(ALL_NULL);
    const html = renderToStaticMarkup(<DownloadContent onClose={noop} />);
    expect(html).toContain('<span class="big fill">Download the installer</span>');
    expect(html).toContain('<div class="rowlink"><strong class="ext">Steam version</strong>');
    for (const label of ["Game files", "CCCaster", "Concerto"]) expect(html).toContain(`<span><span class="ext">${label}</span></span>`);
    expect(html).not.toContain("href=");
  });

  it("links each one to exactly its URL once set: the installer in this tab, the rest in a new tab", async () => {
    const { DownloadContent } = await withConfig(ALL_SET);
    const html = renderToStaticMarkup(<DownloadContent onClose={noop} />);
    const { URLS, INSTALLER_URL } = ALL_SET;
    expect(html).toContain(`<a class="big fill" href="${INSTALLER_URL}">Download the installer</a>`);
    expect(html.match(/Download the installer/g)).toHaveLength(1);
    expect(html).toContain(`<a class="rowlink" href="${URLS.steam}" ${OUT}><strong class="ext">Steam version</strong>`);
    for (const [label, href] of [["Game files", URLS.manual.gameFiles], ["CCCaster", URLS.manual.cccaster], ["Concerto", URLS.manual.concerto]]) {
      expect(html).toContain(`<a href="${href}" ${OUT}><span class="ext">${label}</span></a>`);
    }
    expect(html.match(/href=/g)).toHaveLength(5);
  });
});

describe("Learn Melty", () => {
  it("renders the four rows as plain rows while their URLs are null", async () => {
    const { Learn } = await withConfig(ALL_NULL);
    const html = renderToStaticMarkup(<Learn />);
    expect(html.match(/<div class="rowlink">/g)).toHaveLength(4);
    expect(html).not.toContain("href=");
  });

  it("links each row to its own URL once set", async () => {
    const { Learn } = await withConfig(ALL_SET);
    const html = renderToStaticMarkup(<Learn />);
    const { learn } = ALL_SET.URLS;
    const rows = [...html.matchAll(/<a class="rowlink" href="([^"]*)" target="_blank" rel="noopener noreferrer"><strong class="ext">([^<]*)<\/strong>/g)].map((m) => [m[2], m[1]]);
    expect(rows).toEqual([
      ["Beginner’s guide", learn.beginnersGuide],
      ["Beginner characters", learn.beginnerCharacters],
      ["Mizuumi wiki", learn.mizuumiWiki],
      ["Match videos", learn.matchVideos],
    ]);
  });
});
