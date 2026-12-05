// Reads the boxes drawn on a frame data image (the wiki's picture of a sprite with its boxes), for
// `npm run match`. Every box on those images is drawn the same way: a 1-pixel border in the box's
// colour, fully opaque, around a fill of the same colour, partly transparent. The fill's alpha
// differs from image to image (89 on Crescent Ryougi's, 51 on Crescent Ciel's 5A, 63 on Crescent
// Kouma's 2A), so it is measured on each image (fillAlphaOf). The boxes are drawn one at a time
// over the sprite, so the sprite and its effects show through the fill and can't be told from
// it, while the borders can always be read: a border is its colour, or its colour under the fill
// of a box drawn after it, in a straight line one pixel wide. A part of the sprite in a border's
// colour is two pixels wide or more, and is not read as border (borderLines).
//
// Two readings come out of an image. The border pixels of each colour (`borders`), which is what a
// match is scored on, and the boxes those borders outline (`boxes`), which only say where a match
// could line up: borders alone can't always say which boxes drew them (two same-coloured boxes
// side by side outline a third, their union), so a box read here is a candidate, not a finding.
import type { Rgba } from './png.ts';

/** A box colour on the wiki's images: the border's RGB (the fill is the same, partly transparent). */
export interface BoxColour {
  name: string;
  rgb: readonly [number, number, number];
}

/** A box read from an image, in image pixels: its border lines, inclusive. A cut side lies just outside the image (−1, width or height). */
export interface ImageBox {
  colour: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Which sides are cut off by the image's edge: left, top, right, bottom. */
  cut: [boolean, boolean, boolean, boolean];
}

/** An image's borders, by colour. */
export interface ImageBorders {
  width: number;
  height: number;
  /** Per colour: 1 where a border of that colour shows, as part of a straight line one pixel wide (borderLines). */
  own: Map<string, Uint8Array>;
  /** 1 where any colour's border shows: a border of another colour can lie on top of one of this colour and hide it. */
  any: Uint8Array;
  /** The alpha the fills were read at. */
  alpha: number;
}

/** A box's fill: its colour at this alpha, over whatever is under it, when an image doesn't show its own (fillAlphaOf). Crescent Ryougi's. */
export const FILL_ALPHA = 89 / 255;
/** A border can be under this many later boxes' fills. */
const MAX_FILLS_OVER = 2;
/** A border pixel is one of its shades to within this much per channel, fully opaque. */
const CHANNEL_SLACK = 2;
/** A border pixel is part of a straight line with at least this many pixels in a row one pixel wide; shorter runs are the sprite's pixels that happen to share a shade. */
export const RUN = 3;
/** Each side of a box read must be this much border (its own colour, or another's lying on it). */
const MIN_COVER = 0.9;
/**
 * At least three sides of a box read must each be this much its own colour. One side may lie
 * wholly under other borders; two such sides would let two boxes side by side outline their union.
 */
const OWN_SIDE = 0.75;
/** Boxes narrower or shorter than this (border to border) are not read. */
const MIN_SIDE = 2;

/** `under` with a fill of `over` drawn on it at `alpha`. */
const blend = (under: readonly number[], over: readonly number[], alpha: number): number[] => under.map((c, i) => alpha * over[i] + (1 - alpha) * c);

/**
 * The alpha an image's box fills are drawn at: where a fill lies over nothing (no sprite), the
 * pixel is exactly a box colour, partly transparent, at that alpha. The most common such alpha;
 * FILL_ALPHA when the image has none.
 */
function fillAlphaOf(img: Rgba, palette: readonly BoxColour[]): number {
  const seen = new Map<number, number>();
  const { data } = img;
  for (let o = 0; o < data.length; o += 4) {
    const a = data[o + 3];
    if (a === 0 || a === 255) continue;
    if (palette.some(({ rgb }) => data[o] === rgb[0] && data[o + 1] === rgb[1] && data[o + 2] === rgb[2])) seen.set(a, (seen.get(a) ?? 0) + 1);
  }
  const top = [...seen].sort((p, q) => q[1] - p[1])[0];
  return top ? top[0] / 255 : FILL_ALPHA;
}

/**
 * Every colour a border of `colour` can show: as drawn, and under the fills (at `alpha`) of up to
 * MAX_FILLS_OVER boxes drawn after it.
 */
function borderShades(colour: BoxColour, palette: readonly BoxColour[], alpha = FILL_ALPHA): number[][] {
  let layer: number[][] = [[...colour.rgb]];
  let shades = layer;
  for (let n = 0; n < MAX_FILLS_OVER; n++) {
    layer = layer.flatMap((s) => palette.map((p) => blend(s, p.rgb, alpha)));
    shades = [...shades, ...layer];
  }
  return shades;
}

