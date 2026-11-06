// Acceptance 5 (docs/design/phase-1.md §Acceptance): "the dev middleware rejects `..%2F`,
// absolute paths and non-GET requests (a test covers this)". Behavior per doc §Data source and
// S1 rulings 14 (generated index.json), 15 (405 / 400 / 404), 60 (real Node http server over a
// temp dir, raw request paths). Never touches the game data folder.
import * as fs from 'node:fs';
import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dataMiddleware } from '../../vite.config';

interface Reply {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
}

let tmp = '';
let root = '';
let secretPath = '';
let server: http.Server;
let port = 0;

const SECRET = 'outside-the-data-folder';
const HELLO = Buffer.from([0x00, 0x01, 0xfe, 0xff, 0x42]);

/** Sends `path` exactly as given (no client-side normalization of `..` or `%2F`). */
function send(method: string, rawPath: string): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: rawPath }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
}

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'framedisplay-mw-'));
  root = path.join(tmp, 'data');
  fs.mkdirSync(root);
  fs.writeFileSync(path.join(root, 'hello.bin'), HELLO);
  fs.writeFileSync(path.join(root, 'Mixed_Case-1.txt'), 'mixed');
  fs.writeFileSync(path.join(root, 'has space.txt'), 'bad name'); // fails ^[A-Za-z0-9_.\-]+$
  fs.mkdirSync(path.join(root, 'nested'));
  fs.writeFileSync(path.join(root, 'nested', 'inner.bin'), 'nested');
  secretPath = path.join(tmp, 'secret.txt');
  fs.writeFileSync(secretPath, SECRET);

  // A construction error becomes a 500 reply, so each test fails on its own assertion
  // instead of the whole file failing in beforeAll.
  let handler: ReturnType<typeof dataMiddleware>;
  try {
    handler = dataMiddleware(root);
  } catch (e) {
    handler = () => {
      throw e;
    };
  }
  server = http.createServer((req, res) => {
    const fallthrough = () => {
      res.statusCode = 599;
      res.end('next() called');
    };
    try {
      handler(req, res, fallthrough);
    } catch (e) {
      res.statusCode = 500;
      res.end(String(e));
    }
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  port = (server.address() as AddressInfo).port;
});

afterAll(async () => {
  if (server) await new Promise<void>((r) => server.close(() => r()));
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
});

describe('dev data middleware: serving (doc §Data source)', () => {
  it('serves a valid name byte for byte', async () => {
    const r = await send('GET', '/__data/hello.bin');
    expect(r.status).toBe(200);
    expect(r.body.equals(HELLO)).toBe(true);
  });

  it('generates /__data/index.json: a JSON array of top-level regular files matching the name rule (ruling 14)', async () => {
    const r = await send('GET', '/__data/index.json');
    expect(r.status).toBe(200);
    expect(String(r.headers['content-type'])).toMatch(/application\/json/);
    const list = JSON.parse(r.body.toString('utf8')) as unknown;
    expect(Array.isArray(list)).toBe(true);
    expect([...(list as string[])].sort()).toEqual(['Mixed_Case-1.txt', 'hello.bin']);
  });

  it('answers a missing file with 404 (ruling 15)', async () => {
    const r = await send('GET', '/__data/missing.bin');
    expect(r.status).toBe(404);
  });
});

describe('dev data middleware: rejections (Acceptance 5; ruling 15 → 400)', () => {
  const traversal = [
    '/__data/..%2Fsecret.txt',
    '/__data/..%2F..%2Fsecret.txt',
    '/__data/%2E%2E%2Fsecret.txt',
    '/__data/..%5Csecret.txt', // backslash separator (Windows)
    '/__data/nested%2Finner.bin', // a separator, even inside the folder
  ];
  for (const p of traversal) {
    it(`rejects ..%2F-style path ${p}`, async () => {
      const r = await send('GET', p);
      expect(r.status, p).toBe(400);
      expect(r.body.toString('utf8')).not.toContain(SECRET);
    });
  }

  const absolute = () => [
    '/__data//etc/passwd',
    '/__data/C:%2FWindows%2Fwin.ini',
    '/__data/%2Fetc',
    '/__data/%2Fetc%2Fpasswd',
    `/__data/${encodeURIComponent(secretPath)}`, // absolute path to a real file outside the folder
  ];
  for (let i = 0; i < 5; i++) {
    it(`rejects absolute path #${i + 1}`, async () => {
      const p = absolute()[i];
      const r = await send('GET', p);
      expect(r.status, p).toBe(400);
      expect(r.body.toString('utf8')).not.toContain(SECRET);
    });
  }
});

describe('dev data middleware: non-GET (Acceptance 5; ruling 15 → 405, Allow: GET)', () => {
  for (const method of ['POST', 'HEAD', 'PUT', 'DELETE']) {
    it(`rejects ${method} with 405 and leaves the file untouched`, async () => {
      const r = await send(method, '/__data/hello.bin');
      expect(r.status).toBe(405);
      expect(r.headers['allow']).toBe('GET');
      expect(fs.readFileSync(path.join(root, 'hello.bin')).equals(HELLO)).toBe(true);
    });
  }
});
