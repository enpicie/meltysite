// The camera, the walls and the maximum spacing, dragging, the arrow keys, the screen's scale and
// the hit test (src/board.ts, src/draw.ts hitTest). Made-up bounds; no game data.
import { describe, expect, it } from 'vitest';
import { camera, carryPositions, ceiling, clampX, deviceScale, dragTo, FLOOR_SNAP, maxGap, plainBounds, startPositions, stepY, walls, type Bounds, type Place } from '../../src/board.ts';
import { hitTest, type Figure } from '../../src/draw.ts';
import { drawnPart, measuredRect } from '../../src/moves.ts';
import { SCREEN as S } from '../../src/stages.ts';
/** A 1200 × 900 stage picture with stage (0, 0) at pixel (460, 590): like bg52. */
const B: Bounds = { left: -460, right: 740, top: -590, bottom: 310 };

/** A player standing on the floor at `x`. */
const on = (x: number): Place => ({ x, y: 0 });
/** The widest view's width on a stage with room for it. */
const WIDEST = S.screenW * S.wide;

describe('the camera', () => {
  it('shows one screen while the players are near each other on the floor', () => {
    const v = camera(on(0), on(S.startGap), 200, B, S);
    expect(v.w).toBe(S.screenW);
    expect(v.h).toBe(S.screenH);
    expect(200 - v.y).toBe(S.floorY);
  });

  it('centres on the midpoint of the two origins', () => {
    const v = camera(on(0), on(200), 200, B, S);
    expect(v.x + v.w / 2).toBeCloseTo(100);
  });

  it('widens as the players move apart, keeping the margin outside each, up to the widest view', () => {
    const gap = 500;
    const v = camera(on(0), on(gap), 200, B, S);
    expect(v.w).toBeCloseTo(gap + 2 * S.margin);
    expect(0 - v.x).toBeCloseTo(S.margin);
    expect(v.x + v.w - gap).toBeCloseTo(S.margin);
    expect(v.h).toBeCloseTo((v.w * S.screenH) / S.screenW); // the screen's shape is kept
    expect(camera(on(0), on(maxGap(S)), 200, B, S).w).toBe(WIDEST);
    let last = 0;
    for (let g = 0; g <= maxGap(S); g += 8) {
      const w = camera(on(0), on(g), 200, B, S).w;
      expect(w).toBeGreaterThanOrEqual(last); // never closes in as they move apart
      last = w;
    }
  });

  it('widens when a player is lifted, keeping the headroom above it', () => {
    const lift = 300;
    const v = camera(on(0), { x: 100, y: -lift }, 200, B, S);
    expect(v.w).toBeGreaterThan(S.screenW);
    expect(200 - lift - v.y).toBeCloseTo(S.headroom);
    expect(camera(on(0), { x: 100, y: -150 }, 200, B, S).w).toBe(S.screenW); // an ordinary height doesn't
  });

  it('never shows more than the stage has', () => {
    const small: Bounds = { left: -350, right: 350, top: -400, bottom: 100 };
    const v = camera(on(-300), on(300), 0, small, S);
    expect(v.w).toBeLessThanOrEqual(700);
    expect(v.h).toBeLessThanOrEqual(500);
    expect(v.x).toBeGreaterThanOrEqual(small.left);
    expect(v.y).toBeGreaterThanOrEqual(small.top);
  });

  it('keeps the floor the same share of the way down at every width', () => {
    for (const gap of [0, 450, 600, maxGap(S)]) {
      const v = camera(on(0), on(gap), 200, B, S);
      expect((200 - v.y) / v.h).toBeCloseTo(S.floorY / S.screenH);
    }
  });

  it('stops at the edges of the stage, at every width', () => {
    expect(camera(on(-450), on(-400), 200, B, S).x).toBe(B.left);
    const right = camera(on(700), on(730), 200, B, S);
    expect(right.x + right.w).toBeCloseTo(B.right);
    expect(camera(on(-430), on(200), 200, B, S).x).toBe(B.left);
    expect(camera(on(0), on(0), -400, B, S).y).toBe(B.top); // floor so high the view would leave the top
    const low = camera(on(0), on(0), 300, B, S);
    expect(low.y + low.h).toBeCloseTo(B.bottom);
  });
});

describe('the walls', () => {
  it('are the stage edges less edge', () => {
    expect(walls(B, S)).toEqual({ min: -436, max: 716 });
  });

  it('holds an origin inside the walls', () => {
    expect(clampX(-1000, -400, B, S)).toBe(-436);
    expect(clampX(5000, 700, B, S)).toBe(716);
    expect(clampX(10, 0, B, S)).toBe(10);
  });
});

