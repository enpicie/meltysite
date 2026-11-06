// .pal parser: (ArrayBuffer) → Uint32Array[] (docs/formats/pal.md; ruling 7).

/**
 * Returns `count` display-ready palettes of 256 entries each, as little-endian u32
 * (0xAABBGGRR, the byte order ImageData expects: pal.md §Color entries):
 * alpha forced to 0 (stored 0) or 255 (any other value), entry 0 = 0x00000000 in every palette.
 * Throws when the file size is not 4 + count × 1024 (pal.md §Layout; the 0x0C variant is not supported).
 */
export function parsePal(buffer: ArrayBuffer): Uint32Array[] {
  if (buffer.byteLength < 4) throw new Error(`.pal too short: ${buffer.byteLength} bytes`);
  const view = new DataView(buffer);
  const count = view.getUint32(0, true);
  const expected = 4 + count * 1024;
  if (buffer.byteLength !== expected) {
    throw new Error(`.pal size ${buffer.byteLength} ≠ 4 + ${count} × 1024 = ${expected}`);
  }
  const palettes: Uint32Array[] = [];
  for (let p = 0; p < count; p++) {
    const pal = new Uint32Array(256);
    const base = 4 + p * 1024;
    for (let i = 1; i < 256; i++) {
      const v = view.getUint32(base + i * 4, true);
      pal[i] = v >>> 24 === 0 ? v & 0x00ffffff : (v | 0xff000000) >>> 0;
    }
    pal[0] = 0; // index 0 is always transparent
    palettes.push(pal);
  }
  return palettes;
}
