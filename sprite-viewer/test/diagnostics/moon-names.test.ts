// 2026-11-21 measurement behind docs/design/2026-11-21-viewer-fixes-and-editor.md §Per-moon
// names: does one pattern id mean a different move in different moons? Proxy: the game's own
// pattern name. For every roster character, compose each moon with the product code (manifest →
// layers → parseHa6 → composeLayers) and compare the names each moon gives to the same id.
// Not an acceptance test: it asserts nothing and is outside `npm test` and `npm run test:data`.
// Run on demand:
//   MBAACC_DATA=<extracted data folder> npx vitest run test/diagnostics/moon-names.test.ts
// Read-only over MBAACC_DATA.
import * as fs from 'node:fs';
import { describe, it } from 'vitest';
import { buildRoster, resolveFiles } from '../../src/data/roster';
import { composeLayers } from '../../src/formats/compose';
import { parseHa6 } from '../../src/formats/ha6';
import { parseManifest } from '../../src/formats/manifest';
import { readFile, resolveDataDir } from '../helpers/data';

const dataDir = resolveDataDir();

describe.skipIf(!dataDir)('per-moon pattern names', () => {
  it('measures name agreement across moons', () => {
    const names = fs.readdirSync(dataDir).sort();
    const roster = buildRoster(names);
    let chars = 0;
    let shared = 0; // ids present (with frames) in 2+ moons
    let namedShared = 0; // of those, named in 2+ moons
    let differ = 0; // of those, with 2+ distinct non-empty names
    const examples: string[] = [];
    const perChar: string[] = [];
    for (const entry of [...roster.main, ...roster.special]) {
      if (entry.variants.length < 2) continue;
      chars++;
      const byId = new Map<number, Map<number, string>>(); // id → moon → name
      for (const v of entry.variants) {
        const manifest = parseManifest(readFile(dataDir, v.manifest));
        const files = resolveFiles(manifest, entry.display, names);
        if (files.missing.length) continue;
        const composed = composeLayers(files.layers.map((n) => ({ name: n, data: parseHa6(readFile(dataDir, n)) })));
        for (const p of composed.patterns) {
          const m = byId.get(p.id) ?? new Map<number, string>();
          m.set(v.index, p.name);
          byId.set(p.id, m);
        }
      }
      let charDiffer = 0;
      for (const [id, moons] of byId) {
        if (moons.size < 2) continue;
        shared++;
        const nonEmpty = [...moons.values()].filter((n) => n);
        if (nonEmpty.length < 2) continue;
        namedShared++;
        const distinct = new Set(nonEmpty);
        if (distinct.size > 1) {
          differ++;
          charDiffer++;
          if (examples.length < 25) examples.push(`${entry.key} ${id}: ${[...moons].map(([m, n]) => `${m}=${n || '∅'}`).join(' | ')}`);
        }
      }
      perChar.push(`${entry.key}: ${charDiffer}`);
    }
    const out = [
      `characters with 2+ moons: ${chars}`,
      `ids with frames in 2+ moons: ${shared}`,
      `  named in 2+ moons: ${namedShared}`,
      `  with differing names: ${differ}`,
      `per character (differing): ${perChar.join(', ')}`,
      'examples:',
      ...examples.map((e) => `  ${e}`),
    ];
    process.stdout.write(`${out.join('\n')}\n`);
  });
});
