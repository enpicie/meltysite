// The rules that give a move with no matched frame a frame for the situation tool
// (scripts/loose-sprites.ts). On made-up command files, frames and fits, not the game's: the real
// data is checked by `npm run test:data`.
import { describe, expect, it } from 'vitest';
import type { GameBox } from '../../scripts/frame-match.ts';
import { commandInput, commandPattern, heldBack, looseSprite, nearest, NEAREST_LINE, normalPattern, parseCommands, patternFrame, piece, type HeldImage, type LooseMove, type ScoredFrame } from '../../scripts/loose-sprites.ts';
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
    expect(lines[0]).toEqual({ command: '236A', pattern: 114, air: false, ground: true, meter: 0 });
    expect(lines[3]).toEqual({ command: '236A', pattern: 117, air: true, ground: false, meter: 0 });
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
  it('else the first that draws, else none', () => {
    expect(patternFrame([0], (f) => boxes[f], () => true)).toBe(0);
    expect(patternFrame([0, 1, 2], (f) => boxes[f], (f) => f === 0)).toBe(0);
    expect(patternFrame([0, 1], (f) => boxes[f], () => false)).toBeNull();
  });
});

const fit = (pattern: number, frame: number, misfit: number, slots: number[], seen = true, base = 'akiha'): ScoredFrame => ({ base, pattern, frame, seen, misfit, boxes: slots.map(box) });
const image = (kind: string, over: Partial<HeldImage> = {}): HeldImage => ({ kind, pick: null, matching: [], best: null, parts: [], ...over });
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

describe('a frame for a move with none', () => {
  const move = (over: Partial<LooseMove>): LooseMove => ({
    base: 'akiha',
    input: '236A',
    image: null,
    exactPatterns: [],
    commands: parseCommands(FILE),
    frameOf: (_base, pattern) => (pattern === 999 ? null : 5),
    draws: (at: MoveSprite) => at.pattern !== 998,
    otherMoons: [],
    ...over,
  });

  it("takes the command file's pattern, at the image's own frame when an image rule picked that pattern", () => {
    expect(looseSprite(move({}))).toEqual({ sprite: { base: 'akiha', pattern: 114, frame: 5 }, rule: 'command file', misfit: null });
    const img = image('unexplained', { best: fit(114, 2, 0.05, [1, 25]) });
    expect(looseSprite(move({ image: img }))).toEqual({ sprite: { base: 'akiha', pattern: 114, frame: 2 }, rule: 'command file', misfit: 0.05 });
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
