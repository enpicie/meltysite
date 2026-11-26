// Phase 2 data tests: docs/design/phase-2-poc.md §Test plan 2 (contract acceptance 2). Run with
// `npm run test:data`. Every expected value is copied from the doc's §Evidence; a mismatch means
// the doc or the code is wrong, so report it, never adjust it away. With MBAACC_DATA unset every
// test is skipped (phase 1 ruling 56). Game files are only listed and read, never written.
import * as fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildRoster, findEntry, resolveFiles } from '../../src/data/roster';
import { parseCg } from '../../src/formats/cg';
import { composeLayers, type ComposedCharacter } from '../../src/formats/compose';
import { Ha6Stats, parseHa6, type Box, type CharacterData, type Frame } from '../../src/formats/ha6';
import { isBasename, parseManifest, type Manifest } from '../../src/formats/manifest';
import { listByExt, readFile, resolveDataDir } from '../helpers/data';

const dataDir = resolveDataDir();
if (!dataDir) process.stdout.write('MBAACC_DATA is unset; the phase 2 data tests are skipped.\n');

const LONG = 600_000;
/** The dev middleware's name rule (vite.config.ts): names it can serve. */
const SERVABLE = /^[A-Za-z0-9_.\-]+$/;
const MANIFEST_RE = /^(.+)_(\d+)\.txt$/i;

