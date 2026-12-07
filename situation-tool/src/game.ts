// The game's sprites, read as the sprite viewer reads them: the same files, from the same place
// (the dev server's /__data, the site's game data at VITE_DATA_URL), decoded by the viewer's own
// decoders. A character's moon is loaded once and kept; its sprites are decoded when drawn.
import type { DataSource } from '../../sprite-viewer/src/data/DataSource';
import { httpSource, siteDataUrl } from '../../sprite-viewer/src/data/httpSource';
import { resolveFiles, resolveName } from '../../sprite-viewer/src/data/roster';
import { parseCg, type CgFile } from '../../sprite-viewer/src/formats/cg';
import { composeLayers } from '../../sprite-viewer/src/formats/compose';
import { parseHa6, type Frame } from '../../sprite-viewer/src/formats/ha6';
import { parseManifest } from '../../sprite-viewer/src/formats/manifest';
import { paletteCycle, parsePal } from '../../sprite-viewer/src/formats/pal';
import { spriteRect, type Rect } from '../../sprite-viewer/src/view/stage';
import { dataUrl, GAME_FOLDER, MOONS, type Moon, type MoveSprite } from './moves.ts';

/** Where the sprite viewer's page is on the site: its game data is `data` under it unless VITE_DATA_URL says otherwise. */
const VIEWER_BASE = '/sprite-viewer/';

/** The game data: the dev server's, or the site's. */
export function gameSource(): DataSource {
  if (import.meta.env.DEV) return httpSource('/__data');
  return httpSource(siteDataUrl({ VITE_DATA_URL: import.meta.env.VITE_DATA_URL, BASE_URL: VIEWER_BASE }), 'Site');
}

/** One game file base in one moon: its patterns' frames, and its graphics if it has any. */
interface GameMoon {
  frames: Map<number, Frame[]>;
  cg: CgFile | null;
  palettes: Uint32Array[];
  /** The palettes that look different, in order: Player 1 draws in the first, Player 2 in the second. */
  cycle: number[];
}

/** A frame's sprite, decoded: its picture, its pixels for the hit test, and where it sits relative to the origin facing right. */
export interface Sprite {
  image: HTMLCanvasElement;
  rgba: Uint8ClampedArray;
  rect: Rect;
  boxes: Frame['boxes'];
}

/**
 * The game files of the bases the sprite viewer doesn't serve (a team's partner), in this page's
 * own data folder (moves.ts GAME_FOLDER), read the same way.
 */
const partners: DataSource = httpSource(`${dataUrl(import.meta.env)}/${GAME_FOLDER}`, 'Situation tool');

const moons = new Map<string, Promise<GameMoon | null>>();

/**
 * A base's moon, loaded once, from the sprite viewer's game data when it serves the base, else from
 * this page's own (`partners`); null when neither has a manifest for it. A partner's manifest can
 * name a file a listed character reads too (its sprite sheet): that file has its one home in the
 * viewer's data and is read from there. A failed load is tried again next time.
 */
function gameMoon(viewer: DataSource, base: string, moon: Moon): Promise<GameMoon | null> {
  const key = `${base}_${MOONS.indexOf(moon)}`.toLowerCase();
  let loading = moons.get(key);
  if (!loading) {
    loading = (async () => {
      let names = await viewer.list();
      let read = (name: string) => viewer.read(name);
      let manifest = resolveName(names, `${key}.txt`);
      if (!manifest) {
        const own = await partners.list().catch(() => []);
        const mine = new Set(own.map((name) => name.toLowerCase()));
        manifest = resolveName(own, `${key}.txt`);
        names = [...own, ...names.filter((name) => !mine.has(name.toLowerCase()))];
        read = (name) => (mine.has(name.toLowerCase()) ? partners : viewer).read(name);
      }
      if (!manifest) return null;
      const files = resolveFiles(parseManifest(await read(manifest)), base, names);
      if (files.missing.length) throw new Error(`${manifest} names files the game data doesn't have: ${files.missing.join(', ')}`);
      const layers = await Promise.all(files.layers.map(async (name) => ({ name, data: parseHa6(await read(name)) })));
      const frames = new Map(composeLayers(layers).patterns.map((p) => [p.id, p.frames]));
      if (!files.cg || !files.pal) return { frames, cg: null, palettes: [], cycle: [] };
      const [cg, pal] = await Promise.all([read(files.cg), read(files.pal)]);
      const palettes = parsePal(pal);
      return { frames, cg: parseCg(cg), palettes, cycle: paletteCycle(palettes) };
    })();
    moons.set(key, loading);
    loading.catch(() => moons.delete(key));
  }
  return loading;
}

/**
 * The sprite of a matched game frame, in Player 1's palette (`second` false) or Player 2's; null
 * when the frame doesn't draw one: neither data folder has its base, the frame isn't there, or it
 * takes its picture from elsewhere than the .cg or names none the .cg can draw.
 */
export async function frameSprite(source: DataSource, at: MoveSprite, moon: Moon, second: boolean): Promise<Sprite | null> {
  const m = await gameMoon(source, at.base, moon);
  const frame = m?.frames.get(at.pattern)?.[at.frame];
  if (!m?.cg || !frame || frame.usePat !== 0 || frame.spriteId < 0) return null;
  const slot = m.cycle[second ? 1 : 0] ?? m.cycle[0] ?? 0;
  const decoded = m.cg.decode(frame.spriteId, m.palettes[slot] ?? new Uint32Array(256));
  if ('empty' in decoded) return null;
  const image = document.createElement('canvas');
  image.width = decoded.width;
  image.height = decoded.height;
  image.getContext('2d')!.putImageData(new ImageData(decoded.rgba, decoded.width, decoded.height), 0, 0);
  return { image, rgba: decoded.rgba, rect: spriteRect(frame.offsetX, frame.offsetY, decoded), boxes: frame.boxes };
}
