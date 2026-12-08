// The rules that give a move with no matched frame a frame for the situation tool
// (scripts/loose-sprites.ts). On made-up command files, frames and fits, not the game's: the real
// data is checked by `npm run test:data`.
import { describe, expect, it } from 'vitest';
import type { GameBox } from '../../scripts/frame-match.ts';
import { commandInput, commandPattern, heldBack, looseSprite, nearest, NEAREST_LINE, normalPattern, parseCommands, patternFrame, picturePlace, piece, type HeldImage, type LooseMove, type ScoredFrame } from '../../scripts/loose-sprites.ts';
import type { MoveSprite } from '../../scripts/moves.ts';

const FILE = `//  command   cancel ani guage tobi check
// 80          D 00001101  50    0  0 0 0 // a line commented out

20       236A 10000101 00000001   114   0      0 0 0  // ground
22       236C 20000101 00000001   116   10000  0 0 0  // metered
23       236C 10000101 00000001   115   0      0 0 0  //
25       236A 10000010 00000001   117   0      0 11 0  // air
35       0202A 10000101 00000001   160   0      0 01 0
50       6+C 00000101 00000000   60   0  0 0 0
51         B 00101101 00000000   59   0  0 0 0
130        0V9  00001101 00000100  85   0      0 0 0
`;

describe("the game's command files", () => {
  const lines = parseCommands(FILE);

  it('reads each line that is not a comment: command, pattern, ground or air, meter', () => {
    expect(lines).toHaveLength(8);
    expect(lines[0]).toEqual({ command: '236A', pattern: 114, air: false, ground: true, variant: false, meter: 0 });
    expect(lines[3]).toEqual({ command: '236A', pattern: 117, air: true, ground: false, variant: false, meter: 0 });
    // The third flag marks another version of a command: a dash cancelled out of a move.
    expect(parseCommands('490 0606 00100101 00000100 595 0 0 0 0\n90 0606 00011101 00000100 60 0 0 0 1').map((l) => [l.pattern, l.ground, l.variant])).toEqual([[595, true, true], [60, true, false]]);
    expect(lines[1].meter).toBe(10000);
  });

  it('reads a command as the frame data types it', () => {
    expect(commandInput('0202A')).toBe('22A');
    expect(commandInput('6+C')).toBe('6C');
    expect(commandInput('41236C')).toBe('41236C');
    expect(commandInput('0V9')).toBeNull();
    expect(commandInput('D')).toBeNull();
  });

  it("gives the ground line's pattern on the ground and the air line's after j.", () => {
    expect(commandPattern(lines, '236A')).toBe(114);
    expect(commandPattern(lines, 'j.236A')).toBe(117);
    expect(commandPattern(lines, '22A')).toBe(160);
    expect(commandPattern(lines, '6C')).toBe(60);
  });

  it('takes the metered line of several, and names nothing for a plain button, a held button or an input it lacks', () => {
    expect(commandPattern(lines, '236C')).toBe(116);
    expect(commandPattern(lines, 'B')).toBeNull();
    expect(commandPattern(lines, 'j.B')).toBeNull();
    expect(commandPattern(lines, '236[A]')).toBeNull();
    expect(commandPattern(lines, '214A')).toBeNull();
    expect(commandPattern(lines, 'j.22A')).toBeNull();
  });
});

describe('normals', () => {
  it('sit at their fixed pattern, unless an exact match of the same input sits elsewhere', () => {
    expect(normalPattern('5A', [])).toBe(1);
    expect(normalPattern('j.C', [9, 9])).toBe(9);
    expect(normalPattern('2B', [20])).toBeNull();
    expect(normalPattern('6B', [])).toBeNull();
  });
});

const box = (slot: number): [number, GameBox] => [slot, [0, 0, 10, 10]];

describe("a pattern's frame", () => {
  const boxes: Record<number, [number, GameBox][]> = { 0: [box(1)], 1: [box(1), box(25)], 2: [box(1), box(25)] };
  it('is the first frame on the path with an attack box whose sprite draws', () => {
    expect(patternFrame([0, 1, 2], (f) => boxes[f], () => true)).toBe(1);
    expect(patternFrame([0, 1, 2], (f) => boxes[f], (f) => f !== 1)).toBe(2);
  });
  it('with no attack box on the path, the middle one of the frames that draw: the move under way, not its first step', () => {
    const none = (): [number, GameBox][] => [box(1)];
    expect(patternFrame([0, 1, 2, 3, 4, 5, 6], none, () => true)).toBe(3);
    expect(patternFrame([0, 1, 2, 3, 4, 5, 6], none, (f) => f >= 4)).toBe(5);
    expect(patternFrame([0, 1], none, () => true)).toBe(1);
  });
  it('a lone frame is itself, and no frame that draws is none', () => {
    expect(patternFrame([0], (f) => boxes[f], () => true)).toBe(0);
    expect(patternFrame([0, 1, 2], (f) => boxes[f], (f) => f === 0)).toBe(0);
    expect(patternFrame([0, 1], (f) => boxes[f], () => false)).toBeNull();
  });
});

