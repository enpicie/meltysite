// Phase 2 (POC) measurements behind docs/design/phase-2-poc.md: (a) manifest format, (b) roster,
// (c) layer composition, (d) moon-mapping evidence, (e) duration tags. Measured with the
// project's own parsers (src/formats/ha6.ts, cg.ts) plus a deliberately generic INI scan, so the
// manifest *format* is observed rather than assumed. Not an acceptance test: it asserts nothing
// and is outside `npm test` (test/unit) and `npm run test:data` (test/data).
// Run on demand:
//   MBAACC_DATA=<extracted data folder> npx vitest run test/diagnostics/phase2-measure.test.ts
// Read-only over MBAACC_DATA: it lists the top level and reads files; it never writes there.
import * as fs from 'node:fs';
import { describe, it } from 'vitest';
import { parseCg } from '../../src/formats/cg';
import { Ha6Stats, parseHa6, type CharacterData, type Pattern } from '../../src/formats/ha6';
import { readFile, resolveDataDir } from '../helpers/data';

const dataDir = resolveDataDir();
if (!dataDir) process.stdout.write('MBAACC_DATA is unset; the phase 2 measurement is skipped.\n');

const out: string[] = [];
const say = (s = ''): void => {
  out.push(s);
};

// ---------------------------------------------------------------------------
// Generic INI scan (measurement only; the product parser is leg B's src/formats/manifest.ts)
// ---------------------------------------------------------------------------

interface IniScan {
  sections: Map<string, Map<string, string>>; // section → key → value (keys trimmed)
  oddities: string[];
}

const sjis = new TextDecoder('shift_jis', { fatal: false });

function scanIni(buf: ArrayBuffer): IniScan {
  const bytes = new Uint8Array(buf);
  const oddities: string[] = [];
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) oddities.push('UTF-8 BOM');
  const text = sjis.decode(bytes);
  if (text.includes('�')) oddities.push('undecodable bytes');
  const crlf = (text.match(/\r\n/g) ?? []).length;
  const lf = (text.match(/\n/g) ?? []).length;
  if (lf && crlf !== lf) oddities.push(`mixed line endings (${crlf} CRLF of ${lf})`);
  if (!lf) oddities.push('single line');
  const sections = new Map<string, Map<string, string>>();
  let cur: Map<string, string> | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const sec = /^\[([^\]]*)\]/.exec(line);
    if (sec) {
      const name = sec[1].trim();
      if (sections.has(name)) oddities.push(`repeated section [${name}]`);
      cur = sections.get(name) ?? new Map();
      sections.set(name, cur);
      continue;
    }
    const eq = line.indexOf('=');
    if (eq < 0) {
      oddities.push(`non key=value line: ${JSON.stringify(line.slice(0, 40))}`);
      continue;
    }
    if (!cur) {
      oddities.push('key before any section');
      continue;
    }
    const key = line.slice(0, eq);
    const value = line.slice(eq + 1);
    if (key !== key.trim()) oddities.push(`whitespace around key ${JSON.stringify(key)}`);
    const k = key.trim();
    if (cur.has(k)) oddities.push(`repeated key ${k}`);
    cur.set(k, value.trim());
  }
  return { sections, oddities };
}

/** The FileNN entries of a section in index order, plus a FileNum check. */
function fileList(scan: IniScan, section: string, oddities: string[]): string[] {
  const s = scan.sections.get(section);
  if (!s) return [];
  const num = Number(s.get('FileNum'));
  const files: string[] = [];
  const keys = [...s.keys()].filter((k) => /^File\d+$/i.test(k));
  for (let i = 0; i < keys.length; i++) {
    const v = s.get(`File${String(i).padStart(2, '0')}`);
    if (v === undefined) oddities.push(`[${section}] File${String(i).padStart(2, '0')} missing (keys ${keys.join(',')})`);
    else files.push(v);
  }
  if (num !== keys.length) oddities.push(`[${section}] FileNum ${s.get('FileNum')} ≠ ${keys.length} FileNN keys`);
  return files;
}

// ---------------------------------------------------------------------------
// Listing and roster (contract R3)
// ---------------------------------------------------------------------------

