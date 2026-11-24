// The pure parts of the stage. Default view: docs/dispatch/2026-11-23-default-view.md
// requirement 1 (one scale for every move, ground line low; it replaced the 2026-11-21 per-move
// fit, whose moveExtent and fitTransform tests went with it). Colors and categories:
// phase-2-poc.md §UI Boxes, D21, ha6.md §Slot categories.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Box } from '../../src/formats/ha6';
import {
  CATEGORIES,
  categoryIndex,
  GROUND_Y_FRACTION,
  slotCategory,
  spriteRect,
  Stage,
  viewTransform,
  VISIBLE_GAME_HEIGHT,
  type Scene,
} from '../../src/view/stage';

describe('spriteRect: placed at (−128 + offsetX + x1, −224 + offsetY + y1), native size (cg.md §Placing)', () => {
  it('places a decoded sprite', () => {
    expect(spriteRect(0, 0, { x1: 100, y1: 40, width: 60, height: 184 })).toEqual({ x1: -28, y1: -184, x2: 32, y2: 0 });
    expect(spriteRect(-10, 5, { x1: 0, y1: 0, width: 1, height: 1 })).toEqual({ x1: -138, y1: -219, x2: -137, y2: -218 });
  });
});

// ---------------------------------------------------------------------------
// Default view (dispatch 2026-11-23, requirement 1)
// ---------------------------------------------------------------------------

/** Standing Crescent Akiha, pattern 0 frame 0: the hurt box measured in the dispatch. */
const AKIHA_HURT: Box = [-14, -94, 16, 0];

describe('default view: the scale is the stage height / VISIBLE_GAME_HEIGHT', () => {
  it('the constants are the dispatch values: 320 game px visible, ground 84% down', () => {
    expect(VISIBLE_GAME_HEIGHT).toBe(320);
    expect(GROUND_Y_FRACTION).toBe(0.84);
  });

  it('scale = stage height × dpr / 320 device px per game px, fractional', () => {
    expect(viewTransform(800, 450, 1).scale).toBeCloseTo(450 / 320, 12);
    expect(viewTransform(1126, 1070, 1).scale).toBeCloseTo(1070 / 320, 12);
    expect(viewTransform(800, 450, 2).scale).toBeCloseTo(900 / 320, 12);
  });

  it("standing Crescent Akiha's 94 px hurt box is 29–30% of the stage height, at any size", () => {
    const tall = AKIHA_HURT[3] - AKIHA_HURT[1];
    expect(tall).toBe(94);
    for (const [w, h, dpr] of [
      [580, 340, 1],
      [800, 450, 1],
      [1126, 1070, 1],
      [1600, 900, 1.5],
    ]) {
      const share = (tall * viewTransform(w, h, dpr).scale) / (h * dpr);
      expect(share, `${w}×${h} @${dpr}`).toBeGreaterThanOrEqual(0.29);
      expect(share, `${w}×${h} @${dpr}`).toBeLessThanOrEqual(0.3);
    }
  });
});

describe('default view: the origin is centred across and the ground line is 84% down', () => {
  it('places the origin at (width / 2, 0.84 × height) in device px', () => {
    expect(viewTransform(800, 450, 1)).toMatchObject({ ox: 400, oy: 378 });
    expect(viewTransform(1126, 1070, 1)).toMatchObject({ ox: 563, oy: 899 }); // 898.8 rounded
    expect(viewTransform(800, 450, 2)).toMatchObject({ ox: 800, oy: 756 });
  });

  it('rounds the origin to a whole device pixel (ruling 39), within half a pixel of the target', () => {
    const { ox, oy } = viewTransform(777, 431, 1.25);
    expect(Number.isInteger(ox) && Number.isInteger(oy)).toBe(true);
    expect(Math.abs(ox - (777 * 1.25) / 2)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(oy - 0.84 * 431 * 1.25)).toBeLessThanOrEqual(0.5);
  });

  it('leaves 16% of the stage below the ground: 51.2 game px', () => {
    const t = viewTransform(800, 450, 1);
    expect((450 - t.oy) / t.scale).toBeCloseTo(51.2, 0);
  });
});

