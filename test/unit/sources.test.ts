// S5 T7 (docs/checks/phase-1-test-spec.md, "Tests to write now"; ruling 57 as amended for S5):
// the data source of doc §Data source. "Case-insensitive lookup is required" (F11), and non-2xx
// and network failures reject (S1). No real network, no game data. The folder-picker source and
// its tests (T7h–T7l, listTopLevel cases) went with the picker (dispatch 2026-11-22), and
// listTopLevel() itself was merged into list() (dispatch 2026-11-23).
import { afterEach, describe, expect, it, vi } from 'vitest';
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

// Phase 2 (docs/design/phase-2-poc.md §DataSource, D3; test plan 1): list() gives the top-level
// names the roster is built from (it was also listTopLevel() until dispatch 2026-11-23 merged them).
describe('Phase 2 list() (D3)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("httpSource: list() resolves to index.json's names and caches them: one index.json fetch", async () => {
    const seen = stubFetch({ '/__data/index.json': INDEX_OK });
    const src = httpSource('/__data');
    const names = await src.list();
    expect(names).toEqual(['akiha.HA6', 'akiha.cg']);
    expect(await src.list()).toEqual(names);
    expect(indexFetches(seen)).toBe(1);
  });

  it('the source has one listing method, list() (listTopLevel() merged into it)', () => {
    expect(Object.keys(httpSource('/__data')).sort()).toEqual(['label', 'list', 'read']);
  });
});
