// npm run moves: writes the page's character list and its move lists into the data folder
// (data/, git-ignored) from Current Codle's move data (CODLE_MOVE_DATA in current-codle/.env.local,
// which `npm run match` there writes). Only reads the move data; replaces data/index.json,
// data/moves/ and data/game/, and nothing else.
//
// Each move list holds one character in one moon: first its poses (scripts/poses.ts: standing,
// crouching, a crawl, the dashes, the jumps, the air dashes), then its moves in the frame data's order. A move is its
// input, the wiki's full-size picture (null when there is none), and the game frame drawn for it
// where the move data has one. No boxes: the page draws a frame's boxes from the game's own data.
//
// The poses are read from the sprite viewer's game data (MBAACC_DATA in sprite-viewer/.env.local,
// only ever read). A frame can be in a base the sprite viewer doesn't serve (a team's partner):
// those bases' game files are copied from that game data into data/game/, with an index.json,
// replacing what was there.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readMoveData } from '../../current-codle/scripts/folder.ts';
import { basesOf } from '../../current-codle/scripts/game-bases.ts';
import { parseCommands } from '../../current-codle/scripts/loose-sprites.ts';
import { isHurt } from '../../current-codle/src/stage.ts';
import type { SourceMove } from '../../current-codle/scripts/moves.ts';
import { originalUrl } from '../../current-codle/scripts/wiki-images.ts';
import { aliasesFor } from '../../frame-data/web/src/characters.ts';
import { displayName } from '../../frame-data/web/src/model.ts';
import { CHARACTERS } from '../../site-shared/characters.ts';
import { servedSet } from '../../sprite-viewer/vite.config.ts';
import { characterKey, GAME_FOLDER, INDEX_NAME, MOONS, movesName, type ListedCharacter, type ListedMove } from '../src/moves.ts';
import { listedPoses } from './poses.ts';
import { DATA, gameData, isFolder } from './settings.ts';

/** A picture in the wiki's image folders: a PNG or a GIF, its name with no slash or anything else that would leave its folder. */
const WIKI_PICTURE = /^https:\/\/mizuumi\.wiki\/images\/[0-9a-f]\/[0-9a-f]{2}\/(?:[\w.()~-]|%[0-9a-f]{2})+\.(?:png|gif)$/i;

/**
 * The move as the page lists it: the full-size picture, if it is one of the wiki's, its measure
 * (which has the page draw the picture), and its game frame, which the page draws when the picture
 * has no measure. A picture with neither is listed but not drawn.
 */
export function listedMove(m: Pick<SourceMove, 'input' | 'image' | 'sprite' | 'picture'>): ListedMove {
  const original = m.image === null ? null : originalUrl(m.image);
  const image = original !== null && WIKI_PICTURE.test(original) ? original : null;
  return { input: m.input, image, ...(m.sprite ? { sprite: { ...m.sprite } } : {}), ...(image && m.picture ? { picture: { ...m.picture } } : {}) };
}

/**
 * The character list, in the order the character field shows it (by name): each frame data
 * character under the name the site's list gives it, else the wiki's name, as the frame data
 * page shows it, found also by the wiki's name and the frame data's short names.
 */
export function characterList(moves: readonly Pick<SourceMove, 'character' | 'moon'>[]): ListedCharacter[] {
  const listed = new Map<string, string>();
  for (const line of CHARACTERS) if (line.frameData !== undefined && !listed.has(line.frameData)) listed.set(line.frameData, line.name);
  const byCharacter = new Map<string, ListedCharacter>();
  for (const m of moves) {
    let c = byCharacter.get(m.character);
    if (!c) {
      const wiki = displayName(m.character);
      c = { key: characterKey(m.character), character: m.character, label: listed.get(m.character) ?? wiki, terms: [wiki, ...aliasesFor(m.character)], moons: [] };
      byCharacter.set(m.character, c);
    }
    if (!c.moons.includes(m.moon)) c.moons.push(m.moon);
  }
  const list = [...byCharacter.values()];
  for (const c of list) c.moons.sort((a, b) => MOONS.indexOf(a) - MOONS.indexOf(b));
  return list.sort((a, b) => a.label.localeCompare(b.label, 'en'));
}

