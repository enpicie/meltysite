// What decides a match for `npm run match` (scripts/match.ts): reading a PNG, reading box borders
// and boxes from pixels (scripts/image-boxes.ts), and placing and scoring a frame against them
// (scripts/frame-match.ts). On made-up pictures and boxes, drawn here the way the wiki's images
// are drawn: each box a fill at alpha 89 then a 1-pixel opaque border, one box after another,
// over the sprite. No game files and no network.
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { certainty, colouredBoxes, FIRST_RULE, fits, misfit, pickOf, pieces, places, readInScheme, ruleFrom, SCHEMES, score, scoredColours, shapeKey, shownAs, TOLERANCE, WIKI_COLOURS, type Candidate, type ColouredBox, type Fit, type Shown } from '../../scripts/frame-match.ts';
import { FILL_ALPHA, readBorders, readBoxes, RUN, type ImageBorders } from '../../scripts/image-boxes.ts';
import type { SlotBox } from '../../src/data.ts';
import { canBeAnswer, entriesOf, isInDoubt, isMatchedKind, kindsOf, matchImage, nameable, reasonOf, REASONS, rulingProblems, shownBoxes, stillKey, type Read } from '../../scripts/match-rules.ts';
import { decodePng, MAX_PIXELS, type Rgba } from '../../scripts/png.ts';
import { imageFile, imagePath, originalUrl, readCapped } from '../../scripts/wiki-images.ts';

const RED: [number, number, number] = [237, 55, 55];
const GREEN: [number, number, number] = [56, 242, 58];
const SPRITE: [number, number, number] = [90, 70, 120];
const GREY = WIKI_COLOURS[0].rgb;

/** A W×H image of opaque sprite colour. */
function canvas(W: number, H: number, rgb = SPRITE): Rgba {
  const data = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) data.set([...rgb, 255], i * 4);
  return { width: W, height: H, data };
}

/** Draws a box as the wiki does: the fill over what is there, then the border on top. Corners are its border lines, inclusive. */
function drawBox(img: Rgba, rgb: readonly number[], x1: number, y1: number, x2: number, y2: number): void {
  for (let y = Math.max(0, y1); y <= Math.min(img.height - 1, y2); y++) {
    for (let x = Math.max(0, x1); x <= Math.min(img.width - 1, x2); x++) {
      const o = (y * img.width + x) * 4;
      const border = x === x1 || x === x2 || y === y1 || y === y2;
      for (let c = 0; c < 3; c++) img.data[o + c] = border ? rgb[c] : Math.round(FILL_ALPHA * rgb[c] + (1 - FILL_ALPHA) * img.data[o + c]);
      img.data[o + 3] = 255;
    }
  }
}

const setPixel = (img: Rgba, x: number, y: number, rgb: readonly number[]) => img.data.set([...rgb, 255], (y * img.width + x) * 4);
const borders = (img: Rgba): ImageBorders => readBorders(img, WIKI_COLOURS);
const boxesOf = (b: ImageBorders) => WIKI_COLOURS.flatMap((c) => readBoxes(b, c.name));
/** The colours the first rule scores. */
const SCORED = scoredColours(FIRST_RULE);
const plain = (bs: ReturnType<typeof boxesOf>) => bs.map(({ colour, x1, y1, x2, y2 }) => [colour, x1, y1, x2, y2]);

// ---------------------------------------------------------------------------
// PNG
// ---------------------------------------------------------------------------

function chunk(name: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + body.length);
  const v = new DataView(out.buffer);
  v.setUint32(0, body.length);
  out.set([...name].map((c) => c.charCodeAt(0)), 4);
  out.set(body, 8);
  return out; // the CRC is left 0: the decoder doesn't check it
}

/** A PNG of `rows` (each row's bytes, its filter byte first). */
function png(width: number, height: number, type: number, depth: number, rows: number[][], extra: Uint8Array[] = [], interlace = 0): Uint8Array {
  const ihdr = new Uint8Array(13);
  const v = new DataView(ihdr.buffer);
  v.setUint32(0, width);
  v.setUint32(4, height);
  ihdr.set([depth, type, 0, 0, interlace], 8);
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), ...extra, chunk('IDAT', deflateSync(Uint8Array.from(rows.flat()))), chunk('IEND', new Uint8Array())];
  return Uint8Array.from(parts.flatMap((p) => [...p]));
}

describe('reading a PNG', () => {
  it('undoes every row filter of an RGBA image', () => {
    // 2×4 RGBA. Pixels: row0 (10,20,30,255) (40,50,60,255); each later row adds 1 to every byte.
    const raw = (y: number) => [10, 20, 30, 255, 40, 50, 60, 255].map((b) => (b + y) & 255);
    const sub = (r: number[]) => r.map((b, i) => (i >= 4 ? (b - r[i - 4]) & 255 : b));
    const up = (r: number[], prev: number[]) => r.map((b, i) => (b - prev[i]) & 255);
    const paeth = (r: number[], prev: number[]) =>
      r.map((b, i) => {
        const a = i >= 4 ? r[i - 4] : 0;
        const c = i >= 4 ? prev[i - 4] : 0;
        const p = a + prev[i] - c;
        const pr = Math.abs(p - a) <= Math.abs(p - prev[i]) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - prev[i]) <= Math.abs(p - c) ? prev[i] : c;
        return (b - pr) & 255;
      });
    const avg = (r: number[], prev: number[]) => r.map((b, i) => (b - (((i >= 4 ? r[i - 4] : 0) + prev[i]) >> 1)) & 255);
    const rows = [
      [1, ...sub(raw(0))],
      [2, ...up(raw(1), raw(0))],
      [3, ...avg(raw(2), raw(1))],
      [4, ...paeth(raw(3), raw(2))],
    ];
    const img = decodePng(png(2, 4, 6, 8, rows));
    expect([...img.data]).toEqual([0, 1, 2, 3].flatMap(raw));
  });

  it('reads a palette image with transparency', () => {
    const plte = chunk('PLTE', Uint8Array.from([1, 2, 3, 4, 5, 6]));
    const trns = chunk('tRNS', Uint8Array.from([0]));
    // 4 pixels at 2 bits: indices 0, 1, 1, 0 → one byte 0b00010100.
    const img = decodePng(png(4, 1, 3, 2, [[0, 0b00010100]], [plte, trns]));
    expect([...img.data]).toEqual([1, 2, 3, 0, 4, 5, 6, 255, 4, 5, 6, 255, 1, 2, 3, 0]);
  });

  it('refuses what it does not read, with a plain message', () => {
    expect(() => decodePng(Uint8Array.from([1, 2, 3]))).toThrow('not a PNG file');
    expect(() => decodePng(png(1, 1, 6, 8, [[0, 1, 2, 3, 4]], [], 1))).toThrow('interlaced');
    expect(() => decodePng(png(1, 1, 3, 8, [[0, 0]]))).toThrow('no palette');
  });

  it('refuses an image over the pixel cap from its header, before inflating anything', () => {
    const side = Math.ceil(Math.sqrt(MAX_PIXELS)) + 1;
    expect(() => decodePng(png(side, side, 6, 8, [[0, 1, 2, 3, 4]]))).toThrow('pixel cap');
  });

  it('refuses image data that inflates past what its rows need', () => {
    // 1×1 RGBA needs 5 bytes; this inflates to a megabyte.
    expect(() => decodePng(png(1, 1, 6, 8, [Array.from({ length: 1 << 20 }, () => 0)]))).toThrow("doesn't inflate to its size");
  });
});

