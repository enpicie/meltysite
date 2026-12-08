// The scale of a picture's pixel art, read from its pixels (scripts/image-scale.ts). On made-up
// pictures; the wiki's own are checked against the match in `npm run test:data`.
import { describe, expect, it } from 'vitest';
import { cutOut, gridScale } from '../../scripts/image-scale.ts';
import type { Rgba } from '../../scripts/png.ts';

/** A picture `width` × `height`, each pixel coloured by `colour(x, y)`: [r, g, b, a]. */
function picture(width: number, height: number, colour: (x: number, y: number) => readonly [number, number, number, number]): Rgba {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(colour(x, y), (y * width + x) * 4);
  return { width, height, data };
}

/** A colour that differs from cell to cell with no pattern: pixel art's flat cells, each its own. */
const cell = (cx: number, cy: number): readonly [number, number, number, number] => {
  const n = ((cx * 73856093) ^ (cy * 19349663)) >>> 0;
  return [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, 255];
};
/** Pixel art enlarged `scale` times, its grid starting `offset` pixels in. */
const art = (scale: number, offset = 0) => (x: number, y: number) => cell(Math.floor((x + offset) / scale), Math.floor((y + offset) / scale));

describe("the scale of a picture's pixel art", () => {
  it('is how many times each pixel was enlarged: 2, 3 or 4', () => {
    expect(gridScale(picture(160, 160, art(2)))).toBe(2);
    expect(gridScale(picture(180, 180, art(3)))).toBe(3);
    expect(gridScale(picture(160, 160, art(4)))).toBe(4);
  });

  it('is read wherever the grid starts', () => {
    expect(gridScale(picture(160, 160, art(2, 1)))).toBe(2);
    expect(gridScale(picture(180, 180, art(3, 2)))).toBe(3);
  });

  it("isn't said by a picture drawn 1 to 1, or by one colour all over", () => {
    expect(gridScale(picture(160, 160, art(1)))).toBeNull();
    expect(gridScale(picture(160, 160, () => [40, 90, 200, 255]))).toBeNull();
  });

  it('is read from the sprite when most of the picture is an effect with no grid, or see-through', () => {
    // The left 80 pixels are a sprite at 2 to 1; the rest is a smooth effect, changing every pixel.
    const mixed = picture(480, 160, (x, y) => (x < 80 ? art(2)(x, y) : [x & 255, (x * 7 + y * 3) & 255, (y * 5) & 255, 255]));
    expect(gridScale(mixed)).toBe(2);
    const onClear = picture(480, 160, (x, y) => (x < 120 ? art(2)(x, y) : [0, 0, 0, 0]));
    expect(gridScale(onClear)).toBe(2);
  });

  it("isn't said by a picture too small to show three tiles of grid, or with two grids as large as each other", () => {
    expect(gridScale(picture(30, 30, art(2)))).toBeNull();
    const two = picture(320, 160, (x, y) => (x < 160 ? art(2)(x, y) : art(3)(x, y)));
    expect(gridScale(two)).toBeNull();
  });
});

describe('a cut-out picture', () => {
  it('is one with a see-through background: at least a twentieth of it', () => {
    expect(cutOut(picture(100, 100, (x) => (x < 5 ? [0, 0, 0, 0] : [9, 9, 9, 255])))).toBe(true);
    expect(cutOut(picture(100, 100, (x) => (x < 60 ? [0, 0, 0, 0] : [9, 9, 9, 255])))).toBe(true);
  });

  it("isn't a screenshot, opaque all over or nearly, nor one only faintly see-through", () => {
    expect(cutOut(picture(100, 100, () => [9, 9, 9, 255]))).toBe(false);
    expect(cutOut(picture(100, 100, (x) => (x < 4 ? [0, 0, 0, 0] : [9, 9, 9, 255])))).toBe(false);
    expect(cutOut(picture(100, 100, () => [9, 9, 9, 128]))).toBe(false);
  });
});
