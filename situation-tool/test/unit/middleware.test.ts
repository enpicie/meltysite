// The data folder's server (vite.config.ts dataMiddleware): what it serves, and what it refuses.
// A real HTTP server over a made-up folder, with files beside it that must never be served.
import * as fs from 'node:fs';
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dataMiddleware } from '../../vite.config.ts';

let root: string;
let server: Server;
let port: number;

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'situation-tool-data-'));
  const dir = path.join(root, 'data');
  const put = (name: string, body: string) => {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), body);
  };
  put('index.json', '[]');
  put('moves/akiha-tohno/crescent.json', '[]');
  put('stages/bg52.json', '{}');
  put('stages/bg52.png', 'png');
  put('stages/bg52.dat', 'stage file');
  put('game/index.json', '["kohaku_m_0.txt"]');
  put('game/kohaku_m_0.txt', 'manifest');
  put('game/kohaku_m.HA6', 'patterns');
  put('game/kohaku_m.exe', 'not a game file');
  put('game/sub/kohaku_m.cg', 'not in the folder');
  put('secret.txt', 'secret');
  fs.writeFileSync(path.join(root, 'outside.json'), 'outside');
  const middleware = dataMiddleware(dir, '/situation-tool/data/');
  server = createServer((req, res) =>
    middleware(req, res, () => {
      res.statusCode = 418;
      res.end();
    }),
  );
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as AddressInfo).port;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(root, { recursive: true, force: true });
});

/** A request with its path sent exactly as written: no client tidies its dot segments away. */
function get(url: string, method = 'GET'): Promise<{ status: number; headers: Record<string, string | string[] | undefined> }> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path: url, method }, (res) => {
      res.resume();
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers }));
    });
    req.on('error', reject);
    req.end();
  });
}

describe('the data folder', () => {
  it('serves the character list, a move list and a stage, with their types', async () => {
    const index = await get('/situation-tool/data/index.json');
    expect(index.status).toBe(200);
    expect(index.headers['content-type']).toMatch(/json/);
    expect((await get('/situation-tool/data/moves/akiha-tohno/crescent.json')).status).toBe(200);
    const png = await get('/situation-tool/data/stages/bg52.png');
    expect(png.status).toBe(200);
    expect(png.headers['content-type']).toBe('image/png');
  });

  it("serves the game folder's list and its game files", async () => {
    const list = await get('/situation-tool/data/game/index.json');
    expect(list.status).toBe(200);
    expect(list.headers['content-type']).toMatch(/json/);
    const file = await get('/situation-tool/data/game/kohaku_m.HA6');
    expect(file.status).toBe(200);
    expect(file.headers['content-type']).toBe('application/octet-stream');
    expect((await get('/situation-tool/data/game/kohaku_m_0.txt')).status).toBe(200);
  });

  it('answers GET only', async () => {
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH', 'HEAD']) {
      for (const url of ['/situation-tool/data/index.json', '/situation-tool/data/game/kohaku_m.HA6']) {
        const r = await get(url, method);
        expect(r.status, `${method} ${url}`).toBe(405);
        expect(r.headers.allow).toBe('GET');
      }
    }
  });

  it('refuses a path out of the folder, plain or encoded', async () => {
    for (const url of [
      '/situation-tool/data/../outside.json',
      '/situation-tool/data/moves/../../outside.json',
      '/situation-tool/data/%2e%2e/outside.json',
      '/situation-tool/data/%2E%2E%2Foutside.json',
      '/situation-tool/data/moves/akiha-tohno%2Fcrescent.json',
      '/situation-tool/data/moves/..%5C..%5Coutside/crescent.json',
      '/situation-tool/data/stages%2Fbg52.png',
      '/situation-tool/data/index%2Ejson',
      '/situation-tool/data/game/../secret.txt',
      '/situation-tool/data/game/%2e%2e%2Fsecret.txt',
      '/situation-tool/data/game/..%5Csecret.txt',
    ]) {
      expect((await get(url)).status, url).toBe(404);
    }
  });

  it("refuses every file it doesn't name, and a named file that isn't there", async () => {
    for (const url of [
      '/situation-tool/data/secret.txt',
      '/situation-tool/data/stages/bg52.dat',
      '/situation-tool/data/stages/',
      '/situation-tool/data/moves/akiha-tohno/new.json',
      '/situation-tool/data/moves/Akiha-Tohno/crescent.json',
      '/situation-tool/data/stages/bg5.png',
      '/situation-tool/data/stages/bg99.png',
      '/situation-tool/data/',
      '/situation-tool/data/game/kohaku_m.exe',
      '/situation-tool/data/game/sub/kohaku_m.cg',
      '/situation-tool/data/game/kohaku_m.cg',
      '/situation-tool/data/game/',
    ]) {
      expect((await get(url)).status, url).toBe(404);
    }
  });

  it('leaves every other URL to the next handler', async () => {
    expect((await get('/situation-tool/index.html')).status).toBe(418);
  });
});