// ---------------------------------------------------------------------------
// Reading borders and boxes
// ---------------------------------------------------------------------------

describe("the wiki's image address", () => {
  it('is the original for a thumbnail, and unchanged otherwise', () => {
    expect(originalUrl('https://mizuumi.wiki/images/thumb/b/be/HRyougi5b.png/175px-HRyougi5b.png')).toBe('https://mizuumi.wiki/images/b/be/HRyougi5b.png');
    expect(originalUrl('https://mizuumi.wiki/images/1/14/Fryougurt5A.png')).toBe('https://mizuumi.wiki/images/1/14/Fryougurt5A.png');
  });
});

describe('reading box borders from pixels', () => {
  it("reads a border under a later box's fill as its own colour", () => {
    const img = canvas(60, 40);
    drawBox(img, GREEN, 5, 5, 30, 30);
    drawBox(img, RED, 20, 10, 50, 35); // its fill tints the green border from x 20 to 30
    const b = borders(img);
    const green = b.own.get('hurt')!;
    expect(green[5 * 60 + 25]).toBe(1); // the green top border, under the red fill
    expect(green[30 * 60 + 25]).toBe(1); // the green bottom border, under the red fill
    expect(b.own.get('attack')![10 * 60 + 35]).toBe(1);
  });

  it("measures an image's own fill alpha, and reads a border under a fill drawn at it", () => {
    // Fills at alpha 51, over nothing at first: the fill shows the box colour exactly, at that alpha.
    const img = canvas(60, 40);
    img.data.fill(0);
    const draw51 = (rgb: readonly number[], x1: number, y1: number, x2: number, y2: number) => {
      for (let y = y1; y <= y2; y++)
        for (let x = x1; x <= x2; x++) {
          const o = (y * 60 + x) * 4;
          const border = x === x1 || x === x2 || y === y1 || y === y2;
          if (border) img.data.set([...rgb, 255], o);
          else if (img.data[o + 3] === 0) img.data.set([...rgb, 51], o);
          else for (let c = 0; c < 3; c++) img.data[o + c] = Math.round((51 / 255) * rgb[c] + (1 - 51 / 255) * img.data[o + c]);
        }
    };
    draw51(GREEN, 5, 5, 30, 30);
    draw51(RED, 20, 10, 50, 35); // its fill tints the green bottom border from x 21 to 29
    const b = borders(img);
    expect(Math.round(b.alpha * 255)).toBe(51);
    expect(b.own.get('hurt')![30 * 60 + 25]).toBe(1);
    // Read at Crescent Ryougi's alpha instead, the tinted part of the border is lost.
    expect(readBorders(img, WIKI_COLOURS, FILL_ALPHA).own.get('hurt')![30 * 60 + 25]).toBe(0);
  });

  it('reads an image in the colour scheme its hurt and attack borders are drawn in', () => {
    for (const [i, scheme] of SCHEMES.entries()) {
      const img = canvas(60, 40);
      const rgb = (name: string) => scheme.colours.find((c) => c.name === name)!.rgb;
      drawBox(img, rgb('hurt'), 5, 5, 30, 30);
      drawBox(img, rgb('attack'), 20, 10, 50, 35);
      const read = readInScheme(img);
      expect(read.scheme, scheme.name).toBe(i);
      expect(read.borders.own.get('attack')![10 * 60 + 35]).toBe(1);
    }
  });

  it('reads a line one pixel wide as border, and a part of the sprite in a border colour, two pixels wide or more, as sprite', () => {
    // The sprite is drawn at the boxes' scale, so a part of it in the collision box's grey is at
    // least 2×2, however long and straight its edges are.
    const img = canvas(90, 60);
    for (let y = 8; y < 12; y++) for (let x = 40; x < 80; x++) setPixel(img, x, y, GREY);
    for (let x = 40; x < 80; x++) setPixel(img, x, 30, GREY); // one pixel wide, as long
    const grey = borders(img).own.get('collision')!;
    expect(grey[9 * 90 + 50]).toBe(0);
    expect(grey[8 * 90 + 50]).toBe(0); // its straight top edge too
    expect(grey[30 * 90 + 50]).toBe(1);
  });

  it('does not read sprite in the collision colour beside a collision box as border, and still reads a box drawn over it', () => {
    // Beside: grey sprite touching the box's side.
    const beside = canvas(90, 70);
    for (let y = 20; y < 26; y++) for (let x = 31; x < 70; x++) setPixel(beside, x, y, GREY);
    drawBox(beside, GREY, 5, 5, 30, 60);
    const b = borders(beside);
    expect(b.own.get('collision')![22 * 90 + 50]).toBe(0);
    expect(plain(boxesOf(b))).toEqual([['collision', 5, 5, 30, 60]]);
    // Over: a box drawn on grey sprite that crosses both its sides, and grey sprite lying along its
    // top side for most of its length, inside it.
    const over = canvas(90, 70);
    for (let y = 30; y < 34; y++) for (let x = 10; x < 80; x++) setPixel(over, x, y, GREY);
    for (let y = 11; y < 15; y++) for (let x = 25; x < 61; x++) setPixel(over, x, y, GREY);
    drawBox(over, GREY, 20, 10, 70, 50);
    const o = borders(over);
    expect(plain(boxesOf(o))).toEqual([['collision', 20, 10, 70, 50]]);
    expect(o.own.get('collision')![32 * 90 + 75]).toBe(0); // the sprite outside the box
    // The frame that drew it agrees exactly: the sprite counts neither for nor against it.
    const frame: ColouredBox[] = [{ colour: 'collision', box: [10, 5, 35, 25] }];
    expect(misfit(score(o, frame, { scale: 2, dx: 0, dy: 0 }, SCORED))).toBe(0);
  });

  it('leaves out sprite pixels that happen to be a border colour, shorter than a run', () => {
    const img = canvas(20, 20);
    for (let x = 3; x < 3 + RUN - 1; x++) setPixel(img, x, 3, RED);
    expect(borders(img).own.get('attack')!.some((v) => v === 1)).toBe(false);
  });

  it('reads two overlapping boxes of one colour as two, not their overlap too', () => {
    const img = canvas(80, 60);
    drawBox(img, RED, 5, 5, 40, 40);
    drawBox(img, RED, 20, 20, 70, 55);
    expect(plain(boxesOf(borders(img)))).toEqual([
      ['attack', 5, 5, 40, 40],
      ['attack', 20, 20, 70, 55],
    ]);
  });

  it('drops a border lying in the row beside another border of its colour, as it drops sprite (what the rule cannot tell apart)', () => {
    // Two attack boxes touching: the first's bottom side in row 20, the second's top side in row
    // 21. Together the two lines make 2×2 squares of red all along, and no 3 pixels in a row of
    // either line are outside a square, so neither is kept: the reader can't tell two borders side
    // by side from a part of the sprite two pixels wide. Only the outer box, their union, is read.
    const img = canvas(60, 50);
    drawBox(img, RED, 5, 5, 30, 20);
    drawBox(img, RED, 5, 21, 30, 40);
    const b = borders(img);
    const red = b.own.get('attack')!;
    expect(red[20 * 60 + 15]).toBe(0);
    expect(red[21 * 60 + 15]).toBe(0);
    expect(red[5 * 60 + 15]).toBe(1); // the outer sides are kept
    expect(plain(boxesOf(b))).toEqual([['attack', 5, 5, 30, 40]]);
    // A line that runs on past the other, by 3 pixels or more, is kept whole; the one beside it is not.
    const longer = canvas(60, 50);
    drawBox(longer, RED, 5, 5, 30, 20);
    drawBox(longer, RED, 5, 21, 45, 40);
    const l = borders(longer).own.get('attack')!;
    expect(l[21 * 60 + 15]).toBe(1);
    expect(l[20 * 60 + 15]).toBe(0);
  });

  it('reads a box cut by the image edge, its cut side marked', () => {
    const img = canvas(40, 30);
    drawBox(img, GREEN, 10, 5, 60, 20); // the right side is off the image
    const [box] = boxesOf(borders(img));
    expect(box).toMatchObject({ colour: 'hurt', x1: 10, y1: 5, x2: 40, y2: 20, cut: [false, false, true, false] });
  });

  it('reads a box whose side lies under another colour’s border', () => {
    const img = canvas(60, 40);
    drawBox(img, GREEN, 5, 5, 30, 30);
    drawBox(img, RED, 30, 5, 50, 30); // its left border covers the green right border
    expect(plain(boxesOf(borders(img)))).toEqual([
      ['hurt', 5, 5, 30, 30],
      ['attack', 30, 5, 50, 30],
    ]);
  });
});