describe('the maximum spacing', () => {
  it('is the widest view less the margin at each side', () => {
    expect(maxGap(S)).toBe(WIDEST - 2 * S.margin);
  });

  it('holds the moving origin within maxGap of the other, on either side', () => {
    expect(clampX(5000, -100, B, S)).toBe(-100 + maxGap(S));
    expect(clampX(-900, 0, B, S)).toBe(-436); // here the wall binds before the spacing
    expect(clampX(-300, 200, B, S)).toBe(-300);
    expect(clampX(-5000, 600, B, S)).toBe(600 - maxGap(S));
  });

  it('keeps both origins in view, the margin inside it, once the camera has followed', () => {
    const a = -100;
    const b = clampX(10000, a, B, S);
    const v = camera(on(a), on(b), 200, B, S);
    for (const x of [a, b]) {
      expect(x - v.x).toBeGreaterThanOrEqual(S.margin - 1e-9);
      expect(x - v.x).toBeLessThanOrEqual(v.w - S.margin + 1e-9);
    }
  });
});

describe('dragging', () => {
  const floor = 200;
  /** Where the point a drag holds lands on the screen, as shares of its width and height. */
  const held = (at: Place, grab: Place, other: Place) => {
    const v = camera(at, other, floor, B, S);
    return { fx: (at.x + grab.x - v.x) / v.w, fy: (floor + at.y + grab.y - v.y) / v.h };
  };
  /** A pixel and a half of the screen, as a share of it: the most a whole-pixel place can miss by. */
  const PIXEL = 1.5 / S.screenW;

  it('keeps the held point under the pointer while the camera follows and widens', () => {
    const other = on(100);
    const grab = { x: 10, y: -60 };
    for (const [fx, fy] of [[0.2, 0.5], [0.5, 0.7], [0.75, 0.6], [0.9, 0.3], [0.95, 0.15]]) {
      const at = dragTo(fx, fy, grab, on(0), other, floor, B, S);
      const got = held(at, grab, other);
      expect(Math.abs(got.fx - fx)).toBeLessThan(PIXEL);
      expect(Math.abs(got.fy - fy)).toBeLessThan(PIXEL);
    }
  });

  it('keeps it under the pointer once the view has stopped at a wall', () => {
    const other = on(-380);
    const at = dragTo(0.1, 0.9, { x: 0, y: 0 }, on(-300), other, floor, B, S);
    const v = camera(at, other, floor, B, S);
    expect(v.x).toBe(B.left);
    expect(Math.abs(held(at, { x: 0, y: 0 }, other).fx - 0.1)).toBeLessThan(PIXEL);
  });

  it('stops at the wall when dragged past the screen edge into a corner', () => {
    expect(dragTo(-0.2, 0.9, { x: 0, y: 0 }, on(-300), on(-380), floor, B, S).x).toBe(walls(B, S).min);
    expect(dragTo(1.2, 0.9, { x: 0, y: 0 }, on(600), on(700), floor, B, S).x).toBe(walls(B, S).max);
  });

  it('stops at the maximum spacing', () => {
    expect(dragTo(5, 0.9, { x: 0, y: 0 }, on(0), on(-100), floor, B, S).x).toBe(-100 + maxGap(S));
    expect(dragTo(-5, 0.9, { x: 0, y: 0 }, on(500), on(600), floor, B, S).x).toBe(600 - maxGap(S));
  });

  it('lifts off the floor, never below it, never above the ceiling, and snaps back near it', () => {
    const other = on(100);
    const none = { x: 0, y: 0 };
    const floorShare = S.floorY / S.screenH;
    expect(dragTo(0.4, 0.99, none, on(0), other, floor, B, S).y).toBe(0); // below the floor
    expect(dragTo(0.4, -3, none, on(0), other, floor, B, S).y).toBe(ceiling(floor, B, S)); // above the screen
    const up = (px: number) => dragTo(0.4, floorShare - px / S.screenH, none, on(0), other, floor, B, S).y;
    expect(up(100)).toBe(-100);
    expect(up(FLOOR_SNAP - 1)).toBe(0);
    expect(up(FLOOR_SNAP)).toBe(-FLOOR_SNAP);
  });

  it('gives whole pixels', () => {
    const at = dragTo(0.613, 0.427, { x: 3, y: -41 }, on(0), on(140), floor, B, S);
    expect(Number.isInteger(at.x)).toBe(true);
    expect(Number.isInteger(at.y)).toBe(true);
  });
});

describe('placement on a stage', () => {
  it('starts startGap apart around the stage centre', () => {
    const [a, b] = startPositions(B, S);
    expect(b - a).toBe(S.startGap);
    expect((a + b) / 2).toBe((B.left + B.right) / 2);
  });

  it('carries positions to a new stage relative to its centre, inside its walls', () => {
    const narrow: Bounds = { left: -300, right: 300, top: -500, bottom: 400 };
    const [a, b] = carryPositions(-436, -300, B, narrow, S);
    expect(a).toBe(walls(narrow, S).min);
    expect(b).toBeGreaterThanOrEqual(a);
    expect(b - a).toBeLessThanOrEqual(maxGap(S));
  });
});

