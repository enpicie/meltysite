// Reads a PNG file into RGBA pixels, for `npm run match` (the wiki's frame data images are PNGs).
// Node's zlib does the inflating; this undoes PNG's row filters and turns every colour type into
// 8-bit RGBA. Interlaced files are refused with a plain message: none of the wiki's images is one.
import { inflateSync } from 'node:zlib';

/** An image as 8-bit RGBA, row by row from the top left. */
export interface Rgba {
  width: number;
  height: number;
  data: Uint8Array;
}

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
/**
 * The most pixels an image may have: its header is refused above this, before anything is
 * inflated or allocated, and the inflating stops at what that many pixels can need. The wiki's
 * frame data originals are at most a few hundred thousand pixels.
 */
export const MAX_PIXELS = 16 * 1024 * 1024;
/** Channels per pixel by colour type: grey, -, RGB, palette, grey+alpha, -, RGBA. */
const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** Decodes `file` (the bytes of a PNG). Throws a plain message on anything it can't read. */
export function decodePng(file: Uint8Array): Rgba {
  if (file.length < 8 || SIGNATURE.some((b, i) => file[i] !== b)) throw new Error('not a PNG file');
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  let width = 0;
  let height = 0;
  let depth = 0;
  let type = -1;
  let palette: Uint8Array | null = null;
  let alpha: Uint8Array | null = null;
  const idat: Uint8Array[] = [];
  for (let pos = 8; pos + 8 <= file.length; ) {
    const length = view.getUint32(pos);
    const name = String.fromCharCode(...file.subarray(pos + 4, pos + 8));
    const body = file.subarray(pos + 8, pos + 8 + length);
    if (body.length !== length) throw new Error(`PNG chunk ${name} is cut short`);
    if (name === 'IHDR') {
      width = view.getUint32(pos + 8);
      height = view.getUint32(pos + 12);
      depth = body[8];
      type = body[9];
      if (body[12] !== 0) throw new Error('interlaced PNGs are not read');
    } else if (name === 'PLTE') palette = body;
    else if (name === 'tRNS') alpha = body;
    else if (name === 'IDAT') idat.push(body);
    else if (name === 'IEND') break;
    pos += 12 + length;
  }
  const channels = CHANNELS[type];
  if (!width || !height || channels === undefined) throw new Error('PNG has no readable header');
  if (type === 3 ? ![1, 2, 4, 8].includes(depth) : ![8, 16].includes(depth)) throw new Error(`PNG bit depth ${depth} with colour type ${type} is not read`);
  if (type === 3 && !palette) throw new Error('palette PNG has no palette');
  if (width * height > MAX_PIXELS) throw new Error(`PNG is ${width}×${height}, over the ${MAX_PIXELS}-pixel cap`);
  const bpp = Math.max(1, (channels * depth) / 8); // bytes per pixel, for the filters
  const stride = Math.ceil((width * channels * depth) / 8);
  let raw: Buffer;
  try {
    // Nothing a correct file needs past its rows is inflated.
    raw = inflateSync(Buffer.concat(idat), { maxOutputLength: height * (stride + 1) });
  } catch (error) {
    throw new Error(`PNG image data doesn't inflate to its size (${(error as Error).message})`);
  }
  if (raw.length < height * (stride + 1)) throw new Error('PNG image data is cut short');
  const rows = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const row = rows.subarray(y * stride, (y + 1) * stride);
    const up = y > 0 ? rows.subarray((y - 1) * stride, y * stride) : new Uint8Array(stride);
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? row[i - bpp] : 0;
      const b = up[i];
      const c = i >= bpp ? up[i - bpp] : 0;
      const add = filter === 0 ? 0 : filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : filter === 4 ? paeth(a, b, c) : -1;
      if (add < 0) throw new Error(`PNG row filter ${filter} is not one PNG has`);
      row[i] = (src[i] + add) & 255;
    }
  }
  const data = new Uint8Array(width * height * 4);
  const sample = (y: number, i: number): number => {
    // The i-th sample of row y, scaled to 8 bits (palette indices are returned as they are).
    if (depth === 8) return rows[y * stride + i];
    if (depth === 16) return rows[y * stride + i * 2];
    const perByte = 8 / depth;
    const byte = rows[y * stride + Math.floor(i / perByte)];
    return (byte >> (8 - depth * ((i % perByte) + 1))) & ((1 << depth) - 1);
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      const s = (k: number) => sample(y, x * channels + k);
      if (type === 3) {
        const index = s(0);
        data.set([palette![index * 3] ?? 0, palette![index * 3 + 1] ?? 0, palette![index * 3 + 2] ?? 0, alpha?.[index] ?? 255], o);
      } else if (type === 0) data.set([s(0), s(0), s(0), 255], o);
      else if (type === 4) data.set([s(0), s(0), s(0), s(1)], o);
      else if (type === 2) data.set([s(0), s(1), s(2), 255], o);
      else data.set([s(0), s(1), s(2), s(3)], o);
    }
  }
  return { width, height, data };
}
