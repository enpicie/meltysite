import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { defineConfig } from "vite";
import { siteHtml } from "../site-shared/vite-plugin.ts";

/**
 * Every view is its own index.html, so each has its own URL that works on a reload
 * on any static host, with no single-page fallback. Add a page: add its folder with an
 * index.html here and in NAV_GROUPS (site-shared/config.ts) if it goes in the sidebar.
 */
export const PAGES = ["index.html", "get/index.html", "learn/index.html", "events/index.html"];

export default defineConfig({
  // Root-absolute asset URLs: the site is served from /.
  base: "/",
  appType: "mpa",
  plugins: [react(), siteHtml()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rolldownOptions: { input: PAGES.map((page) => resolve(import.meta.dirname, page)) },
  },
  server: { host: "127.0.0.1", port: Number(process.env.SITE_WEB_PORT ?? 5188), strictPort: true },
});
