// Draws a move's still: its boxes only, no sprite, as the sprite viewer draws boxes (sprite-viewer
// src/view/stage.ts).
import type { Bounds, SlotBox } from './data.ts';

/** Game pixels of empty space around the view's bounds. */
const MARGIN = 16;

/** The still's background, and each box's colour: also what `npm run match`'s report pages draw with. */
export const BACKGROUND = '#2b2b2b';
/** Box colours, by `category`: collision, hurt, special 9–10, clash, projectile, special 13–24, attack. */
const CATEGORY_RGB = ['255,255,255', '51,255,51', '0,0,255', '255,255,0', '0,255,255', '128,0,255', '255,51,51'];
/**
 * A slot's drawing category: the colour a player sees. The one slot
 * rule, for what the still draws and for what `npm run match` compares and counts
 * (scripts/moves.ts lookKey, scripts/match-rules.ts kindsOf), so the two can't disagree.
 */
export const category = (slot: number): number => (slot === 0 ? 0 : slot <= 8 ? 1 : slot <= 10 ? 2 : slot <= 12 ? slot - 8 : slot <= 24 ? 5 : 6);
/** A hurt box (green): slots 1 to 8. */
export const isHurt = (slot: number): boolean => category(slot) === 1;
/** An attack box (red): slots 25 and up. */
export const isAttack = (slot: number): boolean => category(slot) === 6;
/** A box's colour as the still draws it, by its slot: `r,g,b`. */
export const slotRgb = (slot: number): string => CATEGORY_RGB[category(slot)];

/**
 * The zoom levels, as multiples of the whole view: two steps down from the one a still opens at,
 * and two steps up. At 1 the whole view shows, so nothing is ever out of reach.
 */
export const ZOOMS: readonly number[] = [1, 1.5, 2, 2.5, 3];
/** The level a still opens at (an index into ZOOMS), when its boxes fit there. */
export const OPENS_AT = 2;
/** Game pixels kept clear between the boxes and the edge of the window, for a level to count as fitting. */
const CLEAR = 8;

/** The whole view's size in game pixels, margin included: the canvas has this shape at every zoom. */
export function viewSize(bounds: Bounds): { w: number; h: number } {
  return { w: bounds.x2 - bounds.x1 + 2 * MARGIN, h: bounds.y2 - bounds.y1 + 2 * MARGIN };
}

/** The smallest rectangle holding every box; null with no boxes. */
function extent(boxes: readonly SlotBox[]): Bounds | null {
  if (boxes.length === 0) return null;
  const xs = boxes.flatMap(([, x1, , x2]) => [x1, x2]);
  const ys = boxes.flatMap(([, , y1, , y2]) => [y1, y2]);
  return { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
}

/**
 * The part of the view shown at `zoom` (a multiple, 1 or more), in game pixels: the view's shape,
 * `zoom` times smaller, centred on the boxes and kept inside the view. At 1 it is the whole view.
 */
export function windowOf(boxes: readonly SlotBox[], bounds: Bounds, zoom: number): { x: number; y: number; w: number; h: number } {
  const view = viewSize(bounds);
  const w = view.w / zoom;
  const h = view.h / zoom;
  const left = bounds.x1 - MARGIN;
  const top = bounds.y1 - MARGIN;
  const e = extent(boxes);
  const within = (centre: number, size: number, start: number, whole: number) => Math.min(Math.max(centre - size / 2, start), start + whole - size);
  return {
    x: within(e ? (e.x1 + e.x2) / 2 : left + view.w / 2, w, left, view.w),
    y: within(e ? (e.y1 + e.y2) / 2 : top + view.h / 2, h, top, view.h),
    w,
    h,
  };
}

/**
 * The level a still opens at (an index into ZOOMS): OPENS_AT, or for boxes too large for it the
 * closest level below that shows them whole. A phone has no zoom buttons, so no box may open cut off.
 */
export function openingZoom(boxes: readonly SlotBox[], bounds: Bounds): number {
  const e = extent(boxes);
  if (!e) return OPENS_AT;
  const view = viewSize(bounds);
  const fits = (zoom: number) => e.x2 - e.x1 + 2 * CLEAR <= view.w / zoom && e.y2 - e.y1 + 2 * CLEAR <= view.h / zoom;
  let level = OPENS_AT;
  while (level > 0 && !fits(ZOOMS[level])) level--;
  return level;
}

/**
 * Draws `boxes` on `canvas` at the canvas's current size, at `zoom` (a multiple of the whole view,
 * windowOf). `bounds` fixes the view (game pixels), so a level draws every day at the same scale.
 * Only the boxes are drawn: no ground line and no mark at the character's feet, as an origin could
 * be confusing.
 */
export function drawStill(canvas: HTMLCanvasElement, boxes: readonly SlotBox[], bounds: Bounds, zoom = 1): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser has no 2D canvas.');
  const view = viewSize(bounds);
  canvas.style.aspectRatio = `${view.w} / ${view.h}`;
  const dpr = window.devicePixelRatio || 1;
  // The width as drawn on screen, which the page's own scale (style.css --game-zoom) is part of.
  const w = Math.max(1, Math.round(canvas.getBoundingClientRect().width * dpr));
  const h = Math.max(1, Math.round((w * view.h) / view.w));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const shown = windowOf(boxes, bounds, zoom);
  const s = w / shown.w; // device px per game px
  const ox = -shown.x * s;
  const oy = -shown.y * s;
  const line = Math.max(1, Math.round(dpr));
  ctx.fillStyle = BACKGROUND;
  ctx.fillRect(0, 0, w, h);
  for (const [slot, x1, y1, x2, y2] of boxes) {
    const rgb = slotRgb(slot);
    const left = Math.round(ox + Math.min(x1, x2) * s);
    const top = Math.round(oy + Math.min(y1, y2) * s);
    const width = Math.round(ox + Math.max(x1, x2) * s) - left;
    const height = Math.round(oy + Math.max(y1, y2) * s) - top;
    ctx.fillStyle = `rgba(${rgb},0.3)`;
    ctx.fillRect(left, top, width, height);
    if (width > 2 * line && height > 2 * line) {
      ctx.strokeStyle = `rgba(${rgb},0.6)`;
      ctx.lineWidth = line;
      ctx.strokeRect(left + line / 2, top + line / 2, width - line, height - line);
    }
  }
}
