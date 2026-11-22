// Tab cycles palettes (docs/dispatch/2026-11-22-tab-palettes.md, requirement 2): the cycle over the
// real .pal files. Expected values are the controller's measurements in the dispatch ("36 for 43
// characters and 2 for hermes"); a mismatch means the dispatch or the code is wrong, so report it,
// never adjust it away. Skipped with MBAACC_DATA unset. Game files are only listed and read.
import { describe, expect, it } from 'vitest';
import { paletteCycle, parsePal } from '../../src/formats/pal';
import { listByExt, readFile, resolveDataDir } from '../helpers/data';

const dataDir = resolveDataDir();
if (!dataDir) process.stdout.write('MBAACC_DATA is unset; the palette data tests are skipped.\n');

const range = (n: number) => Array.from({ length: n }, (_, p) => p);

describe.skipIf(!dataDir)('palette cycle over every .pal (dispatch 2026-11-22)', () => {
  const files = dataDir ? listByExt(dataDir, '.pal') : [];

  it('44 .pal files, each holding 64 palettes', () => {
    expect(files).toHaveLength(44);
    for (const f of files) expect(parsePal(readFile(dataDir, f)), f).toHaveLength(64);
  });

  it('43 characters cycle 36 palettes (slots 0–35); hermes cycles 2 (slots 0 and 1)', () => {
    const counts = new Map(files.map((f) => [f.toLowerCase(), paletteCycle(readFile(dataDir, f))]));
    expect(counts.get('hermes.pal')).toEqual([0, 1]);
    const others = [...counts].filter(([f]) => f !== 'hermes.pal');
    expect(others).toHaveLength(43);
    for (const [f, slots] of others) expect(slots, f).toEqual(range(36));
    process.stdout.write(`palette cycle: ${others.length} files × 36, hermes.pal × ${counts.get('hermes.pal')?.length}\n`);
  });

  it('slot 36 is distinct and 37–63 copy it (why the window stops at 35: 36 would be the 37th)', () => {
    for (const f of files.filter((n) => n.toLowerCase() !== 'hermes.pal')) {
      expect(paletteCycle(readFile(dataDir, f), 64), f).toEqual(range(37));
    }
  });
});