const MANIFEST_RE = /^(.+)_(\d+)\.txt$/i;

interface Manifest {
  file: string;
  base: string;
  index: number;
  ha6: string[];
  cg: string[];
  pat: string[];
  scan: IniScan;
  oddities: string[];
}

function topLevel(dir: string): string[] {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => e.name)
    .sort();
}

function resolveCi(names: string[], want: string): string | undefined {
  const w = want.toLowerCase();
  return names.find((n) => n.toLowerCase() === w);
}

const ha6Cache = new Map<string, CharacterData>();
function ha6(names: string[], want: string): CharacterData {
  const hit = resolveCi(names, want);
  if (!hit) throw new Error(`not found: ${want}`);
  let cd = ha6Cache.get(hit);
  if (!cd) {
    cd = parseHa6(readFile(dataDir, hit));
    ha6Cache.set(hit, cd);
  }
  return cd;
}

/**
 * Two candidate rules (R5). 'nonEmpty' is the working guess as stated: a later layer overrides an
 * earlier one for every pattern id the parser keeps (any pattern item, so a named stub with 0
 * frames counts). 'hasFrames' overrides only when the later pattern has at least one frame.
 */
type Rule = 'nonEmpty' | 'hasFrames';
function compose(layers: CharacterData[], rule: Rule = 'hasFrames'): Map<number, { pattern: Pattern; layer: number }> {
  const m = new Map<number, { pattern: Pattern; layer: number }>();
  layers.forEach((cd, layer) => {
    for (const p of cd.patterns) {
      if (rule === 'hasFrames' && p.frames.length === 0 && m.has(p.id)) continue;
      m.set(p.id, { pattern: p, layer });
    }
  });
  return m;
}

/** A frame-content fingerprint: sprite ids, offsets and box slots per frame. */
function fingerprint(p: Pattern): string {
  return p.frames
    .map((f) => `${f.usePat}:${f.spriteId}@${f.offsetX},${f.offsetY}[${[...f.boxes.keys()].sort((a, b) => a - b).join(',')}]`)
    .join(' ');
}

const MOON = ['C', 'F', 'H'];

