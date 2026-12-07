// A stage file (bgNN.dat, "bgmake"): its layers and its .cg block. Pure: reads through a DataView
// at byte offsets. Only what `npm run stages` uses is read; the meaning of every field past the
// layout is inferred from the files, not documented by the game.
import { decodeName } from '../../sprite-viewer/src/formats/sjis.ts';

const MAGIC = 'bgmake';
const SLOT_TABLE = 0x54;
const SLOT_COUNT = 256;
const RECORDS_START = SLOT_TABLE + SLOT_COUNT * 4;
const LAYER_HEADER = 0x3c;
const ENTRY_SIZE = 0x84;
/** The name table after the .cg block: 256 names of 64 bytes. */
const NAMES_SIZE = SLOT_COUNT * 64;
/** Entry ids at or above this pick a .cg image (id − IMAGE_ID_BASE); below it, a pattern. */
export const IMAGE_ID_BASE = 10000;

/** One entry of a layer: what it shows and where. */
export interface BgEntry {
  id: number;
  x: number;
  y: number;
  /** 0 normal, 1 alpha, 2 additive. */
  blend: number;
  alpha: number;
}

export interface BgLayer {
  slot: number;
  /** Draw order within its list. */
  priority: number;
  /** −1, or an offset: with `extraB` set and this −1 the layer is a generator, not a picture. */
  extraA: number;
  extraB: number;
  /** 1 when drawn in front of the players. */
  front: number;
  entries: BgEntry[];
}

export interface BgFile {
  layers: BgLayer[];
  /** The .cg block, as its own buffer. */
  cg: ArrayBuffer;
}

export function parseBg(buf: Uint8Array): BgFile {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const len = buf.byteLength;
  if (len < RECORDS_START) throw new Error(`bgmake: too short (${len} bytes)`);
  const magic = decodeName(buf.subarray(0, 16));
  if (magic !== MAGIC) throw new Error(`bgmake: magic is ${JSON.stringify(magic)}`);
  const cgOffset = view.getUint32(0x1c, true);
  const cgSize = view.getUint32(0x20, true);
  if (cgOffset + cgSize + NAMES_SIZE > len) throw new Error('bgmake: the .cg block and name table run past the end');

  const layers: BgLayer[] = [];
  for (let slot = 0; slot < SLOT_COUNT; slot++) {
    const offset = view.getUint32(SLOT_TABLE + slot * 4, true);
    if (offset === 0xffffffff) continue;
    if (offset + LAYER_HEADER > len) throw new Error(`bgmake: layer ${slot} runs past the end`);
    const count = view.getUint32(offset, true);
    const entries: BgEntry[] = [];
    for (let e = 0; e < count; e++) {
      const p = offset + LAYER_HEADER + e * ENTRY_SIZE;
      if (p + ENTRY_SIZE > len) break;
      entries.push({ id: view.getUint16(p, true), x: view.getInt16(p + 2, true), y: view.getInt16(p + 4, true), blend: buf[p + 9], alpha: buf[p + 0xa] });
    }
    layers.push({
      slot,
      priority: view.getInt32(offset + 8, true),
      extraA: view.getInt32(offset + 0xc, true),
      extraB: view.getInt32(offset + 0x10, true),
      front: buf[offset + 0x15],
      entries,
    });
  }
  const cg = buf.buffer.slice(buf.byteOffset + cgOffset, buf.byteOffset + cgOffset + cgSize) as ArrayBuffer;
  return { layers, cg };
}
