// The whole site on one local address while you work on it, with live reload:
//
//   npm run dev        http://127.0.0.1:5200, on sample data (SITE_DEV_PORT / DEV_API_PORT to change)
//   npm run dev:live   the same, with the API reading the real tables (DynamoDB, us-east-2),
//                      read-only, with your AWS login; passes --source=dynamodb to the API
//
// One Node HTTP server, with each package's own Vite dev server mounted on it in middleware
// mode, using that package's own vite.config.ts (plugins included), so editing a source file
// in site/, frame-data/, sprite-viewer/, current-codle/, situation-tool/ or site-shared/ updates the open page:
//   /                the site pages (site/)
//   /frame-data/     the frame data page (frame-data/web/), /api going to its dev API
//                    (/api/frame-data), started here as a child process on 5201
//   /sprite-viewer/  the sprite viewer, with /__data reading MBAACC_DATA
//                    (sprite-viewer/.env.local) in place, read-only, as its own dev server does:
//                    only the files the characters in site-shared/characters.ts read, worked
//                    out when this script starts (restart it after editing that list)
//   /current-codle/  Current Codle, with /current-codle/data/ read from the folder CODLE_DATA
//                    names (current-codle/.env.local) in place, read-only, by its own dev plugin
//   /situation-tool/ the situation tool, with /situation-tool/data/ read from its data folder
//                    (situation-tool/data/) in place, read-only, by its own dev plugin; its game
//                    sprites come from /__data, as the sprite viewer's do
// Each Vite server's hot-reload socket is on the same address, at its own base.
//
// Only this script sets the bases (/frame-data/, /sprite-viewer/, /current-codle/, /situation-tool/), the roots and a separate
// dependency cache (node_modules/.vite-dev in each package, so it never touches the cache a
// package's own `npm run dev` uses); no package's config or standalone behaviour changes.
// Ctrl+C stops the server and the API child. Needs Node 22.18 or later (it loads the viewer's
// vite.config.ts). `npm run preview` is different: it serves the built dist/, as deployed.
import { spawn } from "node:child_process";
import { statSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createServer, loadEnv } from "vite";

const HOST = "127.0.0.1";
const PORT = Number(process.env.SITE_DEV_PORT ?? 5200);
const API_PORT = Number(process.env.DEV_API_PORT ?? 5201);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const siteDir = join(root, "site");
const frameData = join(root, "frame-data");
const spriteViewer = join(root, "sprite-viewer");
const currentCodle = join(root, "current-codle");
const situationTool = join(root, "situation-tool");

const http = createHttpServer();
try {
  await new Promise((resolve, reject) => {
    http.once("error", reject);
    http.listen(PORT, HOST, resolve);
  });
} catch (error) {
  console.error(error.code === "EADDRINUSE" ? `Port ${PORT} is already in use: stop whatever is on it and run npm run dev again.` : error);
  process.exit(1);
}

// frame-data's own dev API, as `npm run preview` runs it, plus this script's arguments
// (dev:live's --source=dynamodb). Its vite.config.ts reads FRAME_DATA_API_PORT for the
// /api proxy, so set it before loading that config.
process.env.FRAME_DATA_API_PORT = String(API_PORT);
// Run with tsx as a loader inside one node process (not tsx's own CLI, which starts a second
// node process that killing the first would leave running on Windows).
const tsxLoader = pathToFileURL(createRequire(join(frameData, "package.json")).resolve("tsx/esm")).href;
const api = spawn(process.execPath, ["--import", tsxLoader, "api/dev/server.ts", ...process.argv.slice(2)], { cwd: frameData, env: process.env, stdio: "inherit" });

// The viewer's game data at /__data (its dev build fetches that path), read in place.
const dataDir = (loadEnv("development", spriteViewer, "").MBAACC_DATA ?? "").trim();
const { dataMiddleware } = await import(pathToFileURL(join(spriteViewer, "vite.config.ts")).href);
let gameData = null;
try {
  if (dataDir && statSync(dataDir).isDirectory()) gameData = dataMiddleware(dataDir);
} catch {
  // not a folder: same as unset
}
if (!gameData) console.warn("MBAACC_DATA isn't set to a folder (sprite-viewer/.env.local): the sprite viewer will have no data.");

