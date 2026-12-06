// The still's zoom: which part of the view a level shows, and the level a still opens at.
import { describe, expect, it } from 'vitest';
import type { Bounds, SlotBox } from '../../src/data.ts';
import { OPENS_AT, ZOOMS, openingZoom, viewSize, windowOf } from '../../src/stage.ts';

// A view 400 x 300 game pixels with its 16px margin: x from -116 to 284, y from -216 to 84.
const VIEW: Bounds = { x1: -100, y1: -200, x2: 268, y2: 68 };
const box = (x1: number, y1: number, x2: number, y2: number): SlotBox => [25, x1, y1, x2, y2];

describe('the zoom levels', () => {
  it('are five: two steps down from the opening level and two up, the lowest the whole view', () => {
    expect(ZOOMS).toEqual([1, 1.5, 2, 2.5, 3]);
    expect(ZOOMS[OPENS_AT]).toBe(2);
    expect(OPENS_AT).toBe(2);
    expect(ZOOMS.length - 1 - OPENS_AT).toBe(2);
  });
});

describe('the part of the view a level shows', () => {
  it('is the whole view at 1, wherever the boxes are', () => {
    expect(viewSize(VIEW)).toEqual({ w: 400, h: 300 });
    for (const boxes of [[box(0, -80, 40, 0)], [box(200, -190, 260, -150)], []]) expect(windowOf(boxes, VIEW, 1)).toEqual({ x: -116, y: -216, w: 400, h: 300 });
  });

  it('keeps the shape of the view and is centred on the boxes', () => {
    // The boxes span x 0 to 40 and y -80 to 0: their centre is (20, -40).
    expect(windowOf([box(0, -80, 40, 0), box(10, -60, 30, -20)], VIEW, 2)).toEqual({ x: 20 - 100, y: -40 - 75, w: 200, h: 150 });
  });

  it('reads a box whichever way its corners are given', () => {
    expect(windowOf([box(40, 0, 0, -80)], VIEW, 2)).toEqual(windowOf([box(0, -80, 40, 0)], VIEW, 2));
  });

  it('stays inside the view when the boxes are near an edge', () => {
    expect(windowOf([box(250, 40, 268, 68)], VIEW, 2)).toEqual({ x: 284 - 200, y: 84 - 150, w: 200, h: 150 });
    expect(windowOf([box(-100, -200, -90, -190)], VIEW, 2)).toEqual({ x: -116, y: -216, w: 200, h: 150 });
  });

  it('is centred on the view with no boxes', () => {
    expect(windowOf([], VIEW, 2)).toEqual({ x: -116 + 100, y: -216 + 75, w: 200, h: 150 });
  });
});

describe('the level a still opens at', () => {
  it('is the opening level when the boxes fit it with room to spare', () => {
    expect(openingZoom([box(0, -80, 40, 0)], VIEW)).toBe(OPENS_AT);
    // 184 x 134 with 8px clear each side is exactly the 200 x 150 window.
    expect(openingZoom([box(0, -134, 184, 0)], VIEW)).toBe(OPENS_AT);
    expect(openingZoom([], VIEW)).toBe(OPENS_AT);
  });

  it('is the closest lower level that shows boxes too large for it', () => {
    expect(openingZoom([box(0, -134, 185, 0)], VIEW)).toBe(1); // too wide for 200, fits 266
    expect(openingZoom([box(0, -135, 184, 0)], VIEW)).toBe(1); // too tall for 150, fits 200
    expect(openingZoom([box(-100, -200, 268, 68)], VIEW)).toBe(0); // the whole view
  });

  it('shows every box whole at the level it gives', () => {
    for (const boxes of [[box(0, -80, 40, 0)], [box(0, -134, 185, 0)], [box(-100, -200, 268, 68)], [box(-100, -10, 150, 60), box(100, -150, 120, -100)]]) {
      const shown = windowOf(boxes, VIEW, ZOOMS[openingZoom(boxes, VIEW)]);
      for (const [, x1, y1, x2, y2] of boxes) {
        expect(Math.min(x1, x2)).toBeGreaterThanOrEqual(shown.x);
        expect(Math.max(x1, x2)).toBeLessThanOrEqual(shown.x + shown.w);
        expect(Math.min(y1, y2)).toBeGreaterThanOrEqual(shown.y);
        expect(Math.max(y1, y2)).toBeLessThanOrEqual(shown.y + shown.h);
      }
    }
  });
});
