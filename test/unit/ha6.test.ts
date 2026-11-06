// Acceptance 1 (docs/design/phase-1.md §Acceptance): HA6 parser on synthetic buffers.
// Format reference: docs/formats/ha6.md. Rulings: docs/checks/phase-1-s1-rulings.md 28–37.
import { describe, expect, it } from 'vitest';
import { parseHa6, type CharacterData, type Frame, type Pattern, type Box } from '../../src/formats/ha6';
import { buildHa6, padded, type Rect } from '../helpers/builders';

function pattern(cd: CharacterData, id: number): Pattern {
  const p = cd.patterns.find((q) => q.id === id);
  if (!p) throw new Error(`pattern ${id} missing; have ${cd.patterns.map((q) => q.id).join(',')}`);
  return p;
}

/** Boxes as [slot, rect] sorted by slot, so comparison doesn't depend on Map order. */
function boxes(f: Frame): [number, Box][] {
  return [...f.boxes].sort((a, b) => a[0] - b[0]);
}

const A: Rect = [-8, -91, 12, 0];
const B: Rect = [35, -46, 70, -8];
const C: Rect = [10, -71, 43, -37];
const D: Rect = [-1, -2, 3, 4];

describe('HA6 structure (ha6.md §Structure)', () => {
  it('returns non-empty patterns in ascending id order and leaves `PSTR id PEND` slots out (ruling 28)', () => {
    const buf = buildHa6((w) => {
      w.pstr(0).pend(); // empty slot, grammar form
      w.pstr(1).fstr().afst().afgp(0, 7).afed().fend().pend();
      w.pstr(2).pend(); // empty
      w.pstr(3).fstr().afst().afgp(0, 9).afed().fend().fstr().afst().afgp(0, 10).afed().fend().pend();
    });
    const cd = parseHa6(buf);
    expect(cd.patterns.map((p) => p.id)).toEqual([1, 3]);
    expect(pattern(cd, 1).frames).toHaveLength(1);
    expect(pattern(cd, 3).frames.map((f) => f.spriteId)).toEqual([9, 10]);
  });
});

describe('HA6 sprite and offsets (ha6.md §Sprite, §Frame offset)', () => {
  it('AFGP gives usePat then spriteId; a frame with no offset tag has offset (0, 0)', () => {
    const buf = buildHa6((w) => {
      w.pstr(0).fstr().afst().afgp(0, 1423).afed().fend();
      w.fstr().afst().afgp(1, 5).afed().fend().pend();
    });
    const [f0, f1] = pattern(parseHa6(buf), 0).frames;
    expect([f0.usePat, f0.spriteId, f0.offsetX, f0.offsetY]).toEqual([0, 1423, 0, 0]);
    expect([f1.usePat, f1.spriteId]).toEqual([1, 5]);
  });

  it('AFY mapping: AFY7 AFY8 AFY9 AFYX AFY1 AFY2 AFY3 → offset (0, 7 8 9 10 11 12 13)', () => {
    const order = ['7', '8', '9', 'X', '1', '2', '3'];
    const buf = buildHa6((w) => {
      w.pstr(0);
      for (const c of order) w.fstr().afst().afgp(0, 0).tag(`AFY${c}`).afed().fend();
      w.pend();
    });
    const frames = pattern(parseHa6(buf), 0).frames;
    expect(frames.map((f) => [f.offsetX, f.offsetY])).toEqual([
      [0, 7],
      [0, 8],
      [0, 9],
      [0, 10],
      [0, 11],
      [0, 12],
      [0, 13],
    ]);
  });

  it('AFOF x y sets the offset, signed (ha6.md §Frame offset)', () => {
    const buf = buildHa6((w) => {
      w.pstr(0);
      w.fstr().afst().afgp(0, 89).afof(16, 8).afed().fend();
      w.fstr().afst().afgp(0, 89).afof(-5, -300).afed().fend();
      w.pend();
    });
    const frames = pattern(parseHa6(buf), 0).frames;
    expect(frames.map((f) => [f.offsetX, f.offsetY])).toEqual([
      [16, 8],
      [-5, -300],
    ]);
  });
});