const fit = (pattern: number, frame: number, misfit: number, slots: number[], seen = true, base = 'akiha'): ScoredFrame => ({ base, pattern, frame, seen, misfit, boxes: slots.map(box), place: { scale: 2, dx: 10 * pattern, dy: 100 + frame } });
const image = (kind: string, over: Partial<HeldImage> = {}): HeldImage => ({ kind, width: 800, height: 400, grid: null, pick: null, matching: [], best: null, parts: [], ...over });
const all = () => true;

describe('what the image matching held', () => {
  it("takes the matcher's pick in doubt, and of frames with different boxes the best a player sees", () => {
    expect(heldBack(image('in doubt', { pick: fit(30, 2, 0.018, [1, 25]) }), all)?.pattern).toBe(30);
    expect(heldBack(image('different boxes fit', { matching: [fit(30, 1, 0.01, [1], false), fit(31, 4, 0.015, [1])] }), all)?.pattern).toBe(31);
    expect(heldBack(image('read in part', { pick: fit(30, 2, 0, [1]) }), all)).toBeNull();
  });

  it('never takes the standing pattern 0, nor a frame whose sprite does not draw', () => {
    expect(heldBack(image('in doubt', { pick: fit(0, 0, 0.018, [1]) }), all)).toBeNull();
    expect(heldBack(image('in doubt', { pick: fit(30, 2, 0.018, [1]) }), () => false)).toBeNull();
  });

  it('takes the nearest frame under the line only', () => {
    expect(nearest(image('unexplained', { best: fit(40, 3, NEAREST_LINE - 0.001, [1, 25]) }), all)?.pattern).toBe(40);
    expect(nearest(image('unexplained', { best: fit(40, 3, NEAREST_LINE, [1, 25]) }), all)).toBeNull();
  });

  it("takes the piece that is the character: a hurt box, a close fit, the most hurt box area", () => {
    const small = fit(50, 1, 0, [1]);
    const large: ScoredFrame = { ...fit(51, 2, 0.01, []), boxes: [[1, [0, 0, 40, 40]]] };
    const thrown = fit(60, 0, 0, [25]);
    const loose = { ...fit(52, 0, 0.3, []), boxes: [[1, [0, 0, 90, 90]]] as [number, GameBox][] };
    expect(piece(image('several frames', { parts: [thrown, small, large, loose] }), all)?.pattern).toBe(51);
    expect(piece(image('several frames', { parts: [thrown] }), all)).toBeNull();
    expect(piece(image('unexplained', { parts: [large] }), all)).toBeNull();
  });
});