describe('the arrow keys', () => {
  it('lift and lower a player a pixel at a time, never below the floor or above the ceiling, with no snap', () => {
    const floor = 200;
    const top = ceiling(floor, B, S);
    expect(top).toBe(-S.floorY * S.wide); // the top of the widest view
    expect(stepY(0, -1, floor, B, S)).toBe(-1);
    expect(stepY(-1, 1, floor, B, S)).toBe(0);
    expect(stepY(0, 1, floor, B, S)).toBe(0);
    expect(stepY(top + 3, -10, floor, B, S)).toBe(top);
  });
});

describe('a stage whose pictures failed', () => {
  it('is one screen, centred on stage x 0, with the floor on its floor row', () => {
    const b = plainBounds(200, S);
    expect(b).toEqual({ left: -320, right: 320, top: 200 - 440, bottom: 200 - 440 + 480 });
    expect(camera(on(-296), on(296), 200, b, S)).toEqual({ x: -320, y: 200 - 440, w: 640, h: 480 });
  });
});

describe("the screen's scale", () => {
  it('is a whole number of device pixels per game pixel when one or more fits', () => {
    expect(deviceScale(1000, 1000, 1, S)).toBe(1);
    expect(deviceScale(1300, 1000, 1, S)).toBe(2);
    expect(deviceScale(1000, 1000, 2, S)).toBe(3);
    expect(deviceScale(1300, 500, 1, S)).toBe(1);
  });

  it('is the fraction that fits on a narrow screen', () => {
    expect(deviceScale(320, 1000, 1, S)).toBe(0.5);
  });
});

describe('the hit test', () => {
  /** A 10 × 10 sprite whose left half is opaque, its top-left 30 sprite px left of and 40 above the origin; drawn SPRITE_SCALE (2) stage px to a sprite px. */
  const rgba = new Uint8ClampedArray(10 * 10 * 4);
  for (let y = 0; y < 10; y++) for (let x = 0; x < 5; x++) rgba[(y * 10 + x) * 4 + 3] = 255;
  const sprite = (facing: 1 | -1): Figure => ({
    x: 100,
    y: 0,
    facing,
    picture: { kind: 'sprite', image: { width: 10, height: 10 } as HTMLCanvasElement, rgba, rect: { x1: -30, y1: -40, x2: -20, y2: -30 }, boxes: new Map() },
  });
  const wiki = (facing: 1 | -1): Figure => ({ x: 100, y: 0, facing, picture: { kind: 'wiki', image: {} as HTMLImageElement, part: drawnPart(160, 240, { scale: 2, x: 80, y: 240 }), rect: measuredRect(160, 240, { scale: 2, x: 80, y: 240 }) } });

  it("hits a game sprite's opaque pixel, misses a transparent one", () => {
    expect(hitTest(sprite(1), 200, 100 - 56, 200 - 70)).toBe(true);
    expect(hitTest(sprite(1), 200, 100 - 44, 200 - 70)).toBe(false);
    expect(hitTest(sprite(1), 200, 100 - 28, 200 - 35)).toBe(false); // where it would be at its own size
  });

  it('mirrors the sprite about its origin when facing left', () => {
    expect(hitTest(sprite(-1), 200, 100 + 56, 200 - 70)).toBe(true);
    expect(hitTest(sprite(-1), 200, 100 - 56, 200 - 70)).toBe(false);
  });

  it("hits anywhere in a frame data picture's rectangle, bottom centre at the origin, and nowhere outside it", () => {
    expect(hitTest(wiki(1), 200, 100 - 79, 200 - 239)).toBe(true);
    expect(hitTest(wiki(-1), 200, 100 + 79, 200 - 239)).toBe(true);
    expect(hitTest(wiki(1), 200, 100 - 81, 200 - 60)).toBe(false);
    expect(hitTest(wiki(1), 200, 100, 200 - 241)).toBe(false);
  });

  it("hits a measured picture where its measure puts it: the character's origin at the picture's own point", () => {
    // A 300 × 200 picture at 2 picture px to a sprite px, the character's origin at its pixel (60, 180): it covers 60 stage px left of the origin, 240 right, 180 up, 20 down.
    const placed: Figure = { x: 100, y: 0, facing: 1, picture: { kind: 'wiki', image: {} as HTMLImageElement, part: drawnPart(300, 200, { scale: 2, x: 60, y: 180 }), rect: measuredRect(300, 200, { scale: 2, x: 60, y: 180 }) } };
    expect(hitTest(placed, 200, 100 + 239, 200 - 179)).toBe(true);
    expect(hitTest(placed, 200, 100 - 59, 200 + 19)).toBe(true);
    expect(hitTest(placed, 200, 100 - 61, 200 - 100)).toBe(false);
    expect(hitTest(placed, 200, 100 + 100, 200 + 21)).toBe(false);
    expect(hitTest({ ...placed, facing: -1 }, 200, 100 - 239, 200 - 179)).toBe(true);
  });

  it('always hits near the origin, so a player with no picture can be dragged', () => {
    const none: Figure = { x: 100, y: 0, facing: 1, picture: { kind: 'none' } };
    expect(hitTest(none, 200, 105, 195)).toBe(true);
    expect(hitTest(none, 200, 130, 195)).toBe(false);
  });
});
