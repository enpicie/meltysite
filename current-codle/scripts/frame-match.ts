// Scores how well a frame of the game's box data matches the boxes drawn on a frame data image,
// and finds the frames that match, for `npm run match`. Pure functions: scripts/match.ts loads the
// files and writes the results.
//
// The wiki's images draw boxes at a whole number of image pixels per game pixel (2 on every one of
// Crescent Ryougi's), cropped anywhere, so a frame can sit at any place on the image. A frame is
// placed by its boxes: wherever one of its boxes has the same size and colour as a box read from
// the image (scripts/image-boxes.ts), that pairing says where the frame would be. At the places
// the most pairings agree on, the frame's box borders are drawn and compared, pixel by pixel, with
// the borders on the image:
//
// - agree: a border the frame draws that the image shows, in the same colour
// - hidden: a border the frame draws where the image shows another colour's border, which can lie
//   on top of it (counted neither way)
// - missing: a border the frame draws that the image doesn't show
// - extra: a border the image shows that the frame doesn't draw
//
// The misfit is what disagrees (missing + extra) as a share of all the border either side draws.
// A frame matches when its misfit is at most TOLERANCE.
import { readBorders, type BoxColour, type ImageBorders, type ImageBox } from './image-boxes.ts';
import type { Rgba } from './png.ts';

/** A box as the game stores it: [x1, y1, x2, y2] in game pixels. */
export type GameBox = readonly [number, number, number, number];

/** A frame's box that the image can show, with its colour's name. */
export interface ColouredBox {
  colour: string;
  box: GameBox;
  /** Drawn one image pixel in at the top and the right (Drawing, drawnOnePixelIn), not on its own lines. */
  onePixelIn?: boolean;
}

/**
 * The box colours on the wiki's images: each border's RGB, measured from the pixels of Crescent
 * Ryougi's 41 images. Which game slots each colour shows is not here: that is a SlotRule.
 */
export const WIKI_COLOURS: readonly BoxColour[] = [
  { name: 'collision', rgb: [194, 197, 197] },
  { name: 'hurt', rgb: [56, 242, 58] },
  { name: 'blue', rgb: [2, 2, 222] },
  { name: 'clash', rgb: [248, 252, 63] },
  { name: 'attack', rgb: [237, 55, 55] },
];

/**
 * Which colour the wiki draws a game slot's boxes in, slot by slot; a slot it doesn't have is not
 * drawn. Only the colours some slot has are scored: a border in any other colour on an image is
 * neither agreed with nor counted against a frame (it can still hide one).
 */
export interface SlotRule {
  colours: ReadonlyMap<number, string>;
}

/** The colours a rule draws: the ones scored. */
export const scoredColours = (rule: SlotRule): Set<string> => new Set(rule.colours.values());

/**
 * The rule the match starts from, before anything is measured: the four colours Crescent Ryougi's
 * exact matches confirmed (collision 0, hurt 1–8, clash 11, attack 25–32). ASSUMED for the slots
 * it leaves out (9, 10, 12–24): not drawn, and blue not scored. `npm run match` measures every
 * slot's colour on the frames this rule matches, and matches again with the measured rule
 * (ruleFrom).
 */
export const FIRST_RULE: SlotRule = {
  colours: new Map([
    [0, 'collision'],
    ...[1, 2, 3, 4, 5, 6, 7, 8].map((s) => [s, 'hurt'] as const),
    [11, 'clash'],
    ...[25, 26, 27, 28, 29, 30, 31, 32].map((s) => [s, 'attack'] as const),
  ]),
};

