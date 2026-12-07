/**
 * The site config (site-shared/config.ts) and the pieces that read it: every URL is
 * decided-and-real or null, the installer stays one versionless link to a page, every sidebar
 * link has a page, and the site name reaches every page title from one place.
 */
import { DISCORD, HOME_ART, INSTALLER_URL, NAV_GROUPS, SITE_DESCRIPTION, SITE_NAME, SITE_URL, SITUATION_TOOL_NAME, URLS } from "meltysite-site-shared/config";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DESCRIPTION_TAG, FONT_TAGS, ICON_TAG, pagePath, pageTitle, previewTags, replaceSiteName } from "../../site-shared/vite-plugin.ts";
import { PAGES } from "../vite.config.ts";

const SITE = join(import.meta.dirname, "..");
const REPO = join(SITE, "..");

function leaves(tree: object, path = "URLS"): [string, unknown][] {
  return Object.entries(tree).flatMap(([key, value]) =>
    value && typeof value === "object" ? leaves(value, `${path}.${key}`) : [[`${path}.${key}`, value] as [string, unknown]],
  );
}

describe("URLs", () => {
  const all: [string, unknown][] = [
    ...leaves(URLS),
    ["INSTALLER_URL", INSTALLER_URL],
    ...DISCORD.regions.flatMap((region) => region.links.map((link) => [`DISCORD ${region.name} · ${link.label}`, link.url] as [string, unknown])),
  ];

  it.each(all)("%s is null (undecided) or an absolute https URL", (_name, value) => {
    if (value === null) return;
    expect(typeof value).toBe("string");
    expect(new URL(value as string).protocol).toBe("https:");
  });

  // The installer link follows new releases, so it names no version; and it
  // is a page that offers the download, never the file itself.
  it("keeps the installer to one versionless link to a page, with no file name", () => {
    if (INSTALLER_URL === null) return;
    const path = new URL(INSTALLER_URL).pathname;
    expect(path).not.toMatch(/\d+\.\d+/);
    expect(path).not.toMatch(/\.(exe|zip|7z|msi)$/i);
  });

  it("has a home art slot for each crop, each a path or URL, or null", () => {
    expect(Object.keys(HOME_ART).sort()).toEqual(["landscape", "portrait"]);
    for (const value of Object.values(HOME_ART)) if (value !== null) expect(value).toMatch(/^(\/|https:\/\/)/);
  });
});

describe("pages", () => {
  it("builds every page listed in vite.config.ts, and lists every page folder", () => {
    for (const page of PAGES) expect(existsSync(join(SITE, page)), page).toBe(true);
    for (const folder of ["learn", "events"]) expect(PAGES).toContain(`${folder}/index.html`);
  });

  it("has no Get the Game page: /get/ is not built", () => {
    expect(PAGES.some((page) => page.startsWith("get/"))).toBe(false);
    expect(existsSync(join(SITE, "get"))).toBe(false);
  });

  it("gives every site link in the sidebar a page", () => {
    const hrefs = NAV_GROUPS.flat()
      .filter((item) => item.href && !item.external)
      .map((item) => item.href!);
    for (const href of hrefs) {
      expect(href).toMatch(/^\/([a-z-]+\/)?$/);
      // The frame-data, sprite-viewer, current-codle and situation-tool packages' pages, put there by scripts/assemble.mjs.
      if (href === "/frame-data/" || href === "/sprite-viewer/" || href === "/current-codle/" || href === "/situation-tool/") continue;
      expect(PAGES).toContain(`${href.slice(1)}index.html`);
    }
  });

  it("takes every page title's site name from config", () => {
    const html = [...PAGES.map((page) => join(SITE, page)), join(REPO, "frame-data/web/index.html"), join(REPO, "sprite-viewer/index.html"), join(REPO, "current-codle/index.html"), join(REPO, "situation-tool/index.html")];
    for (const file of html) {
      // The situation tool's page takes its own name from config too (situation-tool/vite.config.ts).
      const title = readFileSync(file, "utf8").match(/<title>(.*)<\/title>/)?.[1]?.replaceAll("%PAGE_NAME%", SITUATION_TOOL_NAME);
      expect(title, file).toContain("%SITE_NAME%");
      expect(replaceSiteName(title!), file).toContain(SITE_NAME);
      expect(replaceSiteName(title!), file).not.toContain("%");
    }
  });

  it("takes every page's description from config: no page writes its own", () => {
    expect(DESCRIPTION_TAG.attrs).toEqual({ name: "description", content: SITE_DESCRIPTION });
    const html = [...PAGES.map((page) => join(SITE, page)), join(REPO, "frame-data/web/index.html"), join(REPO, "sprite-viewer/index.html"), join(REPO, "current-codle/index.html"), join(REPO, "situation-tool/index.html")];
    for (const file of html) expect(readFileSync(file, "utf8"), file).not.toContain('name="description"');
  });

  it("gives a page its link-preview tags: the site's name, description and preview image, its own title and address", () => {
    expect(previewTags("Learn Melty · Melty Blood AACC", "/learn/").map((tag) => [tag.tag, tag.attrs?.property, tag.attrs?.content])).toEqual([
      ["meta", "og:site_name", SITE_NAME],
      ["meta", "og:title", "Learn Melty · Melty Blood AACC"],
      ["meta", "og:description", SITE_DESCRIPTION],
      ["meta", "og:image", "https://play.melty.here/brand/link-preview.png"],
      ["meta", undefined, "summary_large_image"],
      ["meta", "og:url", "https://play.melty.here/learn/"],
    ]);
    expect(SITE_URL).toBe("https://play.melty.here");
  });

  it("reads a page's title from its index.html, and its address from where its build goes", () => {
    expect(pageTitle("<head><title>Events · %SITE_NAME%</title></head>")).toBe(`Events · ${SITE_NAME}`);
    expect(pageTitle("<head></head>")).toBe(SITE_NAME);
    expect(pagePath("/", "/index.html")).toBe("/");
    expect(pagePath("/", "/learn/index.html")).toBe("/learn/");
    expect(pagePath("/frame-data/", "/index.html")).toBe("/frame-data/");
    expect(pagePath("/current-codle/", "index.html")).toBe("/current-codle/");
  });

  it("loads the site's three fonts", () => {
    const sheet = FONT_TAGS.find((tag) => tag.attrs?.rel === "stylesheet")?.attrs?.href;
    expect(sheet).toContain("IBM+Plex+Mono");
    expect(sheet).toContain("Inter");
    expect(sheet).toContain("Space+Grotesk");
  });

  it("gives every page the site icon, a PNG in the site's public folder", () => {
    expect(ICON_TAG.attrs).toEqual({ rel: "icon", type: "image/png", href: "/brand/favicon.png" });
    const icon = readFileSync(join(SITE, "public/brand/favicon.png"));
    expect(icon.subarray(1, 4).toString("latin1")).toBe("PNG");
    const preview = readFileSync(join(SITE, "public/brand/link-preview.png"));
    expect(preview.subarray(1, 4).toString("latin1")).toBe("PNG");
  });
});
