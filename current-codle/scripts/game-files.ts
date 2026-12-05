// Reads the game's extracted files and the frame data scraper's files, for `npm run match`
// (scripts/match.ts). Only ever reads them.
//
// The game's files are decoded by the sprite viewer's own decoders, used where they are. They
// import './sjis' with no extension, which the bundler resolves and Node's loader doesn't. This
// adds '.ts' to such a specifier, for imports from the sprite viewer's src/ only, so its files run
// unchanged. It has to be registered before they load, hence the dynamic imports below.
import * as fs from 'node:fs';
import { registerHooks } from 'node:module';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { MOONS, type Moon } from '../src/data.ts';
import { isFolder } from './folder.ts';
import type { FrameDataFile, MoonFiles } from './moves.ts';
import { walkExtras } from './walk.ts';

const VIEWER_SRC = pathToFileURL(path.join(import.meta.dirname, '..', '..', 'sprite-viewer', 'src') + path.sep).href;
registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.startsWith(VIEWER_SRC) && specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return next(`${specifier}.ts`, context);
    return next(specifier, context);
  },
});
const { parseHa6 } = await import('../../sprite-viewer/src/formats/ha6.ts');
const { composeLayers } = await import('../../sprite-viewer/src/formats/compose.ts');
const { parseManifest } = await import('../../sprite-viewer/src/formats/manifest.ts');
const { resolveFiles } = await import('../../sprite-viewer/src/data/roster.ts');

/** The game's manifest for a character in a moon: `<base>_<variant>.txt`, the variant the moon's place in MOONS. */
export const manifestName = (base: string, moon: Moon): string => `${base}_${MOONS.indexOf(moon)}.txt`;

/** The game's extracted data folder, read-only: its file list, read once, and its files. */
export function gameFolder(dir: string) {
  const names = fs.readdirSync(dir);
  const read = (name: string): ArrayBuffer => {
    const b = fs.readFileSync(path.join(dir, name));
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  };
  const has = (name: string): boolean => names.some((n) => n.toLowerCase() === name.toLowerCase());
  /** One game file base's files in one moon, decoded. */
  const loadMoon = (base: string, moon: Moon): MoonFiles => {
    const manifest = manifestName(base, moon);
    const files = resolveFiles(parseManifest(read(manifest)), base, names);
    if (files.missing.length) throw new Error(`${path.join(dir, manifest)} names files that aren't there: ${files.missing.join(', ')}`);
    const buffers = files.layers.map(read);
    const character = composeLayers(files.layers.map((name, i) => ({ name, data: parseHa6(buffers[i]) })));
    const extras = buffers.map(walkExtras);
    return {
      frames: new Map(character.patterns.map((p) => [p.id, p.frames])),
      // Each pattern's tags from the layer whose pattern won (compose.ts), as its frames are.
      extras: new Map(character.patterns.map((p) => [p.id, extras[p.layer].get(p.id)!])),
    };
  };
  return { has, loadMoon };
}

/** One of the scraper's frame data files, and where it is (`<folder>/<file>`). */
export interface FrameDataEntry {
  where: string;
  fd: FrameDataFile;
}

/** Every frame data file in the scraper's folder: one folder per character, one file per moon. */
export function frameDataFiles(frameData: string): FrameDataEntry[] {
  const out: FrameDataEntry[] = [];
  for (const folder of fs.readdirSync(frameData)) {
    const dir = path.join(frameData, folder);
    if (!isFolder(dir)) continue;
    for (const name of fs.readdirSync(dir).filter((f) => f.endsWith('.json'))) out.push({ where: `${folder}/${name}`, fd: JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')) });
  }
  return out;
}