/**
 * The wiki's images come in three colour schemes, all drawn the same way (a partly transparent
 * fill, then an opaque 1-pixel border). Measured from the colours that run in straight lines on
 * the images downloaded: scheme A draws hurt and attack in WIKI_COLOURS' green and red (every one
 * of Crescent Ryougi's); scheme B in green 66,224,68 and red 221,68,68 (e.g. Crescent Aoko's 5A);
 * scheme C in green 76,255,76 and red 255,76,76 (e.g. Neco's and NAC's). Of the 1,849 images,
 * readInScheme reads 1,588 in A, 92 in B and 169 in C (2026-12-04). Schemes B and C showed no
 * other colour of their own, so their other colours are scheme A's, read but ASSUMED, and their
 * first rule scores hurt and attack only: what else they draw is measured (`npm run match` measures each scheme's slots
 * separately, and prints how many images each scheme read).
 */
export interface Scheme {
  name: string;
  colours: readonly BoxColour[];
  first: SlotRule;
}
const only = (rule: SlotRule, keep: readonly string[]): SlotRule => ({ colours: new Map([...rule.colours].filter(([, c]) => keep.includes(c))) });
export const SCHEMES: readonly Scheme[] = [
  { name: 'A', colours: WIKI_COLOURS, first: FIRST_RULE },
  {
    name: 'B',
    colours: WIKI_COLOURS.map((c) => (c.name === 'hurt' ? { ...c, rgb: [66, 224, 68] as const } : c.name === 'attack' ? { ...c, rgb: [221, 68, 68] as const } : c)),
    first: only(FIRST_RULE, ['hurt', 'attack']),
  },
  {
    name: 'C',
    colours: WIKI_COLOURS.map((c) => (c.name === 'hurt' ? { ...c, rgb: [76, 255, 76] as const } : c.name === 'attack' ? { ...c, rgb: [255, 76, 76] as const } : c)),
    first: only(FIRST_RULE, ['hurt', 'attack']),
  },
];

/** Border pixels of the hurt and attack colours: what tells the schemes apart. */
const schemeWeight = (b: ImageBorders): number => ['hurt', 'attack'].reduce((n, c) => n + (b.own.get(c)?.reduce((a, v) => a + v, 0) ?? 0), 0);

/**
 * An image read in its colour scheme: which scheme (SCHEMES), its borders in it, and `stray`: the
 * hurt and attack border the other schemes read where this reading has no border. An image drawn in
 * two schemes holds stray border, which the scheme it is read in neither agrees with nor counts
 * against a frame: past STRAY_LIMIT it is read only in part, and never a match.
 */
export interface SchemeRead {
  scheme: number;
  borders: ImageBorders;
  stray: number;
}

/**
 * The most stray border an image may hold and still count as read whole. MEASURED on all 1,849
 * images with this reader (2026-12-04): 1,815 hold none, 25 hold 1 to 12 pixels (sprite or
 * effect pixels in another scheme's shade), one holds 49 (Crescent Aoko's 22C, not settled), and
 * 8 hold 200 to 1,364, each a picture with boxes drawn in two schemes. The line sits in that gap,
 * at a round number, and is not tuned to any count.
 */
export const STRAY_LIMIT = 100;

/** An image's borders read in the scheme that finds the most hurt and attack border (the first on a tie), and what the other schemes read beyond it. */
export function readInScheme(img: Rgba): SchemeRead {
  const reads = SCHEMES.map((s) => readBorders(img, s.colours));
  const scheme = reads.reduce((best, b, i) => (schemeWeight(b) > schemeWeight(reads[best]) ? i : best), 0);
  const seen = reads[scheme].any;
  let stray = 0;
  reads.forEach((b, i) => {
    if (i === scheme) return;
    for (const c of ['hurt', 'attack']) b.own.get(c)?.forEach((v, k) => (stray += v && !seen[k] ? 1 : 0));
  });
  return { scheme, borders: reads[scheme], stray };
}

/** A frame's boxes as the wiki draws them under `rule`: those with a colour, each with it. */
export const colouredBoxes = (boxes: Iterable<[number, GameBox]>, rule: SlotRule): ColouredBox[] =>
  [...boxes].flatMap(([slot, box]) => {
    const colour = rule.colours.get(slot);
    return colour ? [{ colour, box }] : [];
  });

