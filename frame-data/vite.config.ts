import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { siteHtml } from "../site-shared/vite-plugin.ts";

const HOST = "127.0.0.1";
const apiPort = Number(process.env.FRAME_DATA_API_PORT ?? 5185);

export default defineConfig({
  root: "web",
  // Relative asset URLs, so the built page works from any path on the site (/, /frame-data/, ...).
  base: "./",
  plugins: [react(), siteHtml("/frame-data/")],
  build: { outDir: "dist", emptyOutDir: true },
  server: {
    host: HOST,
    port: Number(process.env.FRAME_DATA_WEB_PORT ?? 5184),
    strictPort: true,
    proxy: { "/api": { target: `http://${HOST}:${apiPort}`, changeOrigin: true } },
  },
  preview: { host: HOST, port: 5186, strictPort: true },
});
