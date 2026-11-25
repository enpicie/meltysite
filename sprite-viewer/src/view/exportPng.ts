// Export the current frame as a PNG (dispatch 2026-11-22, requirement 2): native size (1 sprite
// pixel = 1 image pixel, whatever the zoom), transparent background, cropped to the content. With
// "Include boxes", the boxes the stage shows (Toggle Views categories) are drawn too and the image
// grows to hold them. The origin + and the ground line are never exported. Client-side only.
// Cropping is two steps: paint the sprite's decoded rectangle (and the shown boxes), then trim the
// fully transparent rows and columns at the edges, since a decoded .cg rectangle can carry them.
import type { Box } from '../formats/ha6';
import { el, keepFocus } from './dom';
import { categoryIndex, paintScene, type PaintContext, type Rect, type Scene } from './stage';

/**
 * The area to paint, in game pixels, or null when there is nothing to export (the button is
 * disabled). It is the union of the placed sprite rectangle (when there is one) and, when
 * `categories` is given (the box is checked), every box whose category is shown and that covers
 * at least one pixel.
 */
export function exportBounds(sprite: Rect | null, boxes: [number, Box][], categories: readonly boolean[] | null): Rect | null {
  const rects: Rect[] = sprite ? [sprite] : [];
  if (categories) {
    for (const [slot, [x1, y1, x2, y2]] of boxes) {
      if (categories[categoryIndex(slot)] === false || x1 === x2 || y1 === y2) continue;
      rects.push({ x1: Math.min(x1, x2), y1: Math.min(y1, y2), x2: Math.max(x1, x2), y2: Math.max(y1, y2) });
    }
  }
  if (rects.length === 0) return null;
  return {
    x1: Math.min(...rects.map((r) => r.x1)),
    y1: Math.min(...rects.map((r) => r.y1)),
    x2: Math.max(...rects.map((r) => r.x2)),
    y2: Math.max(...rects.map((r) => r.y2)),
  };
}

export interface ExportNameParts {
  /** Roster key (or the single file's base), e.g. "akiha". */
  character: string;
  /** Full moon name, e.g. "Crescent"; null for a single-file character (no moons). */
  moon: string | null;
  patternId: number;
  /** As shown on screen (from 0). */
  frame: number;
  /** As shown on screen (from 1); null when there is no palette cycle. */
  palette: number | null;
  boxes: boolean;
}

/**
 * `<character>_<moon>_<pattern id>_f<frame>_p<palette>.png`, lower case, `_boxes` before `.png`
 * when the boxes are included. A part that doesn't exist (no moon, no palette) is left out.
 */
export function exportFileName(n: ExportNameParts): string {
  const parts = [n.character, n.moon, String(n.patternId), `f${n.frame}`, n.palette === null ? null : `p${n.palette}`];
  const base = parts.filter((p): p is string => p !== null).join('_').toLowerCase();
  return `${base}${n.boxes ? '_boxes' : ''}.png`;
}

/**
 * Paints `scene` 1:1 onto a transparent `ctx` whose top-left is `bounds`' top-left. `categories`
 * null leaves the boxes out; the origin and ground are always off.
 */
export function paintExport(ctx: PaintContext, scene: Scene, bounds: Rect, categories: readonly boolean[] | null): void {
  const shown = { ...scene, boxes: categories ? scene.boxes : [] };
  const show = { categories: categories ?? [], origin: false, ground: false };
  paintScene(ctx, shown, { scale: 1, ox: -bounds.x1, oy: -bounds.y1 }, show, bounds.x2 - bounds.x1, 1);
}

/**
 * The smallest rectangle (x2, y2 exclusive) holding every pixel of a width×height RGBA buffer
 * whose alpha isn't 0, or null when every pixel is fully transparent.
 */
export function opaqueBounds(rgba: ArrayLike<number>, width: number, height: number): Rect | null {
  let x1 = width;
  let y1 = height;
  let x2 = 0;
  let y2 = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rgba[(y * width + x) * 4 + 3] === 0) continue;
      if (x < x1) x1 = x;
      if (x >= x2) x2 = x + 1;
      if (y < y1) y1 = y;
      if (y >= y2) y2 = y + 1;
    }
  }
  return x2 === 0 ? null : { x1, y1, x2, y2 };
}

function canvas2d(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');
  return { canvas, ctx };
}

/** The export image: painted over `bounds`, then trimmed to its non-transparent pixels; null if none. */
export function exportCanvas(scene: Scene, bounds: Rect, categories: readonly boolean[] | null): HTMLCanvasElement | null {
  const full = canvas2d(bounds.x2 - bounds.x1, bounds.y2 - bounds.y1);
  paintExport(full.ctx, scene, bounds, categories);
  const { width, height } = full.canvas;
  const crop = opaqueBounds(full.ctx.getImageData(0, 0, width, height).data, width, height);
  if (!crop) return null;
  if (crop.x1 === 0 && crop.y1 === 0 && crop.x2 === width && crop.y2 === height) return full.canvas;
  const out = canvas2d(crop.x2 - crop.x1, crop.y2 - crop.y1);
  out.ctx.drawImage(full.canvas, -crop.x1, -crop.y1);
  return out.canvas;
}

/** Encodes `canvas` as PNG and hands it to the browser as a download named `name`. */
export function downloadPng(canvas: HTMLCanvasElement, name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('PNG encoding failed'));
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 0);
      resolve();
    }, 'image/png');
  });
}

/** The Export PNG button and its Include boxes checkbox (unchecked at start: index.html). */
export class ExportControls {
  private readonly button = el<HTMLButtonElement>('export');
  private readonly boxes = el<HTMLInputElement>('export-boxes');

  /** `onExport` runs on a click; `onChange` when the checkbox changes (it can enable the button). */
  constructor(onExport: () => void, onChange: () => void) {
    keepFocus(this.button);
    keepFocus(el('export-boxes-label'));
    this.button.addEventListener('click', () => onExport());
    this.boxes.addEventListener('change', () => onChange());
  }

  get includeBoxes(): boolean {
    return this.boxes.checked;
  }

  set enabled(on: boolean) {
    this.button.disabled = !on;
  }
}
