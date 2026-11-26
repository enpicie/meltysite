// Messages shared by the page and the decoder worker (phase-1.md §Worker; rulings 20–23, 26;
// phase-2-poc.md §Worker protocol: `open` carries the moon's HA6 layers and the graphics mode).
import type { Character } from '../data/roster';
import type { CgEmptyReason, CgWarnings } from '../formats/cg';
import type { ComposedCharacter } from '../formats/compose';

export interface OpenTimings {
  /** Parsing every HA6 layer. */
  ha6Ms: number;
  /** composeLayers. */
  composeMs: number;
  /** 0 when the graphics are kept or absent. */
  palMs: number;
  /** .cg header read + cell-table build; 0 when the graphics are kept or absent. */
  cgIndexMs: number;
}

/**
 * Graphics for `open`: new buffers (a character change; transferred), 'keep' the loaded .cg and
 * palettes (a moon change of the same character, D16), or 'none' (no .cg, e.g. .pat-only, D17).
 */
export type OpenGraphics = { cg: ArrayBuffer; pal: ArrayBuffer } | 'keep' | 'none';

/** Page → worker. */
export type ToWorker =
  | {
      kind: 'open';
      /** Replies carry it back; the page ignores any that isn't the latest. */
      token: number;
      /** HA6 layers in [DataFile] order; buffers transferred. */
      layers: { name: string; buffer: ArrayBuffer }[];
      graphics: OpenGraphics;
      /** List only the patterns in which a frame draws a sprite (site-shared/characters.ts `drawnOnly`). */
      drawnOnly: boolean;
    }
  | { kind: 'decode'; image: number; palette: number };

/**
 * The `open` request for a listed character (its list line's `drawnOnly` goes with it), or for a
 * single file (D18; null: every pattern is listed). The page builds every `open` here (2026-11-26,
 * audit F1).
 */
export function openRequest(
  token: number,
  layers: { name: string; buffer: ArrayBuffer }[],
  graphics: OpenGraphics,
  listed: Character | null,
): Extract<ToWorker, { kind: 'open' }> {
  return { kind: 'open', token, layers, graphics, drawnOnly: listed?.drawnOnly === true };
}

/** Image record metadata; absent when no record exists (ruling 23). */
export interface SpriteMeta {
  name?: string;
  type?: number;
  bpp?: number;
}

/** 'no-cg': the open character has no .cg (graphics 'none'). */
export type EmptyReason = CgEmptyReason | 'no-cg';

/** Worker → page. */
export type FromWorker =
  | {
      kind: 'opened';
      token: number;
      /** With `drawnOnly`, its patterns are only those that draw a sprite. */
      character: ComposedCharacter;
      /** Patterns left out by `drawnOnly` (0 without it). */
      withoutSprite: number;
      /** 0 with graphics 'none'. */
      imageCount: number;
      paletteCount: number;
      /** The palette slots the palette keys cycle through (pal.ts paletteCycle); [] with graphics 'none'. */
      paletteCycle: number[];
      timings: OpenTimings;
      /** Cell-table build counts (CgFile.buildWarnings; S4-G1); zeros when kept or absent. */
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
  | ({ kind: 'empty'; image: number; palette: number; reason: EmptyReason } & SpriteMeta)
  /** `token` set for an `open` failure; image/palette set for a decode error. */
  | { kind: 'error'; message: string; token?: number; image?: number; palette?: number };
