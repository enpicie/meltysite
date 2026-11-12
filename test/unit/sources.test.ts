// S5 T7 (docs/checks/phase-1-test-spec.md, "Tests to write now"; ruling 57 as amended for S5):
// the swappable data sources of doc §Data source. "Case-insensitive lookup is required" (F11),
// non-2xx and network failures reject (S1), listed names are readable (Q2-3), and the duplicate
// tie-break is shallowest-then-first with a warning (ruling 11, S2). No real network, no game data.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { directorySource } from '../../src/data/directorySource';
import { httpSource } from '../../src/data/httpSource';

// ---------------------------------------------------------------------------
// httpSource with a stubbed fetch
// ---------------------------------------------------------------------------

type Route = () => Response | Promise<Response>;

/** The URL string of a fetch input, whatever form the caller passes. */
function urlOf(input: unknown): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  if (input && typeof input === 'object' && 'url' in input) return String((input as { url: unknown }).url);
  return String(input);
}

/**
 * Stubs globalThis.fetch with `routes` (keyed by the exact requested URL) and returns the list
 * of URLs requested, in order. An unrouted URL answers 404.
 */
function stubFetch(routes: Record<string, Route>): string[] {
  const seen: string[] = [];
  vi.stubGlobal('fetch', async (input: unknown) => {
    const url = urlOf(input);
    seen.push(url);
    const route = routes[url];
    return route ? route() : new Response('not found', { status: 404 });
  });
  return seen;
}

const INDEX_OK: Route = () =>
  new Response(JSON.stringify(['akiha.HA6', 'akiha.cg']), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
const HA6_OK: Route = () => new Response(new Uint8Array([1, 2, 3]), { status: 200 });

const indexFetches = (seen: string[]) => seen.filter((u) => u.endsWith('index.json')).length;

async function rejection(p: Promise<unknown>): Promise<unknown> {
  try {
    await p;
  } catch (e) {
    return e;
  }
  throw new Error('expected the promise to reject');
}

describe("S5 T7 httpSource('/__data') (F11, S1; doc §Data source)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("T7a (F11): read('AKIHA.ha6') resolves to the bytes [1,2,3] and requests exactly /__data/akiha.HA6", async () => {
    const seen = stubFetch({ '/__data/index.json': INDEX_OK, '/__data/akiha.HA6': HA6_OK });
    const buf = await httpSource('/__data').read('AKIHA.ha6');
    expect(buf).toBeInstanceOf(ArrayBuffer);
    expect([...new Uint8Array(buf)]).toEqual([1, 2, 3]);
    expect(seen).toContain('/__data/akiha.HA6');
  });

  it("T7b (F11): read('nope.cg') rejects with 'Not found: nope.cg' and never requests nope.cg", async () => {
    const seen = stubFetch({ '/__data/index.json': INDEX_OK, '/__data/akiha.HA6': HA6_OK });
    const e = await rejection(httpSource('/__data').read('nope.cg'));
    expect(e).toBeInstanceOf(Error);
    expect((e as Error).message).toContain('Not found: nope.cg');
    expect(seen.some((u) => u.toLowerCase().includes('nope'))).toBe(false);
  });

  it('T7c (F11): across two reads, index.json is fetched once', async () => {
    const seen = stubFetch({ '/__data/index.json': INDEX_OK, '/__data/akiha.HA6': HA6_OK });
    const src = httpSource('/__data');
    await src.read('AKIHA.ha6');
    await src.read('akiha.HA6');
    expect(indexFetches(seen)).toBe(1);
  });

  it("T7d (S1): akiha.cg answering 500 makes read('akiha.cg') reject with a message containing 500", async () => {
    stubFetch({
      '/__data/index.json': INDEX_OK,
      '/__data/akiha.cg': () => new Response('server error', { status: 500 }),
    });
    const e = await rejection(httpSource('/__data').read('akiha.cg'));
    expect(e).toBeInstanceOf(Error);
    expect((e as Error).message).toContain('500');
  });

  it("T7e (S1): fetch rejecting for akiha.cg makes read('akiha.cg') reject", async () => {
    stubFetch({
      '/__data/index.json': INDEX_OK,
      '/__data/akiha.cg': () => Promise.reject(new TypeError('network down')),
    });
    await rejection(httpSource('/__data').read('akiha.cg')); // throws unless it rejects
  });

  it('T7f (F7, S1): a fresh source whose index.json answers 200 text/html (the SPA fallback) rejects list()', async () => {
    stubFetch({
      '/__data/index.json': () =>
        new Response('<!doctype html><html><body>app</body></html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        }),
    });
    await rejection(httpSource('/__data').list()); // throws unless it rejects
  });

  it("T7g: label === 'Dev server'", () => {
    stubFetch({});
    expect(httpSource('/__data').label).toBe('Dev server');
  });
});