// ---------------------------------------------------------------------------
// Placing and scoring a frame
// ---------------------------------------------------------------------------

/** A made-up frame: a hurt box and an attack box, in game pixels from the feet. */
const FRAME: ColouredBox[] = [
  { colour: 'hurt', box: [-10, -40, 10, 0] },
  { colour: 'attack', box: [5, -30, 30, -15] },
];
const place = { scale: 2, dx: 40, dy: 90 };

/** An image of `frame` drawn at `at`, hurt boxes first as the wiki does. */
function imageOf(frame: readonly ColouredBox[], at: typeof place, W = 120, H = 100): Rgba {
  const img = canvas(W, H);
  for (const colour of ['hurt', 'attack']) {
    for (const b of frame.filter((f) => f.colour === colour)) {
      const [x1, y1, x2, y2] = b.box.map((v, i) => v * at.scale + (i % 2 ? at.dy : at.dx));
      drawBox(img, colour === 'hurt' ? GREEN : RED, x1, y1, x2, y2);
    }
  }
  return img;
}

describe('placing and scoring a frame', () => {
  it('finds the scale and place from a box of the same size and colour', () => {
    const b = borders(imageOf(FRAME, place));
    expect(places(boxesOf(b), FRAME)[0]).toEqual(place);
  });

  it('scores the frame that drew the image as agreeing exactly', () => {
    const b = borders(imageOf(FRAME, place));
    const s = score(b, FRAME, place, SCORED);
    expect(s.missing).toBe(0);
    expect(s.extra).toBe(0);
    expect(misfit(s)).toBe(0);
  });

  it('counts a border lying under another colour as neither agreeing nor missing', () => {
    const b = borders(imageOf(FRAME, place));
    expect(score(b, FRAME, place, SCORED).hidden).toBeGreaterThan(0); // the red box's border covers part of the green one's
  });

  it('counts a box the frame has and the image does not as missing, and the reverse as extra', () => {
    const b = borders(imageOf(FRAME, place));
    const more: ColouredBox[] = [...FRAME, { colour: 'attack', box: [20, -10, 40, -2] }];
    expect(score(b, more, place, SCORED)).toMatchObject({ missing: expect.any(Number), extra: 0 });
    expect(score(b, more, place, SCORED).missing).toBeGreaterThan(0);
    expect(score(b, FRAME.slice(0, 1), place, SCORED).extra).toBeGreaterThan(0);
  });

  it('fails a frame with one box more than the image, and one with one box fewer, by more than the tolerance', () => {
    const b = borders(imageOf(FRAME, place));
    const more: ColouredBox[] = [...FRAME, { colour: 'attack', box: [20, -10, 40, -2] }];
    expect(misfit(score(b, more, place, SCORED))).toBeGreaterThan(TOLERANCE);
    expect(misfit(score(b, FRAME.slice(0, 1), place, SCORED))).toBeGreaterThan(TOLERANCE);
  });

  it('fails a box of the right shape in the wrong colour', () => {
    const b = borders(imageOf(FRAME, place));
    const wrong: ColouredBox[] = [FRAME[0], { ...FRAME[1], colour: 'clash' }];
    expect(misfit(score(b, wrong, place, SCORED))).toBeGreaterThan(TOLERANCE);
  });

  it('neither counts for nor against a frame a border in a colour that is not scored', () => {
    const img = imageOf(FRAME, place);
    drawBox(img, [2, 2, 222], 2, 2, 20, 20); // a blue box: no slot of the first rule is blue
    const b = borders(img);
    expect(misfit(score(b, FRAME, place, SCORED))).toBe(0);
    expect(misfit(score(b, FRAME, place, new Set([...SCORED, 'blue'])))).toBeGreaterThan(TOLERANCE);
  });

  it('puts the frame that drew the image first, and a frame one pixel off outside the tolerance', () => {
    const b = borders(imageOf(FRAME, place));
    const off: ColouredBox[] = [FRAME[0], { colour: 'attack', box: [5, -30, 31, -15] }];
    const result = fits(b, boxesOf(b), [
      { pattern: 2, frame: 0, boxes: off, seen: true },
      { pattern: 1, frame: 3, boxes: FRAME, seen: true },
    ], SCORED);
    expect(result.map((f) => [f.candidate.pattern, f.candidate.frame])).toEqual([
      [1, 3],
      [2, 0],
    ]);
    expect(result[0].misfit).toBe(0);
    expect(result[1].misfit).toBeGreaterThan(TOLERANCE);
  });

  it('explains an image of two separate objects in pieces', () => {
    const knife: ColouredBox[] = [{ colour: 'attack', box: [0, 0, 8, 6] }];
    const img = imageOf(FRAME, place, 160, 100);
    drawBox(img, RED, 130, 20, 146, 32); // the knife at scale 2, far from the character
    const b = borders(img);
    const candidates: Candidate[] = [
      { pattern: 1, frame: 0, boxes: FRAME, seen: true },
      { pattern: 9, frame: 0, boxes: knife, seen: true },
    ];
    expect(fits(b, boxesOf(b), candidates, SCORED)[0].misfit).toBeGreaterThan(TOLERANCE);
    const { parts, explained, together } = pieces(b, boxesOf, candidates, 3, SCORED);
    expect(parts.map((p) => p.candidate.pattern)).toEqual([1, 9]);
    expect(parts[1].misfit).toBe(0);
    expect(explained).toBe(true);
    expect(misfit(together)).toBe(0);
  });
});

