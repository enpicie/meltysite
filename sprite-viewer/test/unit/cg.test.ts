// Acceptance 1 (docs/design/phase-1.md §Acceptance): .cg cell table and pixel types on
// synthetic buffers. Format reference: docs/formats/cg.md. Rulings 6, 22, 25, 26.
import { describe, expect, it } from 'vitest';
import { parseCg, type CgDecodeResult, type CgDecoded } from '../../src/formats/cg';
import { block, buildCg, px, rgbaPalettePrefix, u32ToRgba, type SynthAlign } from '../helpers/builders';

/** A display-ready .pal palette (as pal.ts returns it): entry 0 transparent, binary alpha. */
const PAL = new Uint32Array(256);
PAL[1] = 0xff0000ff; // R
PAL[2] = 0xff00ff00; // G
PAL[3] = 0xffff0000; // B

function decoded(r: CgDecodeResult): CgDecoded {
  if ('empty' in r) throw new Error(`expected a decoded image, got empty: ${r.empty}`);
  return r;
}

type Expected = number[] | 'transparent';

/**
 * Compares every output pixel against `expect(x, y)`. 'transparent' checks alpha = 0 only:
 * cg.md says such pixels are transparent but not what RGB they carry.
 */
function mismatch(d: CgDecoded, want: (x: number, y: number) => Expected): string | null {
  if (d.rgba.length !== d.width * d.height * 4) return `rgba length ${d.rgba.length} for ${d.width}×${d.height}`;
  for (let y = 0; y < d.height; y++) {
    for (let x = 0; x < d.width; x++) {
      const got = px(d.rgba, d.width, x, y);
      const w = want(x, y);
      if (w === 'transparent') {
        if (got[3] !== 0) return `(${x},${y}) = [${got}], want alpha 0`;
      } else if (got.join() !== w.join()) {
        return `(${x},${y}) = [${got}], want [${w}]`;
      }
    }
  }
  return null;
}

const align = (a: Partial<SynthAlign> & Pick<SynthAlign, 'x' | 'y' | 'sx' | 'sy'>): SynthAlign => ({
  w: 16,
  h: 16,
  page: 0,
  ...a,
});

describe('.cg type 0 (cg.md §Types, §Decoding)', () => {
  it('8-bit indices through the .pal palette; index 0 transparent; output sized from inclusive bounds; uncovered area transparent', () => {
    // Bounds (8,4)–(39,35) → 32×32. One align covers the left 16 columns from page 1, cells at sx=32, sy=16.
    const blk = block(16, 32, (k) => k % 4);
    const buf = buildCg({
      pageCount: 2,
      images: [
        { type: 0, bpp: 8, bounds: [8, 4, 39, 35], aligns: [align({ x: 8, y: 4, h: 32, sx: 32, sy: 16, page: 1 })], blocks: [blk] },
      ],
    });
    const d = decoded(parseCg(buf).decode(0, PAL));
    expect([d.x1, d.y1, d.width, d.height]).toEqual([8, 4, 32, 32]);
    expect(
      mismatch(d, (x, y) => {
        if (x >= 16) return 'transparent';
        const idx = blk[y * 16 + x];
        return idx === 0 ? 'transparent' : u32ToRgba(PAL[idx]);
      }),
    ).toBeNull();
  });
});

