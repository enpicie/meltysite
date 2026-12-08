// The scale a picture's pixel art is drawn at, read from the picture alone: how many picture pixels
// stand for one game pixel. The wiki's pictures are game sprites enlarged a whole number of times,
// so inside the sprite two neighbouring pixels are nearly always the same colour when they sit in
// one enlarged pixel, and often differ when they don't: at 2 to 1, every other step across (and
// down) is a step inside a pixel. Effects, hitbox fills and screenshots have no such grid, so the
// picture is read tile by tile and the tiles that show a grid decide.
//
// `npm run match` uses it for a picture no game frame placed (scripts/loose-sprites.ts
// picturePlace); where a frame did, the frame's own scale stands.
import type { Rgba } from './png.ts';

/** A tile's side, in pixels. */
const TILE = 40;
/** A tile with fewer pairs of opaque neighbours than this says nothing. */
const MIN_PAIRS = 300;
/** A tile shows a grid when the steps inside a pixel are the same colour at least this often… */
const INSIDE = 0.75;
/** …and the steps between pixels this much less often. */
const CONTRAST = 0.2;
/** A scale needs this many tiles, and this many times the tiles of every other scale together. */
const MIN_TILES = 3;
const LEAD = 3;
const SCALES = [4, 3, 2] as const;
/** Every scale divides it, so one count by position modulo this serves them all. */
const PERIOD = 12;

/** A picture with less of it see-through than this is not a cut-out sprite. */
const CLEAR = 0.05;

/**
 * Whether the picture is a sprite cut out on a see-through background, as the wiki's frame data
 * pictures are. One that isn't (a screenshot, a diagram) would cover the stage with its own
 * background if it were drawn on one, whatever its scale.
 */
export function cutOut(img: Rgba): boolean {
  let clear = 0;
  for (let i = 3; i < img.data.length; i += 4) if (img.data[i] === 0) clear++;
  return clear >= CLEAR * img.width * img.height;
}

/**
 * The scale of the picture's pixel art: 2, 3 or 4; null when too little of the picture shows a
 * grid to say (a screenshot, a picture drawn 1 to 1, one that is all effect).
 */
export function gridScale(img: Rgba): number | null {
  const votes = new Map<number, number>();
  for (const down of [false, true]) {
    // `u` runs along the step, `v` across it: across the picture, then down it.
    const [U, V] = down ? [img.height, img.width] : [img.width, img.height];
    const at = (u: number, v: number): number => 4 * (down ? u * img.width + v : v * img.width + u);
    for (let v0 = 0; v0 < V; v0 += TILE) {
      for (let u0 = 0; u0 < U - 1; u0 += TILE) {
        const pairs = new Array<number>(PERIOD).fill(0);
        const same = new Array<number>(PERIOD).fill(0);
        for (let v = v0; v < Math.min(v0 + TILE, V); v++) {
          for (let u = u0; u < Math.min(u0 + TILE, U - 1); u++) {
            const a = at(u, v);
            const b = at(u + 1, v);
            if (img.data[a + 3] !== 255 || img.data[b + 3] !== 255) continue;
            pairs[u % PERIOD]++;
            if (img.data[a] === img.data[b] && img.data[a + 1] === img.data[b + 1] && img.data[a + 2] === img.data[b + 2]) same[u % PERIOD]++;
          }
        }
        if (pairs.reduce((x, y) => x + y, 0) < MIN_PAIRS) continue;
        const scale = SCALES.find((s) => {
          // How often a step is the same colour, by where in an enlarged pixel it starts.
          const rates = Array.from({ length: s }, (_, phase) => {
            let n = 0;
            let eq = 0;
            for (let p = phase; p < PERIOD; p += s) {
              n += pairs[p];
              eq += same[p];
            }
            return n ? eq / n : 1;
          }).sort((x, y) => x - y);
          return rates[1] >= INSIDE && rates[1] - rates[0] >= CONTRAST;
        });
        if (scale) votes.set(scale, (votes.get(scale) ?? 0) + 1);
      }
    }
  }
  const [best] = [2, 3, 4].sort((a, b) => (votes.get(b) ?? 0) - (votes.get(a) ?? 0));
  const mine = votes.get(best) ?? 0;
  const others = [...votes].reduce((n, [s, c]) => n + (s === best ? 0 : c), 0);
  return mine >= MIN_TILES && mine >= LEAD * others ? best : null;
}
