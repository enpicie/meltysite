// What a move draws, the move lists `npm run moves` writes (scripts/moves.ts), and the page's
// checks of them (src/moves.ts). Made-up moves; the real files are checked by `npm run test:data`.
import { describe, expect, it } from 'vitest';
import { characterList, listedMove, partnerBases } from '../../scripts/moves.ts';
import { characterKey, isCharacterList, isMoveList, pictureKind } from '../../src/moves.ts';

const THUMB = 'https://mizuumi.wiki/images/thumb/a/a9/C-Akiha5A.png/175px-C-Akiha5A.png';
const ORIGINAL = 'https://mizuumi.wiki/images/a/a9/C-Akiha5A.png';
const SPRITE = { base: 'akiha', pattern: 4, frame: 2 };

describe('what a move draws', () => {
  it('is its matched game frame when the game data draws it', () => {
    expect(pictureKind({ input: '5A', image: ORIGINAL, sprite: SPRITE }, true)).toBe('sprite');
  });

  it("is the frame data's picture when it has no matched frame, or the frame draws nothing", () => {
    expect(pictureKind({ input: '5A', image: ORIGINAL }, true)).toBe('wiki');
    expect(pictureKind({ input: '5A', image: ORIGINAL, sprite: SPRITE }, false)).toBe('wiki');
  });

  it('is nothing when there is neither', () => {
    expect(pictureKind({ input: '421A', image: null }, false)).toBe('none');
    expect(pictureKind({ input: '421A', image: null, sprite: SPRITE }, false)).toBe('none');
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
