// Messages shared by the page and the decoder worker (doc §Worker; rulings 20–23, 26).
import type { CgEmptyReason, CgWarnings } from '../formats/cg';
import type { CharacterData } from '../formats/ha6';

export interface OpenTimings {
  ha6Ms: number;
  palMs: number;
  /** .cg header read + cell-table build. */
  cgIndexMs: number;
}

/** Page → worker. */
export type ToWorker =
  | { kind: 'open'; ha6: ArrayBuffer; cg: ArrayBuffer; pal: ArrayBuffer } // buffers transferred
  | { kind: 'decode'; image: number; palette: number };

/** Image record metadata; absent when no record exists (ruling 23). */
export interface SpriteMeta {
  name?: string;
  type?: number;
  bpp?: number;
}

/** Worker → page. */
export type FromWorker =
  | {
      kind: 'opened';
      character: CharacterData;
      imageCount: number;
      paletteCount: number;
      timings: OpenTimings;
      /** Cell-table build counts (CgFile.buildWarnings; S4-G1). */
      warnings: CgWarnings;
    }
  | ({
      kind: 'decoded';
      image: number;
      palette: number;
      bitmap: ImageBitmap; // transferred
      x1: number;
      y1: number;
      width: number;
      height: number;
      warnings: CgWarnings;
    } & SpriteMeta)
  | ({ kind: 'empty'; image: number; palette: number; reason: CgEmptyReason } & SpriteMeta)
  | { kind: 'error'; message: string; image?: number; palette?: number }; // image/palette set for decode errors
