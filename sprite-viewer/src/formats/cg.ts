// .cg index + decoder.
// Pure TypeScript, no DOM: runs in the worker, in Vitest and in Node. All reads go through
// a DataView at byte offsets.
import { decodeName } from './sjis';

export type CgEmptyReason = 'type-1' | 'out-of-range' | 'no-record' | 'bad-aligns' | 'zero-size';

export interface CgWarnings {
  /** Pixels that fell outside the output (non-zero means the model is wrong). */
  clipped: number;
  /** Cells drawn whose owning image has a different type. */
  typeMismatch: number;
  /** Aligns with a bad page or a block past EOF, and cells past a page edge. */
  skippedAligns: number;
}

export interface CgDecoded {
  rgba: Uint8ClampedArray<ArrayBuffer>;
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

/** Image record metadata for the readout. */
export interface CgImageInfo {
  name: string;
  type: number;
  bpp: number;
}

export interface CgFile {
  readonly imageCount: number;
  /** Byte length of the source buffer. */
  readonly byteLength: number;
  /** Align table offset + H[2] × 24. */
  readonly alignTableEnd: number;
  /** Counts found while building the cell table. */
  readonly buildWarnings: CgWarnings;
  /** Filename, type and bpp of image `index`, or null when it has no record. */
  info(index: number): CgImageInfo | null;
  /** Why `decode(index)` would answer empty, or null when it draws; reads no pixels. */
  emptyReason(index: number): CgEmptyReason | null;
  decode(index: number, palette: Uint32Array): CgDecodeResult;
}

const MAGIC = 'BMP Cutter3';
const MIN_SIZE = 0x4f30;
const OFF_H = 0x2014;
const OFF_IMAGE_TABLE = 0x2044;
const OFF_ALIGN_TABLE = 0x4f24;
const MAX_IMAGES = 3000;
/** Caps (a default: measured maxima are 326 pages and sprite bounds in the low hundreds). */
const MAX_PAGES = 4096;
const MAX_SIDE = 4096;
const RECORD_SIZE = 72;
const ALIGN_SIZE = 24;

/** Prefix size by type. */
function prefixSize(type: number): number {
  return type === 2 || type === 4 ? 1024 : type === 3 ? 4 : 0;
}

/** Bytes per pixel in a block, by type. */
function bytesPerPixel(type: number): number {
  return type === 1 ? 4 : type === 4 ? 2 : 1;
}

function isKnownType(type: number): boolean {
  return type >= 0 && type <= 4;
}

interface Align {
  x: number;
  y: number;
  w: number;
  h: number;
  sx: number;
  sy: number;
  page: number;
  copy: number;
}

interface ImageRecord {
  offset: number;
  type: number;
  bpp: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  alignStart: number;
  alignCount: number;
}

/**
 * How a .cg is read. `stage`: the .cg block of a stage file, whose cells are H[4] px square (8, 16
 * or 32 measured; a value that doesn't divide 256 reads as 16) and whose type-2 images draw palette
 * index 0 transparent. A character's .cg has 16 px cells and draws type-2 index 0 in its colour.
 */
export interface CgOptions {
  stage?: boolean;
}

/** Reads the header and builds the cell table once. */
export function parseCg(buffer: ArrayBuffer, options: CgOptions = {}): CgFile {
  const len = buffer.byteLength;
  if (len < MIN_SIZE) throw new Error(`.cg too short: ${len} bytes (minimum 0x4F30)`);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < MAGIC.length; i++) {
    if (bytes[i] !== MAGIC.charCodeAt(i)) throw new Error('.cg: missing "BMP Cutter3" signature');
  }
  const pageCount = view.getUint32(OFF_H, true) + 1;
  if (pageCount > MAX_PAGES) throw new Error(`.cg: page count ${pageCount} (H[0] + 1) > ${MAX_PAGES}`);
  const alignCount = view.getUint32(OFF_H + 8, true);
  const imageCount = view.getUint32(OFF_H + 12, true);
  if (imageCount >= MAX_IMAGES) throw new Error(`.cg: image count ${imageCount} ≥ ${MAX_IMAGES}`);
  const alignTableOffset = view.getUint32(OFF_ALIGN_TABLE, true);
  const alignTableEnd = alignTableOffset + alignCount * ALIGN_SIZE;
  if (alignTableEnd !== len) {
    console.warn(`.cg: align table ends at ${alignTableEnd}, file is ${len} bytes`);
  }

  const readAlign = (i: number): Align | null => {
    const o = alignTableOffset + i * ALIGN_SIZE;
    if (o + ALIGN_SIZE > len) return null;
    return {
      x: view.getInt32(o, true),
      y: view.getInt32(o + 4, true),
      w: view.getInt32(o + 8, true),
      h: view.getInt32(o + 12, true),
      sx: view.getInt16(o + 16, true),
      sy: view.getInt16(o + 18, true),
      page: view.getInt16(o + 20, true),
      copy: view.getInt16(o + 22, true),
    };
  };

