// The display-text editor's server: `npm run editor` → http://127.0.0.1:5180 (design note
// §Editor). A Vite dev server bound to 127.0.0.1 only, with the names API (the one thing that
// writes, and only under names/) and the viewer's read-only game-data middleware, so the editor
// can list each character's patterns and game names.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { dataMiddleware } from '../vite.config';
import { isLocalRequest, namesApi } from './namesApi';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
export const HOST = '127.0.0.1';
export const PORT = 5180;

function editorApi(namesDir: string, dataDir: string): Plugin {
  return {
    name: 'framedisplay-editor-api',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(namesApi(namesDir));
      let dataOk = false;
      try {
        dataOk = dataDir !== '' && fs.statSync(dataDir).isDirectory();
      } catch {
        dataOk = false;
      }
      if (!dataOk) {
        server.config.logger.warn(`MBAACC_DATA is not set to a folder (${dataDir || 'unset'}): the editor can't list patterns.`);
        return;
      }
      const data = dataMiddleware(dataDir);
      server.middlewares.use((req, res, next) => {
        if ((req.url ?? '').startsWith('/__data/') && !isLocalRequest(req.headers)) {
          res.statusCode = 403;
          res.end('Forbidden');
          return;
        }
        data(req, res, next);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, repo, '');
  return {
    root: here,
    envDir: repo,
    // Its own dependency cache: the viewer's dev server (which pre-bundles React for the site's
    // sidebar since 2026-11-24) uses node_modules/.vite, and two servers sharing one cache
    // re-optimize under each other.
    cacheDir: path.join(repo, 'node_modules', '.vite-editor'),
    plugins: [editorApi(path.join(repo, 'names'), (env.MBAACC_DATA ?? '').trim())],
    server: { host: HOST, port: PORT, strictPort: true },
  };
});
