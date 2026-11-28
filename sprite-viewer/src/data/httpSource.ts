// HTTP data source: base URL + index.json (doc §Data source; rulings 12, 13, 18).
import type { DataSource } from './DataSource';

/**
 * The built page's data URL (dispatch 2026-11-24 §B2): VITE_DATA_URL when it was set at build
 * time, else `data` under the page's base, i.e. /sprite-viewer/data on the site. The dev server
 * uses /__data instead.
 */
export function siteDataUrl(env: { VITE_DATA_URL?: string; BASE_URL: string }): string {
  return env.VITE_DATA_URL?.trim() || `${env.BASE_URL.replace(/\/*$/, '/')}data`;
}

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
    // The dev middleware's index.json, like the site copy's, lists the served set only: the data
    // folder's top-level files a listed character reads (servedSet in vite.config.ts; 2026-11-27).
    list,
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
