// Corpus diagnostic for S1 ruling 29 (slot terminations) and ruling 30 (patterns without PTT2),
// measured with the project's own parser. Not an acceptance test: it asserts nothing about
// expected values and is outside both `npm test` (test/unit) and `npm run test:data` (test/data).
// Run on demand:  npx vitest run test/diagnostics
// Read-only over MBAACC_DATA.
import { describe, it } from 'vitest';
import { Ha6Stats, parseHa6 } from '../../src/formats/ha6';
import { listByExt, readFile, resolveDataDir } from '../helpers/data';

const dataDir = resolveDataDir();
if (!dataDir) process.stdout.write('MBAACC_DATA is unset; the ruling 29 diagnostic is skipped.\n');

const FIELDS = [
  'slotsEndedByPend',
  'slotsEndedImplicitly',
  'nonEmptyWithoutPtt2',
] as const;

function line(label: string, s: Ha6Stats, nonEmpty: number, files: number): string {
  const parts = [
    `PSTR ${s.tagCounts.PSTR ?? 0}`,
    `PEND ${s.tagCounts.PEND ?? 0}`,
    `PTT2 ${s.tagCounts.PTT2 ?? 0}`,
    ...FIELDS.map((f) => `${f} ${s[f]}`),
    `non-empty patterns ${nonEmpty}`,
    `files ${files}`,
  ];
  return `[ruling 29/30] ${label}: ${parts.join(' · ')}`;
}

describe.skipIf(!dataDir)('ruling 29/30 corpus measurement', () => {
  it('measures slot terminations over every .HA6', { timeout: 300_000 }, () => {
    const total = new Ha6Stats();
    let totalNonEmpty = 0;
    let parsed = 0;
    const errors = new Map<string, string[]>();
    const out: string[] = [];
    for (const name of listByExt(dataDir, '.ha6')) {
      const s = new Ha6Stats();
      let nonEmpty = 0;
      try {
        nonEmpty = parseHa6(readFile(dataDir, name), s).patterns.length;
        parsed++;
      } catch (e) {
        const msg = (e as Error).message.replace(/0x[0-9a-f]+/g, '0x…').replace(/pattern \d+/g, 'pattern N');
        errors.set(msg, [...(errors.get(msg) ?? []), name]);
      }
      for (const [t, n] of Object.entries(s.tagCounts)) total.tagCounts[t] = (total.tagCounts[t] ?? 0) + n;
      for (const f of FIELDS) total[f] += s[f];
      totalNonEmpty += nonEmpty;
      if (name.toLowerCase() === 'akiha.ha6') out.push(line('akiha.HA6', s, nonEmpty, 1));
    }
    out.unshift(line(`corpus (${parsed} parsed)`, total, totalNonEmpty, parsed + [...errors.values()].flat().length));
    for (const [msg, files] of errors) out.push(`[ruling 29] error ×${files.length}: ${msg} (e.g. ${files.slice(0, 3).join(', ')})`);
    process.stdout.write(out.join('\n') + '\n');
  });
});
