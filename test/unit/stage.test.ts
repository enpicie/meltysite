// The pure parts of the stage. Fit: docs/design/2026-11-21-viewer-fixes-and-editor.md §Fit (it
// replaced phase 2's integer fitZoom, whose formula test went with it). Colors and categories:
// phase-2-poc.md §UI Boxes, D21, ha6.md §Slot categories.
import { describe, expect, it } from 'vitest';
import { CATEGORIES, categoryIndex, fitTransform, MIN_EXTENT, moveExtent, slotCategory, spriteRect } from '../../src/view/stage';

describe('spriteRect: placed at (−128 + offsetX + x1, −224 + offsetY + y1), native size (cg.md §Placing)', () => {
  it('places a decoded sprite', () => {
    expect(spriteRect(0, 0, { x1: 100, y1: 40, width: 60, height: 184 })).toEqual({ x1: -28, y1: -184, x2: 32, y2: 0 });
    expect(spriteRect(-10, 5, { x1: 0, y1: 0, width: 1, height: 1 })).toEqual({ x1: -138, y1: -219, x2: -137, y2: -218 });
  });
});

describe('moveExtent: origin + every box + every sprite', () => {
  it('always contains the origin', () => {
    const r = moveExtent([[10, -200, 90, -100]], []);
    expect(r).toEqual({ x1: 0, y1: -200, x2: 90, y2: 0 });
  });

  it('takes the union of boxes and sprites, whichever corner order a box has', () => {
    const r = moveExtent(
      [
        [40, -10, -30, -150], // corners given right-to-left and bottom-to-top
        [100, -20, 140, -5],
      ],
      [{ x1: -60, y1: -230, x2: 20, y2: -2 }],
    );
    expect(r).toEqual({ x1: -60, y1: -230, x2: 140, y2: 0 });
  });

  it(`widens an axis narrower than ${MIN_EXTENT} around its centre, so the scale stays finite`, () => {
    expect(moveExtent([], [])).toEqual({ x1: -MIN_EXTENT / 2, y1: -MIN_EXTENT / 2, x2: MIN_EXTENT / 2, y2: MIN_EXTENT / 2 });
    // x is 200 wide (kept); y is 10 tall (widened around −5)
    const r = moveExtent([[-100, -10, 100, 0]], []);
    expect(r).toEqual({ x1: -100, y1: -5 - MIN_EXTENT / 2, x2: 100, y2: -5 + MIN_EXTENT / 2 });
  });
});

describe('fitTransform: fractional fit with 16 CSS px clear on each side, centred', () => {
  const extent = { x1: -50, y1: -200, x2: 50, y2: 0 }; // 100 × 200

  it('is limited by the tighter axis and is fractional', () => {
    const { scale, ox, oy } = fitTransform(extent, 800, 450, 1);
    expect(scale).toBeCloseTo((450 - 32) / 200, 9); // 2.09, height-limited
    expect(ox).toBe(400);
    expect(oy).toBe(Math.round(225 + scale * 100));
    // the extent's top and bottom sit 16 px from the edges
    expect(oy + scale * extent.y1).toBeCloseTo(16, 0);
    expect(oy + scale * extent.y2).toBeCloseTo(450 - 16, 0);
  });

  it('is limited by width in a narrow view', () => {
    const { scale } = fitTransform(extent, 232, 2000, 1);
    expect(scale).toBeCloseTo(2, 9);
  });

  it('works in device pixels: dpr 2 doubles the scale and the origin', () => {
    const a = fitTransform(extent, 800, 450, 1);
    const b = fitTransform(extent, 800, 450, 2);
    expect(b.scale).toBeCloseTo(2 * a.scale, 9);
    expect(b.ox).toBe(800);
  });

  it('rounds the origin to a whole device pixel (ruling 39)', () => {
    const { ox, oy } = fitTransform({ x1: -33, y1: -201, x2: 71, y2: 0 }, 777, 431, 1.25);
    expect(Number.isInteger(ox)).toBe(true);
    expect(Number.isInteger(oy)).toBe(true);
  });

  it('grows with the view (refit on resize)', () => {
    expect(fitTransform(extent, 1920, 1080, 1).scale).toBeGreaterThan(fitTransform(extent, 800, 450, 1).scale);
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
