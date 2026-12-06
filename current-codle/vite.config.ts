import react from '@vitejs/plugin-react';
import * as fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import * as path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
// Relative, not by package name, like the site's configs (see site-shared/vite-plugin.ts).
import { siteHtml } from '../site-shared/vite-plugin.ts';
import { dataDir } from './scripts/folder.ts';
import { ANSWERS_FOLDER, GUESSES_NAME, answerName } from './src/data.ts';

/** The data folder (CODLE_DATA), as `mode` reads the settings: the dev server's and the preview's (scripts/preview.mjs). */
export { dataDir };

type DataMiddleware = (req: IncomingMessage, res: ServerResponse, next: (err?: unknown) => void) => void;

/** An answer file's URL under the data folder: its puzzle number, 1 to 999999, no leading zero. */
const ANSWER = new RegExp(`^${ANSWERS_FOLDER}/([1-9]\\d{0,5})\\.json$`);

/**
 * Serves the two kinds of file the page fetches from the data folder `dir` (CODLE_DATA), under
 * the URL `prefix` (ending in a slash): `guesses.json` and `answers/<number>.json`, read in place
 * on every request, so a rebuilt folder shows on reload. It only ever reads: GET only (anything
 * else → 405), a file that isn't there → 404. The path read is built from the number matched,
 * never from the request's text. Every other URL under `prefix` is answered 404, and with `dir`
 * '' (CODLE_DATA unset) every URL under it is: nothing else in the folder is served under `prefix`
 * (queue.json, the record, is the build script's), and nothing under `prefix` reaches the server's
 * own static files. URLs outside `prefix` go to `next()`.
 */
export function dataMiddleware(dir: string, prefix: string): DataMiddleware {
  return (req, res, next) => {
    const url = (req.url ?? '').replace(/[?#].*$/, '');
    if (!url.startsWith(prefix)) {
      next();
      return;
    }
    const name = url.slice(prefix.length);
    const number = ANSWER.exec(name)?.[1];
    const file = !dir ? null : name === GUESSES_NAME ? path.join(dir, GUESSES_NAME) : number ? path.join(dir, answerName(Number(number))) : null;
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
    fs.readFile(file, (error, body) => {
      if (error) {
        res.statusCode = 404;
        res.end();
        return;
      }
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(body);
    });
  };
}

/**
 * Registers the middleware on the dev server only, under the server's base. With CODLE_DATA unset
 * too, so a folder at current-codle/data/ is never served as the dev server's own files: every URL
 * there is a 404, and the page says it couldn't load the game.
 */
function devData(dir: string): Plugin {
  return {
    name: 'current-codle-dev-data',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(dataMiddleware(dir, `${server.config.base}data/`));
    },
  };
}

/**
 * Where the built page lives on the site (meltysite serves it at /current-codle/). Only the
 * build uses it: the dev server and the tests stay at /.
 */
export const SITE_BASE = '/current-codle/';

export default defineConfig(({ command, mode }) => ({
  base: command === 'build' ? SITE_BASE : '/',
  // react: the shared sidebar (src/site.ts); siteHtml: the title's site name and the fonts.
  plugins: [react(), siteHtml(SITE_BASE), devData(dataDir(mode))],
}));
