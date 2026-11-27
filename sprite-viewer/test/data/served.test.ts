// 2026-11-27 (dispatch, unlisted data not served), on the real game data: the data server and the
// copy hold only what the characters in site-shared/characters.ts read. Run with
// `npm run test:data`; with MBAACC_DATA unset every test is skipped (phase 1 ruling 56). Game
// files are only listed and read, never written.
//
// b_arc (boss Arcueid) is the unlisted base the dispatch names: the data has b_arc.HA6, .cg and
// .pal, which the old single-file `?char` route opened. If a line for it is ever added to the
// list, the precondition test below fails and says so; pick another unlisted base then.
import * as fs from 'node:fs';
import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHARACTERS } from 'meltysite-site-shared/characters';
import { httpSource } from '../../src/data/httpSource';
import { firstCharacter, offeredCharacters, resolveFiles } from '../../src/data/roster';
import { parseManifest } from '../../src/formats/manifest';
import { dataMiddleware, servedSet } from '../../vite.config';
import { resolveDataDir } from '../helpers/data';

const dataDir = resolveDataDir();
if (!dataDir) process.stdout.write('MBAACC_DATA is unset; the served-set data tests are skipped.\n');

const LONG = 600_000;
const UNLISTED = 'b_arc';
/** The unlisted base's files in the data: its own (`b_arc.*`) and its moons' (`b_arc_<n>.*`). */
const isUnlisted = (n: string) => n.toLowerCase().startsWith(`${UNLISTED}.`) || n.toLowerCase().startsWith(`${UNLISTED}_`);

/** The folder's top-level files, as the server sees them before the served set narrows them. */
function topLevel(): string[] {
  return fs
    .readdirSync(dataDir, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name !== 'index.json')
    .map((e) => e.name)
    .sort();
}

let server: http.Server | undefined;
let base = '';

/** GET a raw path on the test server: status, body text and content type. */
async function get(p: string): Promise<{ status: number; body: string; type: string | null }> {
  const r = await fetch(`${base}${p}`);
  return { status: r.status, body: await r.text(), type: r.headers.get('content-type') };
}

describe.skipIf(!dataDir)('served set, real data (MBAACC_DATA)', () => {
  beforeAll(async () => {
    const handler = dataMiddleware(dataDir); // the list in site-shared/characters.ts
    server = http.createServer((req, res) => handler(req, res, () => {
      res.statusCode = 599;
      res.end('next() called');
    }));
    await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    if (server) await new Promise<void>((r) => server!.close(() => r()));
  });

  it(`precondition: the data has ${UNLISTED}.HA6, .cg and .pal, and the list has no line for ${UNLISTED}`, () => {
    const names = topLevel().map((n) => n.toLowerCase());
    for (const ext of ['ha6', 'cg', 'pal']) expect(names).toContain(`${UNLISTED}.${ext}`);
    expect(CHARACTERS.map((c) => c.base.toLowerCase())).not.toContain(UNLISTED);
  });

  it(`index.json lists none of ${UNLISTED}'s files, and each is answered as a missing file is`, async () => {
    const index = await get('/__data/index.json');
    expect(index.status).toBe(200);
    const listed = JSON.parse(index.body) as string[];
    expect(listed.filter(isUnlisted)).toEqual([]);

    const own = topLevel().filter(isUnlisted);
    expect(own.length).toBeGreaterThanOrEqual(3);
    const missing = await get('/__data/no_such_file.HA6');
    expect(missing.status).toBe(404);
    for (const n of own) {
      const r = await get(`/__data/${encodeURIComponent(n)}`);
      expect({ status: r.status, body: r.body, type: r.type }, n).toEqual(missing);
    }
  });

  it(`the copy (the served set, servedSet) leaves ${UNLISTED}'s files out`, () => {
    expect(servedSet(dataDir).filter(isUnlisted)).toEqual([]);
  });

  it(
    'every listed character the data has is offered with the same moons as before, and loads every file it needs through the page’s own data source',
    async () => {
      const src = httpSource(`${base}/__data`);
      const served = await src.list();
      const all = topLevel();
      const offered = offeredCharacters(served, CHARACTERS).characters;
      // The same characters and moons as the unfiltered folder gives: all three moons where the data has them.
      expect(offered).toEqual(offeredCharacters(all, CHARACTERS).characters);
      expect(offered.length).toBeGreaterThan(0);
      for (const c of offered) {
        for (const v of c.variants) {
          const manifest = parseManifest(await src.read(v.manifest));
          const files = resolveFiles(manifest, c.base, served);
          expect(files.missing, v.manifest).toEqual([]);
          for (const n of [...files.layers, files.cg, files.pal]) {
            if (!n) continue;
            const buf = await src.read(n);
            expect(buf.byteLength, n).toBe(fs.statSync(`${dataDir}/${n}`).size);
          }
        }
      }
    },
    LONG,
  );

  it(`?char=${UNLISTED} opens the default character, with a console note naming it`, async () => {
    const offered = offeredCharacters(await httpSource(`${base}/__data`).list(), CHARACTERS).characters;
    const { entry, note } = firstCharacter(offered, UNLISTED);
    expect(entry).toBeDefined();
    expect(entry).toBe(firstCharacter(offered, null).entry);
    expect(note).toContain(`?char=${UNLISTED}`);
  });
});