  /** The image record, or null when the offset is 0 or the record runs past EOF. */
  const readRecord = (n: number): ImageRecord | null => {
    const offset = view.getUint32(OFF_IMAGE_TABLE + n * 4, true);
    if (offset === 0 || offset + RECORD_SIZE > len) return null;
    return {
      offset,
      type: view.getInt32(offset + 32, true),
      bpp: view.getUint32(offset + 44, true),
      x1: view.getInt32(offset + 48, true),
      y1: view.getInt32(offset + 52, true),
      x2: view.getInt32(offset + 56, true),
      y2: view.getInt32(offset + 60, true),
      alignStart: view.getUint32(offset + 64, true),
      alignCount: view.getUint32(offset + 68, true),
    };
  };

  const alignsOk = (rec: ImageRecord) => rec.alignStart + rec.alignCount <= alignCount;

  // Cells are CS px square, CPR to a page row; pages are 256 px square.
  const h4 = view.getUint32(OFF_H + 16, true);
  const CS = options.stage && h4 > 0 && 256 % h4 === 0 ? h4 : 16;
  const CPR = 256 / CS;
  const index0Clear = options.stage === true;

  // Cell table, struct-of-arrays. blockStart −1 = empty cell.
  const cells = pageCount * CPR * CPR;
  const cellStart = new Int32Array(cells).fill(-1);
  const cellW = new Int32Array(cells);
  const cellH = new Int32Array(cells);
  const cellR = new Int32Array(cells);
  const cellC = new Int32Array(cells);
  const cellType = new Int8Array(cells);
  const buildWarnings: CgWarnings = { clipped: 0, typeMismatch: 0, skippedAligns: 0 };

