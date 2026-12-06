// The palette cycle (Shift+Right / Shift+Left): the cycle over the real .pal files, comparing
// palettes as drawn, so identical palettes count as one. The expectations are measured from
// the game's files: 44 files × 64 palettes; 43 files × 36, hermes.pal × 1; and the slot-36 case
// (stored: 37 distinct over 64; drawn: 0–35 over all 64). A mismatch means the measurement or
// the code is wrong, so never adjust it away. Skipped with MBAACC_DATA unset. Game files are
// only listed and read.
import { describe, expect, it } from 'vitest';
import { paletteCycle, parsePal } from '../../src/formats/pal';
import { listByExt, readFile, resolveDataDir } from '../helpers/data';

const dataDir = resolveDataDir();
if (!dataDir) process.stdout.write('MBAACC_DATA is unset; the palette data tests are skipped.\n');

const range = (n: number) => Array.from({ length: n }, (_, p) => p);

describe.skipIf(!dataDir)('palette cycle over every .pal', () => {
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
