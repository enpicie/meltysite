// The move lists `npm run moves` wrote (data/), against the move data they came from, and its game
// folder against the sprite viewer's game data. Skipped when they aren't there.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readMoveData } from '../../../current-codle/scripts/folder.ts';
import { servedSet } from '../../../sprite-viewer/vite.config.ts';
import { partnerBases, partnerFiles } from '../../scripts/moves.ts';
import { POSES } from '../../scripts/poses.ts';
import { DATA, gameData } from '../../scripts/settings.ts';
import { GAME_FOLDER, INDEX_NAME, isCharacterList, isMoveList, movesName } from '../../src/moves.ts';

const index = path.join(DATA, INDEX_NAME);

describe.skipIf(!fs.existsSync(index))('the move lists', () => {
  it("list every pose, then every move of the move data once, in the frame data's order, with its frame and no boxes", () => {
    const characters: unknown = JSON.parse(fs.readFileSync(index, 'utf8'));
    expect(isCharacterList(characters)).toBe(true);
    if (!isCharacterList(characters)) return;
    const data = readMoveData();
    let count = 0;
    for (const c of characters) {
      for (const moon of c.moons) {
        const text = fs.readFileSync(path.join(DATA, ...movesName(c.key, moon).split('/')), 'utf8');
        expect(text).not.toContain('"boxes"');
        const list: unknown = JSON.parse(text);
        expect(isMoveList(list), `${c.key} ${moon}`).toBe(true);
        if (!isMoveList(list)) continue;
        const source = data.moves.filter((m) => m.character === c.character && m.moon === moon);
        const moves = list.slice(list.length - source.length);
        expect(moves.map((m) => m.input)).toEqual(source.map((m) => m.input));
        expect(moves.map((m) => m.sprite ?? null)).toEqual(source.map((m) => m.sprite ?? null));
        expect(moves.map((m) => m.picture ?? null)).toEqual(source.map((m) => (m.image && m.picture) || null));
        // Ahead of the moves: every pose all characters have, in order, each with a game frame; and a crawl where the game has one.
        const poses = list.slice(0, list.length - source.length);
        const crawls: Record<string, string> = { 'Len crescent': 'Catwalk ([3])', 'Len full': 'Catwalk ([3])', 'Len half': 'Catwalk ([3])', 'Kohaku crescent': 'Crawl ([3])' };
        const crawl = crawls[`${c.character} ${moon}`];
        expect(poses.map((m) => m.input), `${c.key} ${moon}`).toEqual(POSES.filter((p) => p.base === undefined || p.label === crawl).map((p) => p.label));
        expect(poses.every((m) => m.sprite !== undefined && m.image === null)).toBe(true);
        count += moves.length;
      }
    }
    expect(count).toBe(data.moves.length);
  });
});

const root = gameData();
describe.skipIf(!fs.existsSync(index) || !root)("the game folder: the files of the bases the sprite viewer doesn't serve", () => {
  it("holds exactly the files those bases read, each the same as the game data's, none the sprite viewer serves", () => {
    const names: unknown = JSON.parse(fs.readFileSync(path.join(DATA, GAME_FOLDER, INDEX_NAME), 'utf8'));
    const want = partnerFiles(root, partnerBases(readMoveData().moves));
    expect(names).toEqual(want);
    expect(fs.readdirSync(path.join(DATA, GAME_FOLDER)).sort()).toEqual([...want, INDEX_NAME].sort());
    const viewer = new Set(servedSet(root).map((n) => n.toLowerCase()));
    for (const name of want) {
      expect(viewer.has(name.toLowerCase()), name).toBe(false);
      expect(fs.readFileSync(path.join(DATA, GAME_FOLDER, name)).equals(fs.readFileSync(path.join(root, name))), name).toBe(true);
    }
  });
});
