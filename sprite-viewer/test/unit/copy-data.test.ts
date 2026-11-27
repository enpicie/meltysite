// The one-time data copy (scripts/copy-data.ts, dispatch 2026-11-24 §C) and the built page's
// data URL (src/data/httpSource.ts siteDataUrl, §B2). A made-up data folder in the OS temp dir;
// no game data. Since 2026-11-27 (dispatch, unlisted data not served) the copy holds the served
// set only: what the characters in the list read (servedSet), here a made-up list.
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
import { copyData } from '../../scripts/copy-data';
import { siteDataUrl } from '../../src/data/httpSource';
import { servedSet } from '../../vite.config';

const made: string[] = [];
function tmp(): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'copy-data-'));
  made.push(d);
  return d;
}
afterEach(() => {
  for (const d of made.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

/** A moon manifest: its layers ([DataFile]) and its .cg ([BmpcutFile]). */
function moon(layers: string[], cg: string): string {
  const files = (xs: string[]) => [`FileNum=${xs.length}`, ...xs.map((f, i) => `File${String(i).padStart(2, '0')}=${f}`)];
  return ['[DataFile]', ...files(layers), '[BmpcutFile]', ...files([cg]), ''].join('\r\n');
}

/** The made-up list: akiha and arc are listed; boss isn't. */
const LIST = [
  { base: 'akiha', name: 'Akiha' },
  { base: 'arc', name: 'Arc' },
];

/**
 * A data folder: what the listed characters read, an unlisted base's files, files no manifest
 * names (non-manifest .txt included), a subfolder and a stray index.json.
 */
function dataFolder(): string {
  const d = tmp();
  const files: Record<string, string> = {
    'akiha.HA6': 'ha6',
    'akiha.cg': 'cg',
    'akiha.pal': 'pal',
    'akiha_0.txt': moon(['akiha.HA6'], 'akiha.cg'),
    'ARC_1.TXT': moon(['arc.ha6'], 'ARC.cg'), // upper-case extension; names in another case
    'ARC.HA6': 'arc ha6',
    'arc.CG': 'arc cg',
    'boss.HA6': 'unlisted',
    'boss.cg': 'unlisted',
    'boss.pal': 'unlisted',
    'boss_9.txt': moon(['boss.HA6'], 'boss.cg'),
    'akiha_SeList.txt': 'a .txt that is not a manifest',
    'akiha_0_c.txt': 'a .txt that is not a manifest',
    '_type.txt': 'a .txt that is not a manifest',
    'ARC.PAL': 'upper-case extension',
    'AKIHA.wmt': 'not read',
    'akiha.lst': 'not read',
    'index.json': '["stale"]',
    'bad name.cg': 'fails the name rule',
  };
  for (const [n, body] of Object.entries(files)) fs.writeFileSync(path.join(d, n), body);
  fs.mkdirSync(path.join(d, 'old'));
  fs.writeFileSync(path.join(d, 'old', 'akiha.HA6'), 'nested');
  return d;
}

describe('copyData', () => {
  it("copies the listed characters' manifests and the .HA6, .cg and .pal files they read, and writes their index.json", async () => {
    const src = dataFolder();
    const out = path.join(tmp(), 'upload');
    const before = fs.readdirSync(src).sort();
    const { names, bytes } = await copyData(src, out, LIST);

    const want = ['ARC.HA6', 'ARC.PAL', 'ARC_1.TXT', 'akiha.HA6', 'akiha.cg', 'akiha.pal', 'akiha_0.txt', 'arc.CG'];
    expect(names).toEqual(want);
    expect(names).toEqual(servedSet(src, LIST)); // the same set the dev server serves
    for (const n of ['akiha_SeList.txt', 'akiha_0_c.txt', '_type.txt']) expect(names, n).not.toContain(n);
    for (const n of ['boss.HA6', 'boss.cg', 'boss.pal', 'boss_9.txt']) expect(names, n).not.toContain(n); // unlisted
    expect(JSON.parse(fs.readFileSync(path.join(out, 'index.json'), 'utf8'))).toEqual(want);
    expect(fs.readdirSync(out).sort()).toEqual([...want, 'index.json'].sort());
    expect(fs.readFileSync(path.join(out, 'akiha.HA6'), 'utf8')).toBe('ha6');
    const total = fs.readdirSync(out).reduce((n, f) => n + fs.statSync(path.join(out, f)).size, 0);
    expect(bytes).toBe(total);
    // the data folder is only read
    expect(fs.readdirSync(src).sort()).toEqual(before);
  });

  it('runs under plain node (npm run data:copy): with no folder it prints the usage and exits 1', () => {
    const script = path.resolve(import.meta.dirname, '../../scripts/copy-data.ts');
    const r = spawnSync(process.execPath, [script], { encoding: 'utf8' });
    // Not anchored: older Node 22 prints a type-stripping ExperimentalWarning to stderr first.
    expect(r.stderr).toMatch(/Usage: npm run data:copy/);
    expect(r.status).toBe(1);
  });

  it('refuses an output folder that is not empty', async () => {
    const out = tmp();
    fs.writeFileSync(path.join(out, 'x'), 'x');
    await expect(copyData(dataFolder(), out, LIST)).rejects.toThrow(/not empty/);
  });

  it('refuses an output folder inside the data folder', async () => {
    const src = dataFolder();
    await expect(copyData(src, path.join(src, 'upload'), LIST)).rejects.toThrow(/outside the data folder/);
    expect(fs.existsSync(path.join(src, 'upload'))).toBe(false);
  });
});

describe('siteDataUrl', () => {
  it('is data under the page base by default', () => {
    expect(siteDataUrl({ BASE_URL: '/sprite-viewer/' })).toBe('/sprite-viewer/data');
    expect(siteDataUrl({ BASE_URL: '/' })).toBe('/data');
  });

  it('is VITE_DATA_URL when that is set', () => {
    expect(siteDataUrl({ BASE_URL: '/sprite-viewer/', VITE_DATA_URL: 'https://cdn.example/d' })).toBe('https://cdn.example/d');
    expect(siteDataUrl({ BASE_URL: '/sprite-viewer/', VITE_DATA_URL: '  ' })).toBe('/sprite-viewer/data');
  });
});
