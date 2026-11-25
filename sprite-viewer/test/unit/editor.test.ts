// The display-text editor (docs/design/2026-11-21-viewer-fixes-and-editor.md §Editor): the pure
// draft edits, and the names API on a real Node http server over a temp folder (as
// middleware.test.ts does for the data middleware). Never touches the repo's names/.
import * as fs from 'node:fs';
import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { saveText, setCharacterName, setMoveField } from '../../editor/draft';
import { isLocalRequest, namesApi, sha256 } from '../../editor/namesApi';
import { serializeNames, type NamesFile } from '../../src/names/names';

describe('draft edits', () => {
  const empty: NamesFile = { moves: {} };

  it('sets, trims and clears the character name', () => {
    expect(setCharacterName(empty, '  Akiha ')).toEqual({ name: 'Akiha', moves: {} });
    expect(setCharacterName({ name: 'A', moves: {} }, '   ')).toEqual({ moves: {} });
  });

  it('sets a move name, a note and a moon override; empty values remove them', () => {
    let f = setMoveField(empty, 1, 'name', ' 5A ');
    f = setMoveField(f, 1, { moon: 2 }, '5A (Half)');
    f = setMoveField(f, 1, 'note', 'jab');
    expect(f).toEqual({ moves: { 1: { name: '5A', moons: { 2: '5A (Half)' }, note: 'jab' } } });
    f = setMoveField(f, 1, { moon: 2 }, '');
    expect(f.moves[1]).toEqual({ name: '5A', note: 'jab' }); // empty moons removed
    f = setMoveField(f, 1, 'name', '');
    f = setMoveField(f, 1, 'note', ' ');
    expect(f).toEqual({ moves: {} }); // a move left with nothing is removed
  });

  it('never changes its input', () => {
    const f: NamesFile = { name: 'A', moves: { 1: { name: 'x', moons: { 0: 'y' } } } };
    const before = JSON.stringify(f);
    setMoveField(f, 1, { moon: 0 }, '');
    setMoveField(f, 1, 'name', 'z');
    setCharacterName(f, '');
    expect(JSON.stringify(f)).toBe(before);
  });

  it('saveText: canonical text, or null when nothing is left', () => {
    expect(saveText({ moves: {} })).toBeNull();
    const f = { name: 'A', moves: { 3: { name: 'b' } } };
    expect(saveText(f)).toBe(serializeNames(f));
  });
});

describe('isLocalRequest (mizuumi rule: Host and Origin must be local)', () => {
  it('accepts 127.0.0.1, localhost and [::1], with or without an Origin', () => {
    expect(isLocalRequest({ host: '127.0.0.1:5180' })).toBe(true);
    expect(isLocalRequest({ host: 'localhost:5180', origin: 'http://localhost:5180' })).toBe(true);
    expect(isLocalRequest({ host: '[::1]:5180', origin: 'http://127.0.0.1:5180' })).toBe(true);
  });
  it('refuses another Host (DNS rebinding) or another Origin (cross-site)', () => {
    expect(isLocalRequest({ host: 'evil.example:5180' })).toBe(false);
    expect(isLocalRequest({ host: '127.0.0.1:5180', origin: 'https://evil.example' })).toBe(false);
    expect(isLocalRequest({})).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// The API over HTTP
// ---------------------------------------------------------------------------

let tmp = '';
let dir = '';
let server: http.Server;
let port = 0;

interface Reply {
  status: number;
  body: { files?: Record<string, { text: string; hash: string }>; hash?: string | null; error?: string; problems?: string[] };
}

function send(method: string, rawPath: string, body?: unknown, headers: Record<string, string> = {}): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: rawPath, headers: { 'Content-Type': 'application/json', ...headers } }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({ status: res.statusCode ?? 0, body: text ? JSON.parse(text) : {} });
      });
    });
    req.on('error', reject);
    if (body !== undefined) req.write(typeof body === 'string' ? body : JSON.stringify(body));
    req.end();
  });
}

const fileA = serializeNames({ name: 'Akiha', moves: { 1: { name: '5A' } } });
const fileB = serializeNames({ name: 'Akiha Tohno', moves: { 1: { name: '5A', moons: { 1: 'elbow' } } } });
const onDisk = (key: string) => (fs.existsSync(path.join(dir, `${key}.json`)) ? fs.readFileSync(path.join(dir, `${key}.json`), 'utf8') : null);

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'framedisplay-names-'));
  dir = path.join(tmp, 'names'); // not created: the first save creates it
  const api = namesApi(dir);
  server = http.createServer((req, res) =>
    api(req, res, () => {
      res.statusCode = 599;
      res.end();
    }),
  );
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  port = (server.address() as AddressInfo).port;
});

afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()));
  fs.rmSync(tmp, { recursive: true, force: true });
});

beforeEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('names API', () => {
  it('GET with no folder: no files', async () => {
    expect(await send('GET', '/__names')).toEqual({ status: 200, body: { files: {} } });
  });

  it('creates a file (baseHash null), then GET lists it with its hash', async () => {
    const r = await send('PUT', '/__names/akiha', { text: fileA, baseHash: null });
    expect(r).toEqual({ status: 200, body: { hash: sha256(Buffer.from(fileA)) } });
    expect(onDisk('akiha')).toBe(fileA);
    const g = await send('GET', '/__names');
    expect(g.body.files).toEqual({ akiha: { text: fileA, hash: sha256(Buffer.from(fileA)) } });
  });

  it('updates with the loaded hash, and leaves no temp file behind', async () => {
    const h1 = (await send('PUT', '/__names/akiha', { text: fileA, baseHash: null })).body.hash!;
    const r = await send('PUT', '/__names/akiha', { text: fileB, baseHash: h1 });
    expect(r.status).toBe(200);
    expect(onDisk('akiha')).toBe(fileB);
    expect(fs.readdirSync(dir)).toEqual(['akiha.json']);
  });

  it('refuses a stale save (changed on disk since loaded) and writes nothing', async () => {
    const h1 = (await send('PUT', '/__names/akiha', { text: fileA, baseHash: null })).body.hash!;
    fs.writeFileSync(path.join(dir, 'akiha.json'), fileB); // someone else's edit
    const r = await send('PUT', '/__names/akiha', { text: fileA, baseHash: h1 });
    expect(r.status).toBe(409);
    expect(r.body.error).toMatch(/changed on disk/);
    expect(onDisk('akiha')).toBe(fileB);
    // creating over an existing file is stale too
    expect((await send('PUT', '/__names/akiha', { text: fileA, baseHash: null })).status).toBe(409);
  });

  it('refuses text that fails the check (invalid or not canonical) and writes nothing', async () => {
    const r1 = await send('PUT', '/__names/akiha', { text: '{"moves":{}}', baseHash: null });
    expect(r1.status).toBe(422);
    expect(r1.body.problems?.[0]).toMatch(/canonical/);
    const r2 = await send('PUT', '/__names/akiha', { text: '{\n  "moves": {\n    "1": {}\n  }\n}\n', baseHash: null });
    expect(r2.status).toBe(422);
    expect(r2.body.problems).toEqual(['moves.1: needs name, moons or note']);
    expect(onDisk('akiha')).toBeNull();
  });

  it('text null removes the file (nothing left in it); an empty canonical file is never written', async () => {
    const h1 = (await send('PUT', '/__names/akiha', { text: fileA, baseHash: null })).body.hash!;
    expect(await send('PUT', '/__names/akiha', { text: null, baseHash: h1 })).toEqual({ status: 200, body: { hash: null } });
    expect(onDisk('akiha')).toBeNull();
    expect(await send('PUT', '/__names/arc', { text: serializeNames({ moves: {} }), baseHash: null })).toEqual({ status: 200, body: { hash: null } });
    expect(onDisk('arc')).toBeNull();
  });

  it('refuses keys that are not lower-case roster keys, including traversal', async () => {
    for (const k of ['Akiha', '..', '..%2Fevil', '%2E%2E', 'a%2Fb', 'a.json%00']) {
      const r = await send('PUT', `/__names/${k}`, { text: fileA, baseHash: null });
      expect(r.status, k).toBe(400);
    }
    expect(fs.existsSync(path.join(tmp, 'evil.json'))).toBe(false);
  });

  it('refuses a malformed body', async () => {
    expect((await send('PUT', '/__names/akiha', '{not json')).status).toBe(400);
    expect((await send('PUT', '/__names/akiha', { text: 3, baseHash: null })).status).toBe(400);
    expect((await send('PUT', '/__names/akiha', { text: fileA })).status).toBe(400);
  });

  it('answers only local requests', async () => {
    expect((await send('GET', '/__names', undefined, { Host: 'evil.example' })).status).toBe(403);
    const r = await send('PUT', '/__names/akiha', { text: fileA, baseHash: null }, { Origin: 'https://evil.example' });
    expect(r.status).toBe(403);
    expect(onDisk('akiha')).toBeNull();
  });

  it('wrong methods get 405; other paths go to next()', async () => {
    expect((await send('POST', '/__names')).status).toBe(405);
    expect((await send('DELETE', '/__names/akiha')).status).toBe(405);
    expect((await send('GET', '/__names/akiha')).status).toBe(405);
    expect((await send('GET', '/index.html')).status).toBe(599);
    expect((await send('GET', '/__namesX')).status).toBe(599);
  });

  it('saves one at a time: concurrent saves with the same base, only the first lands', async () => {
    const [a, b] = await Promise.all([
      send('PUT', '/__names/akiha', { text: fileA, baseHash: null }),
      send('PUT', '/__names/akiha', { text: fileB, baseHash: null }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(onDisk('akiha')).toBe(a.status === 200 ? fileA : fileB);
  });
});