describe('how sure a match is', () => {
  const fit = (pattern: number, frame: number, boxes: ColouredBox[] = FRAME): Fit => ({ candidate: { pattern, frame, boxes, seen: true }, place, score: { agree: 1, hidden: 0, missing: 0, extra: 0 }, misfit: 0 });
  const moved: ColouredBox[] = FRAME.map((b) => ({ ...b, box: [b.box[0] + 7, b.box[1] - 3, b.box[2] + 7, b.box[3] - 3] }));

  it('tells one frame, a held pose, the same boxes in two patterns, different boxes, and none apart', () => {
    expect(certainty([fit(1, 2)])).toBe('one');
    expect(certainty([fit(1, 2), fit(1, 3, moved)])).toBe('held');
    expect(certainty([fit(1, 2), fit(5, 0)])).toBe('patterns');
    expect(certainty([fit(1, 2), fit(1, 3, FRAME.slice(0, 1))])).toBe('different');
    expect(certainty([])).toBe('none');
  });

  it('sees the same boxes in a different place as the same picture', () => {
    expect(shapeKey(moved)).toBe(shapeKey(FRAME));
    expect(shapeKey(FRAME.slice(0, 1))).not.toBe(shapeKey(FRAME));
  });
});

describe("the wiki's colours", () => {
  it('draws only the slots the rule gives a colour', () => {
    expect([0, 1, 8, 9, 11, 12, 24, 25, 32].map((s) => FIRST_RULE.colours.get(s) ?? null)).toEqual(['collision', 'hurt', 'hurt', null, 'clash', null, null, 'attack', 'attack']);
    expect(colouredBoxes([[12, [0, 0, 1, 1]], [25, [1, 2, 3, 4]]], FIRST_RULE)).toEqual([{ colour: 'attack', box: [1, 2, 3, 4] }]);
  });

  it('reads what colour a placed box shows: its colour, nothing, or too little of it on the image', () => {
    const b = borders(imageOf(FRAME, place));
    expect(shownAs(b, FRAME[1].box, place)).toBe('attack');
    expect(shownAs(b, [-18, -45, -12, -42], place)).toBe('none'); // a box where the image draws none
    expect(shownAs(b, [100, 100, 102, 102], place)).toBeNull(); // off the image
  });

  it('measures each slot’s colour from what its boxes showed, and keeps what is unsettled as it was', () => {
    const t = (entries: [Shown, number][]) => new Map(entries);
    const { rule, unsettled } = ruleFrom(
      new Map([
        [13, t([['blue', 9], ['mixed', 1]])], // shown blue: drawn blue
        [9, t([['none', 6]])], // never shown: not drawn
        [0, t([['collision', 2], ['none', 2]])], // too few and split: unsettled, kept
        [1, t([['hurt', 3]])], // too few: unsettled, kept
      ]),
      FIRST_RULE,
    );
    expect(rule.colours.get(13)).toBe('blue');
    expect(rule.colours.has(9)).toBe(false);
    expect(rule.colours.get(0)).toBe('collision');
    expect(unsettled).toEqual([0, 1]);
  });
});

describe('the frame shown for a tie', () => {
  const at = (pattern: number, frame: number, seen: boolean, m = 0): Fit => ({ candidate: { pattern, frame, boxes: FRAME, seen }, place, score: { agree: 1, hidden: 0, missing: 0, extra: 0 }, misfit: m });
  it('is the best fit a player can see, ahead of a lower-numbered frame never shown', () => {
    expect(pickOf([at(368, 25, false), at(392, 9, true, 0.001)])?.candidate).toMatchObject({ pattern: 392, frame: 9 });
    expect(pickOf([at(368, 25, false)])?.candidate).toMatchObject({ pattern: 368, frame: 25 });
    expect(pickOf([])).toBeNull();
  });
});

