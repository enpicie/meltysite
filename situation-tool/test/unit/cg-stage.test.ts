// The sprite viewer's .cg decoder read as a stage block (sprite-viewer/src/formats/cg.ts, `stage`),
// on made-up files: cells H[4] px square, and type-2 palette index 0 transparent. Read as a
// character's .cg, the same file draws as the viewer has always drawn it.
import { describe, expect, it } from 'vitest';
import { parseCg, type CgDecodeResult, type CgDecoded } from '../../../sprite-viewer/src/formats/cg';
import { block, buildCg, px, rgbaPalettePrefix } from '../../../sprite-viewer/test/helpers/builders';

const H4 = 0x2014 + 16;
const PAL = new Uint32Array(256);
PAL[1] = 0xff0000ff;

function decoded(r: CgDecodeResult): CgDecoded {
  if ('empty' in r) throw new Error(`expected a decoded image, got empty: ${r.empty}`);
  return r;
}

/** One 8 × 8 type-0 image from one 8 × 8 align, every pixel index 1, in a file whose H[4] is `cell`. */
function eightSquare(cell: number): ArrayBuffer {
  const buf = buildCg({ pageCount: 1, images: [{ type: 0, bpp: 8, bounds: [0, 0, 7, 7], aligns: [{ x: 0, y: 0, w: 8, h: 8, sx: 8, sy: 0, page: 0 }], blocks: [block(8, 8, () => 1)] }] });
  new DataView(buf).setUint32(H4, cell, true);
  return buf;
}

describe('a stage block', () => {
  it('takes its cell size from H[4]: an 8 px cell draws', () => {
    const d = decoded(parseCg(eightSquare(8), { stage: true }).decode(0, PAL));
    expect(px(d.rgba, d.width, 0, 0)).toEqual([255, 0, 0, 255]);
    expect(px(d.rgba, d.width, 7, 7)).toEqual([255, 0, 0, 255]);
  });

  it("reads an H[4] that doesn't divide a page as 16, and a character's .cg always as 16 (an 8 px align draws nothing)", () => {
    for (const r of [parseCg(eightSquare(8)).decode(0, PAL), parseCg(eightSquare(12), { stage: true }).decode(0, PAL)]) {
      const d = decoded(r);
      expect(px(d.rgba, d.width, 0, 0)[3]).toBe(0);
    }
  });

  it('draws type-2 palette index 0 transparent; a character draws it in its colour', () => {
    const prefix = rgbaPalettePrefix((i) => (i === 0 ? [10, 20, 30, 0] : [200, 100, 50, 255]));
    const file = buildCg({ pageCount: 1, images: [{ type: 2, bpp: 8, bounds: [0, 0, 15, 15], prefix, aligns: [{ x: 0, y: 0, w: 16, h: 16, sx: 0, sy: 0, page: 0 }], blocks: [block(16, 16, (k) => k % 2)] }] });
    const stage = decoded(parseCg(file, { stage: true }).decode(0, PAL));
    expect(px(stage.rgba, 16, 0, 0)[3]).toBe(0);
    expect(px(stage.rgba, 16, 1, 0)).toEqual([200, 100, 50, 255]);
    const character = decoded(parseCg(file).decode(0, PAL));
    expect(px(character.rgba, 16, 0, 0)).toEqual([10, 20, 30, 255]);
  });
});
