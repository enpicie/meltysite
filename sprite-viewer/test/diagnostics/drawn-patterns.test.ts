// 2026-11-26 measurement behind site-shared/characters.ts `drawnOnly` (dispatch: the sprite viewer shows
// one hand-edited list of characters, requirement 5): for every listed character's moons, how
// many patterns the pattern list has, and how many of them have a frame that draws a sprite by
// the viewer's rule (compose.ts patternsThatDraw with the .cg's emptyReason, as the worker uses
// them). Product code throughout: manifest →
// layers → parseHa6 → composeLayers, parseCg.
// Not an acceptance test: it asserts nothing and is outside `npm test` and `npm run test:data`.
// Run on demand:
//   MBAACC_DATA=<extracted data folder> npx vitest run test/diagnostics/drawn-patterns.test.ts
// Read-only over MBAACC_DATA.
import * as fs from 'node:fs';
import { describe, it } from 'vitest';
import { CHARACTERS } from 'meltysite-site-shared/characters';
import { buildRoster, listRoster, resolveFiles } from '../../src/data/roster';
import { parseCg, type CgFile } from '../../src/formats/cg';
import { composeLayers, patternsThatDraw, type ComposedPattern } from '../../src/formats/compose';
import { parseHa6 } from '../../src/formats/ha6';
import { parseManifest } from '../../src/formats/manifest';
import { readFile, resolveDataDir } from '../helpers/data';

const dataDir = resolveDataDir();

/** Why a pattern draws nothing: the first frame's story, for the report. */
function why(p: ComposedPattern, cg: CgFile | null): string {
  const kinds = new Set<string>();
  for (const f of p.frames) {
    if (f.usePat !== 0) kinds.add('.pat sprite');
    else if (f.spriteId < 0) kinds.add('no image (boxes only)');
    else kinds.add(`image ${f.spriteId}: ${cg ? cg.emptyReason(f.spriteId) : 'no .cg'}`);
  }
  return [...kinds].join(', ');
}

describe.skipIf(!dataDir)('patterns that draw a sprite', () => {
  it('counts per listed character and moon', { timeout: 300_000 }, () => {
    const names = fs.readdirSync(dataDir).sort();
    const { characters, missing } = listRoster(buildRoster(names), CHARACTERS);
    const out: string[] = [`listed and present: ${characters.length} · listed, no data: ${missing.join(', ') || 'none'}`];
    for (const c of characters) {
      for (const v of c.variants) {
        const files = resolveFiles(parseManifest(readFile(dataDir, v.manifest)), c.base, names);
        if (files.missing.length) {
          out.push(`${c.key} ${v.index}: missing ${files.missing.join(', ')}`);
          continue;
        }
        const composed = composeLayers(files.layers.map((n) => ({ name: n, data: parseHa6(readFile(dataDir, n)) })));
        const cg = files.cg ? parseCg(readFile(dataDir, files.cg)) : null;
        const drawn = patternsThatDraw(composed.patterns, (i) => cg !== null && cg.emptyReason(i) === null);
        const line = `${c.key}${c.drawnOnly ? ' [drawnOnly]' : ''} moon ${v.index}: ${composed.patterns.length} patterns, ${drawn.length} draw, ${composed.patterns.length - drawn.length} don't`;
        out.push(line);
        if (c.drawnOnly) {
          const kept = new Set(drawn.map((p) => p.id));
          out.push(`  kept: ${drawn.map((p) => p.id).join(' ')}`);
          for (const p of composed.patterns.filter((x) => !kept.has(x.id))) {
            out.push(`  gone ${p.id} "${p.name}" ${p.frames.length} frame(s): ${why(p, cg)}`);
          }
        }
      }
    }
    process.stdout.write(`${out.join('\n')}\n`);
  });
});
