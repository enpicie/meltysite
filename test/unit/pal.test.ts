// Acceptance 1 (docs/design/phase-1.md §Acceptance): binary .pal alpha and transparent index 0.
// Format reference: docs/formats/pal.md §Layout, §Color entries. Ruling 7.
import { describe, expect, it } from 'vitest';
import { parsePal } from '../../src/formats/pal';
import { buildPal } from '../helpers/builders';

describe('.pal (pal.md §Color entries)', () => {
  // Two palettes. Entry i of palette p is stored as R, G, B, A with these alphas:
  //   entry 0: 0x01 (must come out transparent anyway), entry 1: 0x01, entry 2: 0x00,
  //   entry 3: 0x80, entry 4: 0xFF, others 0x01.
  const stored = (p: number, i: number): [number, number, number, number] => {
    const alpha = i === 2 ? 0x00 : i === 3 ? 0x80 : i === 4 ? 0xff : 0x01;
    return [(i + 10 * p) & 0xff, (i * 2 + p) & 0xff, (255 - i) & 0xff, alpha];
  };
  const buf = buildPal(2, stored);

  it('returns `count` palettes of 256 little-endian u32 entries (0xAABBGGRR)', () => {
    const pals = parsePal(buf);
    expect(pals).toHaveLength(2);
    for (const p of pals) {
      expect(p).toBeInstanceOf(Uint32Array);
      expect(p).toHaveLength(256);
    }
    const [r, g, b] = stored(1, 5);
    expect(pals[1][5]).toBe((0xff000000 | (b << 16) | (g << 8) | r) >>> 0);
  });

  it('alpha is binary: stored 0 → 0, any other stored value → 255', () => {
    const pals = parsePal(buf);
    for (let p = 0; p < 2; p++) {
      expect(pals[p][2] >>> 24).toBe(0x00); // stored 0x00
      expect(pals[p][1] >>> 24).toBe(0xff); // stored 0x01
      expect(pals[p][3] >>> 24).toBe(0xff); // stored 0x80
      expect(pals[p][4] >>> 24).toBe(0xff); // stored 0xFF
      expect(pals[p][200] >>> 24).toBe(0xff); // stored 0x01
    }
  });

  it('index 0 is transparent (0x00000000) in every palette, whatever is stored there', () => {
    const pals = parsePal(buf);
    expect(pals[0][0]).toBe(0);
    expect(pals[1][0]).toBe(0);
  });
});

// S5 T8 (docs/checks/phase-1-test-spec.md, "Tests to write now"; ruling 57 as amended for S5).
describe('S5 T8 (S3): corrupt .pal ends in an error (pal.md §Layout: size must be 4 + count × 1024)', () => {
  /** A `size`-byte buffer whose leading u32 count is `count`. */
  const withCount = (size: number, count: number): ArrayBuffer => {
    const buf = new ArrayBuffer(size);
    new DataView(buf).setUint32(0, count >>> 0, true);
    return buf;
  };

  it('T8a (S3): a 3-byte buffer throws an Error', () => {
    expect(() => parsePal(new ArrayBuffer(3))).toThrow(Error);
  });

  it('T8b (S3): a 65540-byte buffer whose count is 65 throws an Error', () => {
    expect(() => parsePal(withCount(65540, 65))).toThrow(Error);
  });

  it('T8c (S3): a 65540-byte buffer whose count is 0xFFFFFFFF throws an Error', () => {
    expect(() => parsePal(withCount(65540, 0xffffffff))).toThrow(Error);
  });
});