  for (let n = 0; n < imageCount; n++) {
    const rec = readRecord(n);
    if (!rec || rec.type === -1 || !isKnownType(rec.type) || !alignsOk(rec)) continue;
    const bpp = bytesPerPixel(rec.type);
    let cursor = rec.offset + RECORD_SIZE + prefixSize(rec.type);
    for (let i = 0; i < rec.alignCount; i++) {
      const a = readAlign(rec.alignStart + i);
      if (!a) {
        buildWarnings.skippedAligns++;
        continue;
      }
      if (a.copy !== 0) continue; // owns no block; the cursor does not move
      if (a.w < 0 || a.h < 0) {
        buildWarnings.skippedAligns++;
        continue;
      }
      const blockStart = cursor;
      const blockSize = a.w * a.h * bpp;
      cursor += blockSize;
      if (a.page < 0 || a.page >= pageCount || blockStart + blockSize > len) {
        buildWarnings.skippedAligns++;
        continue;
      }
      const rows = Math.floor(a.h / CS);
      const cols = Math.floor(a.w / CS);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cy: number = Math.floor(a.sy / CS) + r;
          const cx: number = Math.floor(a.sx / CS) + c;
          if (cx < 0 || cx >= CPR || cy < 0 || cy >= CPR) {
            buildWarnings.skippedAligns++;
            continue;
          }
          const k = a.page * CPR * CPR + cy * CPR + cx; // later owner wins
          cellStart[k] = blockStart;
          cellW[k] = a.w;
          cellH[k] = a.h;
          cellR[k] = r;
          cellC[k] = c;
          cellType[k] = rec.type;
        }
      }
    }
  }

  const info = (index: number): CgImageInfo | null => {
    if (!Number.isInteger(index) || index < 0 || index >= imageCount) return null;
    const rec = readRecord(index);
    if (!rec) return null;
    return {
      name: decodeName(bytes.subarray(rec.offset, rec.offset + 32)),
      type: rec.type,
      bpp: rec.bpp,
    };
  };

  /** Embedded 256-entry palette at the record's payload start (types 2 and 4). */
  const embeddedPalette = (rec: ImageRecord, forceOpaque: boolean): Uint32Array => {
    const pal = new Uint32Array(256);
    const base = rec.offset + RECORD_SIZE;
    for (let i = 0; i < 256; i++) {
      const v = view.getUint32(base + i * 4, true); // R, G, B, A bytes → 0xAABBGGRR
      pal[i] = forceOpaque ? (v | 0xff000000) >>> 0 : v & 0x00ffffff;
    }
    return pal;
  };

  /** The record of a drawable image, or why decode would answer empty (no pixels are read). */
  const usable = (index: number): { rec: ImageRecord } | CgEmpty => {
    if (!Number.isInteger(index) || index < 0 || index >= imageCount) return { empty: 'out-of-range' };
    const rec = readRecord(index);
    if (!rec) return { empty: 'no-record' };
    if (rec.type === -1) return { empty: 'type-1' };
    // A type outside the known ones has no known block layout: treated as having no usable record.
    if (!isKnownType(rec.type)) return { empty: 'no-record' };
    if (!alignsOk(rec)) return { empty: 'bad-aligns' };
    const W = rec.x2 - rec.x1 + 1;
    const H = rec.y2 - rec.y1 + 1;
    if (W < 1 || H < 1) return { empty: 'zero-size' };
    // Absurd bounds mean no usable record; checked before anything is allocated.
    if (W > MAX_SIDE || H > MAX_SIDE) return { empty: 'no-record' };
    if (rec.offset + RECORD_SIZE + prefixSize(rec.type) > len) return { empty: 'no-record' };
    return { rec };
  };

  const decode = (index: number, palette: Uint32Array): CgDecodeResult => {
    const u = usable(index);
    if ('empty' in u) return u;
    const { rec } = u;
    const W = rec.x2 - rec.x1 + 1;
    const H = rec.y2 - rec.y1 + 1;
    const type = rec.type;
    const bpp = bytesPerPixel(type);
    const warnings: CgWarnings = { clipped: 0, typeMismatch: 0, skippedAligns: 0 };
    const rgba = new Uint8ClampedArray(W * H * 4);
    // Write pixels as u32 through a Uint32Array view. This assumes a little-endian
    // host, where 0xAABBGGRR lands in memory as R, G, B, A, the order ImageData expects.
    const out = new Uint32Array(rgba.buffer);

    let lut: Uint32Array | null = null;
    let color3 = 0;
    if (type === 0) lut = palette;
    else if (type === 2) lut = embeddedPalette(rec, true); // alpha forced to 255, index 0 included
    else if (type === 4) lut = embeddedPalette(rec, false); // RGB only; alpha from the alpha plane
    else if (type === 3) color3 = view.getUint32(rec.offset + RECORD_SIZE, true) & 0x00ffffff; // R, G, B in the low 3 bytes

    for (let i = 0; i < rec.alignCount; i++) {
      const a = readAlign(rec.alignStart + i);
      if (!a || a.page < 0 || a.page >= pageCount || a.w < 0 || a.h < 0) {
        warnings.skippedAligns++;
        continue;
      }
      const rows = Math.floor(a.h / CS);
      const cols = Math.floor(a.w / CS);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cy: number = Math.floor(a.sy / CS) + r;
          const cx: number = Math.floor(a.sx / CS) + c;
          if (cx < 0 || cx >= CPR || cy < 0 || cy >= CPR) {
            warnings.skippedAligns++;
            continue;
          }
          const k = a.page * CPR * CPR + cy * CPR + cx;
          const start = cellStart[k];
          if (start < 0) continue; // empty cell
          if (cellType[k] !== type) warnings.typeMismatch++;
          const bw = cellW[k];
          const bh = cellH[k];
          const cr = cellR[k];
          const cc = cellC[k];
          // Convert with the drawing image's type: guard the block extent for
          // that type, which can differ from the owner's when the types mismatch.
          const lastK = (cr * CS + CS - 1) * bw + cc * CS + CS - 1;
          const lastByte = type === 4 ? start + bw * bh + lastK : start + lastK * bpp + bpp - 1;
          if (lastByte >= len) {
            warnings.skippedAligns++;
            continue;
          }
          for (let yy = 0; yy < CS; yy++) {
            const dy = a.y + r * CS + yy - rec.y1;
            const rowK = (cr * CS + yy) * bw + cc * CS;
            for (let xx = 0; xx < CS; xx++) {
              const dx = a.x + c * CS + xx - rec.x1;
              if (dx < 0 || dy < 0 || dx >= W || dy >= H) {
                warnings.clipped++;
                continue;
              }
              const s = rowK + xx; // sample index in the block
              let v: number;
              switch (type) {
                case 0: {
                  const idx = bytes[start + s];
                  v = idx === 0 ? 0 : (lut![idx] ?? 0); // index 0 is transparent
                  break;
                }
                case 1: {
                  const o = start + s * 4; // stored B, G, R, A
                  v = ((bytes[o + 3] << 24) | (bytes[o] << 16) | (bytes[o + 1] << 8) | bytes[o + 2]) >>> 0;
                  break;
                }
                case 2: {
                  const idx = bytes[start + s];
                  v = index0Clear && idx === 0 ? 0 : lut![idx];
                  break;
                }
                case 3:
                  v = ((bytes[start + s] << 24) | color3) >>> 0;
                  break;
                default: {
                  // type 4: index plane, then alpha plane of blockW × blockH bytes
                  const idx = bytes[start + s];
                  const alpha = bytes[start + bw * bh + s];
                  v = ((alpha << 24) | lut![idx]) >>> 0;
                }
              }
              out[dy * W + dx] = v;
            }
          }
        }
      }
    }
    return { rgba, x1: rec.x1, y1: rec.y1, width: W, height: H, warnings };
  };

  const emptyReason = (index: number): CgEmptyReason | null => {
    const u = usable(index);
    return 'empty' in u ? u.empty : null;
  };

  return { imageCount, byteLength: len, alignTableEnd, buildWarnings, info, emptyReason, decode };
}
