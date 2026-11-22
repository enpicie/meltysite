// Canvas drawing: sprite, boxes, origin (phase-1.md §Rendering; rulings 38–43). The canvas
// fills its container; the scale fits the whole move into it (design note 2026-11-21 §Fit,
// replacing phase 2's integer zoom), times the zoom multiplier (dispatch 2026-11-22). Box
// categories, the origin `+` and the ground line can each be hidden. Draw order, colors, crosshair
// and missing-sprite rules are phase 1's. paintScene is shared with the PNG export.
import type { Box } from '../formats/ha6';

const BACKGROUND = '#2b2b2b';
const GROUND = 'rgba(255, 255, 255, 0.25)';
const CROSSHAIR = '#ff00ff';
const CROSSHAIR_ARM = 8; // CSS px
const FILL_ALPHA = 0.3;
const OUTLINE_ALPHA = 0.6;

/** CSS px kept clear around the move. */
const FIT_PAD = 16;
/** An extent narrower than this (game px) on an axis is widened to it, so the scale stays finite. */
export const MIN_EXTENT = 64;

export interface SlotCategory {
  /** Short name for the readout (ruling 46). */
  name: string;
  rgb: [number, number, number];
}

const rgb = (r: number, g: number, b: number): [number, number, number] => [
  Math.round(r * 255),
  Math.round(g * 255),
  Math.round(b * 255),
];

/** The 7 legend categories (D21: "special" split into 9–10 and 13–24), ha6.md colors. */
export const CATEGORIES: { label: string; slots: string; rgb: [number, number, number] }[] = [
  { label: 'collision', slots: '0', rgb: rgb(1, 1, 1) },
  { label: 'hurt', slots: '1–8', rgb: rgb(0.2, 1, 0.2) },
  { label: 'special', slots: '9–10', rgb: rgb(0, 0, 1) },
  { label: 'clash', slots: '11', rgb: rgb(1, 1, 0) },
  { label: 'projectile', slots: '12', rgb: rgb(0, 1, 1) },
  { label: 'special', slots: '13–24', rgb: rgb(0.5, 0, 1) },
  { label: 'attack', slots: '25–32', rgb: rgb(1, 0.2, 0.2) },
];

/** Index into CATEGORIES for a box slot. */
export function categoryIndex(slot: number): number {
  if (slot === 0) return 0;
  if (slot >= 1 && slot <= 8) return 1;
  if (slot === 9 || slot === 10) return 2;
  if (slot === 11) return 3;
  if (slot === 12) return 4;
  if (slot >= 13 && slot <= 24) return 5;
  return 6; // 25–32
}

/**
 * Slot categories and colors from docs/formats/ha6.md §Slot categories (colors as 0–1, scaled
 * with Math.round(v·255), ruling 42). The meanings are an interpretation recorded in ha6.md and
 * are unverified against the game.
 */
export function slotCategory(slot: number): SlotCategory {
  const c = CATEGORIES[categoryIndex(slot)];
  return { name: c.label, rgb: c.rgb };
}

/** A rectangle in game (origin-space) pixels, x1 ≤ x2 and y1 ≤ y2. */
export interface Rect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** Placed rectangle of a decoded sprite (cg.md §Placing). */
export function spriteRect(offsetX: number, offsetY: number, s: { x1: number; y1: number; width: number; height: number }): Rect {
  const x = -128 + offsetX + s.x1;
  const y = -224 + offsetY + s.y1;
  return { x1: x, y1: y, x2: x + s.width, y2: y + s.height };
}

/**
 * The extent of a move: the origin, every box (shown or hidden) and every placed sprite rectangle
 * given, widened to MIN_EXTENT on a narrow axis.
 */
export function moveExtent(boxes: Iterable<Box>, sprites: Iterable<Rect>): Rect {
  const r = { x1: 0, y1: 0, x2: 0, y2: 0 };
  const add = (x1: number, y1: number, x2: number, y2: number) => {
    r.x1 = Math.min(r.x1, x1, x2);
    r.x2 = Math.max(r.x2, x1, x2);
    r.y1 = Math.min(r.y1, y1, y2);
    r.y2 = Math.max(r.y2, y1, y2);
  };
  for (const [x1, y1, x2, y2] of boxes) add(x1, y1, x2, y2);
  for (const s of sprites) add(s.x1, s.y1, s.x2, s.y2);
  for (const [lo, hi] of [['x1', 'x2'], ['y1', 'y2']] as const) {
    const size = r[hi] - r[lo];
    if (size < MIN_EXTENT) {
      const mid = (r[lo] + r[hi]) / 2;
      r[lo] = mid - MIN_EXTENT / 2;
      r[hi] = mid + MIN_EXTENT / 2;
    }
  }
  return r;
}

/** Device px per game px, and where the origin lands (whole device pixels). */
export interface Transform {
  scale: number;
  ox: number;
  oy: number;
}

/**
 * Fractional fit of `extent` into a cssW×cssH view with FIT_PAD CSS px clear on each side, times
 * `zoom`: `scale` is device px per game px; the extent is centred, so zoom is centred on the view's
 * centre, and the origin (ox, oy) is rounded to a whole device pixel (ruling 39).
 */
