// Data tests: docs/design/phase-1.md §Acceptance 2 (corpus check) and 3 (golden values).
// Run with `npm run test:data`. Every expected value below is copied from docs/formats or the
// design doc verbatim; a mismatch means the spec or the code is wrong, so report it, don't
// adjust the expectation (§Acceptance 2). With MBAACC_DATA unset or empty, every test is
// reported as skipped and the command exits 0 (S1 ruling 56). Game files are only read.
import { describe, expect, it } from 'vitest';
import { parseCg, type CgDecoded } from '../../src/formats/cg';
import { Ha6Stats, parseHa6, type Box, type CharacterData, type Frame } from '../../src/formats/ha6';
import { parsePal } from '../../src/formats/pal';
import { listByExt, readCi, readFile, resolveDataDir } from '../helpers/data';

const dataDir = resolveDataDir();
// Written to stdout directly: Vitest drops console output collected from a file whose tests are all skipped.
if (!dataDir) process.stdout.write('MBAACC_DATA is unset; the data tests are skipped.\n');

const LONG = 300_000;

function frameOf(cd: CharacterData, patternId: number, frameIndex: number): Frame {
  const p = cd.patterns.find((q) => q.id === patternId);
  if (!p) throw new Error(`pattern ${patternId} missing`);
  const f = p.frames[frameIndex];
  if (!f) throw new Error(`pattern ${patternId} has ${p.frames.length} frames, no frame ${frameIndex}`);
  return f;
}

function sortedBoxes(f: Frame): [number, Box][] {
  return [...f.boxes].sort((a, b) => a[0] - b[0]);
}

function addStats(into: Ha6Stats, s: Ha6Stats): void {
  for (const [t, n] of Object.entries(s.tagCounts)) into.tagCounts[t] = (into.tagCounts[t] ?? 0) + n;
  into.inlineBoxes += s.inlineBoxes;
  into.boxReferences += s.boxReferences;
  into.slotsEndedByPend += s.slotsEndedByPend;
  into.slotsEndedImplicitly += s.slotsEndedImplicitly;
  into.nonEmptyWithoutPtt2 += s.nonEmptyWithoutPtt2;
}

/** Ruling 29/30 measurement line for the handoff. */
function describeStats(label: string, s: Ha6Stats, nonEmpty?: number): string {
  return (
    `[ruling 29/30] ${label}: PSTR ${s.tagCounts.PSTR ?? 0} · PEND ${s.tagCounts.PEND ?? 0} · ` +
    `slots ended by PEND ${s.slotsEndedByPend} · ended implicitly ${s.slotsEndedImplicitly} · ` +
    `non-empty without PTT2 ${s.nonEmptyWithoutPtt2}` +
    (nonEmpty === undefined ? '' : ` · non-empty ${nonEmpty}`)
  );
}

