// The move data's rules that are not about matching (scripts/moves.ts): which frames of a pattern a
// player sees, how look-alike groups are formed, and the frame data's move names and image
// addresses. On made-up patterns and entries, not the game's: the real data is checked by
// `npm run test:data`.
import { describe, expect, it } from 'vitest';
import type { SlotBox } from '../../src/data.ts';
import { category } from '../../src/stage.ts';
import { comparedBoxes, isMoveData, lookAlikes, lookKey, moveNamesOf, pathOf, wikiUrl, withSprite, type FrameDataFile, type MoonFiles, type MoveSprite } from '../../scripts/moves.ts';

describe('the frames a player sees a pattern play', () => {
  /** A made-up pattern: per frame, whether it goes on after it (AFF1), jumps (AFF2), or ends (neither). */
  const files = (af: ('AFF1' | 'AFF2' | null)[]): MoonFiles => ({
    frames: new Map([[7, af.map(() => ({ duration: 1, boxes: new Map() }))]]),
    extras: new Map([[7, af.map((tag) => ({ af: tag ? { [tag]: null } : {} }))]]),
  });

  it('are frame 0, 1, 2… in file order, through the first frame that neither goes on nor jumps', () => {
    expect(pathOf(files(['AFF1', 'AFF1', null, 'AFF1']), 7)).toEqual([0, 1, 2]);
    expect(pathOf(files(['AFF1', 'AFF2', 'AFF1', null]), 7)).toEqual([0, 1, 2, 3]);
    expect(pathOf(files([null, 'AFF1']), 7)).toEqual([0]);
  });

  it('end with the last frame, whatever it says', () => {
    expect(pathOf(files(['AFF1', 'AFF1']), 7)).toEqual([0, 1]);
  });
});

describe('look-alikes', () => {
  const box = (slot: number, x2: number): SlotBox => [slot, 10, -60, x2, -40];

  it('compare boxes by the color a player sees and their place, not by slot number', () => {
    expect(category(25)).toBe(category(32));
    expect(lookKey([box(25, 50)])).toBe(lookKey([box(26, 50)]));
    expect(lookKey([box(25, 50)])).not.toBe(lookKey([box(25, 51)]));
    expect(lookKey([box(25, 50), box(26, 70)])).toBe(lookKey([box(26, 70), box(25, 50)]));
    // A slot-9 box is not an attack box's color.
    expect(lookKey([box(9, 50)])).not.toBe(lookKey([box(25, 50)]));
  });

  it("are grouped in the moves' order; a move with nothing to compare, or alone, is in no group", () => {
    const stills = [
      { id: 'a', compared: [box(25, 50)] },
      { id: 'b', compared: [box(25, 60)] },
      { id: 'c', compared: [box(27, 50)] },
      { id: 'd', compared: [] },
      { id: 'e', compared: [] },
      { id: 'f', compared: [box(25, 60)] },
      { id: 'g', compared: [box(25, 70)] },
    ];
    expect(lookAlikes(stills)).toEqual([
      ['a', 'c'],
      ['b', 'f'],
    ]);
  });

  it('are compared by their attack boxes only (comparedBoxes): other hurt boxes still look alike, other attack boxes do not', () => {
    const hurt = (x2: number): SlotBox => box(1, x2);
    const still = (id: string, boxes: SlotBox[]) => ({ id, compared: comparedBoxes(boxes) });
    expect(comparedBoxes([hurt(30), box(25, 50), box(9, 40), box(32, 70)])).toEqual([box(25, 50), box(32, 70)]);
    // Same attack boxes, different hurt boxes: one group.
    expect(lookAlikes([still('a', [hurt(30), box(25, 50)]), still('b', [hurt(45), box(25, 50)])])).toEqual([['a', 'b']]);
    // Different attack boxes, the same hurt boxes: no group.
    expect(lookAlikes([still('a', [hurt(30), box(25, 50)]), still('b', [hurt(30), box(25, 60)])])).toEqual([]);
  });
});

