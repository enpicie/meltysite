// Synthetic-buffer builders for the unit tests (doc §Acceptance 1).
// Layouts follow docs/formats/{ha6,cg,pal}.md byte for byte; nothing here reads game files.

/** Little-endian byte writer with no alignment (ha6.md §Tag stream: the stream isn't aligned). */
export class ByteWriter {
  private bytes: number[] = [];

  get length(): number {
    return this.bytes.length;
  }

  u8(v: number): this {
    this.bytes.push(v & 0xff);
    return this;
  }

  u16(v: number): this {
    return this.u8(v).u8(v >>> 8);
  }

  i16(v: number): this {
    return this.u16(v & 0xffff);
  }

  u32(v: number): this {
    return this.u8(v).u8(v >>> 8).u8(v >>> 16).u8(v >>> 24);
  }

  i32(v: number): this {
    return this.u32(v >>> 0);
  }

  raw(b: ArrayLike<number>): this {
    for (let i = 0; i < b.length; i++) this.u8(b[i]);
    return this;
  }

  zeros(n: number): this {
    for (let i = 0; i < n; i++) this.bytes.push(0);
    return this;
  }

  /** ASCII string, optionally NUL-padded to `size` bytes. */
  ascii(s: string, size = s.length): this {
    if (s.length > size) throw new Error(`ascii: "${s}" longer than ${size}`);
    for (let i = 0; i < s.length; i++) this.u8(s.charCodeAt(i));
    return this.zeros(size - s.length);
  }

  /** 4-byte tag. */
  tag(t: string): this {
    if (t.length !== 4) throw new Error(`tag must be 4 chars: "${t}"`);
    return this.ascii(t);
  }

  toArrayBuffer(): ArrayBuffer {
    return new Uint8Array(this.bytes).buffer;
  }
}

// ---------------------------------------------------------------------------
// HA6 (ha6.md §Header, §Tag stream)
// ---------------------------------------------------------------------------

export type Rect = [number, number, number, number];

/** A tag-stream writer with helpers for the bold tags of ha6.md §Argument table. */
export class Ha6Writer extends ByteWriter {
  pstr(id: number): this {
    return this.tag('PSTR').u32(id);
  }
  pend(): this {
    return this.tag('PEND');
  }
  /** Length-prefixed byte string (PTT2, PTCN): u32 n, then n bytes, no padding. */
  lenBytes(t: 'PTT2' | 'PTCN', bytes: ArrayLike<number>): this {
    return this.tag(t).u32(bytes.length).raw(bytes);
  }
  fstr(): this {
    return this.tag('FSTR');
  }
  fend(): this {
    return this.tag('FEND');
  }
  afst(): this {
    return this.tag('AFST');
  }
  afed(): this {
    return this.tag('AFED');
  }
  /** AFGP: i32 usePat, i32 spriteId. */
  afgp(usePat: number, spriteId: number): this {
    return this.tag('AFGP').i32(usePat).i32(spriteId);
  }
  afof(x: number, y: number): this {
    return this.tag('AFOF').i32(x).i32(y);
  }
  /** HRNM / HRAT: u32 slot, i32 x1, y1, x2, y2. */
  box(t: 'HRNM' | 'HRAT', slot: number, r: Rect): this {
    return this.tag(t).u32(slot).i32(r[0]).i32(r[1]).i32(r[2]).i32(r[3]);
  }
  /** HRNS / HRAS: u32 slot, u32 source. */
  ref(t: 'HRNS' | 'HRAS', slot: number, source: number): this {
    return this.tag(t).u32(slot).u32(source);
  }
}

export interface Ha6Options {
  /** Header byte 0x1F: 0xFF = UTF-8 names, else Shift-JIS. */
  nameFlag?: number;
  /** Header u32 at 0x24. */
  slotCount?: number;
}

/** header + body + "_END" (ha6.md §Structure: file := header pattern* "_END"). */
export function buildHa6(body: (w: Ha6Writer) => void, opts: Ha6Options = {}): ArrayBuffer {
  const w = new Ha6Writer();
  w.ascii('Hantei6DataFile', 31); // 0x00..0x1E: magic + NUL padding
  w.u8(opts.nameFlag ?? 0); // 0x1F
  w.ascii('_STR'); // 0x20
  w.u32(opts.slotCount ?? 1000); // 0x24
  body(w); // 0x28: tag stream
  w.tag('_END');
  return w.toArrayBuffer();
}

/** Fixed-size NUL-padded byte field. */
export function padded(bytes: ArrayLike<number>, size: number): number[] {
  const out = new Array<number>(size).fill(0);
  for (let i = 0; i < bytes.length; i++) out[i] = bytes[i];
  return out;
}

// ---------------------------------------------------------------------------
// CG (cg.md §Header, §Image record, §Align record)
// ---------------------------------------------------------------------------

export interface SynthAlign {
  x: number;
  y: number;
  w: number;
  h: number;
  sx: number;
  sy: number;
  page: number;
  /** cg.md: non-zero copy flag = reuse existing cells (owns no block). */
  copy?: boolean;
}

