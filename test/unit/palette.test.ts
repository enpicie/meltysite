// Tab cycles the sprite's palettes (docs/dispatch/2026-11-22-tab-palettes.md). Requirement 2:
// which palettes (pal.ts paletteCycle); requirements 1, 3, 4: the cycle position (view/palette.ts).
import { describe, expect, it } from 'vitest';
import { CYCLE_SLOTS, paletteCycle } from '../../src/formats/pal';
import { PaletteCycle } from '../../src/view/palette';
import { buildPal } from '../helpers/builders';

/** A .pal of `count` palettes where palette p is filled from colour id `ids[p]` (same id = same bytes). */
function palOf(ids: number[]): ArrayBuffer {
  return buildPal(ids.length, (p, i) => [ids[p] & 0xff, (ids[p] >> 8) & 0xff, i & 0xff, 0x01]);
}

describe('paletteCycle: which slots Tab cycles through (requirement 2)', () => {
  it('cycles the first 36 slots only', () => {
    expect(CYCLE_SLOTS).toBe(36);
    const all = palOf(Array.from({ length: 64 }, (_, p) => p)); // 64 distinct palettes
    expect(paletteCycle(all)).toEqual(Array.from({ length: 36 }, (_, p) => p));
  });

  it('the measured layout: 0–36 distinct, 37–63 copies of 36 → slots 0–35', () => {
    const ids = Array.from({ length: 64 }, (_, p) => Math.min(p, 36));
    expect(paletteCycle(palOf(ids))).toEqual(Array.from({ length: 36 }, (_, p) => p));
  });

  it("the measured hermes layout: 0 and 1 differ, 2–63 copy 1 → slots 0 and 1", () => {
    const ids = Array.from({ length: 64 }, (_, p) => Math.min(p, 1));
    expect(paletteCycle(palOf(ids))).toEqual([0, 1]);
  });

  it('skips a slot identical to any earlier slot, not only the one before it', () => {
    expect(paletteCycle(palOf([5, 6, 5, 7, 6, 8]))).toEqual([0, 1, 3, 5]);
  });

  it('a file with fewer than 36 palettes cycles what it has', () => {
    expect(paletteCycle(palOf([1, 2, 3]))).toEqual([0, 1, 2]);
  });

  it('compares the stored bytes, so palettes differing only in entry 0 or in alpha both count', () => {
    // Both differences vanish in parsePal (entry 0 forced transparent, alpha made binary).
    const entry0 = buildPal(2, (p, i) => [i === 0 ? p : 9, 9, 9, 0x01]);
    expect(paletteCycle(entry0)).toEqual([0, 1]);
    const alpha = buildPal(2, (p) => [9, 9, 9, p === 0 ? 0x01 : 0x80]);
    expect(paletteCycle(alpha)).toEqual([0, 1]);
  });

  it('a slots argument narrows the window', () => {
    expect(paletteCycle(palOf([1, 2, 3, 4]), 2)).toEqual([0, 1]);
  });

  it('throws on a bad size, like parsePal', () => {
    expect(() => paletteCycle(new ArrayBuffer(3))).toThrow(Error);
    const bad = new ArrayBuffer(65540);
    new DataView(bad).setUint32(0, 65, true);
    expect(() => paletteCycle(bad)).toThrow(Error);
  });
});

describe('PaletteCycle: Tab / Shift+Tab position (requirements 1, 3, 4)', () => {
  const range = (n: number) => Array.from({ length: n }, (_, p) => p);

  it('starts at the first palette', () => {
    const c = new PaletteCycle();
    c.setSlots(range(36));
    expect(c.palette).toBe(0);
    expect(c.text).toBe('Palette 1 / 36');
  });

  it('Tab steps forward and wraps from the last to the first', () => {
    const c = new PaletteCycle();
    c.setSlots(range(36));
    for (let k = 1; k < 36; k++) {
      expect(c.step(1)).toBe(true);
      expect(c.palette).toBe(k);
    }
    expect(c.text).toBe('Palette 36 / 36');
    c.step(1);
    expect(c.palette).toBe(0);
    expect(c.text).toBe('Palette 1 / 36');
  });

  it('Shift+Tab steps back and wraps from the first to the last', () => {
    const c = new PaletteCycle();
    c.setSlots(range(36));
    c.step(-1);
    expect(c.palette).toBe(35);
    expect(c.text).toBe('Palette 36 / 36');
    c.step(-1);
    expect(c.palette).toBe(34);
  });

  it('maps the position to the slot when slots were skipped', () => {
    const c = new PaletteCycle();
    c.setSlots([0, 1, 3, 5]);
    c.step(1);
    c.step(1);
    expect(c.palette).toBe(3);
    expect(c.text).toBe('Palette 3 / 4');
    c.step(1);
    expect(c.palette).toBe(5);
  });

  it('hermes: two palettes, Tab and Shift+Tab both toggle', () => {
    const c = new PaletteCycle();
    c.setSlots([0, 1]);
    c.step(1);
    expect(c.text).toBe('Palette 2 / 2');
    c.step(1);
    expect(c.text).toBe('Palette 1 / 2');
    c.step(-1);
    expect(c.text).toBe('Palette 2 / 2');
  });

  it('no cycle (no .cg, nothing open): Tab does nothing, palette 0, no text', () => {
    const c = new PaletteCycle();
    expect(c.step(1)).toBe(false);
    expect(c.palette).toBe(0);
    expect(c.text).toBe('');
    c.setSlots([]);
    expect(c.step(-1)).toBe(false);
    expect(c.text).toBe('');
  });

  it('a new cycle keeps the number when it is in range (moon change, or 36 → 36)', () => {
    const c = new PaletteCycle();
    c.setSlots(range(36));
    for (let k = 0; k < 7; k++) c.step(1);
    c.setSlots(range(36));
    expect(c.text).toBe('Palette 8 / 36');
    expect(c.palette).toBe(7);
  });

  it('a new cycle too short for the number goes back to the first palette (36 → hermes)', () => {
    const c = new PaletteCycle();
    c.setSlots(range(36));
    for (let k = 0; k < 7; k++) c.step(1);
    c.setSlots([0, 1]);
    expect(c.text).toBe('Palette 1 / 2');
    expect(c.palette).toBe(0);
  });

  it('the last number that fits is kept (hermes palette 2 → a 36-palette character)', () => {
    const c = new PaletteCycle();
    c.setSlots([0, 1]);
    c.step(1);
    c.setSlots(range(36));
    expect(c.text).toBe('Palette 2 / 36');
  });

  it('does not hold on to the caller’s array', () => {
    const slots = [0, 1, 2];
    const c = new PaletteCycle();
    c.setSlots(slots);
    slots.length = 0;
    c.step(1);
    expect(c.text).toBe('Palette 2 / 3');
  });
});
