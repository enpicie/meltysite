// 2026-11-26 (dispatch, character list): the hand-edited list reaches the Character field under
// its display names, and a list line's `drawnOnly` keeps only the patterns that draw a sprite.
// Made-up characters and files only: nothing here depends on what src/characters.ts holds.
import { describe, expect, it } from 'vitest';
import { buildRoster, listRoster } from '../../src/data/roster';
import { parseCg } from '../../src/formats/cg';
import { patternsThatDraw } from '../../src/formats/compose';
import type { Frame, Pattern } from '../../src/formats/ha6';
import { characterGroups, FILE_PREFIX } from '../../src/view/picker';
import { block, buildCg } from '../helpers/builders';

const MAIN3 = (b: string) => [`${b}_0.txt`, `${b}_1.txt`, `${b}_2.txt`];

describe('the Character field follows the list', () => {
  const data = buildRoster([...MAIN3('alpha'), ...MAIN3('beta'), 'boss_9.txt']);

  it('offers the listed characters the data has, in one group, by display name, valued by key', () => {
    const { characters } = listRoster(data, [
      { base: 'Beta', name: 'Beta Prime' },
      { base: 'alpha', name: 'Alpha One' },
      { base: 'ghost', name: 'Not In The Data' },
    ]);
    const groups = characterGroups(characters, null);
    expect(groups).toHaveLength(1);
    expect(groups[0].options).toEqual([
      { value: 'beta', label: 'Beta Prime' },
      { value: 'alpha', label: 'Alpha One' },
    ]);
  });

  it('a base in the data but not in the list is in no group', () => {
    const { characters } = listRoster(data, [{ base: 'alpha', name: 'Alpha' }]);
    const values = characterGroups(characters, null).flatMap((g) => g.options.map((o) => o.value));
    expect(values).toEqual(['alpha']);
  });

  it('a ?char that is not listed gets only its own single-file entry, ahead of the list', () => {
    const { characters } = listRoster(data, [{ base: 'alpha', name: 'Alpha' }]);
    const groups = characterGroups(characters, 'boss');
    expect(groups.map((g) => g.options.map((o) => o.value))).toEqual([[`${FILE_PREFIX}boss`], ['alpha']]);
  });
});

// A frame: sprite from the .cg (usePat 0) or the .pat, and its image (−1 = none).
const frame = (spriteId: number, usePat = 0): Frame => ({ spriteId, usePat, offsetX: 0, offsetY: 0, boxes: new Map() });
const pattern = (id: number, frames: Frame[]): Pattern => ({ id, name: '', frames });

describe('drawnOnly: patterns in which a frame draws a sprite', () => {
  // Image 2 draws; image 5 doesn't (a missing-sprite case).
  const draws = (image: number) => image === 2;
  const patterns = [
    pattern(10, [frame(2)]), // draws
    pattern(11, [frame(-1), frame(5), frame(2)]), // one frame of three draws
    pattern(12, [frame(-1), frame(-1)]), // boxes only: no image
    pattern(13, [frame(5)]), // its image doesn't draw
    pattern(14, [frame(2, 1)]), // image 2, but from the .pat
  ];

  it('keeps a pattern when at least one frame draws, in order', () => {
    expect(patternsThatDraw(patterns, draws).map((p) => p.id)).toEqual([10, 11]);
  });

  it('nothing drawing leaves nothing; everything drawing keeps everything', () => {
    expect(patternsThatDraw(patterns, () => false)).toEqual([]);
    const cgOnly = patterns.filter((p) => p.frames.every((f) => f.usePat === 0 && f.spriteId >= 0));
    expect(patternsThatDraw(cgOnly, () => true)).toEqual(cgOnly);
  });
});

describe('.cg emptyReason: what decode would say, without decoding', () => {
  const cell = { x: 0, y: 0, w: 16, h: 16, sx: 0, sy: 0, page: 0 };
  const cg = parseCg(
    buildCg({
      pageCount: 1,
      images: [
        { type: 0, bpp: 8, bounds: [0, 0, 15, 15], aligns: [cell], blocks: [block(16, 16, () => 1)] },
        { type: -1, bpp: 8, bounds: [0, 0, 15, 15], aligns: [{ ...cell, copy: true }], blocks: [] },
        null,
        { type: 0, bpp: 8, bounds: [5, 5, 4, 4], aligns: [{ ...cell, copy: true }], blocks: [] },
      ],
    }),
  );
  const PAL = new Uint32Array(256).fill(0xff0000ff);

  it('is null exactly where decode gives pixels, and decode’s reason elsewhere', () => {
    for (const i of [0, 1, 2, 3, 4, -1]) {
      const r = cg.decode(i, PAL);
      expect(cg.emptyReason(i), `image ${i}`).toBe('empty' in r ? r.empty : null);
    }
    expect(cg.emptyReason(0)).toBeNull();
    expect(cg.emptyReason(1)).not.toBeNull();
  });
});