function topLevel(): string[] {
  return fs
    .readdirSync(dataDir, { withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => e.name)
    .sort();
}

const ha6Cache = new Map<string, CharacterData>();
function ha6(name: string): CharacterData {
  let cd = ha6Cache.get(name);
  if (!cd) {
    cd = parseHa6(readFile(dataDir, name));
    ha6Cache.set(name, cd);
  }
  return cd;
}

const cgCountCache = new Map<string, number>();
function imageCount(cg: string): number {
  let n = cgCountCache.get(cg);
  if (n === undefined) {
    n = parseCg(readFile(dataDir, cg)).imageCount;
    cgCountCache.set(cg, n);
  }
  return n;
}

interface Loaded {
  manifest: Manifest;
  files: ReturnType<typeof resolveFiles>;
  composed: ComposedCharacter;
}

/** The page's flow (§Page flow 2) without the worker: manifest → resolve → parse layers → compose. */
function loadMoon(names: string[], manifestName: string, base: string): Loaded {
  const manifest = parseManifest(readFile(dataDir, manifestName));
  const files = resolveFiles(manifest, base, names);
  if (files.missing.length) throw new Error(`${manifestName}: missing ${files.missing.join(', ')}`);
  const composed = composeLayers(files.layers.map((name) => ({ name, data: ha6(name) })));
  return { manifest, files, composed };
}

function frameOf(c: ComposedCharacter, id: number, i: number): Frame {
  const p = c.patterns.find((q) => q.id === id);
  if (!p) throw new Error(`pattern ${id} missing`);
  const f = p.frames[i];
  if (!f) throw new Error(`pattern ${id} has ${p.frames.length} frames, no frame ${i}`);
  return f;
}
const sortedBoxes = (f: Frame): [number, Box][] => [...f.boxes].sort((a, b) => a[0] - b[0]);
const frameTotal = (c: ComposedCharacter) => c.patterns.reduce((n, p) => n + p.frames.length, 0);

describe.skipIf(!dataDir)('Phase 2: manifests (§Evidence a)', () => {
  it('114 top-level manifests; each parses with ≥1 [DataFile] entry; 576 entries; 0 unresolvable; all servable by the dev middleware', () => {
    const names = topLevel();
    const manifests = names.filter((n) => MANIFEST_RE.test(n));
    expect(manifests.length).toBe(114);
    const failures: string[] = [];
    let entries = 0;
    let caseOnly = 0;
    for (const file of manifests) {
      let m: Manifest;
      try {
        m = parseManifest(readFile(dataDir, file));
      } catch (e) {
        failures.push(`${file}: ${(e as Error).message}`);
        continue;
      }
      if (m.dataFiles.length < 1) failures.push(`${file}: no [DataFile] entries`);
      if (m.warnings.length) failures.push(`${file}: warnings ${m.warnings.join('; ')}`);
      for (const want of [...m.dataFiles, ...m.cgFiles, ...m.patFiles]) {
        entries++;
        const exact = names.includes(want);
        const hit = isBasename(want) ? names.find((n) => n.toLowerCase() === want.toLowerCase()) : undefined;
        if (!hit) failures.push(`${file}: unresolvable entry "${want}"`);
        else {
          if (!exact) caseOnly++;
          if (!SERVABLE.test(hit)) failures.push(`${file}: "${hit}" fails the dev middleware name rule`);
        }
      }
    }
    console.log(`[phase 2 a] manifests ${manifests.length} · entries ${entries} · case-insensitive-only matches ${caseOnly}`);
    expect(failures).toEqual([]);
    expect(entries).toBe(576);
    expect(caseOnly).toBe(132);
  });
});

describe.skipIf(!dataDir)('Phase 2: roster (§Evidence b, R3)', () => {
  it('45 bases: 33 with all of 0/1/2, 12 without; g_akiha has no CG', () => {
    const r = buildRoster(topLevel());
    const all3 = (e: (typeof r)[number]) => [0, 1, 2].every((i) => e.variants.some((v) => v.index === i));
    const main = r.filter(all3);
    expect(r.length).toBe(45);
    expect(main.length).toBe(33);
    expect(r.filter((e) => !all3(e)).map((e) => e.key)).toEqual([
      'b_akiha',
      'b_aoko',
      'b_arc',
      'b_hermes',
      'b_kohaku_m',
      'b_m_hisui_p',
      'b_miyako',
      'b_ryougi',
      'b_warakia',
      'b_wlen',
      'g_akiha',
      'hermes',
    ]);
    const g = findEntry(r, 'g_akiha')!;
    expect(g.variants.map((v) => v.index)).toEqual([9]);
    expect(parseManifest(readFile(dataDir, g.variants[0].manifest)).cgFiles).toEqual([]);
    const extras = main.filter((e) => e.variants.length > 3).map((e) => `${e.key}:${e.variants.map((v) => v.index).join(',')}`);
    expect(extras).toEqual(['p_arc:0,1,2,9', 'p_arc_d:0,1,2,9', 'ries:0,1,2,9']);
  });
});

describe.skipIf(!dataDir)('Phase 2: akiha C/F/H (§Evidence c; the demonstration pattern)', () => {
  const expected = {
    0: { ids: 283, withFrames: 270, frames: 4626, p1: [12, 13, 14, 15], p1Layer: 'akiha.HA6' },
    1: { ids: 298, withFrames: 288, frames: 4711, p1: [578, 577, 576, 575], p1Layer: 'akiha_1_r.HA6' },
    2: { ids: 293, withFrames: 282, frames: 4749, p1: [510, 511, 512, 513], p1Layer: 'akiha_2.HA6' },
  } as const;

  for (const moon of [0, 1, 2] as const) {
    it(`akiha_${moon}.txt composes to the measured counts, pattern 1 sprites, and in-range sprite ids`, () => {
      const names = topLevel();
      const { files, composed } = loadMoon(names, `akiha_${moon}.txt`, 'akiha');
      const e = expected[moon];
      expect(composed.layers).toHaveLength(4);
      expect(composed.patterns.length + composed.hiddenEmpty).toBe(e.ids);
      expect(composed.patterns.length).toBe(e.withFrames);
      expect(frameTotal(composed)).toBe(e.frames);
      const p1 = composed.patterns.find((p) => p.id === 1)!;
      expect(p1.frames).toHaveLength(6);
      expect(p1.frames.slice(0, 4).map((f) => f.spriteId)).toEqual(e.p1);
      expect(composed.layers[p1.layer]).toBe(e.p1Layer);
      const count = imageCount(files.cg!);
      let checked = 0;
      let firstBad: string | null = null;
      for (const p of composed.patterns) {
        p.frames.forEach((f, i) => {
          if (f.usePat !== 0 || f.spriteId < 0) return;
          checked++;
          if (firstBad === null && f.spriteId >= count) firstBad = `${p.id}:${i} sprite ${f.spriteId} ≥ ${count}`;
        });
      }
      expect(checked).toBeGreaterThan(0);
      expect(firstBad).toBeNull();
    });
  }

  it('Crescent 0:0, 2:5 and 3:8 equal ha6.md §Golden values (phase 1 promise)', () => {
    const { composed } = loadMoon(topLevel(), 'akiha_0.txt', 'akiha');
    const f0 = frameOf(composed, 0, 0);
    expect([f0.usePat, f0.spriteId, f0.offsetX, f0.offsetY]).toEqual([0, 0, 0, 8]);
    expect(sortedBoxes(f0)).toEqual([
      [0, [-8, -91, 12, 0]],
      [1, [-14, -94, 16, 0]],
    ]);
    const f25 = frameOf(composed, 2, 5);
    expect([f25.usePat, f25.spriteId, f25.offsetX, f25.offsetY]).toEqual([0, 36, 0, 8]);
    expect(sortedBoxes(f25)).toEqual([
      [0, [-8, -91, 12, 0]],
      [1, [-14, -94, 16, 0]],
      [2, [8, -73, 38, 0]],
      [25, [35, -46, 70, -8]],
      [26, [10, -71, 43, -37]],
    ]);
    const f38 = frameOf(composed, 3, 8);
    expect([f38.usePat, f38.spriteId, f38.offsetX, f38.offsetY]).toEqual([0, 89, 16, 8]);
    expect(sortedBoxes(f38)).toEqual([
      [0, [-8, -87, 18, 1]],
      [1, [-4, -83, 25, 1]],
      [2, [3, -73, 57, -35]],
      [3, [18, -38, 42, 1]],
      [25, [41, -77, 75, -44]],
      [26, [8, -64, 53, -22]],
    ]);
  });
});

describe.skipIf(!dataDir)('Phase 2: whole roster composition (§Evidence c)', () => {
  it('every manifest composes; no id with frames in some layer composes to 0 frames; out-of-range sprites only in p_ciel 340 and s_akiha 537', { timeout: LONG }, () => {
    const names = topLevel();
    const roster = buildRoster(names);
    const failures: string[] = [];
    const outOfRange = new Set<string>();
    let manifests = 0;
    for (const entry of roster) {
      for (const v of entry.variants) {
        manifests++;
        let loaded: Loaded;
        try {
          loaded = loadMoon(names, v.manifest, entry.base);
        } catch (e) {
          failures.push(`${v.manifest}: ${(e as Error).message}`);
          continue;
        }
        const { files, composed } = loaded;
        const withFrames = new Set<number>();
        for (const l of files.layers) for (const p of ha6(l).patterns) if (p.frames.length) withFrames.add(p.id);
        const composedIds = new Set(composed.patterns.map((p) => p.id));
        const blanked = [...withFrames].filter((id) => !composedIds.has(id));
        if (blanked.length) failures.push(`${v.manifest}: ${blanked.length} ids with frames compose to 0 frames`);
        if (!files.cg) continue;
        const count = imageCount(files.cg);
        for (const p of composed.patterns) {
          for (const f of p.frames) {
            if (f.usePat === 0 && f.spriteId >= count) outOfRange.add(`${entry.key}_${v.index}:${p.id}`);
          }
        }
      }
    }
    expect(manifests).toBe(114);
    expect(failures).toEqual([]);
    expect([...outOfRange].sort()).toEqual(['p_ciel_0:340', 'p_ciel_1:340', 'p_ciel_2:340', 's_akiha_0:537', 's_akiha_1:537', 's_akiha_2:537']);
  });
});

describe.skipIf(!dataDir)('Phase 2: duration tags (§Evidence e; open question Q4)', () => {
  it('akiha.HA6 per frame: AFD1–AFD9/AFDL counts as measured, 5 frames without a tag, 0 with several', () => {
    const stats = new Ha6Stats();
    const cd = parseHa6(readFile(dataDir, names1('akiha.HA6')), stats);
    const t = stats.tagCounts;
    console.log(
      `[phase 2 e] akiha.HA6: FSTR ${t.FSTR} · without duration ${stats.framesWithoutDuration} · with several ${stats.framesWithSeveralDurations}`,
    );
    expect(t.FSTR).toBe(4388);
    // With no frame carrying two tags, tag occurrences are per-frame counts.
    expect(stats.framesWithSeveralDurations).toBe(0);
    expect(['AFD0', 'AFD1', 'AFD2', 'AFD3', 'AFD4', 'AFD5', 'AFD6', 'AFD7', 'AFD8', 'AFD9', 'AFDL'].map((k) => t[k] ?? 0)).toEqual([
      0, 883, 1299, 1432, 457, 94, 70, 22, 43, 8, 75,
    ]);
    expect(stats.framesWithoutDuration).toBe(5);
    // Cross-check on the parse result itself.
    const frames = cd.patterns.flatMap((p) => p.frames);
    expect(frames.filter((f) => f.duration === undefined)).toHaveLength(5);
  });

  it('Q4 over all 272 .HA6: frames with several duration tags, frames without one (measurement, reported)', { timeout: LONG }, () => {
    const files = listByExt(dataDir, '.ha6');
    expect(files.length).toBe(272);
    let fstr = 0;
    let without = 0;
    let several = 0;
    const severalIn: string[] = [];
    for (const name of files) {
      const s = new Ha6Stats();
      parseHa6(readFile(dataDir, name), s);
      fstr += s.tagCounts.FSTR ?? 0;
      without += s.framesWithoutDuration;
      several += s.framesWithSeveralDurations;
      if (s.framesWithSeveralDurations) severalIn.push(`${name}:${s.framesWithSeveralDurations}`);
    }
    console.log(`[phase 2 Q4] 272 .HA6: FSTR ${fstr} · without a duration tag ${without} · with several ${several}${severalIn.length ? ` (${severalIn.join(' ')})` : ''}`);
    // §Evidence e: FSTR 235583 and FSTR − all duration tags = 1401. With 0 multi-tag frames,
    // "frames without a tag" must equal that difference.
    expect(fstr).toBe(235583);
    expect(several).toBe(0);
    expect(without).toBe(1401);
  });
});

/** The exact on-disk spelling of a top-level name (case-insensitive). */
function names1(want: string): string {
  const hit = topLevel().find((n) => n.toLowerCase() === want.toLowerCase());
  if (!hit) throw new Error(`Not found: ${want}`);
  return hit;
}