describe('where the character stands in an image of several frames', () => {
  /** A piece at image pixel (dx, dy) with a box in each of the given slots, standing on its origin. */
  const at = (dx: number, dy: number, slots: number[], pattern = 50): ScoredFrame => ({ ...fit(pattern, 0, 0.5, []), boxes: slots.map((s): [number, GameBox] => [s, [0, -10, 10, 0]]), place: { scale: 2, dx, dy } });
  const thrown = at(300, 380, [25], 300);

  it("is where the image's one piece with a hurt box sat, the image whole", () => {
    expect(picturePlace(image('several frames', { parts: [thrown, at(90, 380, [1, 2])] }))).toEqual({ scale: 2, x: 90, y: 380 });
    expect(picturePlace(image('more frames than pieced', { parts: [at(90, 380, [1]), thrown] }))).toEqual({ scale: 2, x: 90, y: 380 });
  });

  it('for moments side by side, is the left-most, cropped halfway across to the next', () => {
    const moments = [at(600, 380, [1, 25]), at(100, 380, [1, 25]), at(340, 380, [1, 25])];
    expect(picturePlace(image('several frames', { parts: moments }))).toEqual({ scale: 2, x: 100, y: 380, crop: { x1: 0, y1: 0, x2: 220, y2: 400 } });
  });

  it('for moments in rows, is the top one of the left column, cropped halfway down to the next row too', () => {
    const grid = [at(100, 380, [1]), at(600, 180, [1]), at(100, 180, [1]), at(600, 380, [1]), at(240, 150, [25], 300)];
    expect(picturePlace(image('more frames than pieced', { parts: grid }))).toEqual({ scale: 2, x: 100, y: 180, crop: { x1: 0, y1: 0, x2: 350, y2: 280 } });
  });

  it("doesn't crop down for a piece lower or higher that isn't in the first one's column: a move that rises as it goes", () => {
    const rising = [at(100, 380, [1, 25]), at(300, 300, [1, 25])];
    expect(picturePlace(image('several frames', { parts: rising }))).toEqual({ scale: 2, x: 100, y: 380, crop: { x1: 0, y1: 0, x2: 200, y2: 400 } });
  });

  it("puts the floor at the foot of a box that reaches below the character's origin: a character caught in the air", () => {
    // The thrown thing's box runs from its origin down 45 game pixels: 90 image pixels at 2 to 1.
    const slash: ScoredFrame = { ...at(200, 300, [], 300), boxes: [[25, [0, -10, 80, 45]]] };
    expect(picturePlace(image('several frames', { parts: [at(90, 300, [1]), slash] }))).toEqual({ scale: 2, x: 90, y: 390 });
    // A second moment's boxes, outside the crop, don't count.
    const later: ScoredFrame = { ...at(600, 300, [], 50), boxes: [[1, [0, -40, 20, 0]], [25, [0, 0, 80, 49]]] };
    expect(picturePlace(image('several frames', { parts: [at(90, 300, [1]), slash, later] }))).toEqual({ scale: 2, x: 90, y: 390, crop: { x1: 0, y1: 0, x2: 345, y2: 400 } });
  });

  it("measures a piece whose origin is on or past the image's edge: a figure drawn down to the bottom row", () => {
    expect(picturePlace(image('several frames', { parts: [at(171, 400, [1]), at(555, 400, [1]), at(143, 380, [25], 300)] }))).toEqual({ scale: 2, x: 171, y: 400, crop: { x1: 0, y1: 0, x2: 363, y2: 400 } });
    expect(picturePlace(image('several frames', { parts: [at(-20, 430, [1]), thrown] }))).toEqual({ scale: 2, x: -20, y: 430 });
    expect(picturePlace(image('one', { pick: at(100, 430, [1, 25]) }))).toEqual({ scale: 2, x: 100, y: 430 });
  });

  it('counts two pieces at one place as one', () => {
    expect(picturePlace(image('several frames', { parts: [at(100, 380, [1]), at(104, 377, [1]), thrown] }))).toEqual({ scale: 2, x: 100, y: 380 });
  });

  it('of several moments, takes the first that shows an attack box, cropped on both sides; the first of all when none does', () => {
    const windUp = at(100, 380, [1]);
    const hit = at(340, 380, [1, 25]);
    const after = at(600, 380, [1]);
    expect(picturePlace(image('several frames', { parts: [after, windUp, hit] }))).toEqual({ scale: 2, x: 340, y: 380, crop: { x1: 220, y1: 0, x2: 470, y2: 400 } });
    expect(picturePlace(image('several frames', { parts: [after, windUp] }))).toEqual({ scale: 2, x: 100, y: 380, crop: { x1: 0, y1: 0, x2: 350, y2: 400 } });
  });

  it('for an image a frame matched, or matched in doubt, is where that frame sat, the floor at its lowest box foot', () => {
    expect(picturePlace(image('one', { pick: at(100, 380, [1, 25]) }))).toEqual({ scale: 2, x: 100, y: 380 });
    expect(picturePlace(image('in doubt', { pick: at(100, 380, [1, 25]) }))).toEqual({ scale: 2, x: 100, y: 380 });
    const inAir: ScoredFrame = { ...at(100, 300, []), boxes: [[1, [0, -40, 20, -10]], [25, [0, -10, 60, 30]]] };
    expect(picturePlace(image('patterns', { pick: inAir }))).toEqual({ scale: 2, x: 100, y: 360 });
  });

  it('for an image nothing matched, is where its nearest frame sat when that is under the nearest line', () => {
    const near: ScoredFrame = { ...at(100, 380, [1]), misfit: NEAREST_LINE - 0.01 };
    expect(picturePlace(image('unexplained', { best: near }))).toEqual({ scale: 2, x: 100, y: 380 });
    const far: ScoredFrame = { ...near, misfit: NEAREST_LINE };
    expect(picturePlace(image('unexplained', { best: far }))).toBeNull();
  });

  it("else takes the scale the image's own pixels say, the character at its bottom centre; and is none when they don't say", () => {
    expect(picturePlace(image('unexplained', { grid: 2 }))).toEqual({ scale: 2, x: 400, y: 400 });
    expect(picturePlace(image('no border read', { grid: 3 }))).toEqual({ scale: 3, x: 400, y: 400 });
    expect(picturePlace(image('several frames', { parts: [thrown], grid: 2 }))).toEqual({ scale: 2, x: 400, y: 400 });
    expect(picturePlace(image('several frames', { parts: [thrown] }))).toBeNull();
    expect(picturePlace(image('unexplained', { parts: [at(100, 380, [1]), thrown] }))).toBeNull();
  });

  it("goes by a frame's scale over the pixels' own", () => {
    expect(picturePlace(image('one', { pick: at(100, 380, [1, 25]), grid: 3 }))?.scale).toBe(2);
    expect(picturePlace(image('several frames', { parts: [at(100, 380, [1]), thrown], grid: 3 }))?.scale).toBe(2);
  });
});

