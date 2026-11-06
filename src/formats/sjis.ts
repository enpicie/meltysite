// Name decoding for HA6 pattern names and CG image filenames.
// Phase A stub: interface only. See docs/design/phase-1.md §Repository layout, S1 rulings 9 and 24.

/**
 * Decode a fixed-length, NUL-padded name field. Truncates at the first NUL and decodes
 * non-fatally. Shift-JIS by default; UTF-8 when `utf8` is true (HA6 header byte 0x1F == 0xFF).
 */
export function decodeName(_bytes: Uint8Array, _utf8 = false): string {
  throw new Error('not implemented: decodeName');
}
