// Canvas drawing: sprite, boxes, origin (phase-1.md §Rendering; rulings 38–43). Phase 2
// (phase-2-poc.md §UI Stage, D19, D21): the canvas fills its container, zoom is an integer with
// Fit as the default, and box categories can be hidden. Draw order, colors, crosshair and
// missing-sprite rules are phase 1's.
import type { Box } from '../formats/ha6';

const BACKGROUND = '#2b2b2b';
const GROUND = 'rgba(255, 255, 255, 0.25)';
const CROSSHAIR = '#ff00ff';
const CROSSHAIR_ARM = 8; // CSS px
const FILL_ALPHA = 0.3;
const OUTLINE_ALPHA = 0.6;

/** Fit frames origin-space x ∈ [−160, 160] and y ∈ [−256, 32] (the 256×256 cell plus margins). */
const FIT_W = 320;
const FIT_H = 288;
/** The origin sits this many origin-space px below the centre, so that box is centred. */
const ORIGIN_BELOW_CENTRE = 112;
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 6;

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

/** Fit zoom for a W×H CSS px view: max(1, floor(min(W / 320, H / 288))) (§UI Stage). */
export function fitZoom(width: number, height: number): number {
  return Math.max(MIN_ZOOM, Math.floor(Math.min(width / FIT_W, height / FIT_H)));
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

  /** The canvas's CSS size (it fills its grid cell; D19). */
  get cssSize(): { width: number; height: number } {
    return { width: Math.max(1, this.canvas.clientWidth), height: Math.max(1, this.canvas.clientHeight) };
  }

  /** Fit zoom for the current size. */
  fitZoom(): number {
    const { width, height } = this.cssSize;
    return fitZoom(width, height);
  }

  /**
   * Draws `scene`, or only the background when `scene` is null (nothing to show). `visible[i]`
   * hides category i's boxes when false (R7).
   */
  draw(scene: Scene | null, zoom: number, visible: readonly boolean[] = CATEGORIES.map(() => true)): void {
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

    // Origin in device pixels, rounded to whole pixels (ruling 39): centred horizontally, and
    // 112·zoom CSS px below the vertical centre so the Fit box is centred.
    const ox = Math.round((cssW / 2) * dpr);
    const oy = Math.round((cssH / 2 + ORIGIN_BELOW_CENTRE * zoom) * dpr);
    const s = zoom * dpr;

    // 2. ground line: the device-pixel row whose top edge is origin y = 0 (ruling 43)
    ctx.fillStyle = GROUND;
    ctx.fillRect(0, oy, w, 1);

    // 3. sprite at (−128 + offsetX + x1, −224 + offsetY + y1), native size (cg.md §Placing)
    if (scene.sprite) {
      ctx.setTransform(s, 0, 0, s, ox, oy);
      ctx.imageSmoothingEnabled = false;
      const { bitmap, x1, y1 } = scene.sprite;
      ctx.drawImage(bitmap, -128 + scene.offsetX + x1, -224 + scene.offsetY + y1);
    }

    // 4. boxes, ascending slots so higher slots draw on top (doc §Rendering; rulings 40, 41)
    for (const [slot, [x1, y1, x2, y2]] of scene.boxes) {
      if (visible[categoryIndex(slot)] === false) continue;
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
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const arm = Math.round(CROSSHAIR_ARM * dpr);
    ctx.fillStyle = CROSSHAIR;
    ctx.fillRect(ox - arm, oy, 2 * arm + 1, 1);
    ctx.fillRect(ox, oy - arm, 1, 2 * arm + 1);
  }
}