/** 1 where a pixel of `mask` is part of a 2×2 square of it: a patch two pixels wide or more. */
function patchesOf(mask: Uint8Array, W: number, H: number): Uint8Array {
  const patch = new Uint8Array(W * H);
  for (let y = 0; y + 1 < H; y++) {
    for (let x = 0; x + 1 < W; x++) {
      const i = y * W + x;
      if (mask[i] && mask[i + 1] && mask[i + W] && mask[i + W + 1]) patch[i] = patch[i + 1] = patch[i + W] = patch[i + W + 1] = 1;
    }
  }
  return patch;
}

/**
 * Keeps the 1s of `mask` that make a box's border: straight lines one pixel wide. A horizontal or
 * vertical run of the mask is kept, whole, when RUN of its pixels in a row are not in a patch
 * (patchesOf); any other run is left out, however long and straight. The sprite under the boxes is
 * drawn at the boxes' own scale (2 image pixels per game pixel on every image that matched), so a
 * part of it that happens to be a border's shade is two pixels wide or more: Riesbyfe's shield is
 * drawn in the collision box's grey, in straight runs up to 52 pixels long. A border crossing or
 * touching such a part is kept when 3 pixels of its line in a row lie clear of the part.
 *
 * What this can't tell apart, both ways:
 * - A straight edge of such a part that carries on a border's own line past the box's corner is
 *   kept with the border.
 * - Two borders of one colour in neighbouring rows or columns (two boxes drawn touching) make 2×2
 *   squares all along, as a part of the sprite does. A line lying wholly beside the other, with no
 *   3 pixels in a row clear of it, is dropped as sprite; a line that runs on past the other is kept.
 *   So a box whose whole side lies beside another box's border is not read, and that side scores
 *   as missing for a frame that has it (measured 2026-12-04 on about 20 images, none an answer).
 */
function borderLines(mask: Uint8Array, patch: Uint8Array, W: number, H: number): Uint8Array {
  const out = new Uint8Array(W * H);
  /** One row or column: `at(k)` is its k-th pixel, `n` its length. */
  const line = (at: (k: number) => number, n: number) => {
    for (let k = 0; k < n; ) {
      let e = k;
      while (e < n && mask[at(e)]) e++;
      let thin = 0;
      let keep = false;
      for (let i = k; i < e && !keep; i++) keep = (thin = patch[at(i)] ? 0 : thin + 1) >= RUN;
      if (keep) for (let i = k; i < e; i++) out[at(i)] = 1;
      k = e === k ? k + 1 : e;
    }
  };
  for (let y = 0; y < H; y++) line((x) => y * W + x, W);
  for (let x = 0; x < W; x++) line((y) => y * W + x, H);
  return out;
}

/** The border pixels of every colour of `palette` on `img`, its fills drawn at `alpha` (measured on the image unless given). */
export function readBorders(img: Rgba, palette: readonly BoxColour[], alpha = fillAlphaOf(img, palette)): ImageBorders {
  const { width: W, height: H, data } = img;
  const own = new Map<string, Uint8Array>();
  const any = new Uint8Array(W * H);
  for (const colour of palette) {
    const shades = borderShades(colour, palette, alpha);
    const mask = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) {
      const o = i * 4;
      if (data[o + 3] !== 255) continue;
      if (shades.some(([r, g, b]) => Math.abs(data[o] - r) <= CHANNEL_SLACK && Math.abs(data[o + 1] - g) <= CHANNEL_SLACK && Math.abs(data[o + 2] - b) <= CHANNEL_SLACK)) mask[i] = 1;
    }
    const lines = borderLines(mask, patchesOf(mask, W, H), W, H);
    own.set(colour.name, lines);
    for (let i = 0; i < W * H; i++) any[i] |= lines[i];
  }
  return { width: W, height: H, alpha, own, any };
}

/**
 * The boxes of one colour the borders outline: four lines that meet at four corners, each side at
 * least MIN_COVER border (this colour's, or another's lying on it), three of them at least
 * OWN_SIDE this colour's. Left out: a rectangle with a corner where both lines carry on outward (two overlapping
 * boxes outline their overlap too), and one cut by the image's edge whose sides don't reach it.
 */
