// npm run stages [bgNN ...]: renders every stage in src/stages.ts (or the ones named) from the
// game's stage folder (MBAACC_STAGES in .env.local, only ever read) into data/stages/ (git-ignored).
// Per stage, with the composition rule in scripts/compose.ts:
//   bgNN.png        what is drawn behind the players, opaque;
//   bgNN-front.png  what is drawn over them with normal or alpha blending, transparent elsewhere;
//   bgNN-light.png  what is added over them, over black;
//   bgNN.json       the pictures' size, where stage (0, 0) falls, and which pictures there are.
// A picture the stage doesn't have is removed, so the folder matches the .json.
import '../../sprite-viewer/scripts/node-imports.ts';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { STAGES_FOLDER } from '../src/moves.ts';
import { STAGES, stageKey, type StageImage } from '../src/stages.ts';
import { parseBg } from './bgmake.ts';
import { encodePng } from './png.ts';
import { DATA, isFolder, stageFolder } from './settings.ts';

const { SETTINGS, extentOf, placeLayers, renderOpaque, renderOverlay } = await import('./compose.ts');

const OUT = path.join(DATA, STAGES_FOLDER);

function render(dir: string, bg: number): string {
  const key = stageKey(bg);
  const b = fs.readFileSync(path.join(dir, `${key}.dat`));
  const { placed, skipped } = placeLayers(parseBg(new Uint8Array(b.buffer, b.byteOffset, b.byteLength)), (m) => console.log(`  ${key}: ${m}`));
  const ext = extentOf(placed);
  const back = placed.filter((p) => !p.layer.front);
  const front = placed.filter((p) => p.layer.front && p.blend !== 2);
  const light = placed.filter((p) => p.layer.front && p.blend === 2);
  const meta: StageImage = { width: ext.width, height: ext.height, originX: -ext.x0, originY: -ext.y0, back: `${key}.png` };
  const write = (name: string, png: Buffer) => {
    fs.writeFileSync(path.join(OUT, name), png);
    return png.length;
  };
  const sizes = [`back ${write(meta.back, encodePng(renderOpaque(back, ext), ext.width, ext.height, true))}`];
  for (const [list, part, draw, opaque] of [
    [front, 'front', renderOverlay, false],
    [light, 'light', renderOpaque, true],
  ] as const) {
    const name = `${key}-${part}.png`;
    if (list.length) {
      meta[part] = name;
      sizes.push(`${part} ${write(name, encodePng(draw(list, ext), ext.width, ext.height, opaque))}`);
    } else fs.rmSync(path.join(OUT, name), { force: true });
  }
  fs.writeFileSync(path.join(OUT, `${key}.json`), `${JSON.stringify(meta)}\n`);
  const left = Object.entries(skipped).map(([why, n]) => `${why} ${n}`).join(', ') || 'none';
  return `${key}: ${ext.width}×${ext.height}, stage (0, 0) at (${meta.originX}, ${meta.originY}); layers behind ${back.length}, front ${front.length}, light ${light.length}; left out: ${left}; bytes: ${sizes.join(', ')}`;
}

const dir = stageFolder();
if (!dir || !isFolder(dir)) {
  console.error(`MBAACC_STAGES ${dir ? `(${dir}) is not a folder` : 'is not set'}: name the game's stage folder (bg*.dat, BgList.ini) in situation-tool/.env.local. Nothing was written.`);
  process.exit(1);
}
const asked = process.argv.slice(2).map((a) => Number(a.replace(/^bg/i, '')));
const list = asked.length ? asked : STAGES.map((s) => s.bg);
const unknown = list.filter((n) => !STAGES.some((s) => s.bg === n));
if (unknown.length) {
  console.error(`not a stage in src/stages.ts: ${unknown.join(', ')}. Nothing was written.`);
  process.exit(1);
}
fs.mkdirSync(OUT, { recursive: true });
console.log(`stages from ${dir} into ${OUT}\n${SETTINGS.map((s) => `  - ${s}`).join('\n')}`);
let failed = 0;
for (const bg of list) {
  try {
    console.log(render(dir, bg));
  } catch (e) {
    failed++;
    console.log(`${stageKey(bg)}: FAILED ${(e as Error).message}`);
  }
}
console.log(`${list.length - failed} of ${list.length} stages rendered`);
if (failed) process.exitCode = 1;