export function fitTransform(extent: Rect, cssW: number, cssH: number, dpr: number, zoom = 1): Transform {
  const availW = Math.max(1, cssW - 2 * FIT_PAD) * dpr;
  const availH = Math.max(1, cssH - 2 * FIT_PAD) * dpr;
  const scale = zoom * Math.min(availW / (extent.x2 - extent.x1), availH / (extent.y2 - extent.y1));
  const ox = Math.round((cssW * dpr) / 2 - (scale * (extent.x1 + extent.x2)) / 2);
  const oy = Math.round((cssH * dpr) / 2 - (scale * (extent.y1 + extent.y2)) / 2);
  return { scale, ox, oy };
}

/** What to draw besides the sprite. `categories[i]` false hides category i's boxes (R7). */
export interface OverlayFlags {
  categories: readonly boolean[];
  origin: boolean;
  ground: boolean;
}

export interface SpriteDraw {
  bitmap: ImageBitmap;
  x1: number;
  y1: number;
}

export interface Scene {
  offsetX: number;
  offsetY: number;
  sprite: SpriteDraw | null;
  /** Ascending slot order. */
  boxes: [number, Box][];
}

export class Stage {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    this.ctx = ctx;
  }

  /** Current device pixel ratio (read on every redraw, ruling 38). */
  get dpr(): number {
    return window.devicePixelRatio || 1;
  }

  /** The canvas's CSS size (it fills its container). */
  get cssSize(): { width: number; height: number } {
    return { width: Math.max(1, this.canvas.clientWidth), height: Math.max(1, this.canvas.clientHeight) };
  }

  /** Draws `scene` fitted to `extent` and zoomed by `zoom`, or only the background when `scene` is null. */
  draw(scene: Scene | null, extent: Rect, show: OverlayFlags, zoom = 1): void {
    const dpr = this.dpr;
    const { width: cssW, height: cssH } = this.cssSize;
    const w = Math.round(cssW * dpr);
    const h = Math.round(cssH * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 1;

    // 1. background
    ctx.fillStyle = BACKGROUND;
    ctx.fillRect(0, 0, w, h);
    if (!scene) return;
    paintScene(ctx, scene, fitTransform(extent, cssW, cssH, dpr, zoom), show, w, dpr);
  }
}

/** The 2D context calls paintScene makes (a CanvasRenderingContext2D; a recorder in tests). */
export type PaintContext = Pick<
  CanvasRenderingContext2D,
  'setTransform' | 'fillRect' | 'strokeRect' | 'drawImage' | 'fillStyle' | 'strokeStyle' | 'lineWidth' | 'imageSmoothingEnabled'
>;

/**
 * Steps 2–5 of the draw order onto `ctx` at transform `t`, over a canvas `w` device px wide: the
 * ground line, the sprite, the shown boxes and the origin crosshair. The background is the
 * caller's (the stage fills it; the PNG export leaves it transparent).
 */
export function paintScene(ctx: PaintContext, scene: Scene, t: Transform, show: OverlayFlags, w: number, dpr: number): void {
  const { scale: s, ox, oy } = t;

  // 2. ground line: the device-pixel row whose top edge is origin y = 0 (ruling 43)
  if (show.ground) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = GROUND;
    ctx.fillRect(0, oy, w, 1);
  }

  // 3. sprite at (−128 + offsetX + x1, −224 + offsetY + y1), nearest-neighbour (cg.md §Placing)
  if (scene.sprite) {
    ctx.setTransform(s, 0, 0, s, ox, oy);
    ctx.imageSmoothingEnabled = false;
    const { bitmap, x1, y1 } = scene.sprite;
    ctx.drawImage(bitmap, -128 + scene.offsetX + x1, -224 + scene.offsetY + y1);
  }

  // 4. boxes, ascending slots so higher slots draw on top (doc §Rendering; rulings 40, 41)
  for (const [slot, [x1, y1, x2, y2]] of scene.boxes) {
    if (show.categories[categoryIndex(slot)] === false) continue;
    const [r, g, b] = slotCategory(slot).rgb;
    ctx.setTransform(s, 0, 0, s, ox, oy);
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${FILL_ALPHA})`;
    ctx.fillRect(x1, y1, x2 - x1, y2 - y1); // corner to corner, no +1
    // 1-device-px outline inset by half a pixel inside the rectangle's device edge
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const left = Math.round(ox + Math.min(x1, x2) * s);
    const right = Math.round(ox + Math.max(x1, x2) * s);
    const top = Math.round(oy + Math.min(y1, y2) * s);
    const bottom = Math.round(oy + Math.max(y1, y2) * s);
    if (right - left >= 1 && bottom - top >= 1) {
      ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${OUTLINE_ALPHA})`;
      ctx.lineWidth = 1;
      ctx.strokeRect(left + 0.5, top + 0.5, right - left - 1, bottom - top - 1);
    }
  }

  // 5. origin crosshair, arms ±8 CSS px, 1 device px wide (ruling 42)
  if (show.origin) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const arm = Math.round(CROSSHAIR_ARM * dpr);
    ctx.fillStyle = CROSSHAIR;
    ctx.fillRect(ox - arm, oy, 2 * arm + 1, 1);
    ctx.fillRect(ox, oy - arm, 1, 2 * arm + 1);
  }
}