describe.skipIf(!dataDir)('Acceptance 2: corpus check', () => {
  it('every .HA6 parses to exactly its end with no unknown tag (272 files; ha6.md §Tag stream)', { timeout: LONG }, () => {
    const files = listByExt(dataDir, '.ha6');
    expect(files.length).toBe(272);
    const total = new Ha6Stats();
    const failures: string[] = [];
    for (const name of files) {
      const stats = new Ha6Stats();
      try {
        parseHa6(readFile(dataDir, name), stats);
        addStats(total, stats);
        // S2-13 invariant: every PSTR's slot is ended exactly once, by PEND or implicitly.
        const pstr = stats.tagCounts.PSTR ?? 0;
        const ended = stats.slotsEndedByPend + stats.slotsEndedImplicitly;
        if (ended !== pstr) failures.push(`${name}: slots ended ${ended} ≠ PSTR ${pstr}`);
      } catch (e) {
        failures.push(`${name}: ${(e as Error).message}`);
      }
    }
    console.log(describeStats(`corpus (${files.length - failures.length} parsed)`, total));
    expect(failures).toEqual([]);
  });

  it('every .cg has its align table end at end of file (39 files; cg.md §Header)', { timeout: LONG }, () => {
    const files = listByExt(dataDir, '.cg');
    expect(files.length).toBe(39);
    const failures: string[] = [];
    for (const name of files) {
      try {
        const buf = readFile(dataDir, name);
        const cg = parseCg(buf);
        if (cg.alignTableEnd !== cg.byteLength) {
          failures.push(`${name}: align table ends at ${cg.alignTableEnd}, file is ${cg.byteLength}`);
        }
        // S2-12: an anchor independent of the implementation, from the raw header bytes
        // (cg.md §Header: align-table offset u32 @ 0x4F24, align count H[2] u32 @ 0x201C).
        const raw = new DataView(buf);
        const rawEnd = raw.getUint32(0x4f24, true) + raw.getUint32(0x201c, true) * 24;
        if (rawEnd !== buf.byteLength) failures.push(`${name}: raw align table end ${rawEnd}, file is ${buf.byteLength}`);
        if (cg.alignTableEnd !== rawEnd) failures.push(`${name}: alignTableEnd ${cg.alignTableEnd} ≠ raw ${rawEnd}`);
      } catch (e) {
        failures.push(`${name}: ${(e as Error).message}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('every .pal is 65540 bytes with count 64 (44 files; pal.md §Layout)', { timeout: LONG }, () => {
    const files = listByExt(dataDir, '.pal');
    expect(files.length).toBe(44);
    const failures: string[] = [];
    for (const name of files) {
      const buf = readFile(dataDir, name);
      if (buf.byteLength !== 65540) failures.push(`${name}: ${buf.byteLength} bytes`);
      try {
        const n = parsePal(buf).length;
        if (n !== 64) failures.push(`${name}: count ${n}`);
      } catch (e) {
        failures.push(`${name}: ${(e as Error).message}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('Akiha totals: 274 non-empty patterns · 4388 frames · 1490 inline boxes · 5201 box references (ha6.md §Structure, §Frames, §Boxes)', () => {
    const stats = new Ha6Stats();
    const cd = parseHa6(readCi(dataDir, 'akiha.HA6'), stats);
    console.log(describeStats('akiha.HA6', stats, cd.patterns.length));
    expect(cd.patterns.length).toBe(274);
    expect(cd.patterns.reduce((n, p) => n + p.frames.length, 0)).toBe(4388);
    expect(stats.inlineBoxes).toBe(1490);
    expect(stats.boxReferences).toBe(5201);
  });
});

describe.skipIf(!dataDir)('Acceptance 3: golden values', () => {
  // ha6.md §Golden values, the three rows, verbatim.
  it('akiha 0:0 ("立ち"): sprite 0, offset (0, 8), boxes 0 and 1', () => {
    const cd = parseHa6(readCi(dataDir, 'akiha.HA6'));
    expect(cd.patterns.find((p) => p.id === 0)?.name).toBe('立ち');
    const f = frameOf(cd, 0, 0);
    expect([f.usePat, f.spriteId, f.offsetX, f.offsetY]).toEqual([0, 0, 0, 8]);
    expect(sortedBoxes(f)).toEqual([
      [0, [-8, -91, 12, 0]],
      [1, [-14, -94, 16, 0]],
    ]);
  });

  it('akiha 2:5: sprite 36, offset (0, 8), boxes 0 1 2 25 26', () => {
    const f = frameOf(parseHa6(readCi(dataDir, 'akiha.HA6')), 2, 5);
    expect([f.usePat, f.spriteId, f.offsetX, f.offsetY]).toEqual([0, 36, 0, 8]);
    expect(sortedBoxes(f)).toEqual([
      [0, [-8, -91, 12, 0]],
      [1, [-14, -94, 16, 0]],
      [2, [8, -73, 38, 0]],
      [25, [35, -46, 70, -8]],
      [26, [10, -71, 43, -37]],
    ]);
  });

  it('akiha 3:8: sprite 89, offset (16, 8), boxes 0 1 2 3 25 26', () => {
    const f = frameOf(parseHa6(readCi(dataDir, 'akiha.HA6')), 3, 8);
    expect([f.usePat, f.spriteId, f.offsetX, f.offsetY]).toEqual([0, 89, 16, 8]);
    expect(sortedBoxes(f)).toEqual([
      [0, [-8, -87, 18, 1]],
      [1, [-4, -83, 25, 1]],
      [2, [3, -73, 57, -35]],
      [3, [18, -38, 42, 1]],
      [25, [41, -77, 75, -44]],
      [26, [8, -64, 53, -22]],
    ]);
  });

  it('akiha image 0 decodes to 64×128 with bounds (96,112)–(159,239); lowest opaque row is local y = 217 (cg.md §Image record, §Placing)', () => {
    const cg = parseCg(readCi(dataDir, 'akiha.cg'));
    const pal = parsePal(readCi(dataDir, 'akiha.pal'))[0];
    const r = cg.decode(0, pal);
    if ('empty' in r) throw new Error(`image 0 empty: ${r.empty}`);
    const d: CgDecoded = r;
    expect([d.width, d.height]).toEqual([64, 128]);
    expect([d.x1, d.y1, d.x1 + d.width - 1, d.y1 + d.height - 1]).toEqual([96, 112, 159, 239]);
    let lowest = -1;
    for (let y = 0; y < d.height; y++) {
      for (let x = 0; x < d.width; x++) {
        if (d.rgba[(y * d.width + x) * 4 + 3] !== 0) {
          lowest = y;
          break;
        }
      }
    }
    expect(d.y1 + lowest).toBe(217);
  });

  it('decoding every image in akiha.cg reports zero clipped pixels (cg.md §Decoding)', { timeout: LONG }, () => {
    const cg = parseCg(readCi(dataDir, 'akiha.cg'));
    const pal = parsePal(readCi(dataDir, 'akiha.pal'))[0];
    let clipped = 0;
    let decodedCount = 0;
    for (let i = 0; i < cg.imageCount; i++) {
      const r = cg.decode(i, pal);
      if ('empty' in r) continue;
      decodedCount++;
      clipped += r.warnings.clipped;
    }
    console.log(`[acceptance 3] akiha.cg: ${cg.imageCount} images, ${decodedCount} decoded, ${clipped} clipped`);
    expect(decodedCount).toBeGreaterThan(0); // guard: zero clipped must not come from decoding nothing
    expect(clipped).toBe(0);
  });
});

// S5 tests (docs/checks/phase-1-test-spec.md, "Tests to write now"; ruling 57 as amended for S5;
// skipped with MBAACC_DATA unset, ruling 56).
describe.skipIf(!dataDir)('S5 data invariants (I1, I3)', () => {
  it('T9 (I1): decoding every akiha.cg image twice with palette 0 gives identical results (cg.md §Building the cell table)', { timeout: LONG }, () => {
    const cg = parseCg(readCi(dataDir, 'akiha.cg'));
    const pal0 = parsePal(readCi(dataDir, 'akiha.pal'))[0];
    expect(cg.imageCount).toBeGreaterThan(0); // guard: zero images would pass vacuously
    const failures: string[] = [];
    for (let n = 0; n < cg.imageCount; n++) {
      const a = cg.decode(n, pal0);
      const b = cg.decode(n, pal0);
      if ('empty' in a || 'empty' in b) {
        if (!('empty' in a && 'empty' in b) || a.empty !== b.empty) {
          failures.push(`image ${n}: ${'empty' in a ? a.empty : 'decoded'} then ${'empty' in b ? b.empty : 'decoded'}`);
        }
        continue;
      }
      const geomA = [a.x1, a.y1, a.width, a.height].join();
      const geomB = [b.x1, b.y1, b.width, b.height].join();
      if (geomA !== geomB) {
        failures.push(`image ${n}: x1,y1,width,height ${geomA} then ${geomB}`);
        continue;
      }
      const ra = Buffer.from(a.rgba.buffer, a.rgba.byteOffset, a.rgba.byteLength);
      const rb = Buffer.from(b.rgba.buffer, b.rgba.byteOffset, b.rgba.byteLength);
      if (!ra.equals(rb)) failures.push(`image ${n}: rgba differs`);
    }
    expect(failures).toEqual([]);
  });

  it('T10 (I3): every akiha frame with usePat = 0 has 0 ≤ spriteId < akiha.cg imageCount (ha6.md §Sprite)', () => {
    const cd = parseHa6(readCi(dataDir, 'akiha.HA6'));
    const imageCount = parseCg(readCi(dataDir, 'akiha.cg')).imageCount;
    let checked = 0;
    let firstBad: string | null = null;
    for (const p of cd.patterns) {
      p.frames.forEach((f, i) => {
        if (f.usePat !== 0) return;
        checked++;
        if (firstBad === null && !(f.spriteId >= 0 && f.spriteId < imageCount)) {
          firstBad = `${p.id}:${i} has spriteId ${f.spriteId} (imageCount ${imageCount})`;
        }
      });
    }
    expect(checked).toBeGreaterThan(0); // guard: no usePat = 0 frame would pass vacuously
    expect(firstBad, `first offending pattern:frame: ${firstBad}`).toBeNull();
  });
});
