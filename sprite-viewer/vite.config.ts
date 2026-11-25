import react from '@vitejs/plugin-react';
import * as fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import * as path from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
// Relative, not by package name, like the site's configs (see that file).
import { siteHtml } from '../site-shared/vite-plugin.ts';

// Dev-only data middleware (doc §Data source; S1 rulings 5, 14–17). It only ever reads the
// MBAACC_DATA folder: no write, rename or delete call appears below.

export type DataMiddleware = (
  req: IncomingMessage,
  res: ServerResponse,
  next: (err?: unknown) => void,
) => void;

const PREFIX = '/__data/';
const NAME_RE = /^[A-Za-z0-9_.\-]+$/;

function validName(name: string): boolean {
  return NAME_RE.test(name) && name !== '.' && name !== '..' && !name.includes('..');
}

function reply(res: ServerResponse, status: number, body = '', headers: Record<string, string> = {}): void {
  res.statusCode = status;
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  if (body) res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.end(body);
}

/** Is `target` (a realpath) inside `root` (a realpath)? */
function inside(root: string, target: string): boolean {
  const rel = path.relative(root, target);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/**
 * Top-level regular files whose names pass the name rule (ruling 14): the dev index.json. The
 * site's index.json is this list narrowed to the files the viewer reads (scripts/copy-data.ts).
 */
export async function listing(root: string): Promise<string[]> {
  const entries = await fs.promises.readdir(root, { withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && validName(e.name) && e.name !== 'index.json')
    .map((e) => e.name)
    .sort();
}

/**
 * Serves top-level files of `root` at /__data/<name> and a generated /__data/index.json.
 * Order of checks (ruling 15): non-GET → 405 (Allow: GET; HEAD included); decode once
 * (failure → 400); name rule and no `..` (→ 400); realpath containment and isFile (→ 404, ruling 16).
 * Requests outside /__data/ go to `next()`.
 */
export function dataMiddleware(root: string): DataMiddleware {
  const rootReal = fs.realpathSync(root);
  return (req, res, next) => {
    const url = req.url ?? '';
    if (!url.startsWith(PREFIX)) {
      next();
      return;
    }
    if (req.method !== 'GET') {
      reply(res, 405, 'Method Not Allowed', { Allow: 'GET' });
      return;
    }
    const raw = url.slice(PREFIX.length).replace(/[?#].*$/, '');
    let name: string;
    try {
      name = decodeURIComponent(raw);
    } catch {
      reply(res, 400, 'Bad Request');
      return;
    }
    if (!validName(name)) {
      reply(res, 400, 'Bad Request');
      return;
    }
    if (name === 'index.json') void serveIndex(rootReal, res);
    else void serveFile(rootReal, name, res);
  };
}

/** Generated per request; a real index.json in the folder is never served in its place. */
async function serveIndex(rootReal: string, res: ServerResponse): Promise<void> {
  try {
    const body = JSON.stringify(await listing(rootReal));
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(body);
  } catch {
    if (!res.headersSent) reply(res, 500, 'Internal Server Error');
  }
}

async function serveFile(rootReal: string, name: string, res: ServerResponse): Promise<void> {
  try {
    const real = await fs.promises.realpath(path.join(rootReal, name));
    if (!inside(rootReal, real)) return reply(res, 404, 'Not Found');
    const st = await fs.promises.stat(real);
    if (!st.isFile()) return reply(res, 404, 'Not Found');
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', String(st.size));
    res.setHeader('Cache-Control', 'no-store');
    const stream = fs.createReadStream(real, { flags: 'r' });
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  } catch {
    if (!res.headersSent) reply(res, 404, 'Not Found');
  }
}

/** Registers the middleware on the dev server only (apply: 'serve'; ruling 17). */
function devData(dataDir: string): Plugin {
  return {
    name: 'framedisplay-dev-data',
    apply: 'serve',
    configureServer(server) {
      if (!dataDir) return; // unset: the page says to set it (no other data source)
      let ok = false;
      try {
        ok = fs.statSync(dataDir).isDirectory();
      } catch {
        ok = false;
      }
      if (!ok) {
        server.config.logger.warn(`MBAACC_DATA is set but is not a directory: ${dataDir} (dev data middleware not registered)`);
        return;
      }
      server.middlewares.use(dataMiddleware(dataDir));
    },
  };
}

/**
 * Where the built page lives on the site (meltysite serves it at /sprite-viewer/). Only the
 * build uses it: the dev server and the tests stay at /.
 */
const SITE_BASE = '/sprite-viewer/';

export default defineConfig(({ command, mode }) => {
  // Read with loadEnv so it can live in a git-ignored .env.local; never exposed to the client.
  const env = loadEnv(mode, process.cwd(), '');
  const dataDir = (env.MBAACC_DATA ?? '').trim();
  return {
    base: command === 'build' ? SITE_BASE : '/',
    // react: the shared sidebar (src/site.ts); siteHtml: the title's site name and the fonts.
    plugins: [react(), siteHtml(), devData(dataDir)],
    worker: { format: 'es' },
  };
});
