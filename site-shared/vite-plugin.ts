/**
 * A Vite plugin every page's build uses, so the parts of <head> the pages share have
 * one copy:
 * - %SITE_NAME% in an index.html becomes SITE_NAME from config.ts (page titles);
 * - the description <meta> is added, SITE_DESCRIPTION from config.ts, the same on every page;
 * - the font <link>s (Google Fonts) are added;
 * - the site icon's <link> is added (site/public/favicon.png, served at the site's root).
 *
 * Imported by relative path from each vite.config.ts, not by package name: Vite
 * bundles a config's relative imports into the config, whereas a package import can
 * be left for Node to load at run time, and this file is TypeScript.
 */
import type { HtmlTagDescriptor, Plugin } from "vite";
import { SITE_DESCRIPTION, SITE_NAME } from "./config.ts";

const FONTS_CSS =
  "https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=Inter:wght@400;500;600&family=Space+Grotesk:wght@500;700&display=swap";

export const FONT_TAGS: HtmlTagDescriptor[] = [
  { tag: "link", attrs: { rel: "preconnect", href: "https://fonts.googleapis.com" }, injectTo: "head" },
  { tag: "link", attrs: { rel: "preconnect", href: "https://fonts.gstatic.com", crossorigin: true }, injectTo: "head" },
  { tag: "link", attrs: { rel: "stylesheet", href: FONTS_CSS }, injectTo: "head" },
];

/** The description search results and link previews show, the same on every page. */
export const DESCRIPTION_TAG: HtmlTagDescriptor = { tag: "meta", attrs: { name: "description", content: SITE_DESCRIPTION }, injectTo: "head" };

/** The browser tab's icon, the same on every page. */
export const ICON_TAG: HtmlTagDescriptor = { tag: "link", attrs: { rel: "icon", type: "image/png", href: "/favicon.png" }, injectTo: "head" };

export function replaceSiteName(html: string): string {
  return html.replaceAll("%SITE_NAME%", SITE_NAME);
}

export function siteHtml(): Plugin {
  return {
    name: "meltysite-site-html",
    transformIndexHtml: {
      order: "pre",
      handler: (html) => ({ html: replaceSiteName(html), tags: [DESCRIPTION_TAG, ...FONT_TAGS, ICON_TAG] }),
    },
  };
}
