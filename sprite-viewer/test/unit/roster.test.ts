// Phase 2 acceptance 1 (docs/design/phase-2-poc.md §Test plan 1, §Model: Roster, Moons,
// Graphics for a manifest; R4, D3, D4, D6–D8): roster building from synthetic file names. Since
// 2026-11-26 the hand-edited list (site-shared/characters.ts) decides which bases are shown: listRoster.
import { describe, expect, it } from 'vitest';
import type { Manifest } from '../../src/formats/manifest';
import { CHARACTERS } from 'meltysite-site-shared/characters';
import { buildRoster, defaultMoon, findEntry, listRoster, moonLabel, resolveFiles, resolveName } from '../../src/data/roster';

const MAIN3 = (b: string) => [`${b}_0.txt`, `${b}_1.txt`, `${b}_2.txt`];

describe('buildRoster (D3)', () => {
  it('lists every base with a moon manifest, whatever its moons', () => {
    const r = buildRoster([...MAIN3('akiha'), 'b_akiha_8.txt', 'b_aoko_9.txt', 'hermes_0.txt']);
    expect(r.map((e) => e.key)).toEqual(['akiha', 'b_akiha', 'b_aoko', 'hermes']);
  });

  it('extra variants are sorted by index (0, 1, 2, 9) and keep their manifest names', () => {
    const r = buildRoster(['ries_9.txt', 'ries_2.txt', 'ries_0.txt', 'ries_1.txt']);
    expect(r[0].variants).toEqual([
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
    expect(r.map((e) => e.key)).toEqual(['akiha']);
    expect(r[0].variants.map((v) => v.manifest)).toEqual(MAIN3('akiha'));
  });

  it('merges bases case-insensitively (Hermes_0.txt + hermes_1.txt → one entry)', () => {
    const r = buildRoster(['Hermes_0.txt', 'hermes_1.txt']);
    expect(r).toHaveLength(1);
    expect(r[0].key).toBe('hermes');
    expect(r[0].variants.map((v) => v.index)).toEqual([0, 1]);
  });

  it('base is the base as written in the lowest-index manifest name, untidied (D4)', () => {
    expect(buildRoster(['hermes_1.txt', 'Hermes_0.txt'])[0].base).toBe('Hermes');
    expect(buildRoster([...MAIN3('m_hisui_p')])[0].base).toBe('m_hisui_p');
    expect(buildRoster([...MAIN3('p_arc_D'), 'p_arc_D_9.txt'])[0].base).toBe('p_arc_D');
  });

  it('a case-variant duplicate of the same index keeps the first listed', () => {
    const r = buildRoster(['akiha_0.txt', 'AKIHA_0.txt']);
    expect(r[0].variants).toEqual([{ index: 0, manifest: 'akiha_0.txt' }]);
  });

  it('sorts by key', () => {
    const r = buildRoster([...MAIN3('ryougi'), ...MAIN3('akiha'), ...MAIN3('Neco'), 'b_wlen_9.txt', 'b_arc_9.txt']);
    expect(r.map((e) => e.key)).toEqual(['akiha', 'b_arc', 'b_wlen', 'neco', 'ryougi']);
  });

  it('an empty listing gives an empty roster', () => {
    expect(buildRoster([])).toEqual([]);
  });

  it('findEntry looks up a base case-insensitively', () => {
    const r = buildRoster([...MAIN3('akiha'), 'g_akiha_9.txt']);
    expect(findEntry(r, 'AKIHA')?.key).toBe('akiha');
    expect(findEntry(r, 'G_Akiha')?.key).toBe('g_akiha');
    expect(findEntry(r, 'nobody')).toBeUndefined();
  });
});

// The list decides the roster (2026-11-26). Made-up bases and names only: nothing here depends on
// what site-shared/characters.ts holds.
describe('listRoster: the hand-edited list is the roster', () => {
  const data = buildRoster([...MAIN3('alpha'), ...MAIN3('Beta'), 'boss_0.txt', 'extra_0.txt']);

  it('offers only the listed bases the data has, each under its display name', () => {
    const { characters, missing } = listRoster(data, [
      { base: 'alpha', name: 'Alpha One' },
      { base: 'boss', name: 'The Boss' },
    ]);
    expect(characters.map((c) => [c.key, c.name])).toEqual([
      ['alpha', 'Alpha One'],
      ['boss', 'The Boss'],
    ]);
    expect(characters.some((c) => c.key === 'beta' || c.key === 'extra')).toBe(false); // in the data, not listed
    expect(missing).toEqual([]);
  });

  it('a listed base the data lacks is not offered and is reported, without failing', () => {
    const { characters, missing } = listRoster(data, [
      { base: 'ghost', name: 'Ghost' },
      { base: 'alpha', name: 'Alpha' },
    ]);
    expect(characters.map((c) => c.key)).toEqual(['alpha']);
    expect(missing).toEqual(['ghost']);
  });

  it('matches the base without regard to case, and keeps the data entry (variants, base as written)', () => {
    const { characters } = listRoster(data, [
      { base: 'BETA', name: 'Beta' },
      { base: 'Alpha', name: 'Alpha' },
    ]);
    const beta = characters.find((c) => c.name === 'Beta')!;
    expect(beta.key).toBe('beta');
    expect(beta.base).toBe('Beta');
    expect(beta.variants).toEqual(findEntry(data, 'beta')!.variants);
    expect(characters).toHaveLength(2);
  });

  it('drawnOnly is on only where the line sets it', () => {
    const { characters } = listRoster(data, [
      { base: 'alpha', name: 'A' },
      { base: 'boss', name: 'B', drawnOnly: true },
    ]);
    expect(characters.map((c) => [c.key, c.drawnOnly])).toEqual([
      ['alpha', false],
      ['boss', true],
    ]);
  });

  it('a base listed twice keeps its first line', () => {
    const { characters } = listRoster(data, [
      { base: 'alpha', name: 'First' },
      { base: 'ALPHA', name: 'Second' },
    ]);
    expect(characters.map((c) => c.name)).toEqual(['First']);
  });
});

// The real list, checked for shape only (no name or length is locked in).
describe('site-shared/characters.ts', () => {
  it('has one line per base (case ignored) and a non-empty, trimmed name on each', () => {
    const keys = CHARACTERS.map((c) => c.base.toLowerCase());
    expect(new Set(keys).size).toBe(keys.length);
    for (const c of CHARACTERS) {
      expect(c.base, `base of "${c.name}"`).toMatch(/^[A-Za-z0-9_.-]+$/);
      expect(c.name.trim(), `name of ${c.base}`).toBe(c.name);
      expect(c.name, `name of ${c.base}`).not.toBe('');
    }
  });
});

describe('moons (R4, D7; Crescent, Full and Half only since 2026-11-26)', () => {
  it('labels 0/1/2 Crescent/Full/Half', () => {
    expect(([0, 1, 2] as const).map((i) => moonLabel(i))).toEqual(['Crescent', 'Full', 'Half']);
  });

  it('defaults to 0 when present, else the lowest offered index', () => {
    const { characters } = listRoster(buildRoster([...MAIN3('alpha'), 'x_9.txt', 'x_2.txt', 'x_1.txt']), [
      { base: 'alpha', name: 'A' },
      { base: 'x', name: 'X' },
    ]);
    expect(defaultMoon(findEntry(characters, 'alpha')!)).toBe(0);
    expect(defaultMoon(findEntry(characters, 'x')!)).toBe(1);
  });

  it('a listed character offers only its 0, 1 and 2; one with none of them is not offered', () => {
    const data = buildRoster([...MAIN3('alpha'), 'alpha_9.txt', 'beta_0.txt', 'beta_8.txt', 'boss_9.txt']);
    const { characters, missing } = listRoster(data, [
      { base: 'alpha', name: 'A' },
      { base: 'beta', name: 'B' },
      { base: 'boss', name: 'Boss' },
    ]);
    expect(characters.map((c) => [c.key, c.variants.map((v) => v.index)])).toEqual([
      ['alpha', [0, 1, 2]],
      ['beta', [0]],
    ]);
    expect(missing).toEqual(['boss']);
    expect(findEntry(data, 'alpha')!.variants.map((v) => v.index)).toEqual([0, 1, 2, 9]); // the data entry is untouched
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
