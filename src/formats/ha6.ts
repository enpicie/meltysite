// .HA6 parser: (ArrayBuffer) → CharacterData (docs/formats/ha6.md; doc §Worker; rulings 28–37).
// Pure TypeScript, no DOM. The tag stream isn't 4-byte aligned (ha6.md §Tag stream), so every
// read goes through a DataView at an arbitrary byte offset.
import { decodeName } from './sjis';

export type Box = [x1: number, y1: number, x2: number, y2: number];

export interface Frame {
  spriteId: number;
  usePat: number;
  offsetX: number;
  offsetY: number;
  boxes: Map<number, Box>;
  /**
   * Duration in game frames from AFD0–AFD9 (the digit) or AFDL (its word); a later duration tag
   * in the same frame wins (as ruling 32 does for offsets). Undefined when the frame has none
   * (phase-2-poc.md §Duration and playback).
   */
  duration?: number;
}

export interface Pattern {
  id: number;
  name: string;
  frames: Frame[];
}

export interface CharacterData {
  /** Every non-empty pattern, ascending id (ruling 28). */
  patterns: Pattern[];
}

/** Optional out-parameter filled by parseHa6 (ruling 37). */
export class Ha6Stats {
  /** Occurrences per 4-byte tag. */
  tagCounts: Record<string, number> = {};
  /** HRNM + HRAT. */
  inlineBoxes = 0;
  /** HRNS + HRAS. */
  boxReferences = 0;
  /** Ruling 29 measurement: slots terminated by PEND. */
  slotsEndedByPend = 0;
  /**
   * Ruling 29: slots ended implicitly by the next PSTR or _END. Measured 0 across all 272 files
   * (every one of the 272000 slots ends with PEND), so the parser follows the grammar and treats
   * that as an error; the field stays so the corpus check keeps reporting it.
   */
  slotsEndedImplicitly = 0;
  /** Ruling 30 measurement: non-empty patterns with no PTT2. */
  nonEmptyWithoutPtt2 = 0;
  /** Phase 2 (Q4): frames that end with no AFD0–AFD9/AFDL tag. */
  framesWithoutDuration = 0;
  /** Phase 2 (Q4): frames carrying two or more duration tags (the last one wins). */
  framesWithSeveralDurations = 0;
}

const MAGIC = 'Hantei6DataFile';
const MAX_SLOT = 32;

// ---------------------------------------------------------------------------
// Reader and errors
// ---------------------------------------------------------------------------

class Reader {
  readonly view: DataView;
  readonly bytes: Uint8Array;
  pos: number;
  constructor(buffer: ArrayBuffer, pos: number) {
    this.view = new DataView(buffer);
    this.bytes = new Uint8Array(buffer);
    this.pos = pos;
  }
  get length(): number {
    return this.bytes.length;
  }
  need(n: number): void {
    if (n < 0 || this.pos + n > this.bytes.length) {
      throw new RangeError(`read of ${n} bytes past end of file (length 0x${this.bytes.length.toString(16)})`);
    }
  }
  u32(): number {
    this.need(4);
    const v = this.view.getUint32(this.pos, true);
    this.pos += 4;
    return v;
  }
  i32(): number {
    this.need(4);
    const v = this.view.getInt32(this.pos, true);
    this.pos += 4;
    return v;
  }
  take(n: number): Uint8Array {
    this.need(n);
    const b = this.bytes.subarray(this.pos, this.pos + n);
    this.pos += n;
    return b;
  }
  skip(n: number): void {
    this.need(n);
    this.pos += n;
  }
}

