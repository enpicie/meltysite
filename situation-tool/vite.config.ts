import react from '@vitejs/plugin-react';
import * as fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import * as path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
// Relative, not by package name, like the site's configs (see site-shared/vite-plugin.ts).
import { SITUATION_TOOL_NAME } from '../site-shared/config.ts';
import { siteHtml } from '../site-shared/vite-plugin.ts';
import { GAME_FOLDER, INDEX_NAME, STAGES_FOLDER, movesName, type Moon } from './src/moves.ts';

type DataMiddleware = (req: IncomingMessage, res: ServerResponse, next: (err?: unknown) => void) => void;

/** The data folder `npm run moves` and `npm run stages` write (git-ignored). */
export const DATA_DIR = path.join(import.meta.dirname, 'data');

/**
 * The files the page fetches from the data folder: the character list, a move list, a stage's
 * .json or picture, and in the game folder its list and a game file (a manifest, pattern file,
 * .cg or .pal) of a base the sprite viewer doesn't serve.
 */
const FILE = new RegExp(
  `^(?:(${INDEX_NAME.replace('.', '\\.')})|moves/([a-z0-9-]+)/(crescent|full|half)\\.json|${STAGES_FOLDER}/(bg\\d{2}(?:-front|-light)?)\\.(json|png|webp)|${GAME_FOLDER}/(${INDEX_NAME.replace('.', '\\.')}|[A-Za-z0-9_]+\\.(?:txt|ha6|cg|pal|TXT|HA6|CG|PAL)))$`,
);
const TYPES: Record<string, string> = { json: 'application/json; charset=utf-8', png: 'image/png', webp: 'image/webp', game: 'application/octet-stream' };

/** The data folder's file a request's path names, built from what FILE matched, never from the request's text; null for any other path. */
export function dataFile(name: string): { parts: string[]; type: string } | null {
  const m = FILE.exec(name);
  if (!m) return null;
  if (m[1]) return { parts: [INDEX_NAME], type: TYPES.json };
  if (m[2]) return { parts: movesName(m[2], m[3] as Moon).split('/'), type: TYPES.json };
  if (m[6]) return { parts: [GAME_FOLDER, m[6]], type: m[6] === INDEX_NAME ? TYPES.json : TYPES.game };
  return { parts: [STAGES_FOLDER, `${m[4]}.${m[5]}`], type: TYPES[m[5]] };
}

/**
 * Serves the data folder `dir` under the URL `prefix` (ending in a slash), read in place on every
 * request: only the files dataFile names (anything else under `prefix` → 404, so nothing else in
 * the folder or the package is served there), GET only (→ 405), a file that isn't there → 404.
 * URLs outside `prefix` go to `next()`.
 */
export function dataMiddleware(dir: string, prefix: string): DataMiddleware {
  return (req, res, next) => {
    const url = (req.url ?? '').replace(/[?#].*$/, '');
    if (!url.startsWith(prefix)) {
      next();
      return;
    }
    const file = dataFile(url.slice(prefix.length));
    if (!file) {
      res.statusCode = 404;
      res.end();
      return;
    }
    if (req.method !== 'GET') {
      res.statusCode = 405;
      res.setHeader('Allow', 'GET');
      res.end();
      return;
    }
    fs.readFile(path.join(dir, ...file.parts), (error, body) => {
      if (error) {
        res.statusCode = 404;
        res.end();
        return;
      }
      res.statusCode = 200;
      res.setHeader('Content-Type', file.type);
      res.setHeader('Cache-Control', 'no-store');
      res.end(body);
    });
  };
}

/** Registers the middleware on the dev server only, under the server's base. */
function devData(): Plugin {
  return {
    name: 'situation-tool-dev-data',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(dataMiddleware(DATA_DIR, `${server.config.base}data/`));
    },
  };
}

/** Puts the page's name (site-shared/config.ts) where index.html says %PAGE_NAME%. */
function pageName(): Plugin {
  return {
    name: 'situation-tool-page-name',
    transformIndexHtml: { order: 'pre', handler: (html) => html.replaceAll('%PAGE_NAME%', SITUATION_TOOL_NAME) },
  };
}

/**
 * Where the built page lives on the site. Only the build uses it: the dev server and the tests
 * stay at /.
 */
export const SITE_BASE = '/situation-tool/';

export default defineConfig(({ command }) => ({
  base: command === 'build' ? SITE_BASE : '/',
  // react: the shared sidebar (src/site.ts); siteHtml: the title's site name and the fonts.
  plugins: [react(), pageName(), siteHtml(SITE_BASE), devData()],
}));
