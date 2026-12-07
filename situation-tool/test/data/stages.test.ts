// The stage list (src/stages.ts) against the game's BgList.ini, and the pictures `npm run stages`
// wrote against it. Each part is skipped when its folder isn't there.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DATA, stageFolder } from '../../scripts/settings.ts';
import { STAGES_FOLDER } from '../../src/moves.ts';
import { STAGES, isStageImage, stageKey } from '../../src/stages.ts';

const dir = stageFolder();
const bgList = dir && path.join(dir, 'BgList.ini');
const pictures = path.join(DATA, STAGES_FOLDER);

/** The stage numbers BgList.ini marks IsSelectAble = 1; a commented-out section's keys don't count. */
function selectable(text: string): number[] {
  const out: number[] = [];
  let section: number | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (/^\/\/\s*\[/.test(line)) {
      section = null;
      continue;
    }
    const s = /^\[(.*)\]/.exec(line);
    if (s) {
      const m = /^Bg_(\d+)$/.exec(s[1]);
      section = m ? Number(m[1]) : null;
      continue;
    }
    const k = /^IsSelectAble\s*=\s*(\d+)/.exec(line);
    if (k && section !== null && k[1] === '1') out.push(section);
  }
  return out.sort((a, b) => a - b);
}

describe.skipIf(!bgList || !fs.existsSync(bgList))('the stage list against BgList.ini', () => {
  it('holds exactly the stages BgList.ini marks selectable, each with its .dat', () => {
    expect(STAGES.map((s) => s.bg)).toEqual(selectable(new TextDecoder('shift_jis').decode(fs.readFileSync(bgList))));
    for (const s of STAGES) expect(fs.existsSync(path.join(dir, `${stageKey(s.bg)}.dat`)), stageKey(s.bg)).toBe(true);
  });
});

describe.skipIf(!fs.existsSync(pictures))('the stage pictures', () => {
  it("are there for every stage, with a .json the page can read naming files that are there", () => {
    for (const s of STAGES) {
      const meta: unknown = JSON.parse(fs.readFileSync(path.join(pictures, `${stageKey(s.bg)}.json`), 'utf8'));
      expect(isStageImage(meta), stageKey(s.bg)).toBe(true);
      if (!isStageImage(meta)) continue;
      for (const f of [meta.back, meta.front, meta.light]) if (f) expect(fs.existsSync(path.join(pictures, f)), f).toBe(true);
    }
  });
});