/** The bases the moves' frames are in that no line of the site's character list names, so the sprite viewer doesn't serve them. */
export function partnerBases(moves: readonly Pick<SourceMove, 'sprite'>[]): string[] {
  const listed = new Set(CHARACTERS.map((c) => c.base.toLowerCase()));
  return [...new Set(moves.flatMap((m) => (m.sprite ? [m.sprite.base] : [])))].filter((b) => !listed.has(b.toLowerCase())).sort();
}

/**
 * The game files `bases` read, by the sprite viewer's own rule for what a base reads (servedSet),
 * less every file the sprite viewer serves: each game file is served from one place.
 */
export function partnerFiles(root: string, bases: readonly string[]): string[] {
  if (!bases.length) return [];
  const viewer = new Set(servedSet(root).map((n) => n.toLowerCase()));
  return servedSet(root, bases.map((base) => ({ base, name: base }))).filter((n) => !viewer.has(n.toLowerCase()));
}

async function main(): Promise<void> {
  const data = readMoveData();
  const root = gameData();
  if (!(root && isFolder(root))) throw new Error("MBAACC_DATA in sprite-viewer/.env.local doesn't name the game data folder, which the poses and the partners' files are read from; nothing was written");
  // Loaded here, not at the top: it brings in the sprite viewer's decoders, which only this command needs.
  const { gameFolder } = await import('../../current-codle/scripts/game-files.ts');
  const folder = gameFolder(root);
  const characters = characterList(data.moves);
  const keys = new Set(characters.map((c) => c.key));
  if (keys.size !== characters.length) throw new Error('two characters have the same key; nothing was written');

  const lists: { file: string; list: ListedMove[] }[] = [];
  const count = { pose: 0, measured: 0, sprite: 0, image: 0, none: 0 };
  for (const c of characters) {
    const base = basesOf(c.character)[0];
    for (const moon of c.moons) {
      const sprites = base ? folder.loadSprites(base, moon) : null;
      const frames = sprites ? folder.loadMoon(base, moon).frames : null;
      const poses =
        sprites && frames
          ? listedPoses(base, {
              commands: parseCommands(folder.commandFile(base, moon)),
              frameCount: (pattern) => frames.get(pattern)?.length ?? 0,
              draws: sprites.draws,
              hurtBoxes: (pattern, frame) => [...(frames.get(pattern)?.[frame]?.boxes ?? [])].filter(([slot]) => isHurt(slot)).map(([, box]) => box),
            })
          : [];
      const moves = data.moves.filter((m) => m.character === c.character && m.moon === moon).map((m) => listedMove(m));
      count.pose += poses.length;
      for (const m of moves) count[m.picture ? 'measured' : m.sprite ? 'sprite' : m.image ? 'image' : 'none']++;
      lists.push({ file: path.join(DATA, ...movesName(c.key, moon).split('/')), list: [...poses, ...moves] });
    }
  }
  const bases = partnerBases(lists.flatMap((l) => l.list));
  const partners = partnerFiles(root, bases);

  fs.rmSync(path.join(DATA, 'moves'), { recursive: true, force: true });
  for (const { file, list } of lists) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(list)}\n`);
  }
  fs.writeFileSync(path.join(DATA, INDEX_NAME), `${JSON.stringify(characters)}\n`);
  const game = path.join(DATA, GAME_FOLDER);
  fs.rmSync(game, { recursive: true, force: true });
  let bytes = 0;
  if (partners.length) {
    fs.mkdirSync(game, { recursive: true });
    for (const name of partners) {
      fs.copyFileSync(path.join(root, name), path.join(game, name));
      bytes += fs.statSync(path.join(game, name)).size;
    }
    fs.writeFileSync(path.join(game, INDEX_NAME), `${JSON.stringify(partners)}\n`);
  }
  const total = count.measured + count.sprite + count.image + count.none;
  process.stdout.write(
    `${DATA}: ${characters.length} characters, ${lists.length} move lists, ${count.pose} poses, ` +
      `${total} moves: ${count.measured} drawn as the wiki's picture at its measured scale, ${count.sprite} as a game frame (no picture, or one whose scale isn't known), ${count.image + count.none} not drawn (no picture at a known scale and no game frame)\n` +
      `${game}: ${partners.length} game files, ${bytes} B, for ${bases.join(', ') || 'no base'}, which the sprite viewer doesn't serve\n`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main();
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\n`);
    process.exit(1);
  }
}
