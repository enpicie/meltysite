// How a stage's still is put together from its layers, for `npm run stages`. Every step past
// decoding is inferred from the files and unverified against the game; SETTINGS states them, and
// the script prints them with every run.
import { parseCg, type CgFile } from '../../sprite-viewer/src/formats/cg.ts';
import { IMAGE_ID_BASE, type BgFile, type BgLayer } from './bgmake.ts';

export const SETTINGS = [
  'frame 0 of every layer: what moves in the game is held on its first entry',
  'image top-left = (entry x + image x1, entry y + image y1), 1 stage pixel = 1 game pixel',
  'camera at stage (0, 0): no layer scrolls at its own speed',
  'order: the layers behind the players by priority, then the layers in front by priority; ties by slot',
  'blend 0: drawn over with the image alpha; blend 1: image alpha × entry alpha / 255; blend 2: added, × image alpha × entry alpha / 255',
  "skipped: entries that name a pattern, not an image; generators; an entry 0 with blend 1 or 2 and alpha 0",
  'the .cg block read as a stage block (sprite-viewer/src/formats/cg.ts, stage: cell size from H[4], type-2 index 0 transparent)',
  'canvas: the union of the drawn layers, opaque black underneath; stage colour, lights and falling objects left out',
];

/** One layer's entry 0, decoded and placed in stage pixels. */
export interface Placed {
  layer: BgLayer;
  x: number;
  y: number;
  w: number;
  h: number;
  rgba: Uint8ClampedArray;
  blend: number;
  alpha: number;
}

/** The union of the placed rectangles, in stage pixels. */
export interface Extent {
  x0: number;
  y0: number;
  width: number;
  height: number;
}

/** Parses the stage's .cg block; the decoder's console warnings go to `warn` instead. */
function loadCg(bg: BgFile, warn: (m: string) => void): CgFile {
  const original = console.warn;
  const messages: string[] = [];
  console.warn = (m: string) => messages.push(m);
  try {
    return parseCg(bg.cg, { stage: true });
  } finally {
    console.warn = original;
    for (const m of messages) warn(m);
  }
}

/** Decodes the stage's .cg block and places every drawable layer's entry 0, in draw order. Counts what it skipped, by why. */
export function placeLayers(bg: BgFile, warn: (m: string) => void): { placed: Placed[]; skipped: Record<string, number> } {
  const cg = loadCg(bg, warn);
  const skipped: Record<string, number> = {};
  const skip = (why: string) => (skipped[why] = (skipped[why] ?? 0) + 1);
  const decoded = new Map<number, ReturnType<CgFile['decode']>>();
  const placed: Placed[] = [];
  const order = [...bg.layers].sort((a, b) => a.front - b.front || a.priority - b.priority || a.slot - b.slot);
  for (const l of order) {
    if (l.extraA < 0 && l.extraB >= 0) {
      skip('generator');
      continue;
    }
    const e = l.entries[0];
    if (!e) {
      skip('no entry');
      continue;
    }
    if (e.id < IMAGE_ID_BASE) {
      skip('pattern');
      continue;
    }
    if (e.blend !== 0 && e.alpha === 0) {
      skip('invisible');
      continue;
    }
    const n = e.id - IMAGE_ID_BASE;
    if (n >= cg.imageCount) {
      skip('no such image');
      continue;
    }
    if (!decoded.has(n)) decoded.set(n, cg.decode(n, new Uint32Array(256)));
    const d = decoded.get(n)!;
    if ('empty' in d) {
      skip(`empty image (${d.empty})`);
      continue;
    }
    placed.push({ layer: l, x: e.x + d.x1, y: e.y + d.y1, w: d.width, h: d.height, rgba: d.rgba, blend: e.blend, alpha: e.alpha });
  }
  return { placed, skipped };
}

/** The union of `placed`; throws when nothing is placed. */
export function extentOf(placed: readonly Placed[]): Extent {
  if (placed.length === 0) throw new Error('nothing to draw');
  const x0 = Math.min(...placed.map((p) => p.x));
  const y0 = Math.min(...placed.map((p) => p.y));
  const x1 = Math.max(...placed.map((p) => p.x + p.w));
  const y1 = Math.max(...placed.map((p) => p.y + p.h));
  return { x0, y0, width: x1 - x0, height: y1 - y0 };
}

/** Calls `f(o, a, p, s)` for every visible pixel of every placed layer: `o` the output pixel, `a` its alpha 0–1, `s` the source sample. */
function eachPixel(list: readonly Placed[], ext: Extent, f: (o: number, a: number, p: Placed, s: number) => void): void {
  for (const p of list) {
    const ea = p.blend === 0 ? 1 : p.alpha / 255;
    for (let yy = 0; yy < p.h; yy++) {
      const row = (p.y - ext.y0 + yy) * ext.width + (p.x - ext.x0);
      for (let xx = 0; xx < p.w; xx++) {
        const s = (yy * p.w + xx) * 4;
        const a = (p.rgba[s + 3] / 255) * ea;
        if (a !== 0) f(row + xx, a, p, s);
      }
    }
  }
}

/** `list` over opaque black, every blend as SETTINGS states: an opaque RGBA picture of `ext`. */
export function renderOpaque(list: readonly Placed[], ext: Extent): Uint8ClampedArray {
  const n = ext.width * ext.height;
  const acc = new Float32Array(n * 3);
  eachPixel(list, ext, (o, a, p, s) => {
    for (let c = 0; c < 3; c++) {
      const src = p.rgba[s + c];
      const i = o * 3 + c;
      acc[i] = p.blend === 2 ? Math.min(255, acc[i] + src * a) : src * a + acc[i] * (1 - a);
    }
  });
  const out = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    out[i * 4] = acc[i * 3];
    out[i * 4 + 1] = acc[i * 3 + 1];
    out[i * 4 + 2] = acc[i * 3 + 2];
    out[i * 4 + 3] = 255;
  }
  return out;
}

/** `list` (blends 0 and 1 only) over transparency: a straight-alpha RGBA picture of `ext`, to draw over something else. */
export function renderOverlay(list: readonly Placed[], ext: Extent): Uint8ClampedArray {
  const n = ext.width * ext.height;
  const acc = new Float32Array(n * 4); // premultiplied colour, then alpha
  eachPixel(list, ext, (o, a, p, s) => {
    if (p.blend === 2) throw new Error(`slot ${p.layer.slot}: an additive layer can't go in a picture drawn over`);
    const i = o * 4;
    for (let c = 0; c < 3; c++) acc[i + c] = p.rgba[s + c] * a + acc[i + c] * (1 - a);
    acc[i + 3] = a + acc[i + 3] * (1 - a);
  });
  const out = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n * 4; i += 4) {
    const a = acc[i + 3];
    if (a === 0) continue;
    out[i] = acc[i] / a;
    out[i + 1] = acc[i + 1] / a;
    out[i + 2] = acc[i + 2] / a;
    out[i + 3] = a * 255;
  }
  return out;
}