/** Tag as ASCII if printable, else hex (ruling 35). */
function showTag(bytes: Uint8Array, at: number): string {
  const b = bytes.subarray(at, Math.min(at + 4, bytes.length));
  const printable = b.length === 4 && b.every((c) => c >= 0x20 && c <= 0x7e);
  return printable ? String.fromCharCode(...b) : `0x${[...b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

// ---------------------------------------------------------------------------
// Parse context
// ---------------------------------------------------------------------------

/** Where a tag may appear (ha6.md §Structure grammar). */
type Scope = 'top' | 'pattern' | 'frame' | 'af' | 'as' | 'at' | 'ef' | 'if';

/** A box slot record: a rectangle, or a reference to the pattern's inline-box list. */
type SlotRecord = Box | { source: number };

interface OpenPattern {
  id: number;
  name: string;
  hasName: boolean;
  hasItems: boolean;
  frames: Frame[];
  /** Per frame, slot → record in stream order; references are resolved at PEND. */
  frameSlots: Map<number, SlotRecord>[];
  inline: Box[];
}

interface Ctx {
  utf8: boolean;
  stats: Ha6Stats | undefined;
  scopes: Scope[];
  pattern: OpenPattern | null;
  frame: Frame | null;
  /** Duration tags seen in the open frame (phase 2 stats). */
  frameDurations: number;
  frameSlots: Map<number, SlotRecord> | null;
  patterns: Pattern[];
  seenIds: Set<number>;
  slotCount: number;
  ended: boolean;
}

function scope(ctx: Ctx): Scope {
  return ctx.scopes[ctx.scopes.length - 1];
}

// ---------------------------------------------------------------------------
// Tag-handler table (ruling 36)
// ---------------------------------------------------------------------------

/** Argument shape of a skipped tag (ha6.md §Argument table). */
type Shape =
  | { words: number } // n 4-byte words
  | { lenBytes: true } // u32 n, then n bytes
  | { lenWords: true } // u32 n, then n words
  | { fixed: number }; // n bytes

/** A handled tag reads its own arguments and updates the context. */
type Handler = (r: Reader, ctx: Ctx) => void;

interface TagEntry {
  scope: Scope;
  args: Shape | Handler;
}

const TAGS = new Map<string, TagEntry>();

function def(scope: Scope, tags: string[], args: Shape | Handler): void {
  for (const t of tags) {
    if (t.length !== 4) throw new Error(`bad tag in table: ${t}`);
    TAGS.set(t, { scope, args });
  }
}

function skipShape(r: Reader, s: Shape): void {
  if ('words' in s) r.skip(s.words * 4);
  else if ('fixed' in s) r.skip(s.fixed);
  else if ('lenBytes' in s) r.skip(r.u32());
  else {
    const n = r.u32();
    r.skip(n * 4);
  }
}

function itemOfPattern(ctx: Ctx): OpenPattern {
  const p = ctx.pattern!;
  p.hasItems = true;
  return p;
}

function currentFrame(ctx: Ctx): Frame {
  return ctx.frame!;
}

/** PEND: resolve references (ha6.md §Boxes: "at PEND") and keep the pattern if non-empty. */
function finishPattern(ctx: Ctx): void {
  const p = ctx.pattern!;
  const stats = ctx.stats;
  if (stats) stats.slotsEndedByPend++;
  if (p.hasItems) {
    p.frameSlots.forEach((slots, i) => {
      const resolved = new Map<number, Box>();
      for (const slot of [...slots.keys()].sort((a, b) => a - b)) {
        const rec = slots.get(slot)!;
        if (Array.isArray(rec)) {
          resolved.set(slot, rec);
        } else {
          const src = p.inline[rec.source];
          if (!src) {
            throw new Error(
              `box reference in frame ${i}, slot ${slot}: source ${rec.source} ≥ inline-box count ${p.inline.length}`,
            );
          }
          resolved.set(slot, [src[0], src[1], src[2], src[3]]);
        }
      }
      p.frames[i].boxes = resolved;
    });
    ctx.patterns.push({ id: p.id, name: p.name, frames: p.frames });
    if (stats && !p.hasName) stats.nonEmptyWithoutPtt2++;
  }
  ctx.pattern = null;
  ctx.scopes.pop();
}

// top level -----------------------------------------------------------------

// ha6.md §Structure: pattern := "PSTR" u32 id ( "PEND" | pattern-item* "PEND" ). Ruling 29's
// measurement found no slot without PEND, so PSTR and _END are accepted only at top level.
const pstr: Handler = (r, ctx) => {
  const id = r.u32();
  if (ctx.seenIds.has(id)) throw new Error(`repeated pattern id ${id}`);
  ctx.seenIds.add(id);
  if (id >= ctx.slotCount) console.warn(`HA6: pattern id ${id} ≥ header slot count ${ctx.slotCount}`);
  ctx.pattern = { id, name: '', hasName: false, hasItems: false, frames: [], frameSlots: [], inline: [] };
  ctx.scopes.push('pattern');
};
const end: Handler = (_r, ctx) => {
  ctx.ended = true;
};
def('top', ['PSTR'], pstr);
def('top', ['_END'], end);

// pattern -------------------------------------------------------------------

def('pattern', ['PEND'], (_r, ctx) => finishPattern(ctx));
def('pattern', ['PTT2'], (r, ctx) => {
  const p = itemOfPattern(ctx);
  p.name = decodeName(r.take(r.u32()), ctx.utf8);
  p.hasName = true;
});
def('pattern', ['PTCN', 'PDS2'], { lenBytes: true });
def('pattern', ['PTIT'], { fixed: 32 }); // ruling 30: skipped, not a name
def('pattern', ['PLVL', 'PFLG', 'PUPS', 'PDST', 'PSTS'], { words: 1 });
def('pattern', ['FSTR'], (_r, ctx) => {
  const p = itemOfPattern(ctx);
  const f: Frame = { spriteId: -1, usePat: 0, offsetX: 0, offsetY: 0, boxes: new Map() };
  const slots = new Map<number, SlotRecord>();
  p.frames.push(f);
  p.frameSlots.push(slots);
  ctx.frame = f;
  ctx.frameDurations = 0;
  ctx.frameSlots = slots;
  ctx.scopes.push('frame');
});

// frame ---------------------------------------------------------------------

def('frame', ['FEND'], (_r, ctx) => {
  if (ctx.stats) {
    if (ctx.frameDurations === 0) ctx.stats.framesWithoutDuration++;
    else if (ctx.frameDurations > 1) ctx.stats.framesWithSeveralDurations++;
  }
  ctx.frame = null;
  ctx.frameSlots = null;
  ctx.scopes.pop();
});

function setSlot(ctx: Ctx, tag: string, slot: number, rec: SlotRecord): void {
  if (slot > MAX_SLOT) throw new Error(`${tag}: box slot ${slot} > ${MAX_SLOT}`);
  ctx.frameSlots!.set(slot, rec); // later record for the same slot wins (ruling 33)
}

function inlineBox(shift: number, tag: string): Handler {
  return (r, ctx) => {
    const slot = r.u32() + shift;
    const box: Box = [r.i32(), r.i32(), r.i32(), r.i32()];
    ctx.pattern!.inline.push(box);
    if (ctx.stats) ctx.stats.inlineBoxes++;
    setSlot(ctx, tag, slot, box);
  };
}
function boxRef(shift: number, tag: string): Handler {
  return (r, ctx) => {
    const slot = r.u32() + shift;
    const source = r.u32();
    if (ctx.stats) ctx.stats.boxReferences++;
    setSlot(ctx, tag, slot, { source });
  };
}
def('frame', ['HRNM'], inlineBox(0, 'HRNM'));
def('frame', ['HRAT'], inlineBox(25, 'HRAT'));
def('frame', ['HRNS'], boxRef(0, 'HRNS'));
def('frame', ['HRAS'], boxRef(25, 'HRAS'));
def('frame', ['FSNA', 'FSNH', 'FSNE', 'FSNI', 'ASSM'], { words: 1 });

function opener(inner: Scope, words: number): Handler {
  return (r, ctx) => {
    r.skip(words * 4);
    ctx.scopes.push(inner);
  };
}
function closer(): Handler {
  return (_r, ctx) => {
    ctx.scopes.pop();
  };
}
def('frame', ['AFST'], opener('af', 0));
def('frame', ['ASST'], opener('as', 0));
def('frame', ['ATST'], opener('at', 0));
def('frame', ['EFST'], opener('ef', 1));
def('frame', ['IFST'], opener('if', 1));

// AF block ------------------------------------------------------------------

def('af', ['AFED'], closer());
def('af', ['AFGP'], (r, ctx) => {
  const f = currentFrame(ctx);
  f.usePat = r.i32();
  f.spriteId = r.i32();
});
def('af', ['AFOF'], (r, ctx) => {
  const f = currentFrame(ctx);
  f.offsetX = r.i32();
  f.offsetY = r.i32();
});
// ha6.md §Frame offset: 7 8 9 → 7, 8, 9; X → 10; 1 2 3 → 11, 12, 13. Last offset tag wins (ruling 32).
const AFY_VALUES: Record<string, number> = { '7': 7, '8': 8, '9': 9, X: 10, '1': 11, '2': 12, '3': 13 };
for (const c of ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'X']) {
  def('af', [`AFY${c}`], (_r, ctx) => {
    const v = AFY_VALUES[c];
    // AFY0 and AFY4–AFY6 never occur and ha6.md gives them no value.
    if (v === undefined) throw new Error(`AFY${c} has no documented offset value`);
    const f = currentFrame(ctx);
    f.offsetX = 0;
    f.offsetY = v;
  });
}
// ha6.md §Argument table: AFD0–AFD9 carry no argument (digit = duration); AFDL has one word
// (duration, long form). Phase 2 keeps the value; a later duration tag in the frame wins.
function setDuration(ctx: Ctx, v: number): void {
  currentFrame(ctx).duration = v;
  ctx.frameDurations++;
}
for (let d = 0; d <= 9; d++) def('af', [`AFD${d}`], (_r, ctx) => setDuration(ctx, d));
def('af', ['AFDL'], (r, ctx) => setDuration(ctx, r.i32()));
def('af', ['AFF1', 'AFF2'], { words: 0 });
def('af', ['AFFL', 'AFFE', 'AFAX', 'AFAY', 'AFAZ'], { words: 1 });
def('af', ['AFJP', 'AFJC', 'AFHK', 'AFPR', 'AFCT', 'AFLP', 'AFRT', 'AFPA', 'AFPL', 'AFID', 'AFJH'], { words: 1 });
def('af', ['AFAL', 'AFZM', 'AFTN'], { words: 2 });
def('af', ['AFRG', 'AFGX'], { words: 3 });

// AS block ------------------------------------------------------------------

def('as', ['ASED'], closer());
def('as', ['ASV0'], { words: 5 });
def('as', ['AST0'], { words: 7 });
def('as', ['ASVX', 'ASS1', 'ASS2'], { words: 0 });
def('as', ['ASMV', 'ASCN', 'ASCS', 'ASCT', 'ASCF', 'ASMX', 'ASAA', 'ASYS', 'ASF0', 'ASF1'], { words: 1 });

// AT block ------------------------------------------------------------------

def('at', ['ATED'], closer());
def('at', ['ATV2'], { words: 14 });
def('at', ['ATGV', 'ATHV'], { lenWords: true });
def('at', ['ATVV', 'ATHE'], { words: 2 });
def('at', ['ATC0'], { words: 3 });
def(
  'at',
  ['ATGD', 'ATHS', 'ATHT', 'ATHH', 'ATF1', 'ATAT', 'ATAM', 'ATCA', 'ATKK', 'ATNG', 'ATUH', 'ATBT', 'ATSN', 'ATSU', 'ATSP', 'ATSA', 'ATSH', 'ATGN'],
  { words: 1 },
);

// EF / IF blocks ------------------------------------------------------------

def('ef', ['EFED'], closer());
def('ef', ['EFTP', 'EFNO'], { words: 1 });
def('ef', ['EFPR'], { lenWords: true });
def('if', ['IFED'], closer());
def('if', ['IFTP'], { words: 1 });
def('if', ['IFPR'], { lenWords: true });

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

export function parseHa6(buffer: ArrayBuffer, stats?: Ha6Stats): CharacterData {
  const r = new Reader(buffer, 0);
  if (r.length < 0x28) throw new Error(`HA6 too short: ${r.length} bytes`);
  for (let i = 0; i < MAGIC.length; i++) {
    if (r.bytes[i] !== MAGIC.charCodeAt(i)) throw new Error('HA6: missing "Hantei6DataFile" signature');
  }
  if (showTag(r.bytes, 0x20) !== '_STR') throw new Error(`HA6: expected "_STR" at 0x20, got ${showTag(r.bytes, 0x20)}`);
  const ctx: Ctx = {
    utf8: r.bytes[0x1f] === 0xff,
    stats,
    scopes: ['top'],
    pattern: null,
    frame: null,
    frameDurations: 0,
    frameSlots: null,
    patterns: [],
    seenIds: new Set(),
    slotCount: r.view.getUint32(0x24, true),
    ended: false,
  };
  r.pos = 0x28;

  while (!ctx.ended) {
    const at = r.pos;
    let tag = '';
    try {
      if (at + 4 > r.length) throw new RangeError('end of file before "_END"');
      tag = showTag(r.bytes, at);
      r.pos += 4;
      const entry = TAGS.get(tag);
      if (!entry) throw new Error('unknown tag');
      if (stats) stats.tagCounts[tag] = (stats.tagCounts[tag] ?? 0) + 1;
      const here = scope(ctx);
      if (entry.scope !== here) throw new Error(`tag not allowed in ${here} scope (belongs to ${entry.scope})`);
      if (typeof entry.args === 'function') entry.args(r, ctx);
      else {
        if (here === 'pattern') ctx.pattern!.hasItems = true;
        skipShape(r, entry.args);
      }
    } catch (e) {
      const where = ctx.pattern ? `, pattern ${ctx.pattern.id}` : '';
      const what = tag ? `tag ${tag}` : 'tag';
      throw new Error(`HA6 parse error at 0x${at.toString(16)} (${what}${where}): ${(e as Error).message}`);
    }
  }
  if (r.pos !== r.length) {
    throw new Error(`HA6 parse error: ${r.length - r.pos} bytes after "_END" at 0x${r.pos.toString(16)}`);
  }
  ctx.patterns.sort((a, b) => a.id - b.id);
  return { patterns: ctx.patterns };
}
