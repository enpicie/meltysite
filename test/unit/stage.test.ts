// Phase 2 (docs/design/phase-2-poc.md §UI Stage, Boxes; D19, D21): the pure parts of the stage.
// Colors and categories are ha6.md §Slot categories; Fit is the doc's formula.
import { describe, expect, it } from 'vitest';
import { CATEGORIES, categoryIndex, fitZoom, slotCategory } from '../../src/view/stage';

describe('fitZoom: max(1, floor(min(W / 320, H / 288)))', () => {
  it('matches the formula at the edges', () => {
    expect(fitZoom(320, 288)).toBe(1);
    expect(fitZoom(639, 1000)).toBe(1);
    expect(fitZoom(640, 576)).toBe(2);
    expect(fitZoom(1000, 575)).toBe(1);
    expect(fitZoom(1280, 900)).toBe(3);
    expect(fitZoom(2560, 2304)).toBe(8); // no cap in the formula
  });

  it('never goes below 1 for a tiny view', () => {
    expect(fitZoom(10, 10)).toBe(1);
  });
});

describe('box categories (D21: 7 legend chips)', () => {
  it('maps every slot 0–32 to the ha6.md category ranges', () => {
    const got = Array.from({ length: 33 }, (_, s) => categoryIndex(s));
    const want = [0, 1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 3, 4, ...Array(12).fill(5), ...Array(8).fill(6)];
    expect(got).toEqual(want);
  });

  it('keeps phase 1 names and colors (ruling 42/46)', () => {
    expect(CATEGORIES).toHaveLength(7);
    expect(slotCategory(0)).toEqual({ name: 'collision', rgb: [255, 255, 255] });
    expect(slotCategory(1)).toEqual({ name: 'hurt', rgb: [51, 255, 51] });
    expect(slotCategory(9)).toEqual({ name: 'special', rgb: [0, 0, 255] });
    expect(slotCategory(11)).toEqual({ name: 'clash', rgb: [255, 255, 0] });
    expect(slotCategory(12)).toEqual({ name: 'projectile', rgb: [0, 255, 255] });
    expect(slotCategory(13)).toEqual({ name: 'special', rgb: [128, 0, 255] });
    expect(slotCategory(25)).toEqual({ name: 'attack', rgb: [255, 51, 51] });
  });
});
