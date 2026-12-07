// The page's data folder: the character list and one move list per character and moon, which
// `npm run moves` (scripts/moves.ts) writes, and the stage pictures `npm run stages` writes. The
// page fetches the character list once, a move list when a player picks a character or moon, and
// the pictures of the stage picked.

import type { Moon } from 'meltysite-site-shared/moons/moon-pick.ts';

export type { Moon };
export const MOONS: readonly Moon[] = ['crescent', 'full', 'half'];

/** A game frame: the file base, the pattern and the frame within it. */
export interface MoveSprite {
  base: string;
  pattern: number;
  frame: number;
}

/** A move as the page lists it: its input (a pose's name, for a pose), the frame data's picture of it, and the game frame drawn for it. */
export interface ListedMove {
  input: string;
  /** The wiki's full-size picture, or null when the frame data has none. */
  image: string | null;
  sprite?: MoveSprite;
}

/** A character in the list: its key (the move lists' folder), the frame data's name for it, the name shown, the other names it is found by, and its moons. */
export interface ListedCharacter {
  key: string;
  character: string;
  label: string;
  terms: string[];
  moons: Moon[];
}

/** The data folder's files, named once here: the script, the dev and preview server, and the page use these. */
export const INDEX_NAME = 'index.json';
export const movesName = (key: string, moon: Moon): string => `moves/${key}/${moon}.json`;
export const STAGES_FOLDER = 'stages';
/**
 * The game files of the bases a move's frame is in that the sprite viewer doesn't serve (a team's
 * partner), with an index.json listing them as the sprite viewer's data folder has: the files its
 * rule gives for a base (sprite-viewer/src/data/roster.ts servedNames), never one it serves.
 */
export const GAME_FOLDER = 'game';

/** A character's key: its frame data name, lower case, `&` as `and`, every other run of non-letters a dash. */
export function characterKey(character: string): string {
  return character
    .replace(/%26/g, ' and ')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isStrings = (x: unknown): x is string[] => Array.isArray(x) && x.every((s) => typeof s === 'string');
const WIKI_IMAGE = /^https:\/\/mizuumi\.wiki\/images\//;

const isSprite = (x: unknown): x is MoveSprite =>
  isObject(x) && typeof x.base === 'string' && /^[a-z0-9_]+$/i.test(x.base) && Number.isInteger(x.pattern) && Number.isInteger(x.frame);

/** Whether `x` is a move list the page can use. A picture is only ever one of the wiki's. */
export function isMoveList(x: unknown): x is ListedMove[] {
  return (
    Array.isArray(x) &&
    x.every(
      (m) =>
        isObject(m) &&
        typeof m.input === 'string' &&
        (m.image === null || (typeof m.image === 'string' && WIKI_IMAGE.test(m.image))) &&
        (m.sprite === undefined || isSprite(m.sprite)),
    )
  );
}

/** Whether `x` is the character list the page can use. */
export function isCharacterList(x: unknown): x is ListedCharacter[] {
  return (
    Array.isArray(x) &&
    x.length > 0 &&
    x.every(
      (c) =>
        isObject(c) &&
        typeof c.key === 'string' &&
        /^[a-z0-9-]+$/.test(c.key) &&
        typeof c.character === 'string' &&
        typeof c.label === 'string' &&
        isStrings(c.terms) &&
        Array.isArray(c.moons) &&
        c.moons.length > 0 &&
        c.moons.every((m) => MOONS.includes(m as Moon)),
    )
  );
}

/**
 * What a move draws: its game frame when it has one and the game's data draws it (`frameDraws`),
 * else the frame data's picture when it has one, else nothing.
 */
export function pictureKind(move: ListedMove, frameDraws: boolean): 'sprite' | 'wiki' | 'none' {
  if (move.sprite && frameDraws) return 'sprite';
  return move.image ? 'wiki' : 'none';
}

/**
 * The data folder's URL, with no slash at its end: VITE_SITUATION_TOOL_DATA_URL when it was set at
 * build time, else `data` under the page's base (/situation-tool/data on the site). The dev server
 * and the preview answer that same path from the data folder (vite.config.ts).
 */
export function dataUrl(env: { VITE_SITUATION_TOOL_DATA_URL?: string; BASE_URL: string }): string {
  return (env.VITE_SITUATION_TOOL_DATA_URL?.trim() || `${env.BASE_URL.replace(/\/*$/, '/')}data`).replace(/\/+$/, '');
}

/** One file of the data folder fetched as JSON and checked; throws with a message that says what went wrong. */
export async function loadJson<T>(url: string, is: (x: unknown) => x is T, what: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url);
  } catch {
    throw new Error(`couldn't reach ${url}`);
  }
  if (!response.ok) throw new Error(`${what} is missing: ${url} (HTTP ${response.status})`);
  const data: unknown = await response.json().catch(() => null);
  if (!is(data)) throw new Error(`${url} isn't ${what} this page can read`);
  return data;
}
