/**
 * A Vite plugin every page's build uses, so the parts of <head> the pages share have
 * one copy:
 * - %SITE_NAME% in an index.html becomes SITE_NAME from config.ts (page titles);
 * - the description <meta> is added, SITE_DESCRIPTION from config.ts, the same on every page;
 * - the font <link>s (Google Fonts) are added;
 * - the site icon's <link> is added (site/public/brand/favicon.png, served at the site's root);
 * - the link-preview tags (Open Graph) are added: the site's name, the page's own title and
 *   address, the description and the preview image (brand/link-preview.png), which chat apps and social sites build a preview from.
 *
 * Imported by relative path from each vite.config.ts, not by package name: Vite
 * bundles a config's relative imports into the config, whereas a package import can
 * be left for Node to load at run time, and this file is TypeScript.
 */
import type { HtmlTagDescriptor, Plugin } from "vite";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "./config.ts";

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
export const ICON_TAG: HtmlTagDescriptor = { tag: "link", attrs: { rel: "icon", type: "image/png", href: "/brand/favicon.png" }, injectTo: "head" };

export function replaceSiteName(html: string): string {
  return html.replaceAll("%SITE_NAME%", SITE_NAME);
}

/** A page's title as its index.html gives it, the site name filled in; the site name alone for a page with none. */
export function pageTitle(html: string): string {
  return /<title>(.*?)<\/title>/.exec(replaceSiteName(html))?.[1] ?? SITE_NAME;
}

/** A page's address on the site, from "/": the folder its build goes to (`at`), then the page file's own folder. */
export function pagePath(at: string, file: string): string {
  return `/${at}/${file}`.replace(/index\.html$/, "").replace(/\/{2,}/g, "/");
}

/** The link-preview tags for the page titled `title` at `path` on the site. The image is a whole address: a preview is fetched from elsewhere. */
export function previewTags(title: string, path: string): HtmlTagDescriptor[] {
  const og = (property: string, content: string): HtmlTagDescriptor => ({ tag: "meta", attrs: { property: `og:${property}`, content }, injectTo: "head" });
  return [og("site_name", SITE_NAME), og("title", title), og("description", SITE_DESCRIPTION), og("image", `${SITE_URL}/brand/link-preview.png`), { tag: "meta", attrs: { name: "twitter:card", content: "summary_large_image" }, injectTo: "head" }, og("url", SITE_URL + path)];
}

/** `at` is the folder on the site this build's pages go to: "/" for the site's own, "/frame-data/" for the frame data page. */
export function siteHtml(at: string): Plugin {
  return {
    name: "meltysite-site-html",
    transformIndexHtml: {
      order: "pre",
      handler: (html, ctx) => ({
        html: replaceSiteName(html),
        tags: [DESCRIPTION_TAG, ...previewTags(pageTitle(html), pagePath(at, ctx.path)), ...FONT_TAGS, ICON_TAG],
      }),
    },
  };
}