// ---------------------------------------------------------------------------
// directorySource over a fake folder pick
// ---------------------------------------------------------------------------

/** A File whose webkitRelativePath is `rel` (as an <input webkitdirectory> pick gives it). */
function pickedFile(rel: string, bytes: number[]): File {
  const f = new File([new Uint8Array(bytes)], rel.slice(rel.lastIndexOf('/') + 1));
  Object.defineProperty(f, 'webkitRelativePath', { value: rel });
  return f;
}

const picked = (): File[] => [
  pickedFile('data/akiha.HA6', [1]),
  pickedFile('data/sub/AKIHA.ha6', [2]),
  pickedFile('data/akiha.cg', [3]),
];

describe('S5 T7 directorySource(files) (F11, Q2-3, S2 tie-break; doc §Data source, ruling 11)', () => {
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warn.mockRestore();
  });

  it("T7h (F11, S2): read('Akiha.Ha6') resolves to [1] (the shallowest of the two case-variant duplicates wins)", async () => {
    const buf = await directorySource(picked()).read('Akiha.Ha6');
    expect([...new Uint8Array(buf)]).toEqual([1]);
  });

  it('T7i (S2): console.warn is called at least once for the duplicate', async () => {
    const src = directorySource(picked());
    await src.list();
    await src.read('Akiha.Ha6');
    expect(warn).toHaveBeenCalled();
  });

  it("T7j: label === 'Folder: data'", () => {
    expect(directorySource(picked()).label).toBe('Folder: data');
  });

  it("T7k (F11): read('missing.pal') rejects with 'Not found: missing.pal'", async () => {
    const e = await rejection(directorySource(picked()).read('missing.pal'));
    expect(e).toBeInstanceOf(Error);
    expect((e as Error).message).toContain('Not found: missing.pal');
  });

  it('T7l (Q2-3): every name list() returns resolves with read()', async () => {
    const src = directorySource(picked());
    const names = await src.list();
    expect(names.length).toBeGreaterThan(0); // guard: an empty listing would pass vacuously
    for (const name of names) {
      await expect(src.read(name), name).resolves.toBeInstanceOf(ArrayBuffer);
    }
  });
});

// Phase 2 (docs/design/phase-2-poc.md §DataSource, D3; test plan 1): listTopLevel() — the roster
// is built from top-level names only, so old/ copies picked up by the folder picker never add a
// character whose files can't resolve.
describe('Phase 2 listTopLevel() (D3)', () => {
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warn.mockRestore();
    vi.unstubAllGlobals();
  });

  it('directorySource: only files directly inside the picked folder; nested files are excluded', async () => {
    const src = directorySource([
      pickedFile('data/akiha_0.txt', [1]),
      pickedFile('data/akiha.HA6', [2]),
      pickedFile('data/old/b_arc_0.txt', [3]),
      pickedFile('data/_csel/csel_akiha.txt', [4]),
      pickedFile('data/old/deeper/x.HA6', [5]),
    ]);
    expect((await src.listTopLevel()).sort()).toEqual(['akiha.HA6', 'akiha_0.txt']);
    // list() keeps its phase 1 behavior: any depth.
    expect((await src.list()).sort()).toEqual(['akiha.HA6', 'akiha_0.txt', 'b_arc_0.txt', 'csel_akiha.txt', 'x.HA6']);
  });

  it('directorySource: every top-level name reads its own top-level file even when a nested duplicate exists', async () => {
    const src = directorySource([pickedFile('data/old/akiha_0.txt', [9]), pickedFile('data/akiha_0.txt', [1])]);
    expect(await src.listTopLevel()).toEqual(['akiha_0.txt']);
    expect([...new Uint8Array(await src.read('akiha_0.txt'))]).toEqual([1]);
  });

  it('directorySource: a flat selection (no folder part) falls back to all files', async () => {
    const flat = [new File([new Uint8Array([1])], 'akiha_0.txt'), new File([new Uint8Array([2])], 'akiha.HA6')];
    expect((await directorySource(flat).listTopLevel()).sort()).toEqual(['akiha.HA6', 'akiha_0.txt']);
  });

  it('directorySource: listTopLevel() reads nothing (no File.arrayBuffer call)', async () => {
    const f = pickedFile('data/akiha_0.txt', [1]);
    const spy = vi.spyOn(f, 'arrayBuffer');
    await directorySource([f]).listTopLevel();
    expect(spy).not.toHaveBeenCalled();
  });

  it('httpSource: listTopLevel() equals list() and shares its single index.json fetch', async () => {
    const seen = stubFetch({ '/__data/index.json': INDEX_OK });
    const src = httpSource('/__data');
    const top = await src.listTopLevel();
    expect(top).toEqual(await src.list());
    expect(top).toEqual(['akiha.HA6', 'akiha.cg']);
    expect(indexFetches(seen)).toBe(1);
  });
});
