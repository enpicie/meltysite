// Serves the assembled dist/ (run `npm run build` first) on one local origin, the way
// the site will be hosted: every page is a real index.html, with no single-page
// fallback. /api goes to frame-data's local fixture API, started here on its own port,
// so the frame data page loads its data.
//
//   npm run preview      http://127.0.0.1:5189   (SITE_PREVIEW_PORT / PREVIEW_API_PORT to change)
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { preview } from "vite";

const HOST = "127.0.0.1";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.env.SITE_PREVIEW_PORT ?? 5189);
const apiPort = Number(process.env.PREVIEW_API_PORT ?? 5191);

if (!existsSync(join(root, "dist", "index.html"))) {
  console.error("dist/ isn't built. Run `npm run build` first.");
  process.exit(1);
}

// frame-data's own dev API (fixture mode), run with frame-data's tsx.
const frameData = join(root, "frame-data");
const tsxCli = createRequire(join(frameData, "package.json")).resolve("tsx/cli");
const api = spawn(process.execPath, [tsxCli, "api/dev/server.ts"], {
  cwd: frameData,
  env: { ...process.env, FRAME_DATA_API_PORT: String(apiPort) },
  stdio: "inherit",
});

const server = await preview({
  configFile: false,
  root,
  appType: "mpa",
  build: { outDir: "dist" },
  preview: {
    host: HOST,
    port,
    strictPort: true,
    proxy: { "/api": { target: `http://${HOST}:${apiPort}`, changeOrigin: true } },
  },
});
server.printUrls();

let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  api.kill();
  server.close().finally(() => process.exit(code));
}
api.on("exit", (code) => {
  if (!stopping) {
    console.error(`frame-data API exited (${code}); stopping the preview.`);
    stop(1);
  }
});
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());