describe('pieces scored both ways', () => {
  it('does not claim several frames when the pieces draw boxes the image lacks', () => {
    const img = imageOf(FRAME, place, 160, 100);
    const b = borders(img);
    // The character's frame plus a bigger frame that holds its attack box and a box the image never drew.
    const extra: ColouredBox[] = [FRAME[1], { colour: 'attack', box: [40, -40, 60, -20] }];
    const candidates: Candidate[] = [
      { pattern: 1, frame: 0, boxes: [FRAME[0]], seen: true },
      { pattern: 2, frame: 0, boxes: extra, seen: true },
    ];
    const { parts, explained, together } = pieces(b, boxesOf, candidates, 3, SCORED);
    expect(parts.length).toBeGreaterThan(1);
    expect(together.missing).toBeGreaterThan(0);
    expect(explained).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// What becomes of a move (scripts/match-rules.ts)
// ---------------------------------------------------------------------------

/** An image as `npm run match` reads it. */
const readOf = (img: Rgba): Read => ({ width: img.width, height: img.height, ...readInScheme(img) });
const at = (pattern: number, boxes: ColouredBox[]): Candidate => ({ pattern, frame: 0, boxes, seen: true });

/** `frame` drawn at `at` as an image that draws its attack boxes one pixel in at the top and the right. */
function onePixelInImage(frame: readonly ColouredBox[], at: typeof place, W = 120, H = 100): Rgba {
  const img = canvas(W, H);
  for (const colour of ['hurt', 'attack']) {
    for (const b of frame.filter((f) => f.colour === colour)) {
      const [x1, y1, x2, y2] = b.box.map((v, i) => v * at.scale + (i % 2 ? at.dy : at.dx));
      if (colour === 'hurt') drawBox(img, GREEN, x1, y1, x2, y2);
      else drawBox(img, RED, x1, y1 + 1, x2 - 1, y2);
    }
  }
  return img;
}

describe('what an image comes to', () => {
  it('is one frame when one frame matches and no frame with other boxes comes close', () => {
    const r = matchImage(readOf(imageOf(FRAME, place)), [at(1, FRAME)], FIRST_RULE, true);
    expect(r.kind).toBe('one');
    expect(r.pick?.candidate.pattern).toBe(1);
  });

  it('is in doubt over 1.5% off, or with a frame of other boxes within 4%', () => {
    expect(isInDoubt(0.016, null)).toBe(true);
    expect(isInDoubt(0.015, null)).toBe(false);
    expect(isInDoubt(0, 0.04)).toBe(true);
    expect(isInDoubt(0, 0.041)).toBe(false);
    // A frame with one small box more: it misses only that box's border, within 4% of the match.
    const small: ColouredBox[] = [...FRAME, { colour: 'attack', box: [-20, -2, -18, 0] }];
    const r = matchImage(readOf(imageOf(FRAME, place)), [at(1, FRAME), at(2, small)], FIRST_RULE, true);
    expect(r.runnerUp?.candidate.pattern).toBe(2);
    expect(r.runnerUp!.misfit).toBeLessThanOrEqual(0.04);
    expect(r.kind).toBe('in doubt');
  });

  it('is read only in part when it draws boxes in two colour schemes, whatever matches the part read', () => {
    // Hurt in scheme B's green, attack in scheme A's red: read in either, the other is not border.
    const img = canvas(120, 100);
    const [x1, y1, x2, y2] = FRAME[0].box.map((v, i) => v * place.scale + (i % 2 ? place.dy : place.dx));
    drawBox(img, SCHEMES[1].colours.find((c) => c.name === 'hurt')!.rgb, x1, y1, x2, y2);
    const [a1, b1, a2, b2] = FRAME[1].box.map((v, i) => v * place.scale + (i % 2 ? place.dy : place.dx));
    drawBox(img, RED, a1, b1, a2, b2);
    const read = readOf(img);
    expect(read.stray).toBeGreaterThan(100);
    const r = matchImage(read, [at(1, FRAME), at(2, FRAME.slice(1)), at(3, FRAME.slice(0, 1))], FIRST_RULE, true);
    expect(r.kind).toBe('read in part');
    expect(reasonOf(r.kind, NONE).reason).toBe('the image was read only in part');
    // Drawn in one scheme, nothing is stray.
    expect(readOf(imageOf(FRAME, place)).stray).toBe(0);
  });

  it('is more frames than pieced only when what the pieces leave holds a whole box', () => {
    // The frame, and a box no frame has.
    const img = imageOf(FRAME, place);
    drawBox(img, RED, 2, 2, 12, 9);
    const r = matchImage(readOf(img), [at(1, FRAME)], FIRST_RULE, true);
    expect(r.kind).toBe('more frames than pieced');
    // The frame, and a part of the sprite in the hurt colour that carries on its box's top side:
    // more border than the frame, but no box, so not "more frames", and the cause is not claimed.
    const sprite = imageOf(FRAME, place);
    for (let y = 10; y < 12; y++) for (let x = 61; x < 95; x++) setPixel(sprite, x, y, GREEN);
    const s = matchImage(readOf(sprite), [at(1, FRAME)], FIRST_RULE, true);
    expect(s.best!.misfit).toBeGreaterThan(TOLERANCE);
    expect(s.kind).toBe('unexplained');
    // No frame that fits, and nothing shown about why.
    const off: ColouredBox[] = [{ colour: 'hurt', box: [-10, -40, 10, 0] }, { colour: 'attack', box: [5, -30, 40, -10] }];
    expect(matchImage(readOf(imageOf(FRAME, place)), [at(1, off)], FIRST_RULE, true).kind).toBe('unexplained');
  });

  it('is read whole at exactly 100 pixels of stray border, and only in part above it, ahead of reading no border at all', () => {
    const whole = readOf(imageOf(FRAME, place));
    expect(matchImage({ ...whole, stray: 100 }, [at(1, FRAME)], FIRST_RULE, true).kind).toBe('one');
    expect(matchImage({ ...whole, stray: 101 }, [at(1, FRAME)], FIRST_RULE, true).kind).toBe('read in part');
    // No border of a scored colour, but over the line of stray: read in part comes first.
    const empty = readOf(canvas(60, 40));
    expect(matchImage(empty, [at(1, FRAME)], FIRST_RULE, true).kind).toBe('no border read');
    expect(matchImage({ ...empty, stray: 101 }, [at(1, FRAME)], FIRST_RULE, true).kind).toBe('read in part');
  });

  it('is different boxes fit when frames with other boxes both match', () => {
    // A big frame, and the same frame with one tiny attack box more: its border is under 2% of the
    // whole, so both match, and the image can't tell them apart.
    const big: ColouredBox[] = [
      { colour: 'hurt', box: [-40, -160, 40, 0] },
      { colour: 'attack', box: [20, -120, 120, -60] },
    ];
    const tiny: ColouredBox[] = [...big, { colour: 'attack', box: [-60, -10, -59, -9] }];
    const at2 = { scale: 2, dx: 140, dy: 340 };
    const r = matchImage(readOf(imageOf(big, at2, 400, 360)), [at(1, big), at(2, tiny)], FIRST_RULE, true);
    expect(r.matching.length).toBe(2);
    expect(r.kind).toBe('different boxes fit');
    expect(reasonOf(r.kind, NONE).reason).toBe('not one frame: frames with different boxes fit it equally');
  });

  it('is several frames when no one frame matches and the frames pieced together account for it both ways', () => {
    const knife: ColouredBox[] = [{ colour: 'attack', box: [0, 0, 8, 6] }];
    const img = imageOf(FRAME, place, 160, 100);
    drawBox(img, RED, 130, 20, 146, 32);
    const r = matchImage(readOf(img), [at(1, FRAME), at(9, knife)], FIRST_RULE, true);
    expect(r.kind).toBe('several frames');
    expect(r.parts.map((p) => p.candidate.pattern)).toEqual([1, 9]);
    // Without pieces (the first pass), the same image is not explained.
    expect(matchImage(readOf(img), [at(1, FRAME), at(9, knife)], FIRST_RULE, false).kind).toBe('unexplained');
  });

  it('matches an image that draws the attack boxes one pixel in at the top and the right, in that drawing only when none matches on the lines', () => {
    const read = readOf(onePixelInImage(FRAME, place));
    // On the lines, the frame misses by the top and right sides of its attack box.
    const lines = matchImage(read, [at(1, FRAME)], FIRST_RULE, false);
    expect(lines.kind).toBe('unexplained');
    expect(lines.best!.misfit).toBeGreaterThan(0.04);
    // Drawn one pixel in it agrees exactly; the best fit on the lines is the frame close behind.
    const r = matchImage(read, [at(1, FRAME)], FIRST_RULE, true, true);
    expect(r.kind).toBe('one');
    expect(r.drawing).toBe('one pixel in');
    expect(r.pick!.misfit).toBe(0);
    expect(r.runnerUp!.misfit).toBe(lines.best!.misfit);
    // An image drawn on the lines stays on the lines.
    const exact = matchImage(readOf(imageOf(FRAME, place)), [at(1, FRAME)], FIRST_RULE, true, true);
    expect([exact.kind, exact.drawing, exact.pick!.misfit]).toEqual(['one', 'on the lines', 0]);
    // Hurt boxes are never taken one pixel in: drawn so, nothing matches either way.
    const hurtIn = canvas(120, 100);
    const [h1, k1, h2, k2] = FRAME[0].box.map((v, i) => v * place.scale + (i % 2 ? place.dy : place.dx));
    drawBox(hurtIn, GREEN, h1, k1 + 1, h2 - 1, k2);
    const [a1, b1, a2, b2] = FRAME[1].box.map((v, i) => v * place.scale + (i % 2 ? place.dy : place.dx));
    drawBox(hurtIn, RED, a1, b1, a2, b2);
    expect(isMatchedKind(matchImage(readOf(hurtIn), [at(1, FRAME)], FIRST_RULE, true, true).kind)).toBe(false);
  });

  it('does not try the frames drawn one pixel in at 1 image pixel per game pixel, where it would be another box', () => {
    const one = { scale: 1, dx: 40, dy: 60 };
    const read = readOf(onePixelInImage(FRAME, one));
    expect(isMatchedKind(matchImage(read, [at(1, FRAME)], FIRST_RULE, true, true).kind)).toBe(false);
  });

  it('is in doubt drawn one pixel in when the frame drawn on the lines comes within 4%', () => {
    // A big hurt box and a tiny attack box: on the lines, only the attack box's top and right sides
    // disagree, which is over 2% of the border and under 4%.
    const big: ColouredBox[] = [
      { colour: 'hurt', box: [-40, -160, 40, 0] },
      { colour: 'attack', box: [50, -120, 53, -117] },
    ];
    const at2 = { scale: 2, dx: 140, dy: 340 };
    const read = readOf(onePixelInImage(big, at2, 400, 360));
    const r = matchImage(read, [at(1, big)], FIRST_RULE, true, true);
    expect(r.drawing).toBe('one pixel in');
    expect(r.pick!.misfit).toBe(0);
    expect(r.runnerUp!.misfit).toBeGreaterThan(TOLERANCE);
    expect(r.runnerUp!.misfit).toBeLessThanOrEqual(0.04);
    expect(r.kind).toBe('in doubt');
  });

  it('is in doubt drawn one pixel in when a frame with other boxes, drawn one pixel in too, comes within 4%', () => {
    // The frame, and the frame with one small attack box more, far from the others: drawn one pixel
    // in, it misses only that box's border, over 2% and within 4%. On the lines both are over 4%.
    const small: ColouredBox[] = [...FRAME, { colour: 'attack', box: [-18, -45, -15, -44] }];
    const read = readOf(onePixelInImage(FRAME, place));
    const r = matchImage(read, [at(1, FRAME), at(2, small)], FIRST_RULE, true, true);
    expect(r.drawing).toBe('one pixel in');
    expect(r.pick?.candidate.pattern).toBe(1);
    expect(r.runnerUp?.candidate.pattern).toBe(2);
    expect(r.runnerUp!.misfit).toBeGreaterThan(TOLERANCE);
    expect(r.runnerUp!.misfit).toBeLessThanOrEqual(0.04);
    // The on-the-lines leg is not what puts it in doubt: the best fit on the lines is over 4%.
    expect(matchImage(read, [at(1, FRAME), at(2, small)], FIRST_RULE, false).best!.misfit).toBeGreaterThan(0.04);
    expect(r.kind).toBe('in doubt');
  });

  it('is different boxes fit drawn one pixel in when frames with other boxes both match that way', () => {
    // The big frame, and the same with a tiny attack box more, drawn one pixel in: both within 2%
    // that way, none on the lines.
    const big: ColouredBox[] = [
      { colour: 'hurt', box: [-40, -160, 40, 0] },
      { colour: 'attack', box: [20, -120, 120, -60] },
    ];
    const tiny: ColouredBox[] = [...big, { colour: 'attack', box: [-60, -10, -59, -9] }];
    const at2 = { scale: 2, dx: 140, dy: 340 };
    const read = readOf(onePixelInImage(big, at2, 400, 360));
    expect(matchImage(read, [at(1, big), at(2, tiny)], FIRST_RULE, false).kind).toBe('unexplained');
    const r = matchImage(read, [at(1, big), at(2, tiny)], FIRST_RULE, true, true);
    expect(r.matching.length).toBe(2);
    expect(r.drawing).toBe('one pixel in');
    expect(r.kind).toBe('different boxes fit');
  });

  it('gives an image no frame matches its closest fit in whichever drawing comes closer, and says which', () => {
    // A box no frame has, besides the frame: nothing matches either way.
    const drawnIn = onePixelInImage(FRAME, place);
    drawBox(drawnIn, RED, 2, 2, 12, 9);
    const lines = matchImage(readOf(drawnIn), [at(1, FRAME)], FIRST_RULE, false);
    const r = matchImage(readOf(drawnIn), [at(1, FRAME)], FIRST_RULE, false, true);
    expect(r.kind).toBe('unexplained');
    expect(r.drawing).toBe('one pixel in');
    expect(r.best!.misfit).toBeGreaterThan(TOLERANCE);
    expect(r.best!.misfit).toBeLessThan(lines.best!.misfit);
    // Drawn on the lines, the closest fit is on the lines.
    const onLines = imageOf(FRAME, place);
    drawBox(onLines, RED, 2, 2, 12, 9);
    const l = matchImage(readOf(onLines), [at(1, FRAME)], FIRST_RULE, false, true);
    expect([l.kind, l.drawing]).toEqual(['unexplained', 'on the lines']);
    expect(l.best!.misfit).toBeGreaterThan(TOLERANCE);
  });

  it('says whether border was read when no whole box was', () => {
    const lines = canvas(60, 40);
    for (let x = 5; x < 40; x++) setPixel(lines, x, 10, RED);
    expect(matchImage(readOf(lines), [at(1, FRAME)], FIRST_RULE, true).kind).toBe('no whole box read');
    expect(matchImage(readOf(canvas(60, 40)), [at(1, FRAME)], FIRST_RULE, true).kind).toBe('no border read');
  });
});

/** What a still shows: no box of either kind; hurt only; attack only; both. */
const NONE = { hurt: 0, attack: 0 };
const GREEN_ONLY = { hurt: 2, attack: 0 };
const RED_ONLY = { hurt: 0, attack: 1 };
const BOTH = { hurt: 1, attack: 2 };

describe('what can be an answer, and why a move is omitted', () => {
  it('is a match whose still shows a hurt box and an attack box, that a guess can name', () => {
    for (const kind of ['one', 'held', 'patterns'] as const) expect(canBeAnswer(kind, BOTH, true)).toBe(true);
    expect(canBeAnswer('one', NONE, true)).toBe(false);
    expect(canBeAnswer('one', RED_ONLY, true)).toBe(false); // red alone: too ambiguous
    expect(canBeAnswer('one', GREEN_ONLY, true)).toBe(false);
    expect(canBeAnswer('one', BOTH, false)).toBe(false);
    expect(canBeAnswer('in doubt', BOTH, true)).toBe(false);
    expect(canBeAnswer('read in part', BOTH, true)).toBe(false);
  });

  it('counts the hurt and attack boxes a still shows by slot: hurt 1 to 8, attack 25 to 32, nothing else', () => {
    expect(kindsOf([[0, 0, 0, 1, 1], [1, 0, 0, 1, 1], [8, 0, 0, 1, 1], [9, 0, 0, 1, 1], [11, 0, 0, 1, 1], [24, 0, 0, 1, 1], [25, 0, 0, 1, 1], [32, 0, 0, 1, 1]])).toEqual({ hurt: 2, attack: 2 });
    expect(kindsOf([[0, 0, 0, 1, 1], [26, 0, 0, 1, 1]])).toEqual({ hurt: 0, attack: 1 }); // collision and attack: no green box
    expect(kindsOf([])).toEqual(NONE);
  });

  it('shows the boxes of a matched frame in the slots the rule draws, and leaves out the rest', () => {
    expect(shownBoxes([[0, [-10, -50, 10, 0]], [12, [1, 1, 2, 2]], [25, [5, -30, 30, -15]]], FIRST_RULE)).toEqual([
      [0, -10, -50, 10, 0],
      [25, 5, -30, 30, -15],
    ]);
    expect(shownBoxes([[9, [0, 0, 1, 1]]], FIRST_RULE)).toEqual([]);
  });

  it('can be named by a guess when a name of the move, typed, is read by the bot as that move', () => {
    const names = { Akiha_Tohno: { crescent: [['5A', '5a'], ['j.C'], ['jC']] }, Not_In_The_Bot: { crescent: [['5A']] } };
    expect(nameable(names, 'Akiha_Tohno', 'crescent', ['5A', '5a'])).toBe(true);
    expect(nameable(names, 'Akiha_Tohno', 'crescent', ['j.C'])).toBe(true);
    // `jC` typed is read as `j.C`, so no name reaches the move whose input is `jC`.
    expect(nameable(names, 'Akiha_Tohno', 'crescent', ['jC'])).toBe(false);
    // Another moon has no such move; a character the bot doesn't know can't be named.
    expect(nameable(names, 'Akiha_Tohno', 'full', ['5A'])).toBe(false);
    expect(nameable(names, 'Not_In_The_Bot', 'crescent', ['5A'])).toBe(false);
  });

  it('gives each kind its one reason from the fixed list, and says when the cause is not established', () => {
    expect(reasonOf('one', NONE).reason).toBe('no red box on the image');
    expect(reasonOf('one', GREEN_ONLY).reason).toBe('no red box on the image');
    expect(reasonOf('one', RED_ONLY).reason).toBe('no green box on the image');
    expect(reasonOf('held', BOTH).reason).toBe('no guess can name it (the bot reads its name as another)');
    expect(reasonOf('several frames', NONE).reason).toBe('not one frame: several frames on one image');
    expect(reasonOf('more frames than pieced', NONE).reason).toBe('not one frame: more frames than could be pieced together');
    expect(reasonOf('unexplained', NONE).reason).toBe("no frame of the game's data matched this image, and why is not established");
    expect(reasonOf('in doubt', NONE).reason).toBe('match in doubt: near the line, or another frame close behind');
    expect(reasonOf('no whole box read', NONE)).toEqual({ reason: 'the image could not be read', detail: 'box border was read off it, but no whole box' });
    expect(reasonOf('no border read', NONE)).toEqual({ reason: 'the image could not be read', detail: 'no box border could be read off it' });
    expect(reasonOf('no image', NONE).reason).toBe('no image');
    for (const kind of ['one', 'several frames', 'unexplained', 'read in part', 'not placed', 'different boxes fit', 'unreadable'] as const) expect(REASONS).toContain(reasonOf(kind, NONE).reason);
  });
});

describe('the moves omitted by ruling', () => {
  const RULED = 'omitted by ruling: another character has an omitted move that may show the same still';

  it('are omitted for the ruling only when nothing computed omits them first', () => {
    expect(reasonOf('one', BOTH, true, true).reason).toBe(RULED);
    expect(reasonOf('held', BOTH, true, true).reason).toBe(RULED);
    expect(reasonOf('one', BOTH, false, true).reason).toBe('no guess can name it (the bot reads its name as another)');
    expect(reasonOf('one', GREEN_ONLY, true, true).reason).toBe('no red box on the image');
    expect(reasonOf('one', RED_ONLY, true, true).reason).toBe('no green box on the image');
    expect(reasonOf('unexplained', NONE, true, true).reason).toBe("no frame of the game's data matched this image, and why is not established");
    expect(REASONS).toContain(RULED);
    // A matched move that can be an answer has no reason to be omitted.
    expect(() => reasonOf('one', BOTH, true, false)).toThrow('no reason');
  });

  const HURT_BOX: SlotBox = [1, -10, -90, 10, 0];
  const move = (id: string, answer: boolean, boxes: SlotBox[], matched = true) => ({ id, matched, answer, boxes });
  const swing = (reach: number, slot = 25): SlotBox[] => [[0, -8, -90, 8, 0], HURT_BOX, [slot, 10, -60, reach, -40]];

  it('compare stills by their hurt and attack boxes: colour, size and place, not slot number or other boxes', () => {
    expect(stillKey(swing(50))).toBe(stillKey(swing(50, 27)));
    expect(stillKey(swing(50))).toBe(stillKey(swing(50).slice(1)));
    expect(stillKey(swing(50))).not.toBe(stillKey(swing(51)));
    // A box of another colour (slot 9) where the hurt box was: another still.
    expect(stillKey(swing(50))).not.toBe(stillKey([[9, -10, -90, 10, 0], [25, 10, -60, 50, -40]]));
  });

  it('hold when every listed move matched and no answer left shows its still', () => {
    // An answer with the same attack box and another hurt box shows another still.
    const otherHurt: SlotBox[] = [[1, -12, -90, 10, 0], [25, 10, -60, 50, -40]];
    expect(rulingProblems([move('x:a', false, swing(50)), move('x:b', true, swing(60)), move('x:c', true, otherHurt)], ['x:a'])).toEqual([]);
  });

  it('stop the run, naming both ids, when an answer left shows the same still as a listed move', () => {
    expect(rulingProblems([move('x:a', false, swing(50)), move('y:b', true, swing(50, 26)), move('y:c', false, swing(50))], ['x:a'])).toEqual(['y:b is an answer and shows the same still as x:a, which is omitted by ruling']);
  });

  it('stop the run when a listed id is not in the data, or did not match', () => {
    expect(rulingProblems([move('x:a', false, [], false)], ['x:a', 'x:gone'])).toEqual(['x:a is omitted by ruling, but it did not match a frame', 'x:gone is omitted by ruling, but no move has that id']);
  });
});

describe("a move's id and its own entry", () => {
  it('gives an input listed twice its own id, and each entry keeps its own image and names', () => {
    const used = new Map<string, number>();
    const moves = [
      { input: '22A', alts: ['22a'], image: 'first.png' },
      { input: '5A', image: 'five.png' },
      { input: '22A', alts: ['22b'], image: 'second.png' },
    ];
    expect(entriesOf('maids:crescent', moves, used).map(({ id, entry }) => [id, entry.image, entry.alts])).toEqual([
      ['maids:crescent:22A', 'first.png', ['22a']],
      ['maids:crescent:5A', 'five.png', undefined],
      ['maids:crescent:22A#2', 'second.png', ['22b']],
    ]);
    // Another file with the same prefix carries on the count, so no id is given twice.
    expect(entriesOf('maids:crescent', [{ input: '22A', image: 'third.png' }], used)[0].id).toBe('maids:crescent:22A#3');
  });
});

// ---------------------------------------------------------------------------
// The download's rules
// ---------------------------------------------------------------------------

describe('which wiki images are fetched, and where they are kept', () => {
  it('takes only PNGs in the wiki image folders, over https, on mizuumi.wiki', () => {
    expect(imageFile('https://mizuumi.wiki/images/b/be/HRyougi5b.png')).toBe('b/be/HRyougi5b.png');
    expect(imageFile('https://mizuumi.wiki/images/9/9c/Fhisui236AB~A.png')).toBe('9/9c/Fhisui236AB~A.png');
    expect(imageFile('https://mizuumi.wiki/images/9/99/MBAACC_FNECO_236c%28v2%29.png')).toBe('9/99/MBAACC_FNECO_236c%28v2%29.png');
    for (const url of [
      'http://mizuumi.wiki/images/b/be/HRyougi5b.png', // not https
      'https://wiki.gbl.gg/images/b/be/HRyougi5b.png', // another host
      'https://mizuumi.wiki.evil.example/images/b/be/x.png',
      'https://mizuumi.wiki/images/5/57/HNAC_j236C.gif', // not a PNG
      'https://mizuumi.wiki/images/thumb/b/be/x.png/175px-x.png', // a thumbnail, not the original
      'https://mizuumi.wiki/images/b/be/../../x.png', // a folder step
      'https://mizuumi.wiki/images/b/be/a%2Fb.png'.replace('%2F', '/'), // a slash in the name
      'https://mizuumi.wiki/images/b/be/a\\b.png', // a backslash
      'https://mizuumi.wiki/images/b/be/x.png?y=1',
      'https://mizuumi.wiki/images/b/be/x.png#y',
      'https://user@mizuumi.wiki/images/b/be/x.png',
    ])
      expect(imageFile(url), url).toBeNull();
  });

  it('keeps two images with the same name in different wiki folders in different files', () => {
    const a = imageFile('https://mizuumi.wiki/images/1/14/Same.png')!;
    const b = imageFile('https://mizuumi.wiki/images/2/2a/Same.png')!;
    expect(a).not.toBe(b);
    expect(imagePath('root', a)).not.toBe(imagePath('root', b));
  });

  it('reads a response body up to the cap, and refuses one over it, said or not', async () => {
    const body = (n: number, length?: number) => new Response(new Uint8Array(n), length === undefined ? {} : { headers: { 'content-length': String(length) } });
    expect((await readCapped(body(10), 10)).length).toBe(10);
    await expect(readCapped(body(11), 10)).rejects.toThrow('cap');
    await expect(readCapped(body(5, 11), 10)).rejects.toThrow('cap'); // refused by its Content-Length before reading
    // A body that says it is small and isn't: counted as it arrives.
    const stream = new ReadableStream({ start(c) { c.enqueue(new Uint8Array(8)); c.enqueue(new Uint8Array(8)); c.close(); } });
    await expect(readCapped(new Response(stream, { headers: { 'content-length': '4' } }), 10)).rejects.toThrow('cap');
  });
});
