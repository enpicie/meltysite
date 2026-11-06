// Canvas drawing: sprite, boxes, origin (doc §Rendering; rulings 38–43).
import type { Box } from '../formats/ha6';

/** Fixed CSS size of the stage (ruling 38). */
export const CSS_WIDTH = 800;
export const CSS_HEIGHT = 600;
/** The origin sits 80 CSS px above the bottom, at the horizontal centre (doc §Rendering). */
const ORIGIN_FROM_BOTTOM = 80;

const BACKGROUND = '#2b2b2b';
const GROUND = 'rgba(255, 255, 255, 0.25)';
const CROSSHAIR = '#ff00ff';
const CROSSHAIR_ARM = 8; // CSS px
const FILL_ALPHA = 0.3;
const OUTLINE_ALPHA = 0.6;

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

/**
 * Slot categories and colors from docs/formats/ha6.md §Slot categories (colors as 0–1, scaled
 * with Math.round(v·255), ruling 42). The meanings are an interpretation recorded in ha6.md and
 * are unverified against the game.
 */
export function slotCategory(slot: number): SlotCategory {
  if (slot === 0) return { name: 'collision', rgb: rgb(1, 1, 1) };
  if (slot >= 1 && slot <= 8) return { name: 'hurt', rgb: rgb(0.2, 1, 0.2) };
  if (slot === 9 || slot === 10) return { name: 'special', rgb: rgb(0, 0, 1) };
  if (slot === 11) return { name: 'clash', rgb: rgb(1, 1, 0) };
  if (slot === 12) return { name: 'projectile', rgb: rgb(0, 1, 1) };
  if (slot >= 13 && slot <= 24) return { name: 'special', rgb: rgb(0.5, 0, 1) };
  return { name: 'attack', rgb: rgb(1, 0.2, 0.2) }; // 25–32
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
    canvas.style.width = `${CSS_WIDTH}px`;
    canvas.style.height = `${CSS_HEIGHT}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    this.ctx = ctx;
  }

  /** Current device pixel ratio (read on every redraw, ruling 38). */
  get dpr(): number {
    return window.devicePixelRatio || 1;
  }

  /** Draws `scene`, or only the background when `scene` is null (nothing to show). */
  draw(scene: Scene | null, zoom: number): void {
    const dpr = this.dpr;
    const w = Math.round(CSS_WIDTH * dpr);
    const h = Math.round(CSS_HEIGHT * dpr);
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

    // Origin in device pixels, rounded to whole pixels (ruling 39).
    const ox = Math.round((CSS_WIDTH / 2) * dpr);
    const oy = Math.round((CSS_HEIGHT - ORIGIN_FROM_BOTTOM) * dpr);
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
