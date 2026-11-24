// Corpus diagnostic: re-measures the *measured* claims in docs/formats/{ha6,cg}.md with the
// project's own code and prints doc value vs measured value. Not an acceptance test; it never
// fails on a mismatch, it reports it (clean-room term: measure, record, propose).
// Run on demand:  npx vitest run test/diagnostics --silent=false
// Read-only over MBAACC_DATA.
import { describe, it } from 'vitest';
import { parseCg } from '../../src/formats/cg';
import { Ha6Stats, parseHa6, type CharacterData } from '../../src/formats/ha6';
import { listByExt, readCi, readFile, resolveDataDir } from '../helpers/data';

const dataDir = resolveDataDir();
if (!dataDir) process.stdout.write('MBAACC_DATA is unset; the spec-claims diagnostic is skipped.\n');

const rows: string[] = [];
/** JSON with object keys sorted, so key order never reads as a mismatch. */
function canon(v: unknown): string {
  return JSON.stringify(v, (_k, x: unknown) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)))
      : x,
  );
}
function claim(what: string, doc: unknown, measured: unknown): void {
  const d = canon(doc);
  const m = canon(measured);
  rows.push(`${d === m ? 'OK      ' : 'MISMATCH'} ${what}: doc ${d} · measured ${m}`);
}

// ha6.md §Argument table "Seen" column (occurrences across all 272 files), verbatim.
const HA6_SEEN: Record<string, number> = {
  PSTR: 272000, PEND: 25958, PTT2: 23002, PTCN: 3511, PDS2: 17222,
  PLVL: 1976, PFLG: 665, PSTS: 4353, FSTR: 235583, FEND: 235583,
  HRNM: 87758, HRAT: 14593, HRNS: 280991, HRAS: 16256, ASSM: 155060,
  AFST: 235583, AFED: 235583, AFGP: 235583, AFOF: 92901, AFDL: 8052, AFFE: 8362,
  AFAL: 44108, AFRG: 690, AFZM: 13686, ASST: 80523, ASED: 80523, AST0: 88,
  ATST: 17013, ATED: 17013, ATGV: 16477, ATHV: 16733, EFST: 60890, EFED: 60890,
  EFPR: 53176, IFST: 32066, IFED: 32066, IFPR: 31332,
  // §Frame offset measured counts
  AFY8: 69490, AFYX: 37938, AFY9: 14956, AFY7: 8644, AFY2: 6563, AFY1: 4779, AFY3: 312,
};
const HA6_NEVER = ['PTIT', 'PUPS', 'PDST', 'AFFL', 'AFTN', 'AFGX', 'ATV2', 'ATC0', 'AFY0', 'AFY4', 'AFY5', 'AFY6'];

function frames(cd: CharacterData) {
  return cd.patterns.flatMap((p) => p.frames);
}

