// What a move draws, the move lists `npm run moves` writes (scripts/moves.ts), and the page's
// checks of them (src/moves.ts). Made-up moves; the real files are checked by `npm run test:data`.
import { describe, expect, it } from 'vitest';
import { characterList, listedMove, partnerBases } from '../../scripts/moves.ts';
import { characterKey, drawnPart, isCharacterList, isMoveList, measuredRect, pictureKind } from '../../src/moves.ts';

const THUMB = 'https://mizuumi.wiki/images/thumb/a/a9/C-Akiha5A.png/175px-C-Akiha5A.png';
const ORIGINAL = 'https://mizuumi.wiki/images/a/a9/C-Akiha5A.png';
const SPRITE = { base: 'akiha', pattern: 4, frame: 2 };

describe('what a move draws', () => {
  it('is its matched game frame when the game data draws it', () => {
    expect(pictureKind({ input: '5A', image: ORIGINAL, sprite: SPRITE }, true)).toBe('sprite');
  });

  it("is nothing for a picture with no measure and no frame that draws: a picture of unknown scale is never drawn", () => {
    expect(pictureKind({ input: '5A', image: ORIGINAL }, true)).toBe('none');
    expect(pictureKind({ input: '5A', image: ORIGINAL, sprite: SPRITE }, false)).toBe('none');
  });

  it("is the frame data's picture, over a game frame that draws, when the picture was measured", () => {
    const measure = { scale: 2, x: 60, y: 180 };
    expect(pictureKind({ input: '236A', image: ORIGINAL, sprite: SPRITE, picture: measure }, true)).toBe('wiki');
    expect(pictureKind({ input: '236A', image: ORIGINAL, picture: measure }, false)).toBe('wiki');
    expect(pictureKind({ input: '236A', image: null, sprite: SPRITE, picture: measure }, true)).toBe('sprite'); // a measure with no picture
  });

  it('is nothing when there is neither', () => {
    expect(pictureKind({ input: '421A', image: null }, false)).toBe('none');
    expect(pictureKind({ input: '421A', image: null, sprite: SPRITE }, false)).toBe('none');
  });
});

describe("where a picture covers, from the character's origin, in sprite pixels", () => {
  it('goes by its measure: its scale, and the picture pixel the origin is at', () => {
    expect(measuredRect(300, 200, { scale: 2, x: 60, y: 180 })).toEqual({ x1: -30, y1: -90, x2: 120, y2: 10 });
    expect(measuredRect(300, 200, { scale: 1, x: 60, y: 180 })).toEqual({ x1: -60, y1: -180, x2: 240, y2: 20 });
  });

  it('draws all of a picture whose measure has no crop', () => {
    expect(drawnPart(160, 240, { scale: 2, x: 80, y: 240 })).toEqual({ x1: 0, y1: 0, x2: 160, y2: 240 });
    expect(measuredRect(160, 240, { scale: 2, x: 80, y: 240 })).toEqual({ x1: -40, y1: -120, x2: 40, y2: 0 });
    expect(measuredRect(160, 240, { scale: 4, x: 80, y: 240 })).toEqual({ x1: -20, y1: -60, x2: 20, y2: 0 });
  });

  it("draws only a measure's crop, and covers only where that part is", () => {
    const measure = { scale: 2, x: 100, y: 380, crop: { x1: 0, y1: 0, x2: 220, y2: 400 } };
    expect(drawnPart(800, 400, measure)).toEqual({ x1: 0, y1: 0, x2: 220, y2: 400 });
    expect(measuredRect(800, 400, measure)).toEqual({ x1: -50, y1: -190, x2: 60, y2: 10 });
  });

  it('keeps a crop inside the picture, and draws all of it for a crop that holds nothing', () => {
    expect(drawnPart(200, 100, { scale: 2, x: 0, y: 0, crop: { x1: -10, y1: 20, x2: 500, y2: 90 } })).toEqual({ x1: 0, y1: 20, x2: 200, y2: 90 });
    expect(drawnPart(200, 100, { scale: 2, x: 0, y: 0, crop: { x1: 300, y1: 0, x2: 400, y2: 50 } })).toEqual({ x1: 0, y1: 0, x2: 200, y2: 100 });
  });
});

