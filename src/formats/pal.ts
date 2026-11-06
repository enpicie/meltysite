// .pal parser: (ArrayBuffer) → Uint32Array[] (docs/formats/pal.md, S1 ruling 7).
// Phase A stub: interface only.

/**
 * Returns `count` display-ready palettes of 256 entries each, as little-endian u32
 * (0xAABBGGRR): alpha forced to 0 or 255, entry 0 = 0x00000000 in every palette.
 * Throws when the file size is not 4 + count × 1024.
 */
export function parsePal(_buffer: ArrayBuffer): Uint32Array[] {
  throw new Error('not implemented: parsePal');
}