describe.skipIf(!dataDir)('spec claims vs measurement', () => {
  it('ha6.md claims', { timeout: 300_000 }, () => {
    const total = new Ha6Stats();
    let usePatFrames = 0;
    let flag0 = 0;
    let slots1000 = 0;
    const files = listByExt(dataDir, '.ha6');
    for (const name of files) {
      const buf = readFile(dataDir, name);
      const v = new DataView(buf);
      if (v.getUint8(0x1f) === 0) flag0++;
      if (v.getUint32(0x24, true) === 1000) slots1000++;
      const s = new Ha6Stats();
      const cd = parseHa6(buf, s);
      for (const [t, n] of Object.entries(s.tagCounts)) total.tagCounts[t] = (total.tagCounts[t] ?? 0) + n;
      usePatFrames += frames(cd).filter((f) => f.usePat !== 0).length;
    }
    claim('ha6 header 0x1F = 0 in all files', files.length, flag0);
    claim('ha6 slot count 1000 in every file', files.length, slots1000);
    for (const [t, n] of Object.entries(HA6_SEEN)) claim(`ha6 Seen ${t}`, n, total.tagCounts[t] ?? 0);
    for (const t of HA6_NEVER) claim(`ha6 ${t} never occurs`, 0, total.tagCounts[t] ?? 0);
    claim('ha6 frames with usePat ≠ 0 (all files)', 3720, usePatFrames);

    const s = new Ha6Stats();
    const cd = parseHa6(readCi(dataDir, 'akiha.HA6'), s);
    const fr = frames(cd);
    claim('akiha HRNM/HRAT/HRNS/HRAS', [1317, 173, 4868, 333], ['HRNM', 'HRAT', 'HRNS', 'HRAS'].map((t) => s.tagCounts[t] ?? 0));
    claim('akiha usePat ≠ 0 frames', 0, fr.filter((f) => f.usePat !== 0).length);
    claim('akiha max spriteId', 1423, Math.max(...fr.map((f) => f.spriteId)));
    claim('akiha negative spriteId frames', 0, fr.filter((f) => f.spriteId < 0).length);
    const slotUse = (slot: number) => fr.filter((f) => f.boxes.has(slot)).length;
    claim('akiha frames using slots 0,1,2,3,4', [2733, 2464, 714, 130, 9], [0, 1, 2, 3, 4].map(slotUse));
    claim('akiha frames using slots 9,10,11,12', [95, 6, 23, 0], [9, 10, 11, 12].map(slotUse));
    claim('akiha frames using slots 25..29', [301, 109, 44, 28, 24], [25, 26, 27, 28, 29].map(slotUse));
    const names: Record<number, string> = {
      0: '立ち', 14: '立ち上がり', 43: '★前ダッシュ', 45: '★バックステップ',
      46: '空中ダッシュ前', 71: '屈ブロッキング', 117: '★空中 弱鳥', 122: 'EX髪呼び出し',
    };
    for (const [id, n] of Object.entries(names)) claim(`akiha name ${id}`, n, cd.patterns.find((p) => p.id === +id)?.name);
  });

  it('cg.md claims', { timeout: 300_000 }, () => {
    const files = listByExt(dataDir, '.cg');
    const combos: Record<string, number> = {};
    const copyByType: Record<string, number> = {};
    let notWidth16 = 0;
    let maxH0 = 0;
    let maxImages = 0;
    for (const name of files) {
      const buf = readFile(dataDir, name);
      const v = new DataView(buf);
      maxH0 = Math.max(maxH0, v.getUint32(0x2014, true));
      const n = v.getUint32(0x2020, true);
      maxImages = Math.max(maxImages, n);
      const at = v.getUint32(0x4f24, true);
      const cg = parseCg(buf);
      for (let i = 0; i < n; i++) {
        const info = cg.info(i);
        if (!info) continue;
        const key = `${info.type}/${info.bpp}`;
        combos[key] = (combos[key] ?? 0) + 1;
        const off = v.getUint32(0x2044 + i * 4, true);
        const start = v.getUint32(off + 64, true);
        const count = v.getUint32(off + 68, true);
        for (let k = 0; k < count; k++) {
          const o = at + (start + k) * 24;
          if (v.getInt32(o + 8, true) !== 16) notWidth16++;
          if (v.getInt16(o + 22, true) !== 0) copyByType[info.type] = (copyByType[info.type] ?? 0) + 1;
        }
      }
    }
    claim('cg type/bpp combos (all files)', { '0/8': 28486, '1/32': 7411, '2/32': 3833, '4/32': 2346, '3/32': 1369, '-1/8': 3476, '-1/32': 117 }, combos);
    claim('cg aligns not 16 px wide', 0, notWidth16);
    claim('cg copy aligns by owning-image type', { '0': 91421, '1': 1667 }, copyByType);
    // cg.md §Header puts "max 326 across all files" in the H[0] row; read both ways.
    claim('cg max H[0] across files (reading: H[0])', 326, maxH0);
    claim('cg max page count across files (reading: H[0] + 1)', 326, maxH0 + 1);
    claim('cg max image count', 1857, maxImages);

    const aki = readCi(dataDir, 'akiha.cg');
    const v = new DataView(aki);
    claim('akiha.cg 0x0010', 1, v.getUint32(0x10, true));
    claim('akiha.cg H[0..4]', [174, 0, 14831, 1424, 16], [0, 1, 2, 3, 4].map((i) => v.getUint32(0x2014 + i * 4, true)));
    const cg = parseCg(aki);
    claim('akiha image 0 name', 'aki00_000.bmp', cg.info(0)?.name);
    const ak: Record<string, number> = {};
    let zeroOffsets = 0;
    for (let i = 0; i < cg.imageCount; i++) {
      if (v.getUint32(0x2044 + i * 4, true) === 0) zeroOffsets++;
      const info = cg.info(i);
      if (info) ak[`${info.type}/${info.bpp}`] = (ak[`${info.type}/${info.bpp}`] ?? 0) + 1;
    }
    claim('akiha type/bpp', { '0/8': 749, '2/32': 302, '1/32': 298, '4/32': 75 }, ak);
    claim('akiha image offset 0 count', 0, zeroOffsets);

    for (const base of ['akaakiha', 's_akiha']) {
      const c = parseCg(readCi(dataDir, `${base}.cg`));
      let clipped = 0;
      for (let i = 0; i < c.imageCount; i++) {
        const r = c.decode(i, new Uint32Array(256));
        if (!('empty' in r)) clipped += r.warnings.clipped;
      }
      claim(`${base}.cg clipped pixels`, 0, clipped);
    }
  });

  it('report', () => {
    process.stdout.write(rows.join('\n') + '\n');
  });
});