/** What one box of a matched frame shows on its image: a colour's border along most of it, no border at all, or neither (partly hidden, partly cut). */
export type Shown = string | 'none' | 'mixed';
/** A box is shown in a colour when at least this share of its border on the image is that colour's border. */
const SHOWN = 0.75;
/** A box is not drawn when less than this share of its border has any border on it. */
const NOT_DRAWN = 0.1;
/** Boxes with fewer border pixels on the image than this say nothing about their slot. */
const MIN_BORDER = 8;

/** What `box`, placed at `place`, shows on `image`, or null when too little of it is on the image to say. */
export function shownAs(image: ImageBorders, box: GameBox, place: Place): Shown | null {
  const pixels = [...(drawn([{ colour: '', box }], place, image.width, image.height).get('') ?? [])];
  if (pixels.length < MIN_BORDER) return null;
  const share = (mask: Uint8Array) => pixels.filter((i) => mask[i]).length / pixels.length;
  for (const [colour, mask] of image.own) if (share(mask) >= SHOWN) return colour;
  return share(image.any) < NOT_DRAWN ? 'none' : 'mixed';
}

/** A slot is given the colour its boxes show this often, or more, and only once this many of its boxes were seen. */
const RULE_SHARE = 0.8;
const RULE_MIN = 5;

/**
 * The rule measured from what matched frames' boxes show (`tally`: slot → what each of its boxes
 * showed → how many): a slot whose boxes show one colour at least RULE_SHARE of the time, over at
 * least RULE_MIN boxes, is drawn in it; one whose boxes show nothing that often is not drawn; any
 * other slot keeps what `before` says, and is listed as unsettled.
 */
export function ruleFrom(tally: ReadonlyMap<number, ReadonlyMap<Shown, number>>, before: SlotRule): { rule: SlotRule; unsettled: number[] } {
  const colours = new Map(before.colours);
  const unsettled: number[] = [];
  for (const [slot, seen] of tally) {
    const total = [...seen.values()].reduce((a, n) => a + n, 0);
    const [top, n] = [...seen].sort((a, b) => b[1] - a[1])[0] ?? ['mixed', 0];
    if (total >= RULE_MIN && n / total >= RULE_SHARE && top !== 'mixed') {
      if (top === 'none') colours.delete(slot);
      else colours.set(slot, top);
    } else unsettled.push(slot);
  }
  return { rule: { colours }, unsettled: unsettled.sort((a, b) => a - b) };
}

/** Image pixels per game pixel tried. */
const SCALES = [1, 2, 3];
/** Places tried per frame: the ones the most pairings agree on. */
const PLACES_TRIED = 3;
/**
 * A frame matches when at most this share of the border disagrees. Not 0, because a few pixels on
 * the images can't be read right: a sprite pixel that happens to be a border's shade, and a border
 * under three or more fills. Measured on Crescent Ryougi's 41: the most on a matching frame was
 * 1.3% (5B: 29 pixels of a collision border under the clash box and more), the least on any frame
 * that didn't match an image that has a match was 7.8% (6C: pattern 437 frame 17, which draws none of 162 border pixels the image shows).
 */
export const TOLERANCE = 0.02;
/**
 * A match is IN DOUBT, and never used, when its score is near the line (more than DOUBT_MISFIT
 * disagrees) or a frame with other boxes comes close (within NEAR_OTHER). Reliable answers matter
 * more than a complete set (Noah, 2026-12-04: "good reasonable reliable answers > complete set of
 * every move"). On Crescent Ryougi the matches were at most 1.3% off and the nearest other frame
 * 7.8%; these lines sit inside that gap and are not tuned to any count.
 */
export const DOUBT_MISFIT = 0.015;
export const NEAR_OTHER = 0.04;

