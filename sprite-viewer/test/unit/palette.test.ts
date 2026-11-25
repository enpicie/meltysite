// The palette cycle (docs/dispatch/2026-11-22-tab-palettes.md; the keys moved from Tab /
// Shift+Tab to Shift+Right / Shift+Left on 2026-11-24, which changes nothing here). Requirement 2:
// which palettes (pal.ts paletteCycle), compared as drawn since
// docs/dispatch/2026-11-22-palette-dedupe-and-dead-code.md; requirements 1, 3, 4: the cycle
// position (view/palette.ts).
import { describe, expect, it } from 'vitest';
import { CYCLE_SLOTS, paletteCycle, parsePal } from '../../src/formats/pal';
import { PaletteCycle } from '../../src/view/palette';
import { buildPal } from '../helpers/builders';

/** A .pal of `count` palettes where palette p is filled from colour id `ids[p]` (same id = same colours). */
function palOf(ids: number[]): ArrayBuffer {
  return buildPal(ids.length, (p, i) => [ids[p] & 0xff, (ids[p] >> 8) & 0xff, i & 0xff, 0x01]);
}

/** The cycle as the worker computes it: over parsePal's output. */
const cycleOf = (buf: ArrayBuffer, slots?: number) => paletteCycle(parsePal(buf), slots);

describe('paletteCycle: which slots the palette keys cycle through (requirement 2)', () => {
  it('cycles the first 36 slots only', () => {
    expect(CYCLE_SLOTS).toBe(36);
    const all = palOf(Array.from({ length: 64 }, (_, p) => p)); // 64 distinct palettes
    expect(cycleOf(all)).toEqual(Array.from({ length: 36 }, (_, p) => p));
  });

  it('the stored-byte layout: 0–36 distinct in the file, 37–63 copies of 36 → slots 0–35', () => {
    // Describes the bytes as stored. Drawn, the real files have 0–35 distinct (slot 36 differs
    // from 35 only at entry 0); these synthetic slots differ at every entry, so this checks the cut at 36.
    const ids = Array.from({ length: 64 }, (_, p) => Math.min(p, 36));
    expect(cycleOf(palOf(ids))).toEqual(Array.from({ length: 36 }, (_, p) => p));
  });

  it('the measured hermes layout: 0 and 1 differ only at entry 0, 2–63 copy 1 → slot 0 only', () => {
    // Slot 0's entry 0 is stored as bytes 00 88 48 01 (u32 0x01488800), slot 1's as 0.
    const hermes = buildPal(64, (p, i) => (i === 0 ? (p === 0 ? [0x00, 0x88, 0x48, 0x01] : [0, 0, 0, 0]) : [9, i & 0xff, 9, 0x01]));
    expect(cycleOf(hermes)).toEqual([0]);
  });

  it('skips a slot identical to any earlier slot, not only the one before it', () => {
    expect(cycleOf(palOf([5, 6, 5, 7, 6, 8]))).toEqual([0, 1, 3, 5]);
  });

  it('a file with fewer than 36 palettes cycles what it has', () => {
    expect(cycleOf(palOf([1, 2, 3]))).toEqual([0, 1, 2]);
  });

  it('compares palettes as drawn: a difference only in entry 0, or in a non-zero alpha, counts as one', () => {
    // Both differences vanish in parsePal (entry 0 forced transparent, alpha made 0 or 255).
    const entry0 = buildPal(2, (p, i) => [i === 0 ? p : 9, 9, 9, 0x01]);
    expect(cycleOf(entry0)).toEqual([0]);
    const alpha = buildPal(2, (p) => [9, 9, 9, p === 0 ? 0x01 : 0x80]);
    expect(cycleOf(alpha)).toEqual([0]);
  });

  it('a difference that is drawn still counts: alpha 0 (transparent) against non-zero (opaque)', () => {
    const alpha = buildPal(2, (p) => [9, 9, 9, p === 0 ? 0x00 : 0x01]);
    expect(cycleOf(alpha)).toEqual([0, 1]);
  });

  it('a slots argument narrows the window', () => {
    expect(cycleOf(palOf([1, 2, 3, 4]), 2)).toEqual([0, 1]);
  });

  it('no palettes, no cycle', () => {
    expect(paletteCycle([])).toEqual([]);
  });
});

describe('PaletteCycle: next / previous position (requirements 1, 3, 4)', () => {
  const range = (n: number) => Array.from({ length: n }, (_, p) => p);

  it('starts at the first palette', () => {
    const c = new PaletteCycle();
    c.setSlots(range(36));
    expect(c.palette).toBe(0);
    expect(c.text).toBe('Palette 1 / 36');
  });

  it('next steps forward and wraps from the last to the first', () => {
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

  it('previous steps back and wraps from the first to the last', () => {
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

  it('hermes: one palette, next and previous leave it on Palette 1 / 1', () => {
    const c = new PaletteCycle();
    c.setSlots([0]);
    expect(c.text).toBe('Palette 1 / 1');
    c.step(1);
    expect(c.palette).toBe(0);
    expect(c.text).toBe('Palette 1 / 1');
    c.step(-1);
    expect(c.palette).toBe(0);
    expect(c.text).toBe('Palette 1 / 1');
  });

  it('two palettes: next and previous both toggle', () => {
    const c = new PaletteCycle();
    c.setSlots([0, 1]);
    c.step(1);
    expect(c.text).toBe('Palette 2 / 2');
    c.step(1);
    expect(c.text).toBe('Palette 1 / 2');
    c.step(-1);
    expect(c.text).toBe('Palette 2 / 2');
  });

  it('no cycle (no .cg, nothing open): stepping does nothing, palette 0, no text', () => {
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
    c.setSlots([0]);
    expect(c.text).toBe('Palette 1 / 1');
    expect(c.palette).toBe(0);
  });

  it('the last number that fits is kept (palette 2 of 2 → a 36-palette character)', () => {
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