describe('HA6 boxes (ha6.md §Boxes)', () => {
  it('HRNM/HRAT inline boxes; HRAT adds 25 to the slot', () => {
    const buf = buildHa6((w) => {
      w.pstr(0).fstr();
      w.box('HRNM', 0, A).box('HRNM', 1, C).box('HRAT', 0, B).box('HRAT', 7, D);
      w.fend().pend();
    });
    const [f] = pattern(parseHa6(buf), 0).frames;
    expect(boxes(f)).toEqual([
      [0, A],
      [1, C],
      [25, B],
      [32, D],
    ]);
  });

  it('HRNS/HRAS references resolve at PEND against the per-pattern inline list (incl. a forward reference); HRAS adds 25', () => {
    // Inline boxes in file order within the pattern: #0 = A (HRNM), #1 = B (HRAT), #2 = C (HRNM), #3 = D (HRAT).
    // Frame 0's HRNS points at #2, which is only defined in frame 1: resolving immediately
    // would fail, resolving at PEND succeeds (ha6.md §Boxes, "Resolve at PEND anyway").
    const buf = buildHa6((w) => {
      w.pstr(4);
      w.fstr().box('HRNM', 0, A).ref('HRNS', 1, 2).box('HRAT', 0, B).fend();
      w.fstr().box('HRNM', 2, C).ref('HRAS', 1, 1).ref('HRNS', 3, 0).box('HRAT', 5, D).ref('HRAS', 6, 3).fend();
      w.pend();
    });
    const [f0, f1] = pattern(parseHa6(buf), 4).frames;
    expect(boxes(f0)).toEqual([
      [0, A],
      [1, C],
      [25, B],
    ]);
    expect(boxes(f1)).toEqual([
      [2, C],
      [3, A],
      [26, B],
      [30, D],
      [31, D],
    ]);
  });

  it('the inline-box list restarts at 0 for each pattern', () => {
    const buf = buildHa6((w) => {
      w.pstr(0).fstr().box('HRNM', 0, A).fend().pend();
      w.pstr(1).fstr().box('HRNM', 0, C).fend().fstr().ref('HRNS', 1, 0).fend().pend();
    });
    const [, f1] = pattern(parseHa6(buf), 1).frames;
    expect(boxes(f1)).toEqual([[1, C]]);
  });
});

describe('HA6 tag stream alignment (ha6.md §Tag stream)', () => {
  it('a PTCN with an odd length leaves the stream unaligned and later tags still parse (Acceptance 1)', () => {
    // 0x28 + PSTR(8) = 0x30; PTCN tag + u32 + 5 bytes → next tag at 0x3D (≡ 1 mod 4).
    const buf = buildHa6((w) => {
      w.pstr(5).lenBytes('PTCN', [0x61, 0x62, 0x63, 0x64, 0x65]);
      w.fstr().afst().afgp(0, 12).afof(-3, 4).afed().box('HRNM', 0, A).ref('HRAS', 0, 0).fend();
      // Frame 0 is 76 bytes, so the stream is still at ≡ 1 mod 4 here; a 2-byte PTCN
      // (4 + 4 + 2) moves the next tag to ≡ 3 mod 4: still unaligned.
      w.lenBytes('PTCN', [0x7a, 0x7a]);
      w.fstr().afst().afgp(0, 13).tag('AFY8').afed().box('HRAT', 1, B).fend();
      w.pend();
    });
    const [f0, f1] = pattern(parseHa6(buf), 5).frames;
    expect([f0.spriteId, f0.offsetX, f0.offsetY]).toEqual([12, -3, 4]);
    expect(boxes(f0)).toEqual([
      [0, A],
      [25, A],
    ]);
    expect([f1.spriteId, f1.offsetX, f1.offsetY]).toEqual([13, 0, 8]);
    expect(boxes(f1)).toEqual([[26, B]]);
  });

  it('an unknown tag raises an error naming the tag (ha6.md §Tag stream; ruling 35)', () => {
    const buf = buildHa6((w) => {
      w.pstr(0).fstr().tag('ZZZZ').u32(0).fend().pend();
    });
    expect(() => parseHa6(buf)).toThrow(/ZZZZ/);
  });
});

describe('HA6 pattern names (ha6.md §Argument table PTT2; ruling 9, 30)', () => {
  it('decodes a Shift-JIS PTT2 name, NUL-padded, truncated at the first NUL', () => {
    // 立ち = 97 A7 82 BF; ★前ダッシュ = 81 9A 91 4F 83 5F 83 62 83 56 83 85 (ha6.md §Golden values names)
    const tachi = [0x97, 0xa7, 0x82, 0xbf];
    const dash = [0x81, 0x9a, 0x91, 0x4f, 0x83, 0x5f, 0x83, 0x62, 0x83, 0x56, 0x83, 0x85];
    const buf = buildHa6((w) => {
      w.pstr(0).lenBytes('PTT2', padded([...tachi, 0, 0x58, 0x59], 32)).fstr().fend().pend();
      w.pstr(43).lenBytes('PTT2', padded(dash, 32)).fstr().fend().pend();
    });
    const cd = parseHa6(buf);
    expect(pattern(cd, 0).name).toBe('立ち');
    expect(pattern(cd, 43).name).toBe('★前ダッシュ');
  });
});
