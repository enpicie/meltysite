// Acceptance 1 (docs/design/phase-1.md §Acceptance): HA6 parser on synthetic buffers.
// Format reference: docs/formats/ha6.md. Rulings: docs/checks/phase-1-s1-rulings.md 28–37.
import { describe, expect, it } from 'vitest';
import { Ha6Stats, parseHa6, type CharacterData, type Frame, type Pattern, type Box } from '../../src/formats/ha6';
import { buildHa6, padded, type Rect } from '../helpers/builders';

/** The message of the error `f` throws (fails the test if it doesn't throw). */
function thrownMessage(f: () => unknown): string {
  try {
    f();
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error('expected a throw');
}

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
    // S2-1 (ruling 35): the message also holds the byte offset in hex and the current pattern id.
    const msg = thrownMessage(() => parseHa6(buf));
    expect(msg).toMatch(/0x[0-9a-f]+/i);
    expect(msg).toMatch(/pattern\D{0,3}0\b/i);
    // The same buffer with pattern id 777, so the id is not confused with a 0 elsewhere in the message.
    const buf777 = buildHa6((w) => {
      w.pstr(777).fstr().tag('ZZZZ').u32(0).fend().pend();
    });
    expect(thrownMessage(() => parseHa6(buf777))).toMatch(/\b777\b/);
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

describe('HA6 end of stream (ha6.md §Structure; ruling 34; S2-16: makes Acceptance 2 "parses to exactly its end" falsifiable)', () => {
  const ok = buildHa6((w) => {
    w.pstr(0).fstr().box('HRNM', 0, A).fend().pend();
  });
  const withTail = (tail: number[]) => new Uint8Array([...new Uint8Array(ok), ...tail]).buffer;

  it('bytes after _END are an error', () => {
    expect(() => parseHa6(ok)).not.toThrow(); // baseline: the same stream without the tail parses
    expect(() => parseHa6(withTail([0x00]))).toThrow();
    // A well-formed pattern after _END must not be parsed as more data.
    const pattern1 = [...'PSTR'].map((c) => c.charCodeAt(0)).concat([1, 0, 0, 0], [...'PEND'].map((c) => c.charCodeAt(0)));
    expect(() => parseHa6(withTail(pattern1))).toThrow();
  });

  it('a stream that reaches end of file without _END is an error', () => {
    expect(() => parseHa6(ok.slice(0, ok.byteLength - 4))).toThrow(); // "_END" cut off after PEND
  });
});

describe('HA6 stats counters (rulings 29, 30, 37; S2-17: makes the Acceptance 2 counts falsifiable)', () => {
  it('counts slot terminations, unnamed non-empty patterns, inline boxes and references exactly', () => {
    const stats = new Ha6Stats();
    const cd = parseHa6(
      buildHa6((w) => {
        w.pstr(0).pend(); // empty, ended by PEND
        w.pstr(1).lenBytes('PTT2', padded([0x41], 32));
        w.fstr().box('HRNM', 0, A).box('HRAT', 1, B).ref('HRNS', 2, 0).fend().pend(); // named
        w.pstr(2).pend(); // empty
        w.pstr(3).fstr().box('HRNM', 0, C).ref('HRAS', 0, 0).ref('HRNS', 1, 0).fend().pend(); // no PTT2
        w.pstr(4).pend(); // empty
      }),
      stats,
    );
    expect(cd.patterns.map((p) => p.id)).toEqual([1, 3]);
    expect(stats.tagCounts.PSTR).toBe(5);
    expect(stats.tagCounts.PEND).toBe(5);
    expect(stats.slotsEndedByPend).toBe(5);
    // Ruling 29 step 2 removed the implicit branch (measured 0 implicit ends), so none here.
    expect(stats.slotsEndedImplicitly).toBe(0);
    expect(stats.nonEmptyWithoutPtt2).toBe(1);
    expect(stats.inlineBoxes).toBe(3); // HRNM + HRAT + HRNM
    expect(stats.boxReferences).toBe(3); // HRNS + HRAS + HRNS
  });
});

describe('HA6 slot terminations not kept by ruling 29 step 2 (S2-18)', () => {
  // Measured: every one of the 272000 slots ends with PEND, so only the grammar form is accepted.
  it('a slot holding pattern-items that ends at the next PSTR without PEND is an error', () => {
    const buf = buildHa6((w) => {
      w.pstr(0).fstr().box('HRNM', 0, A).fend(); // no PEND
      w.pstr(1).pend();
    });
    expect(() => parseHa6(buf)).toThrow();
  });

  it('a slot holding pattern-items that ends at _END without PEND is an error', () => {
    const buf = buildHa6((w) => {
      w.pstr(0).lenBytes('PTT2', padded([0x41], 32)); // no PEND before _END
    });
    expect(() => parseHa6(buf)).toThrow();
  });

  it('an empty slot ended implicitly (PSTR id directly followed by PSTR or _END) is an error', () => {
    expect(() =>
      parseHa6(
        buildHa6((w) => {
          w.pstr(0).pstr(1).pend();
        }),
      ),
    ).toThrow();
    expect(() =>
      parseHa6(
        buildHa6((w) => {
          w.pstr(0).pend().pstr(1);
        }),
      ),
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// S5 tests (docs/checks/phase-1-test-spec.md, "Tests to write now"; ruling 57 as amended for S5).
// ---------------------------------------------------------------------------

/** A header plus `body` with no "_END": the file ends exactly where `body` stops writing. */
function truncatedHa6(body: Parameters<typeof buildHa6>[0]): ArrayBuffer {
  const full = buildHa6(body);
  return full.slice(0, full.byteLength - 4);
}

describe('S5 T1 (F3): truncated HA6 ends in an error (ha6.md §Tag stream; ruling 34)', () => {
  it('T1a (F3): a frame whose HRNM has only 2 of its 5 argument words before EOF throws an Error naming HRNM and the pattern id', () => {
    const buf = truncatedHa6((w) => {
      w.pstr(0).fstr().box('HRNM', 0, A).fend().pend(); // a valid pattern first
      w.pstr(321).fstr().tag('HRNM').u32(0).i32(-8); // 2 of 5 words, then EOF
    });
    let thrown: unknown;
    try {
      parseHa6(buf);
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(Error);
    const msg = (thrown as Error).message;
    expect(msg).toContain('HRNM');
    expect(msg).toMatch(/\b321\b/);
  });

  it('T1b (F3): a valid stream that ends 2 bytes into a tag (no _END) throws an Error', () => {
    const full = buildHa6((w) => {
      w.pstr(0).fstr().afst().afgp(0, 1).afed().box('HRNM', 0, A).fend().pend();
    });
    const buf = full.slice(0, full.byteLength - 2); // "_E" only: 2 bytes into the _END tag
    expect(() => parseHa6(buf)).toThrow(Error);
  });
});

describe('S5 T2 (F4): a huge length prefix ends in an error, not an allocation or a hang (ha6.md §Argument table)', () => {
  it('T2a (F4): PTCN with n = 0xFFFFFFFF and no further bytes throws an Error naming PTCN', () => {
    const buf = truncatedHa6((w) => {
      w.pstr(4).tag('PTCN').u32(0xffffffff);
    });
    let thrown: unknown;
    try {
      parseHa6(buf);
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as Error).message).toContain('PTCN');
  });

  it("T2b (F4): ATGV with n = 0x40000000 inside a frame's ATST block and no further bytes throws an Error naming ATGV", () => {
    const buf = truncatedHa6((w) => {
      w.pstr(4).fstr().tag('ATST').tag('ATGV').u32(0x40000000);
    });
    let thrown: unknown;
    try {
      parseHa6(buf);
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as Error).message).toContain('ATGV');
  });
});

// Phase 2 (docs/design/phase-2-poc.md §Duration and playback; test plan 1): the parser keeps the
// duration tags it used to skip. ha6.md §Argument table: AFD0–AFD9 take no argument (digit =
// duration), AFDL takes one word (duration, long form).
describe('Phase 2: frame duration (ha6.md §Argument table AFD0–AFD9, AFDL)', () => {
  it('AFD1–AFD9 set duration to the digit; AFD0 sets 0', () => {
    const buf = buildHa6((w) => {
      w.pstr(0);
      for (let d = 0; d <= 9; d++) w.fstr().afst().afgp(0, d).tag(`AFD${d}`).afed().fend();
      w.pend();
    });
    expect(pattern(parseHa6(buf), 0).frames.map((f) => f.duration)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('AFDL n sets duration to n (one i32 word)', () => {
    const buf = buildHa6((w) => {
      w.pstr(0).fstr().afst().afgp(0, 1).tag('AFDL').i32(37).afed().fend().pend();
    });
    expect(pattern(parseHa6(buf), 0).frames[0].duration).toBe(37);
  });

  it('a frame with no duration tag has duration undefined and is counted', () => {
    const buf = buildHa6((w) => {
      w.pstr(0).fstr().afst().afgp(0, 1).afed().fend();
      w.fstr().afst().afgp(0, 2).tag('AFD3').afed().fend().pend();
    });
    const stats = new Ha6Stats();
    const frames = pattern(parseHa6(buf, stats), 0).frames;
    expect(frames[0].duration).toBeUndefined();
    expect(frames[1].duration).toBe(3);
    expect(stats.framesWithoutDuration).toBe(1);
    expect(stats.framesWithSeveralDurations).toBe(0);
  });

  it('two duration tags in one frame: the last wins, and framesWithSeveralDurations counts the frame once', () => {
    const buf = buildHa6((w) => {
      w.pstr(0).fstr().afst().afgp(0, 1).tag('AFD2').tag('AFDL').i32(11).afed().fend();
      w.fstr().afst().afgp(0, 1).tag('AFDL').i32(11).tag('AFD4').tag('AFD5').afed().fend().pend();
    });
    const stats = new Ha6Stats();
    const frames = pattern(parseHa6(buf, stats), 0).frames;
    expect(frames.map((f) => f.duration)).toEqual([11, 5]);
    expect(stats.framesWithSeveralDurations).toBe(2);
    expect(stats.framesWithoutDuration).toBe(0);
  });

  it('a frame without an AF block counts as without duration', () => {
    const buf = buildHa6((w) => {
      w.pstr(0).fstr().box('HRNM', 0, A).fend().pend();
    });
    const stats = new Ha6Stats();
    expect(pattern(parseHa6(buf, stats), 0).frames[0].duration).toBeUndefined();
    expect(stats.framesWithoutDuration).toBe(1);
  });

  it('AFDL in an unaligned stream reads its word at the odd offset and the rest of the frame stays intact', () => {
    const buf = buildHa6((w) => {
      // PTT2 with a 3-byte name leaves every later tag 3 bytes off 4-byte alignment.
      w.pstr(0).lenBytes('PTT2', [0x61, 0x62, 0x63]);
      w.fstr().afst().afgp(0, 42).tag('AFDL').i32(260).afof(-5, 9).afed().box('HRNM', 0, A).fend().pend();
    });
    const p = pattern(parseHa6(buf), 0);
    expect(p.name).toBe('abc');
    const f = p.frames[0];
    expect([f.spriteId, f.duration, f.offsetX, f.offsetY]).toEqual([42, 260, -5, 9]);
    expect(boxes(f)).toEqual([[0, A]]);
  });
});
