// 2026-11-26 (dispatch, character list): the hand-edited list reaches the Character field under
// its display names, and a list line's `drawnOnly` keeps only the patterns that draw a sprite.
// Made-up characters and files only: nothing here depends on what site-shared/characters.ts holds.
// 2026-11-26 (audit F1): what the page does with the list and with `drawnOnly`, through the
// functions it calls once each: offeredCharacters (the field's characters and the console notes,
// viewer and editor), openRequest (the `open` the page sends) and openCharacter (the worker's
// answer to it). F4: the console note for a listed base that isn't offered.
import { describe, expect, it } from 'vitest';
import { buildRoster, listRoster, missingNote, MOON_INDICES, MOONS, offeredCharacters, type Character } from '../../src/data/roster';
import { parseCg } from '../../src/formats/cg';
import { patternsThatDraw } from '../../src/formats/compose';
import type { Frame, Pattern } from '../../src/formats/ha6';
import { characterGroups, FILE_PREFIX } from '../../src/view/picker';
import { NOTHING_HELD, openCharacter } from '../../src/worker/open';
import { openRequest, type FromWorker, type OpenGraphics } from '../../src/worker/protocol';
import { block, buildCg, buildHa6, buildPal } from '../helpers/builders';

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

describe('offeredCharacters: what the page offers, from the file names and the list', () => {
  const names = [...MAIN3('alpha'), ...MAIN3('Beta'), 'unlisted_0.txt', 'odd_9.txt', 'alpha.HA6'];

  it("offers only the listed bases the data has, under the names the list gives, with the list's drawnOnly", () => {
    const { characters } = offeredCharacters(names, [
      { base: 'beta', name: 'Beta Prime', drawnOnly: true },
      { base: 'alpha', name: 'Alpha One' },
    ]);
    expect(characters.map((c) => [c.key, c.name, c.drawnOnly])).toEqual([
      ['beta', 'Beta Prime', true],
      ['alpha', 'Alpha One', false],
    ]);
    expect(characters.some((c) => c.key === 'unlisted')).toBe(false);
  });

  it('an empty list offers nothing, whatever the data has', () => {
    expect(offeredCharacters(names, []).characters).toEqual([]);
  });

  it('a note for each listed base it does not offer, and none for those it does', () => {
    const { notes } = offeredCharacters(names, [
      { base: 'alpha', name: 'A' },
      { base: 'odd', name: 'Odd' },
      { base: 'ghost', name: 'Ghost' },
    ]);
    expect(notes).toEqual([missingNote('odd'), missingNote('ghost')]);
  });
});

describe('missingNote: true for a base that has other variants', () => {
  it('names the base and each moon offered, and does not say the data has no file for the base', () => {
    const note = missingNote('odd');
    for (const i of MOON_INDICES) {
      expect(note).toContain(MOONS[i].label);
      expect(note).toContain(`odd_${i}.txt`);
    }
    expect(note).not.toContain('odd_<n>.txt');
  });
});

describe("openRequest: the open the page sends carries the character's drawnOnly", () => {
  const listed = (drawnOnly: boolean): Character => ({ key: 'x', base: 'x', variants: [{ index: 0, manifest: 'x_0.txt' }], name: 'X', drawnOnly });

  it('on for a character whose line sets it, off for one that does not, off for a single file', () => {
    expect(openRequest(1, [], 'none', listed(true)).drawnOnly).toBe(true);
    expect(openRequest(1, [], 'none', listed(false)).drawnOnly).toBe(false);
    expect(openRequest(1, [], 'none', null).drawnOnly).toBe(false);
  });
});

// A one-layer character: pattern 0 draws image 0; pattern 1 shows image 1 (type −1, not drawn);
// pattern 2 has a box and no image; pattern 3 takes image 0 from the .pat.
function synthetic(): { layers: { name: string; buffer: ArrayBuffer }[]; graphics: OpenGraphics } {
  const ha6 = buildHa6((w) => {
    w.pstr(0).fstr().afst().afgp(0, 0).afed().fend().pend();
    w.pstr(1).fstr().afst().afgp(0, 1).afed().fend().pend();
    w.pstr(2).fstr().afst().afgp(0, -1).afed().box('HRNM', 0, [0, 0, 4, 4]).fend().pend();
    w.pstr(3).fstr().afst().afgp(1, 0).afed().fend().pend();
  });
  const cell = { x: 0, y: 0, w: 16, h: 16, sx: 0, sy: 0, page: 0 };
  const cg = buildCg({
    pageCount: 1,
    images: [
      { type: 0, bpp: 8, bounds: [0, 0, 15, 15], aligns: [cell], blocks: [block(16, 16, () => 1)] },
      { type: -1, bpp: 8, bounds: [0, 0, 15, 15], aligns: [{ ...cell, copy: true }], blocks: [] },
    ],
  });
  const pal = buildPal(1, () => [255, 0, 0, 1]);
  return { layers: [{ name: 'x.HA6', buffer: ha6 }], graphics: { cg, pal } };
}

const listedIds = (reply: FromWorker) => (reply.kind === 'opened' ? reply.character.patterns.map((p) => p.id) : reply);

describe('openCharacter: the worker lists what the request asks for', () => {
  it('with drawnOnly, only the patterns that draw a sprite; the rest are counted as left out', () => {
    const { layers, graphics } = synthetic();
    const { reply } = openCharacter({ kind: 'open', token: 1, layers, graphics, drawnOnly: true }, NOTHING_HELD);
    expect(listedIds(reply)).toEqual([0]);
    expect(reply.kind === 'opened' && reply.withoutSprite).toBe(3);
  });

  it('without it, every pattern', () => {
    const { layers, graphics } = synthetic();
    const { reply } = openCharacter({ kind: 'open', token: 1, layers, graphics, drawnOnly: false }, NOTHING_HELD);
    expect(listedIds(reply)).toEqual([0, 1, 2, 3]);
    expect(reply.kind === 'opened' && reply.withoutSprite).toBe(0);
  });

  it('a moon switch that keeps the graphics still applies drawnOnly, with the kept .cg', () => {
    const first = synthetic();
    const opened = openCharacter({ kind: 'open', token: 1, ...first, drawnOnly: true }, NOTHING_HELD);
    const { reply } = openCharacter({ kind: 'open', token: 2, layers: synthetic().layers, graphics: 'keep', drawnOnly: true }, opened.held);
    expect(listedIds(reply)).toEqual([0]);
  });
});

describe('the list to the worker: what a listed character opens with', () => {
  it('a character whose line sets drawnOnly opens with only its drawing patterns; one whose line does not, with all', () => {
    const { characters } = offeredCharacters([...MAIN3('alpha'), ...MAIN3('beta')], [
      { base: 'alpha', name: 'A', drawnOnly: true },
      { base: 'beta', name: 'B' },
    ]);
    const opened = characters.map((c) => {
      const { layers, graphics } = synthetic();
      return listedIds(openCharacter(openRequest(1, layers, graphics, c), NOTHING_HELD).reply);
    });
    expect(opened).toEqual([[0], [0, 1, 2, 3]]);
  });
});