describe('.cg cell table (cg.md §Building the cell table)', () => {
  it('a copy align reuses cells owned by another image, and does not move the owning cursor', () => {
    // Image 0 owns page-0 cells 0 and 16 (one 16×32 strip). Image 1's first align is a copy of
    // cell 16 (image 0's block row r = 1); its second align owns cell 1. If the copy align moved
    // the cursor, image 1's owned block would be read from the wrong offset.
    const blkA = block(16, 32, (k) => 1 + (k % 3));
    const blkB = block(16, 16, (k) => 3 - (k % 3));
    const buf = buildCg({
      pageCount: 1,
      images: [
        { type: 0, bpp: 8, bounds: [0, 0, 15, 31], aligns: [align({ x: 0, y: 0, h: 32, sx: 0, sy: 0 })], blocks: [blkA] },
        {
          type: 0,
          bpp: 8,
          bounds: [100, 50, 131, 65],
          aligns: [align({ x: 100, y: 50, sx: 0, sy: 16, copy: true }), align({ x: 116, y: 50, sx: 16, sy: 0 })],
          blocks: [blkB],
        },
      ],
    });
    const d = decoded(parseCg(buf).decode(1, PAL));
    expect([d.x1, d.y1, d.width, d.height]).toEqual([100, 50, 32, 16]);
    expect(
      mismatch(d, (x, y) =>
        x < 16 ? u32ToRgba(PAL[blkA[(16 + y) * 16 + x]]) : u32ToRgba(PAL[blkB[y * 16 + (x - 16)]]),
      ),
    ).toBeNull();
  });

  it('type −1 is not drawn and not added to the cell table (cg.md §Types)', () => {
    // Image 0 (type 0) owns cell 0 with index 1. Image 1 (type −1) also "owns" cell 0 with index 2;
    // if it were added it would win (later wins). Image 2 copies cell 0 and must see image 0's pixels.
    const cell0 = align({ x: 0, y: 0, sx: 0, sy: 0 });
    const buf = buildCg({
      pageCount: 1,
      images: [
        { type: 0, bpp: 8, bounds: [0, 0, 15, 15], aligns: [cell0], blocks: [block(16, 16, () => 1)] },
        { type: -1, bpp: 8, bounds: [0, 0, 15, 15], aligns: [cell0], blocks: [block(16, 16, () => 2)] },
        { type: 0, bpp: 8, bounds: [0, 0, 15, 15], aligns: [{ ...cell0, copy: true }], blocks: [] },
      ],
    });
    const cg = parseCg(buf);
    expect(cg.decode(1, PAL)).toMatchObject({ empty: 'type-1' });
    const d = decoded(cg.decode(2, PAL));
    expect(mismatch(d, () => u32ToRgba(PAL[1]))).toBeNull();
  });

  it('cells are keyed by page and by sx: the same cell index on two pages, and two sx on one page, stay distinct (S2-2)', () => {
    // Image 0 owns page 0 cell 0, image 1 owns page 1 cell 0 (same cell index, other page),
    // image 2 owns page 0 cell 1 (sx = 16). A key without the page, or without the sx/16 term,
    // makes a later owner overwrite image 0's cell. Image 3 copies all three side by side.
    const own = (page: number, sx: number, v: number) => ({
      type: 0,
      bpp: 8,
      bounds: [0, 0, 15, 15] as [number, number, number, number],
      aligns: [align({ x: 0, y: 0, sx, sy: 0, page })],
      blocks: [block(16, 16, () => v)],
    });
    const buf = buildCg({
      pageCount: 2,
      images: [
        own(0, 0, 1),
        own(1, 0, 2),
        own(0, 16, 3),
        {
          type: 0,
          bpp: 8,
          bounds: [0, 0, 47, 15],
          aligns: [
            align({ x: 0, y: 0, sx: 0, sy: 0, page: 0, copy: true }),
            align({ x: 16, y: 0, sx: 0, sy: 0, page: 1, copy: true }),
            align({ x: 32, y: 0, sx: 16, sy: 0, page: 0, copy: true }),
          ],
          blocks: [],
        },
      ],
    });
    const cg = parseCg(buf);
    for (const [image, v] of [
      [0, 1],
      [1, 2],
      [2, 3],
    ]) {
      expect(mismatch(decoded(cg.decode(image, PAL)), () => u32ToRgba(PAL[v])), `image ${image}`).toBeNull();
    }
    expect(mismatch(decoded(cg.decode(3, PAL)), (x) => u32ToRgba(PAL[x < 16 ? 1 : x < 32 ? 2 : 3]))).toBeNull();
  });

  it('when two owning aligns write the same cell, the later one wins (cg.md §Building the cell table; S2-2)', () => {
    // Both images own page 0, cell (sx 80, sy 32); image 2 copies that cell and must see image 1's pixels.
    const cell = align({ x: 0, y: 0, sx: 80, sy: 32 });
    const buf = buildCg({
      pageCount: 1,
      images: [
        { type: 0, bpp: 8, bounds: [0, 0, 15, 15], aligns: [cell], blocks: [block(16, 16, () => 1)] },
        { type: 0, bpp: 8, bounds: [0, 0, 15, 15], aligns: [cell], blocks: [block(16, 16, () => 2)] },
        { type: 0, bpp: 8, bounds: [0, 0, 15, 15], aligns: [{ ...cell, copy: true }], blocks: [] },
      ],
    });
    expect(mismatch(decoded(parseCg(buf).decode(2, PAL)), () => u32ToRgba(PAL[2]))).toBeNull();
  });
});