describe('the move lists `npm run moves` writes', () => {
  it("hold the input, the wiki's full-size picture and the matched frame, and no boxes", () => {
    const move = { id: 'akiha:crescent:5A', character: 'Akiha_Tohno', moon: 'crescent' as const, input: '5A', alts: ['5a'], answerable: true, image: THUMB, boxes: [[1, 0, 0, 4, 4] as [number, number, number, number, number]], sprite: SPRITE };
    const listed = listedMove(move);
    expect(listed).toEqual({ input: '5A', image: ORIGINAL, sprite: SPRITE });
    expect(Object.keys(listed).sort()).toEqual(['image', 'input', 'sprite']);
    expect(isMoveList([listed])).toBe(true);
  });

  it("leave out a frame there isn't, and a picture that isn't the wiki's", () => {
    expect(listedMove({ input: '5A', image: THUMB })).toEqual({ input: '5A', image: ORIGINAL });
    expect(listedMove({ input: '421A', image: null })).toEqual({ input: '421A', image: null });
    // A picture's measure is listed with its picture, never without one.
    expect(listedMove({ input: '236A', image: THUMB, picture: { scale: 2, x: 60, y: 180 } })).toEqual({ input: '236A', image: ORIGINAL, picture: { scale: 2, x: 60, y: 180 } });
    expect(listedMove({ input: '236A', image: null, picture: { scale: 2, x: 60, y: 180 } })).toEqual({ input: '236A', image: null });
    // A move with a game frame too lists both: the picture is drawn, the frame is there for a picture that fails.
    const both = { input: '236A', image: THUMB, sprite: SPRITE, picture: { scale: 2, x: 60, y: 180, crop: { x1: 0, y1: 0, x2: 220, y2: 400 } } };
    expect(listedMove(both)).toEqual({ input: '236A', image: ORIGINAL, sprite: SPRITE, picture: both.picture });
    expect(isMoveList([{ input: '236A', image: ORIGINAL, picture: both.picture }])).toBe(true);
    expect(isMoveList([{ input: '236A', image: ORIGINAL, picture: { scale: 2, x: 60, y: 180, crop: { x1: 0, y1: 0, x2: 'wide', y2: 400 } } }])).toBe(false);
    expect(isMoveList([{ input: '236A', image: ORIGINAL, picture: { scale: 2, x: 60, y: 180 } }])).toBe(true);
    expect(isMoveList([{ input: '236A', image: ORIGINAL, picture: { scale: 0, x: 60, y: 180 } }])).toBe(false);
    expect(isMoveList([{ input: '236A', image: ORIGINAL, picture: { scale: 2, x: 'left', y: 180 } }])).toBe(false);
    expect(listedMove({ input: '5A', image: 'https://example.com/images/a/a9/x.png' })).toEqual({ input: '5A', image: null });
    expect(listedMove({ input: 'j.236C', image: 'https://mizuumi.wiki/images/thumb/5/57/a.gif/175px-a.gif' })).toEqual({ input: 'j.236C', image: 'https://mizuumi.wiki/images/5/57/a.gif' });
    expect(listedMove({ input: '5A', image: 'https://mizuumi.wiki/images/a/a9/..%2F..%2Fx.svg' })).toEqual({ input: '5A', image: null });
  });

  it("list the characters by the name shown, the site's name where it has one, each found by the wiki's name too", () => {
    const list = characterList([
      { character: 'Hisui_%26_Kohaku', moon: 'full' },
      { character: 'Akiha_Tohno', moon: 'half' },
      { character: 'Akiha_Tohno', moon: 'crescent' },
    ]);
    expect(list.map((c) => [c.key, c.label, c.moons])).toEqual([
      ['akiha-tohno', 'Akiha Tohno', ['crescent', 'half']],
      ['hisui-and-kohaku', 'Hisui & Kohaku', ['full']],
    ]);
    expect(list[1].terms).toContain('Hisui & Kohaku');
    expect(isCharacterList(list)).toBe(true);
  });

  it("key a character by a name safe in a file path", () => {
    expect(characterKey('Archetype:_Earth')).toBe('archetype-earth');
    expect(characterKey('Akiha_Tohno_(Seifuku)')).toBe('akiha-tohno-seifuku');
  });
});

describe("the page's checks", () => {
  it('refuse a picture from anywhere but the wiki, and a frame that is not whole numbers', () => {
    expect(isMoveList([{ input: '5A', image: 'https://example.com/a.png' }])).toBe(false);
    expect(isMoveList([{ input: '5A', image: null, sprite: { base: 'akiha', pattern: '4', frame: 2 } }])).toBe(false);
    expect(isMoveList([{ input: '5A', image: null, sprite: { base: '../x', pattern: 4, frame: 2 } }])).toBe(false);
    expect(isMoveList({})).toBe(false);
  });

  it('refuse a character list with a key that is not a plain name', () => {
    expect(isCharacterList([{ key: '../x', character: 'a', label: 'a', terms: [], moons: ['crescent'] }])).toBe(false);
    expect(isCharacterList([])).toBe(false);
  });
});

describe("the bases whose game files go in the page's own data folder", () => {
  it("are the bases the moves' frames are in that the site's character list doesn't name, each once", () => {
    const at = (base: string) => ({ sprite: { base, pattern: 1, frame: 0 } });
    expect(partnerBases([at('kohaku'), at('kohaku_m'), at('m_hisui_p'), at('kohaku_m'), {}, at('akiha')])).toEqual(['kohaku_m', 'm_hisui_p']);
    expect(partnerBases([at('Akiha'), {}])).toEqual([]);
  });
});
