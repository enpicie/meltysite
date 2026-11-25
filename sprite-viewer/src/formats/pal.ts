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

/**
 * Palettes the viewer cycles through (dispatch 2026-11-22, requirement 2). Noah: "there are 36
 * palettes per character by default", so only slots 0–35 are considered.
 */
export const CYCLE_SLOTS = 36;

/**
 * The palette slots the palette keys (Shift+Right / Shift+Left) cycle through, in order: slots 0 … min(count, `slots`) − 1, skipping any
 * slot that looks the same as an earlier slot when drawn. Takes parsePal's output, so entry 0
 * (always transparent) and alpha (0 or 255) are compared as drawn, not as stored (dispatch
 * 2026-11-22, palette dedupe; Noah: "if theyre identical, count them as 1").
 */
export function paletteCycle(palettes: Uint32Array[], slots = CYCLE_SLOTS): number[] {
  const n = Math.min(palettes.length, slots);
  const kept: number[] = [];
  for (let p = 0; p < n; p++) {
    const a = palettes[p];
    if (!kept.some((q) => palettes[q].every((v, i) => v === a[i]))) kept.push(p);
  }
  return kept;
}