describe('.cg 32-bit types (cg.md §Types)', () => {
  it('type 1: stored B, G, R, A → R, G, B, A with A kept as stored; cursor advances 4 bytes per pixel', () => {
    const bgra0 = (k: number) => [k & 0xff, (k + 1) & 0xff, (255 - k) & 0xff, (k * 7) & 0xff];
    const bgra1 = (k: number) => [(k + 100) & 0xff, (k * 3) & 0xff, (k ^ 0x55) & 0xff, (k * 11 + 1) & 0xff];
    const buf = buildCg({
      pageCount: 1,
      images: [
        {
          type: 1,
          bpp: 32,
          bounds: [0, 0, 15, 31],
          aligns: [align({ x: 0, y: 0, sx: 0, sy: 0 }), align({ x: 0, y: 16, sx: 16, sy: 0 })],
          blocks: [block(16, 16, bgra0), block(16, 16, bgra1)],
        },
      ],
    });
    const d = decoded(parseCg(buf).decode(0, PAL));
    expect(
      mismatch(d, (x, y) => {
        const [b, g, r, a] = y < 16 ? bgra0(y * 16 + x) : bgra1((y - 16) * 16 + x);
        return a === 0 ? 'transparent' : [r, g, b, a];
      }),
    ).toBeNull();
  });

  it('type 2: embedded 1024-byte palette, alpha forced to 255 for every entry including index 0 (opaque black)', () => {
    const entry = (e: number): [number, number, number, number] =>
      e === 0 ? [0, 0, 0, 0] : [e, 255 - e, (e * 3) & 0xff, e % 2 ? 0 : 0x10];
    const buf = buildCg({
      pageCount: 1,
      images: [
        {
          type: 2,
          bpp: 32,
          bounds: [0, 0, 15, 15],
          aligns: [align({ x: 0, y: 0, sx: 0, sy: 0 })],
          prefix: rgbaPalettePrefix(entry),
          blocks: [block(16, 16, (k) => k)],
        },
      ],
    });
    const d = decoded(parseCg(buf).decode(0, PAL));
    expect(px(d.rgba, d.width, 0, 0)).toEqual([0, 0, 0, 255]); // index 0 → opaque black
    expect(
      mismatch(d, (x, y) => {
        const [r, g, b] = entry(y * 16 + x);
        return [r, g, b, 255];
      }),
    ).toBeNull();
  });

  it('type 3: 4-byte color prefix (R, G, B in the low 3 bytes), 1 byte per pixel = alpha; v = 0 transparent', () => {
    const buf = buildCg({
      pageCount: 1,
      images: [
        {
          type: 3,
          bpp: 32,
          bounds: [0, 0, 15, 15],
          aligns: [align({ x: 0, y: 0, sx: 0, sy: 0 })],
          prefix: [0x12, 0x34, 0x56, 0x99],
          blocks: [block(16, 16, (k) => k)],
        },
      ],
    });
    const d = decoded(parseCg(buf).decode(0, PAL));
    expect(
      mismatch(d, (x, y) => {
        const v = y * 16 + x;
        return v === 0 ? 'transparent' : [0x12, 0x34, 0x56, v];
      }),
    ).toBeNull();
  });

  it('type 4: embedded palette, index plane then alpha plane (w×h each); RGB from palette, A from alpha plane', () => {
    // Stored palette alpha is 0 everywhere, so any alpha in the output must come from the alpha plane.
    const entry = (e: number): [number, number, number, number] => [e, (e * 5) & 0xff, 255 - e, 0];
    const idx0 = (k: number) => (k * 5 + 1) & 0xff;
    const alpha0 = (k: number) => (k * 3) & 0xff;
    const idx1 = (k: number) => 255 - k;
    const alpha1 = (k: number) => (k + 1) & 0xff;
    const planes = (idx: (k: number) => number, alpha: (k: number) => number) => [
      ...block(16, 16, idx),
      ...block(16, 16, alpha),
    ];
    const buf = buildCg({
      pageCount: 1,
      images: [
        {
          type: 4,
          bpp: 32,
          bounds: [0, 0, 15, 31],
          aligns: [align({ x: 0, y: 0, sx: 0, sy: 0 }), align({ x: 0, y: 16, sx: 0, sy: 16 })],
          prefix: rgbaPalettePrefix(entry),
          blocks: [planes(idx0, alpha0), planes(idx1, alpha1)],
        },
      ],
    });
    const d = decoded(parseCg(buf).decode(0, PAL));
    expect(
      mismatch(d, (x, y) => {
        const top = y < 16;
        const k = (top ? y : y - 16) * 16 + x;
        const a = top ? alpha0(k) : alpha1(k);
        const [r, g, b] = entry(top ? idx0(k) : idx1(k));
        return a === 0 ? 'transparent' : [r, g, b, a];
      }),
    ).toBeNull();
  });

  it('type 1: a 32-px-wide align (c = 1) addresses its second column as cell.c × 16 samples × 4 bytes (cg.md §Decoding note; S2-3)', () => {
    // Every sample k of the 32×16 block has distinct B/G/R bytes, so a column offset of
    // cell.c × 16 *bytes* (the error cg.md calls out) reads the wrong pixels.
    const bgra = (k: number) => [k & 0xff, (k >> 8) & 0xff, (k * 3 + 7) & 0xff, 255];
    const buf = buildCg({
      pageCount: 1,
      images: [
        {
          type: 1,
          bpp: 32,
          bounds: [0, 0, 31, 15],
          aligns: [align({ x: 0, y: 0, w: 32, h: 16, sx: 0, sy: 0 })],
          blocks: [block(32, 16, bgra)],
        },
      ],
    });
    const d = decoded(parseCg(buf).decode(0, PAL));
    expect([d.width, d.height]).toEqual([32, 16]);
    expect(
      mismatch(d, (x, y) => {
        const [b, g, r, a] = bgra(y * 32 + x);
        return [r, g, b, a];
      }),
    ).toBeNull();
  });

  it('type 4: a 32-px-tall align reads its alpha plane at blockStart + blockW·blockH + k (cg.md §Decoding; S2-4)', () => {
    const entry = (e: number): [number, number, number, number] => [e, 255 - e, (e * 7) & 0xff, 0];
    const idx = (k: number) => (k * 3 + 5) & 0xff;
    const alpha = (k: number) => (k * 5 + 1) & 0xff;
    const buf = buildCg({
      pageCount: 1,
      images: [
        {
          type: 4,
          bpp: 32,
          bounds: [0, 0, 15, 31],
          aligns: [align({ x: 0, y: 0, h: 32, sx: 0, sy: 0 })],
          prefix: rgbaPalettePrefix(entry),
          blocks: [[...block(16, 32, idx), ...block(16, 32, alpha)]], // index plane 16×32, then alpha plane 16×32
        },
      ],
    });
    const d = decoded(parseCg(buf).decode(0, PAL));
    expect(
      mismatch(d, (x, y) => {
        const k = y * 16 + x;
        const a = alpha(k);
        const [r, g, b] = entry(idx(k));
        return a === 0 ? 'transparent' : [r, g, b, a];
      }),
    ).toBeNull();
  });
});

