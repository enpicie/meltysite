// Draws a move's still: its boxes only, no sprite, as the sprite viewer draws boxes (sprite-viewer
// src/view/stage.ts).
import type { Bounds, SlotBox } from './data.ts';

/** Game pixels of empty space around the view's bounds. */
const MARGIN = 16;

/** The still's background, and each box's colour: also what `npm run match`'s report pages draw with. */
export const BACKGROUND = '#2b2b2b';
/** ha6.md §Slot categories, by `category`: collision, hurt, special 9–10, clash, projectile, special 13–24, attack. */
const CATEGORY_RGB = ['255,255,255', '51,255,51', '0,0,255', '255,255,0', '0,255,255', '128,0,255', '255,51,51'];
/**
 * A slot's drawing category (ha6.md §Slot categories): the colour a player sees. The one slot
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
 * Draws `boxes` on `canvas` at the canvas's current size. `bounds` fixes the view (game pixels) so
 * every day is drawn at the same scale and place. Only the boxes are drawn: no ground line and no
 * mark at the character's feet (Noah, 2026-12-04: "no origin/line is needed just the boxes as the
 * origin could be confusing").
 */
export function drawStill(canvas: HTMLCanvasElement, boxes: readonly SlotBox[], bounds: Bounds): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser has no 2D canvas.');
  const viewW = bounds.x2 - bounds.x1 + 2 * MARGIN;
  const viewH = bounds.y2 - bounds.y1 + 2 * MARGIN;
  canvas.style.aspectRatio = `${viewW} / ${viewH}`;
  // The page sizes the still by its height (style.css #stage), so it needs the view's shape.
  canvas.style.setProperty('--ratio', String(viewW / viewH));
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
  const h = Math.max(1, Math.round((w * viewH) / viewW));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const s = w / viewW; // device px per game px
  const ox = (MARGIN - bounds.x1) * s;
  const oy = (MARGIN - bounds.y1) * s;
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
