// Serves the assembled dist/ (run `npm run build` first) on one local origin, the way
// the site will be hosted: every page is a real index.html, with no single-page
// fallback. /api goes to frame-data's local fixture API, started here on its own port,
// so the frame data page (/api/frame-data) loads its data. /sprite-viewer/data/ is the game data folder named
// by MBAACC_DATA (sprite-viewer/.env.local), read in place, read-only, through the viewer's
// own dev middleware: nothing is copied and no game file is in dist/. Like the dev server, it
// serves only the files the characters in site-shared/characters.ts read, worked out when this
// script starts (restart it after editing that list). With MBAACC_DATA unset that path is a 404
// and the viewer shows its "couldn't load the game data" state. /current-codle/data/ is Current
// Codle's data folder (the day's answer file and the valid guesses), named by CODLE_DATA
// (current-codle/.env.local), read in place the same way; with it unset the game says it
// couldn't load. /situation-tool/data/ is the situation tool's data folder (situation-tool/data/),
// read in place the same way; its game sprites come from /sprite-viewer/data/, as the viewer's do.
//
//   npm run preview      http://127.0.0.1:5189   (SITE_PREVIEW_PORT / PREVIEW_API_PORT to change)
//
// Needs Node 22.18 or later: it loads the viewer's, the game's and the situation tool's vite.config.ts
// (TypeScript) for those middlewares.
import { spawn } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadEnv, preview } from "vite";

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

// The sprite viewer's game data, as the hosted site serves it at /sprite-viewer/data/.
const spriteViewer = join(root, "sprite-viewer");
const dataDir = (loadEnv("production", spriteViewer, "").MBAACC_DATA ?? "").trim();
const { dataMiddleware } = await import(pathToFileURL(join(spriteViewer, "vite.config.ts")).href);
let gameData = null;
try {
  if (dataDir && statSync(dataDir).isDirectory()) gameData = dataMiddleware(dataDir);
} catch {
  // not a folder: same as unset
}
if (!gameData) console.warn("MBAACC_DATA isn't set to a folder (sprite-viewer/.env.local): the sprite viewer will have no data.");

/** /sprite-viewer/data/<name> → the viewer's middleware, which answers /__data/<name>. */
const spriteViewerData = {
  name: "meltysite-preview-sprite-viewer-data",
  configurePreviewServer(server) {
    if (!gameData) return;
    server.middlewares.use("/sprite-viewer/data", (req, res, next) => {
      req.url = `/__data${req.url ?? "/"}`;
      gameData(req, res, next);
    });
  },
};

// Current Codle's data folder, as the hosted site would serve it at /current-codle/data/.
const codle = await import(pathToFileURL(join(root, "current-codle", "vite.config.ts")).href);
const codleDir = codle.dataDir("production");
if (!codleDir) console.warn("CODLE_DATA isn't set (current-codle/.env.local): Current Codle will have no data.");
const currentCodleData = {
  name: "meltysite-preview-current-codle-data",
  configurePreviewServer(server) {
    if (codleDir) server.middlewares.use(codle.dataMiddleware(codleDir, `${codle.SITE_BASE}data/`));
  },
};

// The situation tool's data folder, as the hosted site would serve it at /situation-tool/data/.
const situation = await import(pathToFileURL(join(root, "situation-tool", "vite.config.ts")).href);
const situationToolData = {
  name: "meltysite-preview-situation-tool-data",
  configurePreviewServer(server) {
    server.middlewares.use(situation.dataMiddleware(situation.DATA_DIR, `${situation.SITE_BASE}data/`));
  },
};

const server = await preview({
  configFile: false,
  root,
  appType: "mpa",
  plugins: [spriteViewerData, currentCodleData, situationToolData],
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
