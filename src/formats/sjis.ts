// Name decoding for HA6 pattern names (ha6.md §Header 0x1F, PTT2) and CG image filenames
// (cg.md §Image record; ruling 24). Rulings 9: truncate at the first NUL, decode non-fatally.

let sjis: TextDecoder | null = null;
let utf8Decoder: TextDecoder | null = null;

/**
 * Decode a fixed-length, NUL-padded name field. Truncates at the first NUL and decodes
 * non-fatally (bad bytes become U+FFFD). Shift-JIS by default; UTF-8 when `utf8` is true
 * (HA6 header byte 0x1F == 0xFF).
 */
export function decodeName(bytes: Uint8Array, utf8 = false): string {
  const nul = bytes.indexOf(0);
  const view = nul < 0 ? bytes : bytes.subarray(0, nul);
  if (view.length === 0) return '';
  if (utf8) {
    utf8Decoder ??= new TextDecoder('utf-8', { fatal: false });
    return utf8Decoder.decode(view);
  }
  sjis ??= new TextDecoder('shift_jis', { fatal: false });
  return sjis.decode(view);
}
