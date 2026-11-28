// Acceptance 5 (docs/design/phase-1.md §Acceptance): "the dev middleware rejects `..%2F`,
// absolute paths and non-GET requests (a test covers this)". Behavior per doc §Data source and
// S1 rulings 14 (generated index.json), 15 (405 / 400 / 404), 60 (real Node http server over a
// temp dir, raw request paths). Never touches the game data folder.
//
// 2026-11-27 (dispatch, unlisted data not served): the middleware serves only the files a listed
// character reads (servedSet). Each temp folder below therefore holds a made-up moon manifest
// naming the files a test serves, and each middleware is given a made-up list with that
// character; the files and requests each test checks are as before. The served set itself is
// tested at the end of this file and in roster.test.ts (servedNames).
import * as fs from 'node:fs';
import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ListedCharacter } from 'meltysite-site-shared/characters';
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

/** A made-up list with one character, `t`; its moon manifest is `t_0.txt` (manifest below). */
const LIST: readonly ListedCharacter[] = [{ base: 't', name: 'T' }];

/** A moon manifest naming `files` as its layers ([DataFile]); the served set takes them all. */
function manifest(files: string[]): string {
  return ['[DataFile]', `FileNum=${files.length}`, ...files.map((f, i) => `File${String(i).padStart(2, '0')}=${f}`), ''].join('\r\n');
}