/**
 * The two ways an image draws a frame's boxes. Most draw every box on its own lines (`on the
 * lines`). Some draw the attack boxes one image pixel in at the top and the right, and every other
 * box on its lines (`one pixel in`). MEASURED by the audit of 2026-12-05
 * (docs/build-records/2026-12-04-current-codle-hime-and-green-red-audit.md, point 1), each side of
 * each box of every matched still against its image's own pixels: on the 88 images matched one
 * pixel in (155 moves, 13 characters), all 298 attack boxes lie exactly one pixel lower at the top
 * and one pixel further left at the right, their bottom and left on the frame's lines, and every
 * hurt and collision box lies on its lines; on the 722 images matched on the lines, no side of any
 * box is one pixel off. At 2 or more image pixels per game pixel no frame's own box can be drawn
 * one pixel in (its sides would be a whole number of game pixels), so the two drawings can't be
 * taken for each other; at 1 they could, and a frame drawn one pixel in is not placed there. An
 * image is read in one drawing: one pixel in only when no frame matches on the lines.
 */
export type Drawing = 'on the lines' | 'one pixel in';
/** A candidate with its attack boxes drawn one pixel in at the top and the right. */
export const drawnOnePixelIn = <C extends Candidate>(c: C): C => ({ ...c, boxes: c.boxes.map((b) => (b.colour === 'attack' ? { ...b, onePixelIn: true } : b)) });
/** The least scale (image pixels per game pixel) a box drawn one pixel in is placed at. */
const ONE_PIXEL_IN_MIN_SCALE = 2;

/** Where a frame sits on an image: image pixel = scale × game pixel + (dx, dy). */
export interface Place {
  scale: number;
  dx: number;
  dy: number;
}

export interface Score {
  agree: number;
  hidden: number;
  missing: number;
  extra: number;
}

/** A score as one number, lower is better: what disagrees, as a share of all the border either side draws. */
export const misfit = (s: Score): number => (s.missing + s.extra) / Math.max(1, s.agree + s.missing + s.extra);

const sorted = (b: GameBox): GameBox => [Math.min(b[0], b[2]), Math.min(b[1], b[3]), Math.max(b[0], b[2]), Math.max(b[1], b[3])];

/** A game box at `place`, in image pixels: its border lines, inclusive. */
const onImage = (b: GameBox, place: Place): GameBox => {
  const [x1, y1, x2, y2] = sorted(b);
  return [x1 * place.scale + place.dx, y1 * place.scale + place.dy, x2 * place.scale + place.dx, y2 * place.scale + place.dy];
};

/** A frame's box as the image draws it at `place`, in image pixels: on its lines, or one pixel in at the top and the right. */
const linesOf = (b: ColouredBox, place: Place): GameBox => {
  const [x1, y1, x2, y2] = onImage(b.box, place);
  return b.onePixelIn ? [x1, y1 + 1, x2 - 1, y2] : [x1, y1, x2, y2];
};

/** The places at which a box of the frame would land exactly on a box read from the image, the most agreed first. */
export function places(image: readonly ImageBox[], frame: readonly ColouredBox[], scales: readonly number[] = SCALES): Place[] {
  const votes = new Map<string, { place: Place; n: number }>();
  // A frame with a box drawn one pixel in is not placed below ONE_PIXEL_IN_MIN_SCALE (Drawing).
  const least = frame.some((b) => b.onePixelIn) ? ONE_PIXEL_IN_MIN_SCALE : 0;
  for (const scale of scales.filter((s) => s >= least)) {
    for (const r of image) {
      for (const b of frame) {
        if (b.colour !== r.colour) continue;
        const [x1, y1, x2, y2] = linesOf(b, { scale, dx: 0, dy: 0 });
        const [cl, ct, cr, cb] = r.cut;
        if ((cl && cr) || (ct && cb)) continue;
        // The sizes must agree; a cut box only shows that the frame's is at least as big.
        if (cl || cr ? x2 - x1 < r.x2 - r.x1 : x2 - x1 !== r.x2 - r.x1) continue;
        if (ct || cb ? y2 - y1 < r.y2 - r.y1 : y2 - y1 !== r.y2 - r.y1) continue;
        const dx = cl ? r.x2 - x2 : r.x1 - x1;
        const dy = ct ? r.y2 - y2 : r.y1 - y1;
        const key = `${scale},${dx},${dy}`;
        const v = votes.get(key) ?? { place: { scale, dx, dy }, n: 0 };
        v.n++;
        votes.set(key, v);
      }
    }
  }
  return [...votes.values()].sort((a, b) => b.n - a.n).map((v) => v.place);
}

