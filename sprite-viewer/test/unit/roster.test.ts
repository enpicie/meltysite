// Phase 2 acceptance 1 (docs/design/phase-2-poc.md §Test plan 1, §Model: Roster, Moons,
// Graphics for a manifest; R3, R4, D3–D8): roster building from synthetic file names.
import { describe, expect, it } from 'vitest';
import type { Manifest } from '../../src/formats/manifest';
import { buildRoster, defaultMoon, findEntry, moonLabel, resolveFiles, resolveName } from '../../src/data/roster';

const MAIN3 = (b: string) => [`${b}_0.txt`, `${b}_1.txt`, `${b}_2.txt`];

describe('buildRoster (R3)', () => {
  it('groups bases with all of 0/1/2 as main; _8/_9-only and _0-only as special', () => {
    const r = buildRoster([...MAIN3('akiha'), 'b_akiha_8.txt', 'b_aoko_9.txt', 'hermes_0.txt']);
    expect(r.main.map((e) => e.key)).toEqual(['akiha']);
    expect(r.special.map((e) => e.key)).toEqual(['b_akiha', 'b_aoko', 'hermes']);
    expect(r.special.every((e) => e.group === 'special')).toBe(true);
    expect(r.main[0].group).toBe('main');
  });

  it('a base with only 0 and 1 is special', () => {
    const r = buildRoster(['x_0.txt', 'x_1.txt']);
    expect(r.main).toEqual([]);
    expect(r.special.map((e) => e.key)).toEqual(['x']);
  });

  it('extra variants are sorted by index (0, 1, 2, 9) and keep their manifest names', () => {
    const r = buildRoster(['ries_9.txt', 'ries_2.txt', 'ries_0.txt', 'ries_1.txt']);
    expect(r.main[0].variants).toEqual([
      { index: 0, manifest: 'ries_0.txt' },
      { index: 1, manifest: 'ries_1.txt' },
      { index: 2, manifest: 'ries_2.txt' },
      { index: 9, manifest: 'ries_9.txt' },
    ]);
  });

  it('excludes _N_c.txt command lists, *_SeList.txt, <base>.txt, _type.txt and non-.txt names', () => {
    const r = buildRoster([
      ...MAIN3('akiha'),
      'akiha_0_c.txt',
      'akiha_1_c.txt',
      'akiha_SeList.txt',
      'akiha.txt',
      '_type.txt',
      'effect.txt',
      'VectorList.txt',
      'akiha.HA6',
      'akiha_0.HA6',
      'akiha.cg',
      'akiha_0.pal',
    ]);
    expect(r.main.map((e) => e.key)).toEqual(['akiha']);
    expect(r.main[0].variants.map((v) => v.manifest)).toEqual(MAIN3('akiha'));
    expect(r.special).toEqual([]);
  });

  it('merges bases case-insensitively (Hermes_0.txt + hermes_1.txt → one entry)', () => {
    const r = buildRoster(['Hermes_0.txt', 'hermes_1.txt']);
    expect(r.special).toHaveLength(1);
    expect(r.special[0].key).toBe('hermes');
    expect(r.special[0].variants.map((v) => v.index)).toEqual([0, 1]);
  });

  it('display is the base as written in the lowest-index manifest name, untidied (D4)', () => {
    expect(buildRoster(['hermes_1.txt', 'Hermes_0.txt']).special[0].display).toBe('Hermes');
    expect(buildRoster([...MAIN3('m_hisui_p')]).main[0].display).toBe('m_hisui_p');
    expect(buildRoster([...MAIN3('p_arc_D'), 'p_arc_D_9.txt']).main[0].display).toBe('p_arc_D');
  });

  it('a case-variant duplicate of the same index keeps the first listed', () => {
    const r = buildRoster(['akiha_0.txt', 'AKIHA_0.txt']);
    expect(r.special[0].variants).toEqual([{ index: 0, manifest: 'akiha_0.txt' }]);
  });

  it('sorts both groups by key', () => {
    const r = buildRoster([...MAIN3('ryougi'), ...MAIN3('akiha'), ...MAIN3('Neco'), 'b_wlen_9.txt', 'b_arc_9.txt']);
    expect(r.main.map((e) => e.key)).toEqual(['akiha', 'neco', 'ryougi']);
    expect(r.special.map((e) => e.key)).toEqual(['b_arc', 'b_wlen']);
  });

  it('an empty listing gives an empty roster', () => {
    expect(buildRoster([])).toEqual({ main: [], special: [] });
  });

  it('findEntry looks up either group case-insensitively', () => {
    const r = buildRoster([...MAIN3('akiha'), 'g_akiha_9.txt']);
    expect(findEntry(r, 'AKIHA')?.key).toBe('akiha');
    expect(findEntry(r, 'g_akiha')?.group).toBe('special');
    expect(findEntry(r, 'nobody')).toBeUndefined();
  });
});

