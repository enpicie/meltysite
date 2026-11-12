// Phase 2 acceptance 1 (docs/design/phase-2-poc.md §Test plan 1, §Composition; R5, D1, D2,
// D9, D10, §Moons): layer composition on synthetic CharacterData. No game data.
import { describe, expect, it } from 'vitest';
import { carrySelection, composeLayers } from '../../src/formats/compose';
import type { CharacterData, Frame, Pattern } from '../../src/formats/ha6';
import { parseHa6 } from '../../src/formats/ha6';
import { buildHa6 } from '../helpers/builders';

const frame = (spriteId: number): Frame => ({ spriteId, usePat: 0, offsetX: 0, offsetY: 0, boxes: new Map() });
/** A pattern whose frames carry the given sprite ids (an empty list = a zero-frame stub). */
const pat = (id: number, name: string, sprites: number[]): Pattern => ({ id, name, frames: sprites.map(frame) });
const layer = (name: string, ...patterns: Pattern[]): { name: string; data: CharacterData } => ({ name, data: { patterns } });
const sprites = (p: Pattern | undefined) => p?.frames.map((f) => f.spriteId);

describe('composeLayers (hasFrames rule, D1)', () => {
  it('a later layer with frames overrides the earlier pattern', () => {
    const c = composeLayers([layer('a.HA6', pat(1, 'jab', [12, 13])), layer('a_1.HA6', pat(1, 'jab', [578, 577]))]);
    expect(sprites(c.patterns[0])).toEqual([578, 577]);
    expect(c.patterns[0].layer).toBe(1);
  });

  it('a later zero-frame stub does not override (the literal "non-empty" guess would blank it)', () => {
    const c = composeLayers([layer('a.HA6', pat(0, '立ち', [0, 1, 2])), layer('a_r.HA6', pat(0, '立ち', [])), layer('a_0.HA6', pat(0, '', []))]);
    expect(c.patterns).toHaveLength(1);
    expect(sprites(c.patterns[0])).toEqual([0, 1, 2]);
    expect(c.patterns[0].layer).toBe(0);
    expect(c.patterns[0].name).toBe('立ち');
    expect(c.hiddenEmpty).toBe(0);
  });

  it('a new id in a later layer is added', () => {
    const c = composeLayers([layer('a.HA6', pat(0, 'x', [1])), layer('a_r.HA6', pat(500, 'new', [9]))]);
    expect(c.patterns.map((p) => [p.id, p.layer])).toEqual([
      [0, 0],
      [500, 1],
    ]);
  });

  it('order across 4 layers: base < _r < _N < _N_r, so _N_r beats _N', () => {
    const c = composeLayers([
      layer('akiha.HA6', pat(1, 'A', [12]), pat(2, 'B', [20]), pat(3, 'C', [30])),
      layer('akiha_r.HA6', pat(1, 'A', []), pat(3, 'C', [31])),
      layer('akiha_1.HA6', pat(1, 'A', [600]), pat(2, 'B', [21])),
      layer('akiha_1_r.HA6', pat(1, 'A', [578]), pat(2, 'B', [])),
    ]);
    expect(c.layers).toEqual(['akiha.HA6', 'akiha_r.HA6', 'akiha_1.HA6', 'akiha_1_r.HA6']);
    expect(c.patterns.map((p) => [p.id, p.layer, sprites(p)![0]])).toEqual([
      [1, 3, 578],
      [2, 2, 21],
      [3, 1, 31],
    ]);
  });

  it('borrows the name from the nearest earlier naming layer when the winner has none (D10)', () => {
    const c = composeLayers([
      layer('a.HA6', pat(5, 'first', [1])),
      layer('a_r.HA6', pat(5, 'second', [])),
      layer('a_1.HA6', pat(5, '', [2])),
      layer('a_1_r.HA6', pat(5, 'later stub', [])),
    ]);
    const p = c.patterns[0];
    expect([p.name, p.nameLayer, p.layer]).toEqual(['second', 1, 2]);
  });

  it('a named winner keeps its own name and has no nameLayer; an unnamed id with no earlier name stays ""', () => {
    const c = composeLayers([layer('a.HA6', pat(1, 'own', [1]), pat(2, '', [1])), layer('b.HA6', pat(1, 'mine', [2]))]);
    expect(c.patterns[0].name).toBe('mine');
    expect(c.patterns[0].nameLayer).toBeUndefined();
    expect(c.patterns[1].name).toBe('');
    expect(c.patterns[1].nameLayer).toBeUndefined();
  });

  it('ids whose every layer has 0 frames are dropped and counted in hiddenEmpty (D9)', () => {
    const c = composeLayers([layer('a.HA6', pat(1, 'stub', []), pat(2, 'x', [1])), layer('b.HA6', pat(1, 'stub', []), pat(3, '', []))]);
    expect(c.patterns.map((p) => p.id)).toEqual([2]);
    expect(c.hiddenEmpty).toBe(2);
  });

  it('output is sorted by id whatever the layer order of first appearance', () => {
    const c = composeLayers([layer('a.HA6', pat(40, '', [1]), pat(7, '', [1])), layer('b.HA6', pat(3, '', [1]), pat(100, '', [1]))]);
    expect(c.patterns.map((p) => p.id)).toEqual([3, 7, 40, 100]);
  });

  it('one layer composes to that layer (phase 1 shape)', () => {
    const c = composeLayers([layer('akiha.HA6', pat(0, '立ち', [0]), pat(2, '', [36]))]);
    expect(c.patterns.map((p) => [p.id, p.layer])).toEqual([
      [0, 0],
      [2, 0],
    ]);
    expect(c.hiddenEmpty).toBe(0);
  });

  it('composes parser output: a named zero-frame stub from parseHa6 does not override', () => {
    const base = parseHa6(buildHa6((w) => w.pstr(0).lenBytes('PTT2', [0x61]).fstr().afst().afgp(0, 4).afed().fend().pend()));
    const stub = parseHa6(buildHa6((w) => w.pstr(0).lenBytes('PTT2', [0x61]).pend()));
    expect(stub.patterns[0].frames).toHaveLength(0); // the parser keeps it: it has an item (PTT2)
    const c = composeLayers([
      { name: 'a.HA6', data: base },
      { name: 'a_r.HA6', data: stub },
    ]);
    expect(sprites(c.patterns[0])).toEqual([4]);
  });
});

describe('carrySelection (§Moons: switching keeps pattern id and frame)', () => {
  const list = [pat(0, '', [1, 2, 3]), pat(1, '', [1, 2]), pat(5, '', [1, 2, 3, 4, 5, 6])];

  it('keeps id and frame when both exist', () => {
    expect(carrySelection(list, 5, 4)).toEqual({ index: 2, frame: 4 });
  });

  it('clamps the frame when the new pattern is shorter', () => {
    expect(carrySelection(list, 1, 4)).toEqual({ index: 1, frame: 1 });
  });

  it('falls back to the first pattern at frame 0 when the id is missing', () => {
    expect(carrySelection(list, 99, 3)).toEqual({ index: 0, frame: 0 });
    expect(carrySelection(list, null, 3)).toEqual({ index: 0, frame: 0 });
  });

  it('an empty list gives index -1', () => {
    expect(carrySelection([], 0, 0)).toEqual({ index: -1, frame: 0 });
  });
});
