// .cg index + decoder (docs/formats/cg.md; S1 rulings 6, 22, 25, 26, 59).
// Phase A stub: interface only.

export type CgEmptyReason = 'type-1' | 'out-of-range' | 'no-record' | 'bad-aligns' | 'zero-size';

export interface CgWarnings {
  clipped: number;
  typeMismatch: number;
  skippedAligns: number;
}

export interface CgDecoded {
  rgba: Uint8ClampedArray;
  x1: number;
  y1: number;
  width: number;
  height: number;
  warnings: CgWarnings;
}

export interface CgEmpty {
  empty: CgEmptyReason;
}

export type CgDecodeResult = CgDecoded | CgEmpty;

export interface CgFile {
  readonly imageCount: number;
  /** Byte length of the source buffer. */
  readonly byteLength: number;
  /** Align table offset + H[2] × 24 (ruling 59). */
  readonly alignTableEnd: number;
  decode(index: number, palette: Uint32Array): CgDecodeResult;
}

/** Reads the header and builds the cell table once (cg.md §Building the cell table). */
export function parseCg(_buffer: ArrayBuffer): CgFile {
  throw new Error('not implemented: parseCg');
}