describe('moons (R4, D6, D7)', () => {
  it('labels 0/1/2 Crescent/Full/Half and other indices by number', () => {
    expect([0, 1, 2, 8, 9].map(moonLabel)).toEqual(['Crescent', 'Full', 'Half', '8', '9']);
  });

  it('defaults to 0 when present, else the lowest index', () => {
    const r = buildRoster([...MAIN3('akiha'), 'b_akiha_8.txt', 'x_9.txt', 'x_2.txt']);
    expect(defaultMoon(findEntry(r, 'akiha')!)).toBe(0);
    expect(defaultMoon(findEntry(r, 'b_akiha')!)).toBe(8);
    expect(defaultMoon(findEntry(r, 'x')!)).toBe(2);
  });
});

const manifest = (over: Partial<Manifest>): Manifest => ({
  projectName: '',
  dataFiles: [],
  cgFiles: [],
  patFiles: [],
  warnings: [],
  ...over,
});

describe('resolveFiles (§Graphics for a manifest, D8)', () => {
  const names = ['akiha.HA6', 'akiha_r.HA6', 'akiha_0.HA6', 'akiha_0_r.HA6', 'akiha.cg', 'akiha.pal', 'hermes.pal', 'Hermes.HA6', 'hermes.cg'];

  it('resolves layers and CG case-insensitively, in manifest order, to the listed spelling', () => {
    const r = resolveFiles(
      manifest({ dataFiles: ['AKIHA.ha6', 'akiha_r.HA6', 'akiha_0.HA6', 'akiha_0_R.HA6'], cgFiles: ['akiha.CG'] }),
      'akiha',
      names,
    );
    expect(r).toEqual({ layers: ['akiha.HA6', 'akiha_r.HA6', 'akiha_0.HA6', 'akiha_0_r.HA6'], cg: 'akiha.cg', pal: 'akiha.pal', missing: [] });
  });

  it('palette: <base>.pal first, then <CG stem>.pal (b_hermes_9 → hermes.pal)', () => {
    const r = resolveFiles(manifest({ dataFiles: ['Hermes.HA6'], cgFiles: ['Hermes.CG'] }), 'b_hermes', names);
    expect(r.pal).toBe('hermes.pal');
    expect(r.missing).toEqual([]);
    const both = resolveFiles(manifest({ dataFiles: ['akiha.HA6'], cgFiles: ['hermes.CG'] }), 'akiha', names);
    expect(both.pal).toBe('akiha.pal');
  });

  it('no CG entry gives cg = pal = null and nothing missing (.pat-only, D17)', () => {
    const r = resolveFiles(manifest({ dataFiles: ['akiha.HA6'] }), 'g_akiha', names);
    expect(r).toEqual({ layers: ['akiha.HA6'], cg: null, pal: null, missing: [] });
  });

  it('reports every missing name: layers, CG and palette', () => {
    const r = resolveFiles(manifest({ dataFiles: ['akiha.HA6', 'nope.HA6'], cgFiles: ['gone.CG'] }), 'zz', names);
    expect(r.layers).toEqual(['akiha.HA6']);
    expect(r.cg).toBeNull();
    expect(r.missing).toEqual(['nope.HA6', 'gone.CG', 'zz.pal']);
  });

  it('a non-basename entry never resolves, even if its last part exists', () => {
    expect(resolveName(names, '..\\akiha.HA6')).toBeUndefined();
    const r = resolveFiles(manifest({ dataFiles: ['..¥akiha.HA6'] }), 'akiha', names);
    expect(r.missing).toEqual(['..¥akiha.HA6']);
  });
});