/** Each border pixel the frame draws at `place` on a `W`×`H` image, by colour, once. */
function drawn(frame: readonly ColouredBox[], place: Place, W: number, H: number): Map<string, Set<number>> {
  const out = new Map<string, Set<number>>();
  for (const b of frame) {
    let set = out.get(b.colour);
    if (!set) out.set(b.colour, (set = new Set()));
    const [x1, y1, x2, y2] = linesOf(b, place);
    const add = (x: number, y: number) => {
      if (x >= 0 && y >= 0 && x < W && y < H) set.add(y * W + x);
    };
    for (let x = x1; x <= x2; x++) {
      add(x, y1);
      add(x, y2);
    }
    for (let y = y1; y <= y2; y++) {
      add(x1, y);
      add(x2, y);
    }
  }
  return out;
}

/**
 * Compares the frame's borders, drawn at `place`, with the image's, in the `scored` colours and
 * the frame's own. A box in a colour the image has no reading for counts as missing.
 */
export function score(image: ImageBorders, frame: readonly ColouredBox[], place: Place, scored: ReadonlySet<string>): Score {
  return scoreDrawn(image, drawn(frame, place, image.width, image.height), scored);
}

/** As `score`, for several frames drawn together, each at its own place: what a piece-by-piece explanation draws. */
function scoreTogether(image: ImageBorders, frames: readonly { boxes: readonly ColouredBox[]; place: Place }[], scored: ReadonlySet<string>): Score {
  const all = new Map<string, Set<number>>();
  for (const f of frames) for (const [colour, set] of drawn(f.boxes, f.place, image.width, image.height)) all.set(colour, new Set([...(all.get(colour) ?? []), ...set]));
  return scoreDrawn(image, all, scored);
}

function scoreDrawn(image: ImageBorders, mine: Map<string, Set<number>>, scored: ReadonlySet<string>): Score {
  const s: Score = { agree: 0, hidden: 0, missing: 0, extra: 0 };
  for (const colour of new Set([...scored, ...mine.keys()])) {
    const seen = image.own.get(colour);
    let agree = 0;
    for (const i of mine.get(colour) ?? []) {
      if (seen?.[i]) agree++;
      else if (image.any[i]) s.hidden++;
      else s.missing++;
    }
    s.agree += agree;
    s.extra += (seen ? countOf(seen) : 0) - agree;
  }
  return s;
}

/** How many pixels a mask has, counted once per mask. */
const counts = new WeakMap<Uint8Array, number>();
function countOf(mask: Uint8Array): number {
  let n = counts.get(mask);
  if (n === undefined) counts.set(mask, (n = mask.reduce((a, v) => a + v, 0)));
  return n;
}

/** The image's borders with those the frame draws at `place` taken away: what is left for something else to explain. */
export function without(image: ImageBorders, frame: readonly ColouredBox[], place: Place): ImageBorders {
  const mine = drawn(frame, place, image.width, image.height);
  const own = new Map([...image.own].map(([colour, seen]) => {
    const left = seen.slice();
    for (const i of mine.get(colour) ?? []) left[i] = 0;
    return [colour, left] as const;
  }));
  return { ...image, own };
}

/**
 * A frame to try: a pattern and a frame of it, with its boxes as the wiki draws them, and whether
 * a player can see it (scripts/match.ts says what that means in the game's data).
 */
export interface Candidate {
  pattern: number;
  frame: number;
  boxes: ColouredBox[];
  seen: boolean;
}

export interface Fit {
  candidate: Candidate;
  place: Place;
  score: Score;
  misfit: number;
}

