// Reads the game's extracted files and the frame data scraper's files, for `npm run match`
// (scripts/match.ts). Only ever reads them.
//
// The game's files are decoded by the sprite viewer's own decoders, used where they are, loaded
// after the viewer's node-imports.ts, hence the dynamic imports below.
import '../../sprite-viewer/scripts/node-imports.ts';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { MOONS, type Moon } from '../src/data.ts';
import { isFolder } from './folder.ts';
import type { FrameDataFile, MoonFiles } from './moves.ts';
import { walkExtras } from './walk.ts';

const { parseHa6 } = await import('../../sprite-viewer/src/formats/ha6.ts');
const { composeLayers } = await import('../../sprite-viewer/src/formats/compose.ts');
const { parseManifest } = await import('../../sprite-viewer/src/formats/manifest.ts');
const { resolveFiles } = await import('../../sprite-viewer/src/data/roster.ts');
const { parseCg } = await import('../../sprite-viewer/src/formats/cg.ts');
const { paletteCycle, parsePal } = await import('../../sprite-viewer/src/formats/pal.ts');
const { spriteRect } = await import('../../sprite-viewer/src/view/stage.ts');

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
  /**
   * One game file base's sprites in one moon, as the situation tool draws them (situation-tool/src/game.ts):
   * a frame draws when it takes its picture from the .cg (not the .pat) and names an image the .cg
   * decodes; it is drawn in the first palette that looks different. Null when the game data has no
   * file for the base in that moon.
   */
  const loadSprites = (base: string, moon: Moon): MoonSprites | null => {
    const manifest = manifestName(base, moon);
    if (!has(manifest)) return null;
    const files = resolveFiles(parseManifest(read(manifest)), base, names);
    if (files.missing.length) throw new Error(`${path.join(dir, manifest)} names files that aren't there: ${files.missing.join(', ')}`);
    const frames = new Map(composeLayers(files.layers.map((name) => ({ name, data: parseHa6(read(name)) }))).patterns.map((p) => [p.id, p.frames]));
    const cg = files.cg ? parseCg(read(files.cg)) : null;
    const palettes = files.pal ? parsePal(read(files.pal)) : [];
    const palette = palettes[paletteCycle(palettes)[0] ?? 0] ?? new Uint32Array(256);
    const frameOf = (pattern: number, frame: number) => frames.get(pattern)?.[frame];
    const draws = (pattern: number, frame: number): boolean => {
      const f = frameOf(pattern, frame);
      return !!cg && !!f && f.usePat === 0 && f.spriteId >= 0 && cg.emptyReason(f.spriteId) === null;
    };
    return {
      draws,
      sprite: (pattern, frame) => {
        if (!draws(pattern, frame)) return null;
        const f = frameOf(pattern, frame)!;
        const decoded = cg!.decode(f.spriteId, palette);
        if ('empty' in decoded) return null;
        const rect = spriteRect(f.offsetX, f.offsetY, decoded);
        return { rgba: decoded.rgba, width: decoded.width, height: decoded.height, x: rect.x1, y: rect.y1, boxes: [...f.boxes] };
      },
    };
  };
  /** A base's command file in one moon (`<base>_<variant>_c.txt`, Shift-JIS) as text; '' when the game data has none. */
  const commandFile = (base: string, moon: Moon): string => {
    const name = `${base}_${MOONS.indexOf(moon)}_c.txt`;
    return has(name) ? new TextDecoder('shift_jis').decode(read(name)) : '';
  };
  return { has, loadMoon, loadSprites, commandFile };
}

/** A frame's sprite: its pixels, where their top left sits from the origin facing right (game pixels), and the frame's boxes by slot. */
export interface FrameSprite {
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
  x: number;
  y: number;
  boxes: [number, readonly [number, number, number, number]][];
}

/** One base's sprites in one moon: whether a frame draws, and its sprite (null when it doesn't). */
export interface MoonSprites {
  draws(pattern: number, frame: number): boolean;
  sprite(pattern: number, frame: number): FrameSprite | null;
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
