// Phase 2 acceptance 1 (docs/design/phase-2-poc.md §Test plan 1, §Model: Roster, Moons,
// Graphics for a manifest; R4, D3, D4, D6–D8): roster building from synthetic file names. Since
// 2026-11-26 the hand-edited list (site-shared/characters.ts) decides which bases are shown: listRoster.
import { describe, expect, it } from 'vitest';
import type { Manifest } from '../../src/formats/manifest';
import { CHARACTERS } from 'meltysite-site-shared/characters';
import { buildRoster, defaultMoon, findEntry, firstCharacter, listRoster, moonLabel, offeredCharacters, resolveFiles, resolveName, servedNames } from '../../src/data/roster';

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

// ---------------------------------------------------------------------------
// 2026-11-27 (dispatch, unlisted data not served): the served set and the first character
// ---------------------------------------------------------------------------

describe('servedNames: only what a listed character reads', () => {
  // alpha: moons 0, 1, 2 and 9; beta shares alpha's .cg and has its own .pal; boss is unlisted.
  const names = [
    'alpha.HA6', 'alpha_0.HA6', 'alpha_1.HA6', 'alpha_2.HA6', 'alpha_9.HA6', 'alpha.cg', 'alpha.pal',
    'alpha_0.txt', 'alpha_1.txt', 'alpha_2.txt', 'alpha_9.txt', 'alpha_SeList.txt',
    'beta.HA6', 'beta.cg', 'beta.pal', 'beta_0.txt',
    'boss.HA6', 'boss.cg', 'boss.pal', 'boss_0.txt',
  ].sort();
  const manifests: Record<string, Manifest> = {
    'alpha_0.txt': manifest({ dataFiles: ['ALPHA.ha6', 'alpha_0.HA6'], cgFiles: ['alpha.CG'] }),
    'alpha_1.txt': manifest({ dataFiles: ['alpha.HA6', 'alpha_1.HA6'], cgFiles: ['alpha.cg'] }),
    'alpha_2.txt': manifest({ dataFiles: ['alpha.HA6', 'alpha_2.HA6'], cgFiles: ['alpha.cg'] }),
    'alpha_9.txt': manifest({ dataFiles: ['alpha.HA6', 'alpha_9.HA6'], cgFiles: ['alpha.cg'] }),
    'beta_0.txt': manifest({ dataFiles: ['beta.HA6'], cgFiles: ['alpha.cg'] }),
    'boss_0.txt': manifest({ dataFiles: ['boss.HA6'], cgFiles: ['boss.cg'] }),
  };
  const read = (n: string) => manifests[n] ?? null;
  const LIST = [
    { base: 'ALPHA', name: 'Alpha' },
    { base: 'beta', name: 'Beta' },
  ];

  it("is each listed character's offered moons' manifests, the layers they name, the .cg and the .pal, by their names in the data", () => {
    expect(servedNames(names, LIST, read)).toEqual(
      ['alpha.HA6', 'alpha.cg', 'alpha.pal', 'alpha_0.HA6', 'alpha_0.txt', 'alpha_1.HA6', 'alpha_1.txt', 'alpha_2.HA6', 'alpha_2.txt', 'beta.HA6', 'beta.pal', 'beta_0.txt'].sort(),
    );
  });

  it("leaves out an unlisted base's files, a moon the viewer doesn't offer, and files no manifest names", () => {
    const served = servedNames(names, LIST, read);
    for (const n of ['boss.HA6', 'boss.cg', 'boss.pal', 'boss_0.txt', 'alpha_9.txt', 'alpha_9.HA6', 'alpha_SeList.txt', 'beta.cg']) expect(served, n).not.toContain(n);
  });

  it('a file two characters read is in it once', () => {
    const served = servedNames(names, LIST, read);
    expect(served.filter((n) => n === 'alpha.cg')).toHaveLength(1);
  });

  it('a commented-out or deleted line serves nothing: the list decides', () => {
    // beta alone still reads alpha's .cg (its manifest names it), and only that of alpha's files
    expect(servedNames(names, [{ base: 'beta', name: 'Beta' }], read)).toEqual(['alpha.cg', 'beta.HA6', 'beta.pal', 'beta_0.txt']);
    expect(servedNames(names, [], read)).toEqual([]);
  });

  it("a manifest that can't be read is served alone, so the page can say what is wrong with it", () => {
    expect(servedNames(names, [{ base: 'beta', name: 'Beta' }], () => null)).toEqual(['beta_0.txt']);
  });

  it('the page finds every file it needs among the served names alone, for the same characters and moons', () => {
    const served = servedNames(names, LIST, read);
    const full = offeredCharacters(names, LIST).characters;
    const fromServed = offeredCharacters(served, LIST).characters;
    expect(fromServed).toEqual(full);
    for (const c of fromServed) {
      for (const v of c.variants) {
        const onServed = resolveFiles(read(v.manifest)!, c.base, served);
        expect(onServed.missing, v.manifest).toEqual([]);
        expect(onServed).toEqual(resolveFiles(read(v.manifest)!, c.base, names));
      }
    }
  });
});

describe('firstCharacter: what the viewer opens first, and ?char', () => {
  const data = buildRoster([...MAIN3('alpha'), ...MAIN3('akiha'), 'ghost_9.txt', ...MAIN3('boss')]);
  const { characters } = listRoster(data, [
    { base: 'alpha', name: 'Alpha' },
    { base: 'akiha', name: 'Akiha' },
    { base: 'ghost', name: 'Ghost' }, // listed, but the data has no offered moon for it
  ]);

  it('no ?char: akiha, without a note', () => {
    expect(firstCharacter(characters, null)).toEqual({ entry: findEntry(characters, 'akiha'), note: null });
  });

  it('a ?char naming an offered character opens it, in any case, without a note', () => {
    expect(firstCharacter(characters, 'ALPHA')).toEqual({ entry: findEntry(characters, 'alpha'), note: null });
  });

  for (const [why, char] of [
    ['unlisted (in the data)', 'boss'],
    ['unknown', 'nosuchthing'],
    ['listed but not in the data', 'ghost'],
    ['not a file base at all', '../etc'],
  ]) {
    it(`a ?char that is ${why} opens the default, with a note naming it`, () => {
      const { entry, note } = firstCharacter(characters, char);
      expect(entry?.key).toBe('akiha');
      expect(note).toContain(`?char=${char}`);
      expect(note).toContain('opening Akiha');
    });
  }

  it('with akiha not offered, the first offered character in list order', () => {
    const { characters: noAkiha } = listRoster(data, [
      { base: 'boss', name: 'Boss' },
      { base: 'alpha', name: 'Alpha' },
    ]);
    expect(firstCharacter(noAkiha, null).entry?.key).toBe('boss');
    expect(firstCharacter(noAkiha, 'nosuchthing').entry?.key).toBe('boss');
  });

  it('nothing offered: no entry', () => {
    expect(firstCharacter([], null)).toEqual({ entry: undefined, note: null });
    expect(firstCharacter([], 'boss').entry).toBeUndefined();
  });
});
