// HTTP data source: base URL + index.json (doc §Data source; rulings 12, 13, 18).
import type { DataSource } from './DataSource';

/**
 * list() fetches `${baseUrl}/index.json` once and caches it; it rejects unless the response is
 * ok, has a JSON content type and parses to an array of strings. read() resolves the name
 * case-insensitively against that list (rejecting without fetching when absent), fetches the
 * exact listed name and rejects on any non-2xx response. No retries.
 */
export function httpSource(baseUrl: string, label = 'Dev server'): DataSource {
  const base = baseUrl.replace(/\/+$/, '');
  let names: Promise<string[]> | null = null;

  const list = (): Promise<string[]> => {
    names ??= (async () => {
      const res = await fetch(`${base}/index.json`);
      if (!res.ok) throw new Error(`HTTP ${res.status} for index.json (${label})`);
      if (!/\bjson\b/i.test(res.headers.get('content-type') ?? '')) {
        throw new Error(`index.json is not JSON (${label})`);
      }
      const data: unknown = await res.json();
      if (!Array.isArray(data) || !data.every((n) => typeof n === 'string')) {
        throw new Error(`index.json is not an array of names (${label})`);
      }
      return data as string[];
    })();
    return names;
  };

  return {
    label,
    list,
    // The dev middleware's index lists the top level only, so this is list() (phase 2, D3).
    listTopLevel: list,
    async read(name: string) {
      const lower = name.toLowerCase();
      const exact = (await list()).find((n) => n.toLowerCase() === lower);
      if (!exact) throw new Error(`Not found: ${name} (${label})`);
      const res = await fetch(`${base}/${encodeURIComponent(exact)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${exact} (${label})`);
      return res.arrayBuffer();
    },
  };
}