/** A fake canvas whose 2D context records every draw with the transform it was made under. */
function fakeCanvas(width: number, height: number) {
  const draws: { op: string; transform: number[] }[] = [];
  let transform = [1, 0, 0, 1, 0, 0];
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    imageSmoothingEnabled: true,
    setTransform: (...m: number[]) => {
      transform = m;
    },
    fillRect: () => draws.push({ op: 'fillRect', transform }),
    strokeRect: () => draws.push({ op: 'strokeRect', transform }),
    drawImage: () => draws.push({ op: 'drawImage', transform }),
  };
  const canvas = { width: 0, height: 0, clientWidth: width, clientHeight: height, getContext: () => ctx };
  return { canvas, draws };
}

/** The game-px transforms a draw used (the sprite and the box fills): every one whose scale isn't 1. */
const gameTransforms = (draws: { op: string; transform: number[] }[]) =>
  draws.filter((d) => d.op === 'drawImage' || (d.op === 'fillRect' && d.transform[0] !== 1)).map((d) => d.transform);

const ON = { categories: [true, true, true, true, true, true, true], origin: true, ground: true };
const bitmap = (width: number, height: number) => ({ width, height }) as ImageBitmap;
/** Standing Akiha's first frame, as drawn (a 64×128 sprite and the hurt box). */
const STANDING: Scene = { offsetX: 0, offsetY: 0, sprite: { bitmap: bitmap(64, 128), x1: 96, y1: 96 }, boxes: [[1, AKIHA_HURT]] };
/** A move far bigger than standing: a sprite high above the origin and a long attack box. */
const BIG_MOVE: Scene = {
  offsetX: 40,
  offsetY: -180,
  sprite: { bitmap: bitmap(200, 240), x1: 0, y1: 0 },
  boxes: [
    [1, [-40, -300, 60, -180]],
    [25, [20, -250, 420, -200]],
  ],
};

describe('default view: Stage.draw uses one scale for every move; only a resize changes it', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('two different patterns draw with the identical scale and origin', () => {
    vi.stubGlobal('window', { devicePixelRatio: 1 });
    const { canvas, draws } = fakeCanvas(800, 450);
    const stage = new Stage(canvas as unknown as HTMLCanvasElement);
    stage.draw(STANDING, ON);
    const a = gameTransforms(draws.splice(0));
    stage.draw(BIG_MOVE, ON);
    const b = gameTransforms(draws.splice(0));
    const s = 450 / 320;
    expect(a).toHaveLength(2); // sprite + hurt fill
    expect(b).toHaveLength(3); // sprite + two box fills
    for (const t of [...a, ...b]) expect(t).toEqual([s, 0, 0, s, 400, 378]);
  });

  it('a frame draws at the same scale before and after its sprite arrives', () => {
    vi.stubGlobal('window', { devicePixelRatio: 1 });
    const { canvas, draws } = fakeCanvas(800, 450);
    const stage = new Stage(canvas as unknown as HTMLCanvasElement);
    stage.draw({ ...BIG_MOVE, sprite: null }, ON);
    const before = gameTransforms(draws.splice(0));
    stage.draw(BIG_MOVE, ON);
    const after = gameTransforms(draws.splice(0));
    expect(before[0]).toEqual(after[0]);
  });

  it('resizing the stage scales in proportion to its height; a width change keeps the scale', () => {
    vi.stubGlobal('window', { devicePixelRatio: 1 });
    const { canvas, draws } = fakeCanvas(800, 450);
    const stage = new Stage(canvas as unknown as HTMLCanvasElement);
    stage.draw(STANDING, ON);
    const small = gameTransforms(draws.splice(0))[0];
    canvas.clientHeight = 675; // ×1.5
    stage.draw(STANDING, ON);
    const tall = gameTransforms(draws.splice(0))[0];
    expect(tall[0] / small[0]).toBeCloseTo(1.5, 12);
    expect(tall[5]).toBe(Math.round(0.84 * 675));
    canvas.clientWidth = 1600; // width only
    stage.draw(STANDING, ON);
    const wide = gameTransforms(draws.splice(0))[0];
    expect(wide[0]).toBe(tall[0]);
    expect([wide[4], wide[5]]).toEqual([800, tall[5]]);
  });

  it('pure form: scale ∝ stage height, independent of width', () => {
    expect(viewTransform(800, 900, 1).scale).toBeCloseTo(2 * viewTransform(800, 450, 1).scale, 12);
    expect(viewTransform(1600, 450, 1)).toEqual({ ...viewTransform(800, 450, 1), ox: 800 });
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
