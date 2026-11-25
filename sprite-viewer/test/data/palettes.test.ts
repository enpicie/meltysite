// The palette cycle (Shift+Right / Shift+Left since 2026-11-24; Tab before, per
// docs/dispatch/2026-11-22-tab-palettes.md, requirement 2): the cycle over the
// real .pal files, comparing palettes as drawn (docs/dispatch/2026-11-22-palette-dedupe-and-dead-code.md,
// Noah's ruling: "if theyre identical, count them as 1"). Whose measurement each expectation is:
// the 44 files × 64 palettes are the controller's (docs/dispatch/2026-11-22-tab-palettes.md), and
// "43 files × 36, hermes.pal × 1" is the controller's in the dedupe dispatch; the slot-36 case (stored: 37 distinct over 64; drawn: 0–35 over all 64) is the
// builder's, reported in docs/build-records/2026-11-22-palette-dedupe-report.md and re-measured by
// the auditor. A mismatch means that source or the code is wrong, so report it, never adjust it
// away. Skipped with MBAACC_DATA unset. Game files are only listed and read.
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

  it('43 characters cycle 36 palettes (slots 0–35); hermes cycles 1 (slot 0)', () => {
    const counts = new Map(files.map((f) => [f.toLowerCase(), paletteCycle(parsePal(readFile(dataDir, f)))]));
    expect(counts.get('hermes.pal')).toEqual([0]);
    const others = [...counts].filter(([f]) => f !== 'hermes.pal');
    expect(others).toHaveLength(43);
    for (const [f, slots] of others) expect(slots, f).toEqual(range(36));
    process.stdout.write(`palette cycle: ${others.length} files × 36, hermes.pal × ${counts.get('hermes.pal')?.length}\n`);
  });

  it('stored, slot 36 is distinct and 37–63 copy it; drawn, it differs from 35 only at entry 0, so all 64 draw as 36', () => {
    // Stored bytes (why the window stops at 35: slot 36 would be the 37th distinct one in the file).
    const storedDistinct = (buf: ArrayBuffer): number[] => {
      const words = (p: number) => new Uint32Array(buf, 4 + p * 1024, 256);
      const kept: number[] = [];
      for (let p = 0; p < 64; p++) if (!kept.some((q) => words(q).every((v, i) => v === words(p)[i]))) kept.push(p);
      return kept;
    };
    for (const f of files.filter((n) => n.toLowerCase() !== 'hermes.pal')) {
      const buf = readFile(dataDir, f);
      expect(storedDistinct(buf), f).toEqual(range(37));
      // As drawn (entry 0 is always transparent), slot 36 is slot 35, so the window doesn't change the count.
      expect(paletteCycle(parsePal(buf), 64), f).toEqual(range(36));
    }
  });
});