export interface SynthImage {
  name?: string;
  type: number;
  bpp: number;
  /** [x1, y1, x2, y2], x2/y2 inclusive. */
  bounds: Rect;
  aligns: SynthAlign[];
  /** Type prefix: 1024-byte palette (types 2, 4) or 4-byte color (type 3). */
  prefix?: ArrayLike<number>;
  /** One pixel block per owning (non-copy) align, in align order. */
  blocks: ArrayLike<number>[];
}

const CG_HEADER_SIZE = 0x4f28; // through the align-table offset at 0x4F24

/**
 * Builds a .cg: header, image records (record + prefix + blocks) in index order,
 * then the align table, which ends exactly at EOF (cg.md §Header).
 * A `null` image gets offset 0 ("no image").
 */
export function buildCg(opts: { pageCount: number; images: (SynthImage | null)[] }): ArrayBuffer {
  const { pageCount, images } = opts;
  const allAligns: SynthAlign[] = [];
  const records: { offset: number; bytes: ByteWriter }[] = [];
  let cursor = CG_HEADER_SIZE;
  const offsets: number[] = [];

  for (const img of images) {
    if (!img) {
      offsets.push(0);
      continue;
    }
    const owning = img.aligns.filter((a) => !a.copy).length;
    if (owning !== img.blocks.length) {
      throw new Error(`buildCg: ${owning} owning aligns but ${img.blocks.length} blocks`);
    }
    const rec = new ByteWriter();
    rec.ascii(img.name ?? 'synth.bmp', 32);
    rec.i32(img.type);
    rec.u32(img.bounds[2] - img.bounds[0] + 1); // width (not used for decoding)
    rec.u32(img.bounds[3] - img.bounds[1] + 1); // height (not used for decoding)
    rec.u32(img.bpp);
    rec.i32(img.bounds[0]).i32(img.bounds[1]).i32(img.bounds[2]).i32(img.bounds[3]);
    rec.u32(allAligns.length); // align start
    rec.u32(img.aligns.length); // align count
    if (img.prefix) rec.raw(img.prefix);
    for (const b of img.blocks) rec.raw(b);
    allAligns.push(...img.aligns);
    offsets.push(cursor);
    records.push({ offset: cursor, bytes: rec });
    cursor += rec.length;
  }
  const alignTableOffset = cursor;

  const w = new ByteWriter();
  w.ascii('BMP Cutter3', 16); // 0x0000
  w.u32(1); // 0x0010
  w.zeros(8 * 256 * 4); // 0x0014: embedded palettes (unused by the viewer)
  w.u32(pageCount - 1); // 0x2014 H[0]
  w.u32(0); // H[1]
  w.u32(allAligns.length); // H[2]
  w.u32(images.length); // H[3]
  w.u32(16); // H[4]
  w.zeros(7 * 4); // 0x2028
  for (let i = 0; i < 3000; i++) w.u32(i < offsets.length ? offsets[i] : 0); // 0x2044
  w.u32(alignTableOffset); // 0x4F24
  if (w.length !== CG_HEADER_SIZE) throw new Error(`header size ${w.length}`);
  for (const r of records) {
    if (w.length !== r.offset) throw new Error('record offset drift');
    w.raw(new Uint8Array(r.bytes.toArrayBuffer()));
  }
  for (const a of allAligns) {
    w.i32(a.x).i32(a.y).i32(a.w).i32(a.h);
    w.i16(a.sx).i16(a.sy).i16(a.page).i16(a.copy ? 1 : 0);
  }
  return w.toArrayBuffer();
}

/** 1024-byte palette prefix (types 2 and 4): 256 entries of R, G, B, A. */
export function rgbaPalettePrefix(entry: (i: number) => [number, number, number, number]): number[] {
  const out: number[] = [];
  for (let i = 0; i < 256; i++) out.push(...entry(i));
  return out;
}

/** A w×h block filled by `f(index)` over row-major sample indices (`bytesPerSample` values each). */
export function block(w: number, h: number, f: (k: number) => number | number[]): number[] {
  const out: number[] = [];
  for (let k = 0; k < w * h; k++) {
    const v = f(k);
    if (Array.isArray(v)) out.push(...v);
    else out.push(v);
  }
  return out;
}

// ---------------------------------------------------------------------------
// PAL (pal.md §Layout)
// ---------------------------------------------------------------------------

/** u32 count, then count × 256 entries of R, G, B, A. */
export function buildPal(count: number, entry: (p: number, i: number) => [number, number, number, number]): ArrayBuffer {
  const w = new ByteWriter();
  w.u32(count);
  for (let p = 0; p < count; p++) for (let i = 0; i < 256; i++) w.raw(entry(p, i));
  return w.toArrayBuffer();
}

// ---------------------------------------------------------------------------
// RGBA output helpers
// ---------------------------------------------------------------------------

/** [R, G, B, A] of pixel (x, y) in a width-W RGBA buffer. */
export function px(rgba: ArrayLike<number>, width: number, x: number, y: number): number[] {
  const o = (y * width + x) * 4;
  return [rgba[o], rgba[o + 1], rgba[o + 2], rgba[o + 3]];
}

/** Little-endian u32 0xAABBGGRR → [R, G, B, A]. */
export function u32ToRgba(v: number): number[] {
  return [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
}