describe('a frame for a move with none', () => {
  const move = (over: Partial<LooseMove>): LooseMove => ({
    base: 'akiha',
    input: '236A',
    image: null,
    exactPatterns: [],
    commands: parseCommands(FILE),
    frameOf: (_base, pattern) => (pattern === 999 ? null : 5),
    draws: (at: MoveSprite) => at.pattern !== 998,
    attacks: () => false,
    otherMoons: [],
    ...over,
  });

  it("takes the command file's pattern, at the image's own frame when an image rule picked that pattern", () => {
    expect(looseSprite(move({}))).toEqual({ sprite: { base: 'akiha', pattern: 114, frame: 5 }, rule: 'command file', misfit: null });
    const img = image('unexplained', { best: fit(114, 2, 0.05, [1, 25]) });
    expect(looseSprite(move({ image: img }))).toEqual({ sprite: { base: 'akiha', pattern: 114, frame: 2 }, rule: 'command file', misfit: 0.05 });
  });

  it("shows the move's attack box when its pattern has one: the pattern's frame over an image's frame that shows none", () => {
    const img = image('unexplained', { best: fit(114, 2, 0.05, [1]) });
    // The pattern's own frame (5) shows an attack box and the image's (2) doesn't: the pattern's.
    expect(looseSprite(move({ image: img, attacks: (at) => at.frame === 5 }))).toEqual({ sprite: { base: 'akiha', pattern: 114, frame: 5 }, rule: 'command file', misfit: null });
    // The image's shows one: the image's, whatever the pattern's does.
    expect(looseSprite(move({ image: img, attacks: () => true }))?.sprite.frame).toBe(2);
    expect(looseSprite(move({ image: img, attacks: (at) => at.frame === 2 }))?.sprite.frame).toBe(2);
  });

  it("keeps the command file's pattern over an image rule's other pattern", () => {
    const img = image('unexplained', { best: fit(300, 2, 0.05, [1, 25]) });
    expect(looseSprite(move({ image: img }))?.sprite.pattern).toBe(114);
  });

  it('takes a normal at its fixed pattern before the command file', () => {
    expect(looseSprite(move({ input: '5B' }))).toEqual({ sprite: { base: 'akiha', pattern: 2, frame: 5 }, rule: 'normal', misfit: null });
  });

  it('then the image rules, then another moon, then the pieces', () => {
    const near = image('unexplained', { best: fit(300, 2, 0.05, [1, 25]) });
    expect(looseSprite(move({ input: '5[B]', image: near }))?.rule).toBe('nearest');
    const other = { base: 'akiha', pattern: 400, frame: 3 };
    const pieces = image('several frames', { parts: [fit(500, 1, 0, [1])] });
    expect(looseSprite(move({ input: '5[B]', image: pieces, otherMoons: [other] }))).toEqual({ sprite: other, rule: 'other moon', misfit: null });
    expect(looseSprite(move({ input: '5[B]', image: pieces }))?.rule).toBe('pieces');
  });

  it("takes another moon's pattern at its own frame when that draws here, else the pattern's frame", () => {
    expect(looseSprite(move({ input: '5[B]', otherMoons: [{ base: 'akiha', pattern: 998, frame: 3 }] }))?.sprite).toEqual({ base: 'akiha', pattern: 998, frame: 5 });
  });

  it('falls through a named pattern with no frame that draws, and gives none when nothing does', () => {
    expect(looseSprite(move({ input: '214A' }))).toBeNull();
    expect(looseSprite(move({ commands: parseCommands('1 236A 10000101 0 999 0 0 0 0') }))).toBeNull();
  });
});