/**
 * What this script answers itself (/__data, and /frame-data, /sprite-viewer, /current-codle or
 * /situation-tool without the slash) is mounted inside the site's Vite server, not ahead of it, so Vite's own Host check
 * (its DNS-rebinding guard, server.allowedHosts) runs first, as it does on every other path.
 * Vite adds that check before any plugin's configureServer middleware.
 */
const ownRoutes = {
  name: "meltysite-dev-own-routes",
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const url = req.url ?? "/";
      for (const prefix of ["/frame-data", "/sprite-viewer", "/current-codle", "/situation-tool"]) {
        if (url === prefix || url.startsWith(`${prefix}?`)) {
          res.statusCode = 302;
          res.setHeader("Location", `${prefix}/${url.slice(prefix.length)}`);
          res.end();
          return;
        }
      }
      if (url === "/__data" || url.startsWith("/__data/") || url.startsWith("/__data?")) {
        if (gameData) gameData(req, res, next);
        else {
          res.statusCode = 404;
          res.end("Not Found");
        }
        return;
      }
      next();
    });
  },
};

/** A package's own Vite config, run as middleware on the one server, at `base`. */
const vite = (configFile, viteRoot, base, cacheDir, plugins = []) =>
  createServer({
    configFile,
    root: viteRoot,
    base,
    cacheDir,
    plugins,
    clearScreen: false,
    server: { middlewareMode: true, ws: { server: http } },
  });

const [site, frame, sprites, codle, situation] = await Promise.all([
  vite(join(siteDir, "vite.config.ts"), siteDir, "/", join(siteDir, "node_modules/.vite-dev"), [ownRoutes]),
  vite(join(frameData, "vite.config.ts"), join(frameData, "web"), "/frame-data/", join(frameData, "node_modules/.vite-dev")),
  vite(join(spriteViewer, "vite.config.ts"), spriteViewer, "/sprite-viewer/", join(spriteViewer, "node_modules/.vite-dev")),
  vite(join(currentCodle, "vite.config.ts"), currentCodle, "/current-codle/", join(currentCodle, "node_modules/.vite-dev")),
  vite(join(situationTool, "vite.config.ts"), situationTool, "/situation-tool/", join(situationTool, "node_modules/.vite-dev")),
]);

// Every request goes to one of the five Vite servers, whose host check runs first.
http.on("request", (req, res) => {
  const url = req.url ?? "/";
  const notFound = () => {
    res.statusCode = 404;
    res.end("Not Found");
  };
  if (url.startsWith("/frame-data/") || url === "/api" || url.startsWith("/api/") || url.startsWith("/api?")) frame.middlewares(req, res, notFound);
  else if (url.startsWith("/sprite-viewer/")) sprites.middlewares(req, res, notFound);
  else if (url.startsWith("/current-codle/")) codle.middlewares(req, res, notFound);
  else if (url.startsWith("/situation-tool/")) situation.middlewares(req, res, notFound);
  else site.middlewares(req, res, notFound);
});

console.log(`\n  meltysite dev: http://${HOST}:${PORT}/   (Ctrl+C to stop)\n`);

let stopping = false;
async function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  api.kill();
  await Promise.allSettled([site.close(), frame.close(), sprites.close(), codle.close(), situation.close()]);
  http.closeAllConnections();
  http.close(() => process.exit(code));
  setTimeout(() => process.exit(code), 2000).unref();
}
api.on("exit", (code) => {
  if (!stopping) {
    console.error(`frame-data API exited (${code}); stopping. If it says EADDRINUSE, port ${API_PORT} is in use: stop whatever is on it.`);
    void stop(1);
  }
});
process.on("SIGINT", () => void stop());
process.on("SIGTERM", () => void stop());