/** Every candidate's best place on the image, the best fit first; a candidate none of whose boxes pairs with one read is left out. */
export function fits(image: ImageBorders, boxes: readonly ImageBox[], candidates: readonly Candidate[], scored: ReadonlySet<string>): Fit[] {
  const out: Fit[] = [];
  for (const candidate of candidates) {
    let best: Fit | null = null;
    for (const place of places(boxes, candidate.boxes).slice(0, PLACES_TRIED)) {
      const s = score(image, candidate.boxes, place, scored);
      const m = misfit(s);
      if (!best || m < best.misfit) best = { candidate, place, score: s, misfit: m };
    }
    if (best) out.push(best);
  }
  return out.sort((a, b) => a.misfit - b.misfit || a.candidate.pattern - b.candidate.pattern || a.candidate.frame - b.candidate.frame);
}

/**
 * What a frame's drawn boxes look like with where it sits taken away: two frames with the same
 * key draw the same picture at some place, so no image can tell them apart.
 */
export function shapeKey(frame: readonly ColouredBox[]): string {
  if (!frame.length) return '[]';
  const boxes = frame.map(({ colour, box }) => [colour, ...sorted(box)] as const);
  const x0 = Math.min(...boxes.map((b) => b[1]));
  const y0 = Math.min(...boxes.map((b) => b[2]));
  const rows = boxes.map(([c, x1, y1, x2, y2]) => JSON.stringify([c, x1 - x0, y1 - y0, x2 - x0, y2 - y0]));
  return `[${[...new Set(rows)].sort().join(',')}]`;
}

/**
 * How sure the boxes make a match, from the frames that match:
 * - one: a single frame
 * - held: several frames, one pattern, the same boxes (a pose held over frames; it doesn't matter which)
 * - patterns: the same boxes in more than one pattern (the image can't say which pattern)
 * - different: frames with different boxes all match (the image's borders can't tell them apart)
 * - none: no frame matches
 */
export type Certainty = 'one' | 'held' | 'patterns' | 'different' | 'none';

export function certainty(matching: readonly Fit[]): Certainty {
  if (!matching.length) return 'none';
  if (matching.length === 1) return 'one';
  const shapes = new Set(matching.map((f) => shapeKey(f.candidate.boxes)));
  if (shapes.size > 1) return 'different';
  return new Set(matching.map((f) => f.candidate.pattern)).size > 1 ? 'patterns' : 'held';
}

/**
 * The frame shown for a match: of the frames that match, the best fit a player can see, else the
 * best fit. (Frames that tie draw the same boxes, so this decides which pattern and frame are
 * named, not what is shown.)
 */
export const pickOf = (matching: readonly Fit[]): Fit | null => matching.find((f) => f.candidate.seen) ?? matching[0] ?? null;

/**
 * For an image no single frame matches: up to `count` frames, each the best fit for the borders
 * the ones before it left unexplained, and how all of them drawn together score against the
 * whole image, both ways: what the image shows that they don't (extra) and what they draw that
 * the image doesn't (missing). Only when that score is within TOLERANCE do the pieces explain the
 * image (several frames on one image), and what they leave unexplained (`left`). Never counted as
 * a match.
 */
export function pieces(image: ImageBorders, readBoxesOf: (b: ImageBorders) => ImageBox[], candidates: readonly Candidate[], count: number, scored: ReadonlySet<string>): { parts: Fit[]; together: Score; explained: boolean; left: ImageBorders } {
  const parts: Fit[] = [];
  let left = image;
  for (let n = 0; n < count; n++) {
    const best = fits(left, readBoxesOf(left), candidates, scored)[0];
    if (!best || best.score.agree === 0) break;
    parts.push(best);
    left = without(left, best.candidate.boxes, best.place);
  }
  const together = scoreTogether(image, parts.map((p) => ({ boxes: p.candidate.boxes, place: p.place })), scored);
  return { parts, together, explained: parts.length > 1 && misfit(together) <= TOLERANCE, left };
}