describe('.cg clip counting (cg.md §Decoding; S2-15: makes Acceptance 3 "zero clipped pixels" falsifiable)', () => {
  it('counts every sample written outside the output exactly, and still writes the in-bounds pixels', () => {
    // Bounds (4,2)–(15,15) → 12×14 output. One 16×16 align at (0,0): columns 0–3 and rows 0–1 fall
    // outside, so 256 − 12 × 14 = 88 samples are clipped.
    const blk = block(16, 16, (k) => 1 + (k % 3));
    const buf = buildCg({
      pageCount: 1,
      images: [{ type: 0, bpp: 8, bounds: [4, 2, 15, 15], aligns: [align({ x: 0, y: 0, sx: 0, sy: 0 })], blocks: [blk] }],
    });
    const d = decoded(parseCg(buf).decode(0, PAL));
    expect([d.x1, d.y1, d.width, d.height]).toEqual([4, 2, 12, 14]);
    expect(d.warnings.clipped).toBe(88);
    expect(mismatch(d, (x, y) => u32ToRgba(PAL[blk[(y + 2) * 16 + (x + 4)]]))).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// S5 tests (docs/checks/phase-1-test-spec.md, "Tests to write now"; ruling 57 as amended for S5).
// ---------------------------------------------------------------------------

/** One type 0 image with one owning 16×16 align at (0,0), cells at page 0 (0,0). */
function oneImageCg(pageCount: number, bounds: [number, number, number, number]): ArrayBuffer {
  return buildCg({
    pageCount,
    images: [{ type: 0, bpp: 8, bounds, aligns: [align({ x: 0, y: 0, sx: 0, sy: 0 })], blocks: [block(16, 16, () => 1)] }],
  });
}

describe('S5 T3 (F5): .cg page-count cap (cg.md §Header; S4-G3)', () => {
  it('T3a (F5): H[0] = 4096 (page count 4097) makes parseCg throw an Error naming 4097', () => {
    const buf = oneImageCg(4097, [0, 0, 15, 15]);
    expect(new DataView(buf).getUint32(0x2014, true)).toBe(4096); // the builder wrote H[0] as intended
    let thrown: unknown;
    try {
      parseCg(buf);
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as Error).message).toContain('4097');
  });

  it('T3b (F5): H[0] = 4095 (page count 4096) parses without throwing', () => {
    const buf = oneImageCg(4096, [0, 0, 15, 15]);
    expect(new DataView(buf).getUint32(0x2014, true)).toBe(4095);
    expect(() => parseCg(buf)).not.toThrow();
  });
});

describe('S5 T4 (F5, S6): .cg bounds cap (cg.md §Image record; S4-G3)', () => {
  it("T4a (F5, S6): bounds (0,0)–(4096,15), W = 4097, decodes to { empty: 'no-record' }", () => {
    expect(parseCg(oneImageCg(1, [0, 0, 4096, 15])).decode(0, PAL)).toEqual({ empty: 'no-record' });
  });

  it("T4b (F5, S6): bounds (0,0)–(15,4096), H = 4097, decodes to { empty: 'no-record' }", () => {
    expect(parseCg(oneImageCg(1, [0, 0, 15, 4096])).decode(0, PAL)).toEqual({ empty: 'no-record' });
  });

  it('T4c (F5, S6): the control, bounds (0,0)–(15,15), decodes to a 16×16 image, not empty', () => {
    const r = parseCg(oneImageCg(1, [0, 0, 15, 15])).decode(0, PAL);
    expect('empty' in r).toBe(false);
    const d = decoded(r);
    expect([d.width, d.height]).toEqual([16, 16]);
  });
});
