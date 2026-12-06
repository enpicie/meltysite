// The data source: case-insensitive lookup is required, and non-2xx and network failures
// reject. No real network, no game data.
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

describe("httpSource('/__data')", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("read('AKIHA.ha6') resolves to the bytes [1,2,3] and requests exactly /__data/akiha.HA6", async () => {
    const seen = stubFetch({ '/__data/index.json': INDEX_OK, '/__data/akiha.HA6': HA6_OK });
    const buf = await httpSource('/__data').read('AKIHA.ha6');
    expect(buf).toBeInstanceOf(ArrayBuffer);
    expect([...new Uint8Array(buf)]).toEqual([1, 2, 3]);
    expect(seen).toContain('/__data/akiha.HA6');
  });

  it("read('nope.cg') rejects with 'Not found: nope.cg' and never requests nope.cg", async () => {
    const seen = stubFetch({ '/__data/index.json': INDEX_OK, '/__data/akiha.HA6': HA6_OK });
    const e = await rejection(httpSource('/__data').read('nope.cg'));
    expect(e).toBeInstanceOf(Error);
    expect((e as Error).message).toContain('Not found: nope.cg');
    expect(seen.some((u) => u.toLowerCase().includes('nope'))).toBe(false);
  });

  it('across two reads, index.json is fetched once', async () => {
    const seen = stubFetch({ '/__data/index.json': INDEX_OK, '/__data/akiha.HA6': HA6_OK });
    const src = httpSource('/__data');
    await src.read('AKIHA.ha6');
    await src.read('akiha.HA6');
    expect(indexFetches(seen)).toBe(1);
  });

  it("akiha.cg answering 500 makes read('akiha.cg') reject with a message containing 500", async () => {
    stubFetch({
      '/__data/index.json': INDEX_OK,
      '/__data/akiha.cg': () => new Response('server error', { status: 500 }),
    });
    const e = await rejection(httpSource('/__data').read('akiha.cg'));
    expect(e).toBeInstanceOf(Error);
    expect((e as Error).message).toContain('500');
  });

  it("fetch rejecting for akiha.cg makes read('akiha.cg') reject", async () => {
    stubFetch({
      '/__data/index.json': INDEX_OK,
      '/__data/akiha.cg': () => Promise.reject(new TypeError('network down')),
    });
    await rejection(httpSource('/__data').read('akiha.cg')); // throws unless it rejects
  });

  it('a fresh source whose index.json answers 200 text/html (the SPA fallback) rejects list()', async () => {
    stubFetch({
      '/__data/index.json': () =>
        new Response('<!doctype html><html><body>app</body></html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        }),
    });
    await rejection(httpSource('/__data').list()); // throws unless it rejects
  });

  it("label === 'Dev server'", () => {
    stubFetch({});
    expect(httpSource('/__data').label).toBe('Dev server');
  });
});

// list() gives the top-level names the roster is built from.
describe('list()', () => {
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

  it('the source has one listing method, list()', () => {
    expect(Object.keys(httpSource('/__data')).sort()).toEqual(['label', 'list', 'read']);
  });
});