export function readBoxes(b: ImageBorders, colour: string): ImageBox[] {
  const { width: W, height: H, any } = b;
  const own = b.own.get(colour);
  if (!own) throw new Error(`no borders read for ${colour}`);
  const on = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < W && y < H && any[y * W + x] === 1;
  // Prefix sums along rows and columns, so a side's cover is two lookups.
  const sums = (m: Uint8Array) => {
    const row = new Int32Array(H * (W + 1));
    const col = new Int32Array(W * (H + 1));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) row[y * (W + 1) + x + 1] = row[y * (W + 1) + x] + m[y * W + x];
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) col[x * (H + 1) + y + 1] = col[x * (H + 1) + y] + m[y * W + x];
    return { row, col };
  };
  const S = { own: sums(own), any: sums(any) };
  /** How much of row y from x1 to x2 is border; a row outside the image is a cut side and counts whole. */
  const rowCover = (s: { row: Int32Array }, y: number, x1: number, x2: number): number => {
    if (y < 0 || y >= H) return 1;
    const a = Math.max(0, x1);
    const z = Math.min(W - 1, x2);
    return z < a ? 0 : (s.row[y * (W + 1) + z + 1] - s.row[y * (W + 1) + a]) / (z - a + 1);
  };
  const colCover = (s: { col: Int32Array }, x: number, y1: number, y2: number): number => {
    if (x < 0 || x >= W) return 1;
    const a = Math.max(0, y1);
    const z = Math.min(H - 1, y2);
    return z < a ? 0 : (s.col[x * (H + 1) + z + 1] - s.col[x * (H + 1) + a]) / (z - a + 1);
  };
  // Candidate edges: rows with a horizontal run of border, columns with a vertical one (any
  // colour's: a side can lie wholly under another colour's border), and the lines just outside
  // the image.
  const ys = [-1, H];
  for (let y = 0; y < H; y++) {
    let run = 0;
    for (let x = 0; x < W && run < RUN; x++) run = any[y * W + x] ? run + 1 : 0;
    if (run >= RUN) ys.push(y);
  }
  const xs = [-1, W];
  for (let x = 0; x < W; x++) {
    let run = 0;
    for (let y = 0; y < H && run < RUN; y++) run = any[y * W + x] ? run + 1 : 0;
    if (run >= RUN) xs.push(x);
  }
  xs.sort((p, q) => p - q);
  ys.sort((p, q) => p - q);
  /** Whether a side runs to the edge pixel (x, y); a side that is itself cut counts. */
  const reaches = (x: number, y: number): boolean => x < 0 || y < 0 || x >= W || y >= H || on(x, y);
  const crossing = (x: number, y: number, dx: number, dy: number): boolean => on(x + dx, y) && on(x + 2 * dx, y) && on(x, y + dy) && on(x, y + 2 * dy);
  const boxes: ImageBox[] = [];
  for (let i = 0; i < ys.length; i++) {
    for (let j = i + 1; j < ys.length; j++) {
      const [y1, y2] = [ys[i], ys[j]];
      if (y2 - y1 < MIN_SIDE || (y1 < 0 && y2 >= H)) continue;
      for (let k = 0; k < xs.length; k++) {
        for (let l = k + 1; l < xs.length; l++) {
          const [x1, x2] = [xs[k], xs[l]];
          if (x2 - x1 < MIN_SIDE || (x1 < 0 && x2 >= W)) continue;
          const sides = [rowCover(S.any, y1, x1, x2), rowCover(S.any, y2, x1, x2), colCover(S.any, x1, y1, y2), colCover(S.any, x2, y1, y2)];
          if (sides.some((c) => c < MIN_COVER)) continue;
          const mine = [rowCover(S.own, y1, x1, x2), rowCover(S.own, y2, x1, x2), colCover(S.own, x1, y1, y2), colCover(S.own, x2, y1, y2)];
          if (mine.filter((c) => c >= OWN_SIDE).length < 3) continue;
          if (crossing(x1, y1, -1, -1) || crossing(x2, y1, 1, -1) || crossing(x1, y2, -1, 1) || crossing(x2, y2, 1, 1)) continue;
          const cut: ImageBox['cut'] = [x1 < 0, y1 < 0, x2 >= W, y2 >= H];
          // A cut side is only one if the sides beside it run to the image's edge.
          if (cut[0] && !(reaches(0, y1) && reaches(0, y2))) continue;
          if (cut[2] && !(reaches(W - 1, y1) && reaches(W - 1, y2))) continue;
          if (cut[1] && !(reaches(x1, 0) && reaches(x2, 0))) continue;
          if (cut[3] && !(reaches(x1, H - 1) && reaches(x2, H - 1))) continue;
          boxes.push({ colour, x1, y1, x2, y2, cut });
        }
      }
    }
  }
  return boxes;
}