describe.skipIf(!dataDir)('phase 2 measurements', () => {
  it('measures manifests, roster, composition, moon evidence and duration tags', { timeout: 600_000 }, () => {
    const names = topLevel(dataDir);
    say(`# phase 2 measurement — ${names.length} top-level files in MBAACC_DATA`);

    // ---------------- (a) manifest format ----------------
    const manifests: Manifest[] = [];
    for (const file of names) {
      const m = MANIFEST_RE.exec(file);
      if (!m) continue;
      const scan = scanIni(readFile(dataDir, file));
      const oddities = [...scan.oddities];
      manifests.push({
        file,
        base: m[1],
        index: Number(m[2]),
        ha6: fileList(scan, 'DataFile', oddities),
        cg: fileList(scan, 'BmpcutFile', oddities),
        pat: fileList(scan, 'PAniFile', oddities),
        scan,
        oddities,
      });
    }
    const txt = names.filter((n) => /\.txt$/i.test(n));
    say(`\n## (a) manifest format`);
    say(`top-level .txt: ${txt.length}; matching <base>_<N>.txt: ${manifests.length}`);
    const excluded = txt.filter((n) => !MANIFEST_RE.test(n));
    const excludedKinds = {
      command: excluded.filter((n) => /_\d+_c\.txt$/i.test(n)).length,
      seList: excluded.filter((n) => /_SeList\.txt$/i.test(n)).length,
    };
    say(
      `excluded .txt: ${excluded.length} (command lists _N_c ${excludedKinds.command}, *_SeList ${excludedKinds.seList}, other ${
        excluded.length - excludedKinds.command - excludedKinds.seList
      }: ${excluded.filter((n) => !/_\d+_c\.txt$/i.test(n) && !/_SeList\.txt$/i.test(n)).join(' ')})`,
    );
    const sectionKeys = new Map<string, Map<string, number>>();
    const sectionSets = new Map<string, number>();
    for (const m of manifests) {
      const set = [...m.scan.sections.keys()].join(' ');
      sectionSets.set(set, (sectionSets.get(set) ?? 0) + 1);
      for (const [sec, kv] of m.scan.sections) {
        const keys = sectionKeys.get(sec) ?? new Map<string, number>();
        for (const k of kv.keys()) keys.set(k, (keys.get(k) ?? 0) + 1);
        sectionKeys.set(sec, keys);
      }
    }
    for (const [set, n] of sectionSets) say(`section set ×${n}: ${set}`);
    for (const [sec, keys] of sectionKeys) {
      say(`[${sec}] keys: ${[...keys].map(([k, n]) => `${k}×${n}`).join(' ')}`);
    }
    const projNameMismatch = manifests.filter((m) => {
      const pn = m.scan.sections.get('System')?.get('ProjectName');
      return pn !== undefined && pn.toLowerCase() !== m.file.replace(/\.txt$/i, '').toLowerCase();
    });
    say(
      `ProjectName ≠ file stem: ${projNameMismatch.length} (${projNameMismatch
        .map((m) => `${m.file}→${m.scan.sections.get('System')?.get('ProjectName')}`)
        .join(', ')})`,
    );
    const odd = manifests.filter((m) => m.oddities.length);
    say(`manifests with oddities: ${odd.length}`);
    const oddCounts = new Map<string, string[]>();
    for (const m of odd) {
      for (const o of m.oddities) {
        const key = o.replace(/"[^"]*"/g, '"…"');
        oddCounts.set(key, [...(oddCounts.get(key) ?? []), m.file]);
      }
    }
    for (const [o, files] of oddCounts) say(`  ${o} ×${files.length}: ${files.slice(0, 6).join(' ')}${files.length > 6 ? ' …' : ''}`);
    const counts = (k: 'ha6' | 'cg' | 'pat'): string => {
      const h = new Map<number, number>();
      for (const m of manifests) h.set(m[k].length, (h.get(m[k].length) ?? 0) + 1);
      return [...h].sort((a, b) => a[0] - b[0]).map(([n, c]) => `${n}:${c}`).join(' ');
    };
    say(`entries per manifest (count:manifests) — DataFile ${counts('ha6')} · BmpcutFile ${counts('cg')} · PAniFile ${counts('pat')}`);
    // resolution
    let listed = 0;
    let caseOnly = 0;
    const missing: string[] = [];
    for (const m of manifests) {
      for (const f of [...m.ha6, ...m.cg, ...m.pat]) {
        listed++;
        const hit = resolveCi(names, f);
        if (!hit) missing.push(`${m.file}: ${f}`);
        else if (hit !== f) caseOnly++;
      }
    }
    say(`listed file entries: ${listed}; resolve exactly ${listed - caseOnly - missing.length}; case-insensitively only ${caseOnly}; missing ${missing.length}`);
    for (const x of missing) say(`  MISSING ${x}`);
    // palettes: not in the manifest; which name exists?
    let palBase = 0;
    let palCg = 0;
    const palNone: string[] = [];
    for (const m of manifests) {
      const byBase = resolveCi(names, `${m.base}.pal`);
      const cgStem = m.cg[0]?.replace(/\.cg$/i, '');
      const byCg = cgStem ? resolveCi(names, `${cgStem}.pal`) : undefined;
      if (byBase) palBase++;
      if (byCg) palCg++;
      if (!byBase && !byCg) palNone.push(m.file);
      else if (!byBase) say(`  palette only via CG stem: ${m.file} → ${byCg}`);
      else if (byCg && byBase.toLowerCase() !== byCg.toLowerCase()) {
        const x = new Uint8Array(readFile(dataDir, byBase));
        const y = new Uint8Array(readFile(dataDir, byCg));
        let all = x.length === y.length ? 0 : -1;
        let p0 = 0;
        if (all === 0) for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) all++;
        for (let i = 4; i < 4 + 1024 && i < x.length && i < y.length; i++) if (x[i] !== y[i]) p0++;
        say(`  palette base vs CG stem differ: ${m.file}: ${byBase} vs ${byCg} — differing bytes: all ${all}, palette 0 ${p0}`);
      }
    }
    say(`palette <base>.pal exists: ${palBase}/${manifests.length}; <cg stem>.pal exists: ${palCg}/${manifests.length}; neither: ${palNone.join(' ') || 'none'}`);

    // ---------------- (b) roster ----------------
    say(`\n## (b) roster`);
    const byBase = new Map<string, Manifest[]>();
    for (const m of manifests) {
      const k = m.base.toLowerCase();
      byBase.set(k, [...(byBase.get(k) ?? []), m]);
    }
    const main: string[] = [];
    const special: string[] = [];
    for (const [, ms] of [...byBase].sort((a, b) => a[0].localeCompare(b[0]))) {
      ms.sort((a, b) => a.index - b.index);
      const idx = ms.map((m) => m.index);
      const spellings = [...new Set(ms.map((m) => m.base))];
      const pat = ms.every((m) => m.cg.length === 0) ? ' [.pat-only: no BmpcutFile]' : '';
      const row = `${spellings.join('/')} {${idx.join(',')}}${pat}`;
      if ([0, 1, 2].every((i) => idx.includes(i))) main.push(row);
      else special.push(row);
    }
    say(`bases: ${byBase.size} · with all of _0/_1/_2: ${main.length} · specials/bosses/other: ${special.length}`);
    say(`MAIN: ${main.join(' · ')}`);
    say(`SPECIAL: ${special.join(' · ')}`);
    for (const m of manifests) {
      if (m.cg.length > 1 || m.ha6.length === 0) say(`  shape note: ${m.file} DataFile ${m.ha6.length} BmpcutFile ${m.cg.length}`);
    }
    const layerShapes = new Map<string, string[]>();
    for (const m of manifests) {
      const shape = m.ha6
        .map((f) => {
          const stem = f.replace(/\.ha6$/i, '').toLowerCase();
          const b = m.base.toLowerCase();
          if (stem === b) return '<b>';
          if (stem === `${b}_r`) return '<b>_r';
          if (stem === `${b}_${m.index}`) return '<b>_N';
          if (stem === `${b}_${m.index}_r`) return '<b>_N_r';
          return `other(${f})`;
        })
        .join(' + ');
      layerShapes.set(shape, [...(layerShapes.get(shape) ?? []), m.file]);
    }
    say(`DataFile layer shapes:`);
    for (const [s, files] of layerShapes) say(`  ${s} ×${files.length}: ${files.slice(0, 8).join(' ')}${files.length > 8 ? ' …' : ''}`);

    // ---------------- (c) composition ----------------
    say(`\n## (c) layer composition`);
    say(`rules compared: nonEmpty = later layer overrides any id it keeps (the working guess as stated);`);
    say(`                hasFrames = later layer overrides only with a pattern of ≥1 frame (sprite checks below use hasFrames)`);
    const roster = [...byBase.values()].flat();
    let composedOk = 0;
    const compositionProblems: string[] = [];
    const overrideNameAgree = { same: 0, differ: 0 };
    // Rule comparison across the roster.
    let stubPatterns = 0;
    let allPatterns = 0;
    let blankedByNonEmpty = 0; // ids with frames somewhere that nonEmpty composes to 0 frames
    const blankedFiles = new Set<string>();
    let blankedByHasFrames = 0;
    let emptyWinnerName = 0; // hasFrames winner has no name but an earlier layer named the id
    let akihaBlankedExamples: string[] = [];
    for (const m of roster) {
      const layers = m.ha6.map((f) => ha6(names, f));
      for (const cd of layers) {
        allPatterns += cd.patterns.length;
        stubPatterns += cd.patterns.filter((p) => p.frames.length === 0).length;
      }
      const withFrames = new Set(layers.flatMap((cd) => cd.patterns.filter((p) => p.frames.length).map((p) => p.id)));
      const a = compose(layers, 'nonEmpty');
      const b = compose(layers, 'hasFrames');
      for (const id of withFrames) {
        if (a.get(id)!.pattern.frames.length === 0) {
          blankedByNonEmpty++;
          blankedFiles.add(m.file);
          if (m.file === 'akiha_0.txt') akihaBlankedExamples.push(`${id}"${a.get(id)!.pattern.name}"`);
        }
        if (b.get(id)!.pattern.frames.length === 0) blankedByHasFrames++;
        const w = b.get(id)!;
        if (!w.pattern.name && layers.slice(0, w.layer).some((cd) => cd.patterns.find((p) => p.id === id)?.name)) emptyWinnerName++;
      }
    }
    say(`layer patterns kept by the parser across roster manifests (with repeats): ${allPatterns}; of them 0-frame stubs: ${stubPatterns}`);
    say(`ids that have frames in some layer but compose to 0 frames — nonEmpty: ${blankedByNonEmpty} in ${blankedFiles.size} manifests; hasFrames: ${blankedByHasFrames}`);
    akihaBlankedExamples = akihaBlankedExamples.slice(0, 20);
    say(`  e.g. akiha_0.txt under nonEmpty: ${akihaBlankedExamples.join(' ')}`);
    say(`hasFrames winners with an empty name although an earlier layer names the id: ${emptyWinnerName}`);
    // Sizing facts for the viewer: one CG per base across its moons? distinct sprites per pattern?
    const multiCg: string[] = [];
    for (const [, ms] of byBase) {
      const cgs = new Set(ms.map((m) => (m.cg[0] ?? '').toLowerCase()));
      if (cgs.size > 1) multiCg.push(`${ms[0].base}: ${[...cgs].join(' / ')}`);
    }
    say(`bases whose moons list different CGs: ${multiCg.length}${multiCg.length ? ` (${multiCg.join('; ')})` : ''}`);
    let maxDistinct = 0;
    let maxWhere = '';
    let maxFrames = 0;
    let maxFramesWhere = '';
    for (const m of roster) {
      const composed = compose(m.ha6.map((f) => ha6(names, f)));
      for (const { pattern } of composed.values()) {
        const d = new Set(pattern.frames.filter((f) => f.usePat === 0).map((f) => f.spriteId)).size;
        if (d > maxDistinct) [maxDistinct, maxWhere] = [d, `${m.file} pattern ${pattern.id}`];
        if (pattern.frames.length > maxFrames) [maxFrames, maxFramesWhere] = [pattern.frames.length, `${m.file} pattern ${pattern.id}`];
      }
    }
    say(`most distinct .cg sprites in one composed pattern: ${maxDistinct} (${maxWhere}); most frames: ${maxFrames} (${maxFramesWhere})`);
    const cgCount = new Map<string, number>();
    const imageCount = (cgName: string): number => {
      const hit = resolveCi(names, cgName)!;
      let n = cgCount.get(hit);
      if (n === undefined) {
        n = parseCg(readFile(dataDir, hit)).imageCount;
        cgCount.set(hit, n);
      }
      return n;
    };
    for (const m of roster) {
      try {
        const layers = m.ha6.map((f) => ha6(names, f));
        const composed = compose(layers);
        // name agreement on overridden ids
        const seen = new Map<number, string>();
        layers.forEach((cd) => {
          for (const p of cd.patterns) {
            const prev = seen.get(p.id);
            if (prev !== undefined) {
              if (prev === p.name) overrideNameAgree.same++;
              else overrideNameAgree.differ++;
            }
            seen.set(p.id, p.name);
          }
        });
        if (m.cg.length && resolveCi(names, m.cg[0])) {
          const n = imageCount(m.cg[0]);
          let bad = 0;
          let maxId = -1;
          let usePat = 0;
          for (const { pattern } of composed.values()) {
            for (const f of pattern.frames) {
              if (f.usePat !== 0) {
                usePat++;
                continue;
              }
              maxId = Math.max(maxId, f.spriteId);
              if (f.spriteId >= n) bad++;
            }
          }
          if (bad) compositionProblems.push(`${m.file}: ${bad} frames reference sprite ≥ ${n} images (max ${maxId})`);
          else composedOk++;
          if (usePat) say(`  ${m.file}: ${usePat} composed frames use .pat`);
        } else {
          say(`  ${m.file}: no CG to check sprite range (${m.cg.join(',') || 'none listed'})`);
        }
      } catch (e) {
        compositionProblems.push(`${m.file}: ${(e as Error).message}`);
      }
    }
    say(`manifests whose composed sprite ids all fall inside their CG: ${composedOk}/${roster.filter((m) => m.cg.length).length}`);
    for (const p of compositionProblems) say(`  PROBLEM ${p}`);
    say(`overridden ids whose pattern name matches the earlier layer's: ${overrideNameAgree.same}; differs: ${overrideNameAgree.differ}`);

    for (const who of ['akiha', 'arc', 'ciel']) {
      const ms = (byBase.get(who) ?? []).filter((m) => m.index <= 2);
      if (!ms.length) continue;
      say(`\n### ${who}`);
      const composedByMoon: Map<number, { pattern: Pattern; layer: number }>[] = [];
      for (const m of ms) {
        const layers = m.ha6.map((f) => ha6(names, f));
        const ids = layers.map((cd) => new Set(cd.patterns.map((p) => p.id)));
        const parts: string[] = [];
        const union = new Set<number>();
        ids.forEach((s, i) => {
          const overlap = [...s].filter((id) => union.has(id)).length;
          parts.push(`${m.ha6[i]}: ${s.size} ids (${overlap} already defined earlier, ${s.size - overlap} new)`);
          for (const id of s) union.add(id);
        });
        say(`${m.file} [${MOON[m.index]}]: ${parts.join(' | ')} → composed ${union.size}`);
        const show = (i: number): string => {
          const sorted = [...ids[i]].sort((a, b) => a - b);
          return sorted.length > 40 ? `${sorted.slice(0, 40).join(',')},… (${sorted.length})` : sorted.join(',');
        };
        for (let i = 1; i < ids.length; i++) say(`  ${m.ha6[i]} ids: ${show(i)}`);
        composedByMoon[m.index] = compose(layers);
        // Direction check: CG images referenced only by patterns that override an id which already
        // has frames. Under an "earlier layer wins" rule these images would be unreachable.
        const plain = new Set<number>();
        const overriding = new Set<number>();
        const hasFramesSoFar = new Set<number>();
        for (const cd of layers) {
          for (const p of cd.patterns) {
            if (!p.frames.length) continue;
            const target = hasFramesSoFar.has(p.id) ? overriding : plain;
            for (const f of p.frames) if (f.usePat === 0) target.add(f.spriteId);
          }
          for (const p of cd.patterns) if (p.frames.length) hasFramesSoFar.add(p.id);
        }
        const onlyOverriding = [...overriding].filter((s) => !plain.has(s));
        say(`  images referenced only by overriding patterns: ${onlyOverriding.length} (of ${overriding.size} they use; non-overriding patterns use ${plain.size})`);
        const c = composedByMoon[m.index];
        const listed = [...c.values()].filter((x) => x.pattern.frames.length > 0);
        say(
          `  composed (hasFrames): ${c.size} ids, ${listed.length} with ≥1 frame, ${listed.reduce((a, x) => a + x.pattern.frames.length, 0)} frames; from layer ${m.ha6
            .map((l, i) => `${l} ${listed.filter((x) => x.layer === i).length}`)
            .join(', ')}`,
        );
      }
      // per-layer view of a few ids (frames and name in each layer; — = slot empty)
      const allLayers = [...new Set(ms.flatMap((m) => m.ha6))];
      for (const id of [0, 1, 2]) {
        say(
          `  id ${id} per layer: ${allLayers
            .map((l) => {
              const p = ha6(names, l).patterns.find((q) => q.id === id);
              return p ? `${l}=${p.frames.length}f "${p.name}"` : `${l}=—`;
            })
            .join(' | ')}`,
        );
      }
      // differences between moons
      const all = new Set<number>();
      for (const c of composedByMoon) if (c) for (const id of c.keys()) all.add(id);
      let inAllSame = 0;
      const inAllDiffer: string[] = [];
      const allThreeDistinct: string[] = [];
      const partial: string[] = [];
      for (const id of [...all].sort((a, b) => a - b)) {
        const per = [0, 1, 2].map((i) => composedByMoon[i]?.get(id));
        if (per.every(Boolean)) {
          const fps = per.map((x) => fingerprint(x!.pattern));
          if (fps[0] === fps[1] && fps[1] === fps[2]) inAllSame++;
          else {
            if (new Set(fps).size === 3 && per.every((x) => x!.pattern.frames.length > 0)) {
              allThreeDistinct.push(
                `${id} ${per.map((x, i) => `${MOON[i]}:"${x!.pattern.name}" ${x!.pattern.frames.length}f [${x!.pattern.frames.slice(0, 4).map((f) => f.spriteId).join(',')}…] ${ms.find((m) => m.index === i)!.ha6[x!.layer]}`).join(' | ')}`,
              );
            }
            const layerNames = per.map((x, i) => ms.find((m) => m.index === i)!.ha6[x!.layer]);
            inAllDiffer.push(
              `${id} "${per[0]!.pattern.name}" frames ${per.map((x) => x!.pattern.frames.length).join('/')} f0 sprite ${per
                .map((x) => x!.pattern.frames[0]?.spriteId)
                .join('/')} from ${layerNames.join('/')}`,
            );
          }
        } else {
          partial.push(`${id}(${[0, 1, 2].filter((i) => per[i]).map((i) => MOON[i]).join('')})`);
        }
      }
      say(`ids in all three moons, identical content: ${inAllSame}; differing content: ${inAllDiffer.length}; present in some moons only: ${partial.length}`);
      for (const d of inAllDiffer.slice(0, 25)) say(`  DIFFERS ${d}`);
      if (inAllDiffer.length > 25) say(`  … ${inAllDiffer.length - 25} more`);
      say(`  content distinct in all three moons (demonstration candidates): ${allThreeDistinct.length}`);
      for (const d of allThreeDistinct.slice(0, 15)) say(`  DISTINCT ${d}`);
      say(`  partial: ${partial.slice(0, 60).join(' ')}${partial.length > 60 ? ' …' : ''}`);
    }

    // ---------------- (d) moon-mapping evidence ----------------
    say(`\n## (d) moon mapping evidence`);
    const typeTxt = resolveCi(names, '_type.txt');
    if (typeTxt) {
      const text = sjis.decode(new Uint8Array(readFile(dataDir, typeTxt)));
      for (const line of text.split(/\r?\n/)) {
        if (/^\s*\[Type_\d+\]/.test(line) || /^\s*SparkType\s*=/.test(line)) say(`  ${typeTxt}: ${line.trim()}`);
      }
    } else say('  _type.txt not present');
    const idxCount = new Map<number, number>();
    for (const m of manifests) idxCount.set(m.index, (idxCount.get(m.index) ?? 0) + 1);
    say(`  manifest indices in use: ${[...idxCount].sort((a, b) => a[0] - b[0]).map(([i, n]) => `_${i}×${n}`).join(' ')}`);

    // ---------------- (e) duration tags ----------------
    say(`\n## (e) duration tags (tag occurrences via Ha6Stats; ha6.ts skips their values)`);
    const durTags = ['AFD0', 'AFD1', 'AFD2', 'AFD3', 'AFD4', 'AFD5', 'AFD6', 'AFD7', 'AFD8', 'AFD9', 'AFDL'];
    const durLine = (label: string, files: string[]): void => {
      const s = new Ha6Stats();
      for (const f of files) {
        const one = new Ha6Stats();
        parseHa6(readFile(dataDir, resolveCi(names, f)!), one);
        for (const [t, n] of Object.entries(one.tagCounts)) s.tagCounts[t] = (s.tagCounts[t] ?? 0) + n;
      }
      const tc = s.tagCounts;
      const total = durTags.reduce((a, t) => a + (tc[t] ?? 0), 0);
      say(
        `${label}: FSTR ${tc.FSTR ?? 0} · AFST ${tc.AFST ?? 0} · ${durTags.map((t) => `${t} ${tc[t] ?? 0}`).join(' · ')} · all duration tags ${total} · FSTR − tags ${
          (tc.FSTR ?? 0) - total
        }`,
      );
    };
    const akiha = (byBase.get('akiha') ?? []).filter((m) => m.index <= 2);
    const akihaFiles = [...new Set(akiha.flatMap((m) => m.ha6.map((f) => f.toLowerCase())))];
    for (const f of akihaFiles) durLine(f, [f]);
    durLine('all .HA6 (top level)', names.filter((n) => /\.ha6$/i.test(n)));

    process.stdout.write(out.join('\n') + '\n');
  });
});