/** Sends `path` exactly as given (no client-side normalization of `..` or `%2F`). */
function send(method: string, rawPath: string, toPort = port): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: toPort, method, path: rawPath }, (res) => {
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
  fs.writeFileSync(path.join(root, 't_0.txt'), manifest(['hello.bin', 'Mixed_Case-1.txt', 'has space.txt']));
  fs.writeFileSync(path.join(root, 'has space.txt'), 'bad name'); // fails ^[A-Za-z0-9_.\-]+$
  fs.mkdirSync(path.join(root, 'nested'));
  fs.writeFileSync(path.join(root, 'nested', 'inner.bin'), 'nested');
  secretPath = path.join(tmp, 'secret.txt');
  fs.writeFileSync(secretPath, SECRET);

  // A construction error becomes a 500 reply, so each test fails on its own assertion
  // instead of the whole file failing in beforeAll.
  let handler: ReturnType<typeof dataMiddleware>;
  try {
    handler = dataMiddleware(root, LIST);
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
    expect([...(list as string[])].sort()).toEqual(['Mixed_Case-1.txt', 'hello.bin', 't_0.txt']);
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

describe('dev data middleware: S2 strengthening (rulings 15, 16; S2-6 to S2-9)', () => {
  for (const p of ['/__data/..', '/__data/.']) {
    it(`rejects the bare name ${p} with 400 (doc §Data source "no .."; ruling 15; S2-6)`, async () => {
      const r = await send('GET', p);
      expect(r.status, p).toBe(400);
    });
  }

  it('checks the method before the name: POST /__data/..%2Fx → 405 with Allow: GET (ruling 15; S2-7)', async () => {
    const r = await send('POST', '/__data/..%2Fx');
    expect(r.status).toBe(405);
    expect(r.headers['allow']).toBe('GET');
  });

  // 2026-11-28 (F1 of the 2026-11-27 audit): a directory is never in the served set, so `nested`
  // gets its 404 from the served-set check before isFile is reached. The second half reaches
  // isFile: a name the list serves, a file when the middleware was built, is a directory now.
  it('answers a directory name with 404 (ruling 16, isFile; S2-8)', async () => {
    const r = await send('GET', '/__data/nested');
    expect(r.status).toBe(404);

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'framedisplay-mw-dir-'));
    fs.writeFileSync(path.join(dir, 't_0.txt'), manifest(['was-a-file.bin']));
    fs.writeFileSync(path.join(dir, 'was-a-file.bin'), 'f');
    const { port: p, server: s } = await startMiddleware(dir);
    try {
      const listed = JSON.parse((await send('GET', '/__data/index.json', p)).body.toString('utf8')) as unknown;
      expect(listed).toEqual(['t_0.txt', 'was-a-file.bin']); // in the served set while it was a file
      fs.rmSync(path.join(dir, 'was-a-file.bin'));
      fs.mkdirSync(path.join(dir, 'was-a-file.bin'));
      const d = await send('GET', '/__data/was-a-file.bin', p);
      expect(d.status).toBe(404);
      expect(d.body.toString('utf8')).toBe((await send('GET', '/__data/missing.bin', p)).body.toString('utf8'));
    } finally {
      await new Promise<void>((done) => s.close(() => done()));
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('passes a non-/__data URL to next() and writes no response itself (registered without a prefix; S2-9)', async () => {
    // The harness's next() answers 599 "next() called"; any other status means the handler replied.
    const r = await send('GET', '/other.txt');
    expect(r.status).toBe(599);
    expect(r.body.toString('utf8')).toBe('next() called');
  });
});

describe('dev data middleware: index.json is generated per request and never shadowed (ruling 14; S2-5)', () => {
  let root2 = '';
  let server2: http.Server;
  let port2 = 0;
  const REAL_INDEX = JSON.stringify(['SHADOW-real-index-file']);

  beforeAll(async () => {
    root2 = fs.mkdtempSync(path.join(os.tmpdir(), 'framedisplay-mw2-'));
    fs.writeFileSync(path.join(root2, 'before.bin'), 'b');
    fs.writeFileSync(path.join(root2, 'gone.bin'), 'g');
    fs.writeFileSync(path.join(root2, 't_0.txt'), manifest(['before.bin', 'gone.bin', 'after.bin']));
    fs.writeFileSync(path.join(root2, 'index.json'), REAL_INDEX); // a real index.json in the folder
    let handler: ReturnType<typeof dataMiddleware>;
    try {
      handler = dataMiddleware(root2, LIST); // constructed BEFORE after.bin exists
    } catch (e) {
      handler = () => {
        throw e;
      };
    }
    server2 = http.createServer((req, res) => {
      try {
        handler(req, res, () => {
          res.statusCode = 599;
          res.end('next() called');
        });
      } catch (e) {
        res.statusCode = 500;
        res.end(String(e));
      }
    });
    await new Promise<void>((r) => server2.listen(0, '127.0.0.1', r));
    port2 = (server2.address() as AddressInfo).port;
  });

  afterAll(async () => {
    if (server2) await new Promise<void>((r) => server2.close(() => r()));
    if (root2) fs.rmSync(root2, { recursive: true, force: true });
  });

  // 2026-11-27: the served set is worked out when the middleware is constructed (the server
  // starts), so a file created after that is not listed, even one a listed manifest names; the
  // listing is still generated per request from the folder, so a served file removed since drops out.
  it('lists the served files still in the folder, not one created after the middleware was constructed, and serves the generated listing, not the real index.json', async () => {
    fs.writeFileSync(path.join(root2, 'after.bin'), 'a');
    fs.rmSync(path.join(root2, 'gone.bin'));
    const r = await send('GET', '/__data/index.json', port2);
    expect(r.status).toBe(200);
    expect(r.body.toString('utf8')).not.toBe(REAL_INDEX);
    const list = JSON.parse(r.body.toString('utf8')) as unknown;
    expect(Array.isArray(list)).toBe(true);
    expect(list).toEqual(['before.bin', 't_0.txt']);
    expect(list).not.toContain('SHADOW-real-index-file');
    expect((await send('GET', '/__data/after.bin', port2)).status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// S5 tests (docs/checks/phase-1-test-spec.md, "Tests to write now"; ruling 57 as amended for S5).
// Each block gets its own temp root and server, built the same way as the harness above, so the
// existing fixture and its index.json expectation are untouched.
// ---------------------------------------------------------------------------

/** Starts a raw http server around dataMiddleware(dir, list) with the same next() signal (599). */
async function startMiddleware(dir: string, list: readonly ListedCharacter[] = LIST): Promise<{ port: number; server: http.Server }> {
  let handler: ReturnType<typeof dataMiddleware>;
  try {
    handler = dataMiddleware(dir, list);
  } catch (e) {
    handler = () => {
      throw e;
    };
  }
  const s = http.createServer((req, res) => {
    try {
      handler(req, res, () => {
        res.statusCode = 599;
        res.end('next() called');
      });
    } catch (e) {
      res.statusCode = 500;
      res.end(String(e));
    }
  });
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  return { port: (s.address() as AddressInfo).port, server: s };
}

describe('S5 T5 (F6): dev data middleware edge paths (doc §Data source; rulings 15, S2-9, S4-C6)', () => {
  let root5 = '';
  let server5: http.Server | undefined;
  let port5 = 0;
  const A_BIN = Buffer.from([0x0a, 0x00, 0xff, 0x7f, 0x80, 0x01]);

  beforeAll(async () => {
    root5 = fs.mkdtempSync(path.join(os.tmpdir(), 'framedisplay-mw5-'));
    fs.writeFileSync(path.join(root5, 'a.bin'), A_BIN);
    fs.writeFileSync(path.join(root5, 't_0.txt'), manifest(['a.bin']));
    ({ port: port5, server: server5 } = await startMiddleware(root5));
  });

  afterAll(async () => {
    if (server5) await new Promise<void>((r) => server5!.close(() => r()));
    if (root5) fs.rmSync(root5, { recursive: true, force: true });
  });

  it('T5a (F6): a double-encoded traversal GET /__data/%252e%252e%252fa.bin → 400', async () => {
    const r = await send('GET', '/__data/%252e%252e%252fa.bin', port5);
    expect(r.status).toBe(400);
  });

  it('T5b (F6): a query string is ignored: GET /__data/a.bin?v=1 → 200 with the bytes of a.bin', async () => {
    const r = await send('GET', '/__data/a.bin?v=1', port5);
    expect(r.status).toBe(200);
    expect(r.body.equals(A_BIN)).toBe(true);
  });

  it('T5c (F6): an empty name GET /__data/ → 400', async () => {
    const r = await send('GET', '/__data/', port5);
    expect(r.status).toBe(400);
  });

  it('T5d (F6): GET /__data with no slash goes to next() and the handler writes no response', async () => {
    const r = await send('GET', '/__data', port5);
    expect(r.status).toBe(599);
    expect(r.body.toString('utf8')).toBe('next() called');
  });

  it('T5e (F6): a malformed escape GET /__data/%E0%A4%A → 400', async () => {
    const r = await send('GET', '/__data/%E0%A4%A', port5);
    expect(r.status).toBe(400);
  });
});

describe('S5 T6 (Q2-3): every name the middleware lists is readable (doc §Data source; S4-C7)', () => {
  let root6 = '';
  let server6: http.Server | undefined;
  let port6 = 0;

  beforeAll(async () => {
    root6 = fs.mkdtempSync(path.join(os.tmpdir(), 'framedisplay-mw6-'));
    fs.writeFileSync(path.join(root6, 'a.bin'), 'a');
    fs.writeFileSync(path.join(root6, 'B.CG'), 'b');
    fs.writeFileSync(path.join(root6, 'bad name.txt'), 'space'); // fails the name rule
    fs.writeFileSync(path.join(root6, 't_0.txt'), manifest(['a.bin', 'B.CG', 'bad name.txt']));
    fs.mkdirSync(path.join(root6, 'sub'));
    fs.writeFileSync(path.join(root6, 'index.json'), JSON.stringify(['real-index-json'])); // a real index.json
    ({ port: port6, server: server6 } = await startMiddleware(root6));
  });

  afterAll(async () => {
    if (server6) await new Promise<void>((r) => server6!.close(() => r()));
    if (root6) fs.rmSync(root6, { recursive: true, force: true });
  });

  it('T6 (Q2-3): index.json lists exactly {B.CG, a.bin, t_0.txt}, and GET of each listed name → 200', async () => {
    const r = await send('GET', '/__data/index.json', port6);
    expect(r.status).toBe(200);
    const list = JSON.parse(r.body.toString('utf8')) as unknown;
    expect(Array.isArray(list)).toBe(true);
    expect([...new Set(list as string[])].sort()).toEqual(['B.CG', 'a.bin', 't_0.txt']); // equal as a set
    for (const name of list as string[]) {
      const g = await send('GET', `/__data/${encodeURIComponent(name)}`, port6);
      expect(g.status, name).toBe(200);
    }
  });
});

// ---------------------------------------------------------------------------
// 2026-11-27 (dispatch, unlisted data not served): only the served set is served
// ---------------------------------------------------------------------------

describe('dev data middleware: a file no listed character reads is not served', () => {
  let root7 = '';
  let server7: http.Server | undefined;
  let port7 = 0;
  const CG = Buffer.from([0x63, 0x67, 0x00, 0xff]);
  /** A moon manifest with layers and a .cg. */
  const moon = (layers: string[], cg: string) => `${manifest(layers)}[BmpcutFile]\r\nFileNum=1\r\nFile00=${cg}\r\n`;
  // A listed character (its base written in another case in the list) with moons 0 and 9, and
  // an unlisted boss with everything the old single-file route read.
  const files: Record<string, string | Buffer> = {
    'alpha_0.txt': moon(['alpha.HA6', 'alpha_0.HA6'], 'ALPHA.cg'),
    'alpha_9.txt': moon(['alpha.HA6', 'alpha_9.HA6'], 'alpha.cg'),
    'alpha.HA6': 'a',
    'alpha_0.HA6': 'a0',
    'alpha_9.HA6': 'a9',
    'alpha.cg': CG,
    'alpha.pal': 'p',
    'alpha_SeList.txt': 'se',
    'boss_9.txt': moon(['boss.HA6'], 'boss.cg'),
    'boss.HA6': 'b',
    'boss.cg': 'bc',
    'boss.pal': 'bp',
  };
  const SERVED = ['alpha.HA6', 'alpha.cg', 'alpha.pal', 'alpha_0.HA6', 'alpha_0.txt'];

  beforeAll(async () => {
    root7 = fs.mkdtempSync(path.join(os.tmpdir(), 'framedisplay-mw7-'));
    for (const [n, body] of Object.entries(files)) fs.writeFileSync(path.join(root7, n), body);
    ({ port: port7, server: server7 } = await startMiddleware(root7, [{ base: 'ALPHA', name: 'Alpha' }]));
  });

  afterAll(async () => {
    if (server7) await new Promise<void>((r) => server7!.close(() => r()));
    if (root7) fs.rmSync(root7, { recursive: true, force: true });
  });

  it("index.json lists exactly the listed character's files for its offered moons", async () => {
    const r = await send('GET', '/__data/index.json', port7);
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body.toString('utf8'))).toEqual(SERVED);
  });

  it('every other file in the folder gets the same answer as a missing file', async () => {
    const missing = await send('GET', '/__data/no_such_file.HA6', port7);
    expect(missing.status).toBe(404);
    const others = Object.keys(files).filter((n) => !SERVED.includes(n));
    expect(others).toEqual(expect.arrayContaining(['boss.HA6', 'boss.cg', 'boss.pal', 'alpha_9.txt', 'alpha_9.HA6', 'alpha_SeList.txt']));
    for (const n of others) {
      const r = await send('GET', `/__data/${n}`, port7);
      expect(r.status, n).toBe(missing.status);
      expect(r.body.toString('utf8'), n).toBe(missing.body.toString('utf8'));
      expect(r.headers['content-type'], n).toBe(missing.headers['content-type']);
    }
  });

  it('a served file is found without regard to case, as the page looks names up', async () => {
    const r = await send('GET', '/__data/ALPHA.CG', port7);
    expect(r.status).toBe(200);
    expect(r.body.equals(CG)).toBe(true);
  });
});