describe('the frame data', () => {
  const fd = (character: string, moon: string, inputs: string[]): FrameDataFile => ({ character_name: character, moon, moves: inputs.map((input) => ({ input, alts: [`${input}x`], image: 'https://wiki.gbl.gg/images/a.png' })) });

  it("takes every frame data file's move names, by character and moon", () => {
    expect(moveNamesOf([{ where: 'a', fd: fd('Akiha_Tohno', 'Full_Moon', ['5A']) }, { where: 'b', fd: fd('Akiha_Tohno', 'Half_Moon', ['2A']) }])).toEqual({ Akiha_Tohno: { full: [['5A', '5Ax']], half: [['2A', '2Ax']] } });
    expect(() => moveNamesOf([{ where: 'akiha/x.json', fd: fd('Akiha_Tohno', 'New_Moon', []) }])).toThrow('akiha/x.json: unknown moon New_Moon');
  });

  it("swaps the wiki's old host for its new one, and gives no picture for a missing or odd address", () => {
    expect(wikiUrl('https://wiki.gbl.gg/images/a.png')).toBe('https://mizuumi.wiki/images/a.png');
    expect(wikiUrl('https://example.com/a.png')).toBe('https://example.com/a.png');
    expect(wikiUrl(undefined)).toBeNull();
    expect(wikiUrl('a.png')).toBeNull();
  });
});

describe('the frame a move matched', () => {
  const move = { id: 'akiha:crescent:5A', character: 'Akiha_Tohno', moon: 'crescent' as const, input: '5A', alts: [], answerable: true, image: null, boxes: [] };

  it('is the base, pattern and frame of the pick, as the move\'s last field', () => {
    const made = withSprite(move, { base: 'akiha', pattern: 4, frame: 2, seen: true } as MoveSprite);
    expect(made.sprite).toEqual({ base: 'akiha', pattern: 4, frame: 2 });
    expect(Object.keys(made).at(-1)).toBe('sprite');
    const { sprite: _, ...rest } = made;
    expect(JSON.stringify(rest)).toBe(JSON.stringify(move));
  });

  it('is absent on a move with no match', () => {
    expect('sprite' in withSprite(move, undefined)).toBe(false);
  });

  it('is checked when the move data is read: a frame that is not whole numbers is not move data', () => {
    const data = (sprite: unknown) => ({ moves: [{ ...move, sprite }], lookAlikes: [], moveNames: { Akiha_Tohno: { crescent: [['5A']] } } });
    expect(isMoveData(data({ base: 'akiha', pattern: 4, frame: 2 }))).toBe(true);
    expect(isMoveData({ moves: [move], lookAlikes: [], moveNames: { Akiha_Tohno: { crescent: [['5A']] } } })).toBe(true);
    expect(isMoveData(data({ base: 'akiha', pattern: 4 }))).toBe(false);
    expect(isMoveData(data({ base: 'akiha', pattern: '4', frame: 2 }))).toBe(false);
  });

  it("carries an image's measure after the frame, when it has one, and checks it when read", () => {
    const made = withSprite(move, { base: 'akiha', pattern: 4, frame: 2 }, { scale: 2, x: 120, y: 190 });
    expect(made.picture).toEqual({ scale: 2, x: 120, y: 190 });
    expect(Object.keys(made).slice(-2)).toEqual(['sprite', 'picture']);
    expect('picture' in withSprite(move, undefined)).toBe(false);
    const data = (picture: unknown) => ({ moves: [{ ...move, picture }], lookAlikes: [], moveNames: { Akiha_Tohno: { crescent: [['5A']] } } });
    expect(isMoveData(data({ scale: 2, x: 120, y: 190 }))).toBe(true);
    expect(isMoveData(data({ scale: 0, x: 120, y: 190 }))).toBe(false);
    expect(isMoveData(data({ scale: 2, x: '120', y: 190 }))).toBe(false);
    // A crop is carried too, and must be a part of something: its second corner past its first.
    const crop = { x1: 0, y1: 0, x2: 220, y2: 400 };
    expect(withSprite(move, undefined, { scale: 2, x: 120, y: 190, crop }).picture).toEqual({ scale: 2, x: 120, y: 190, crop });
    expect(isMoveData(data({ scale: 2, x: 120, y: 190, crop }))).toBe(true);
    expect(isMoveData(data({ scale: 2, x: 120, y: 190, crop: { ...crop, x2: 0 } }))).toBe(false);
  });
});
