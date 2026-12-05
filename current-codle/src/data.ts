// The game's data, as the page fetches it from the data folder (/current-codle/data/ on the site,
// CODLE_DATA in dev): one answer file per puzzle number (answers/<number>.json) and the valid
// guesses (guesses.json). `npm run answers` (scripts/build-answers.ts) writes both from the move
// data. Answer files hold the game's boxes, so the folder is never in this repo.

export type Moon = 'crescent' | 'full' | 'half';
export const MOONS: readonly Moon[] = ['crescent', 'full', 'half'];

/** A box as the game data stores it: slot, then two corners in game pixels from the character's feet. */
export type SlotBox = [slot: number, x1: number, y1: number, x2: number, y2: number];

/** A rectangle in game pixels. */
export interface Bounds {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** One move of an answer: who and which, its names, and its picture. */
export interface AnswerMove {
  /** The frame data's name for the character, e.g. `Akiha_Tohno` (`path` in bot.ts). */
  character: string;
  moon: Moon;
  /** The frame data's input, e.g. `j.236C`. */
  input: string;
  /** The frame data's other names for it, which a guess may use as with the frame data bot. */
  alts: string[];
  /** The frame data tool's picture of the move (mizuumi wiki, sprite and boxes), or null if it has none. */
  image: string | null;
}

/**
 * One puzzle's answer: a group of moves whose stills have the same attack boxes. The group is the
 * unit: a guess naming any of its moves is right, and once it has been a day's answer none of its
 * moves comes up again in that pass of the queue.
 */
export interface Answer {
  /** The puzzle number: 1 on the launch day (daily.ts), one more each day. */
  number: number;
  /** The group's moves. The first is the one shown once the day is over, and the one moon and character are marked against. */
  moves: AnswerMove[];
  /** Every box on the first move's still (the one frame shown). */
  boxes: SlotBox[];
  /** The view the still is drawn in: the same for every answer built from the same move data, so sizes and places compare. */
  view: Bounds;
}

/**
 * The valid guesses: every move a guess can name, for every character the frame data has, by
 * character, then moon, each move `[input, ...alts]`. The frame data bot's data.
 */
export type MoveNames = Record<string, Partial<Record<Moon, string[][]>>>;

/**
 * The data folder's files, named once here, the page's side of the contract: the build
 * (scripts/queue.ts, scripts/build-answers.ts), the dev and preview middleware (vite.config.ts)
 * and the upload (scripts/upload.ts) use these names.
 */
export const ANSWERS_FOLDER = 'answers';
/** An answer file's name in the data folder. */
export const answerName = (number: number): string => `${ANSWERS_FOLDER}/${number}.json`;
/** The valid guesses' name in the data folder. */
export const GUESSES_NAME = 'guesses.json';
/** The record's name in the data folder: the build's and the check's, never fetched by the page or uploaded. */
export const RECORD_NAME = 'queue.json';

/**
 * The data folder's URL, with no slash at its end: VITE_CODLE_DATA_URL when it was set at build
 * time, else `data` under the page's base (/current-codle/data on the site). The dev server
 * answers that same path from CODLE_DATA (vite.config.ts).
 */
export function dataUrl(env: { VITE_CODLE_DATA_URL?: string; BASE_URL: string }): string {
  return (env.VITE_CODLE_DATA_URL?.trim() || `${env.BASE_URL.replace(/\/*$/, '/')}data`).replace(/\/+$/, '');
}

/** One file fetched and checked; throws with a message that says what went wrong. */
async function load<T>(url: string, is: (x: unknown) => x is T, what: string): Promise<T> {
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

/** Puzzle `number`'s answer file. A file that says it is another puzzle's is refused. */
export const loadAnswer = (base: string, number: number): Promise<Answer> =>
  load(`${base}/${answerName(number)}`, (x): x is Answer => isAnswer(x) && x.number === number, `answer #${number}`);

/** The valid guesses. */
export const loadGuesses = (base: string): Promise<MoveNames> => load(`${base}/${GUESSES_NAME}`, isMoveNames, 'the list of valid guesses');

/** Shape checks, shared with the build's (scripts/moves.ts, scripts/queue.ts). */
export const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
export const isStrings = (x: unknown): x is string[] => Array.isArray(x) && x.every((s) => typeof s === 'string');
const isNumbers = (x: unknown, length: number): boolean => Array.isArray(x) && x.length === length && x.every((n) => Number.isFinite(n));

function isAnswerMove(x: unknown): x is AnswerMove {
  return (
    isObject(x) &&
    typeof x.character === 'string' &&
    x.character !== '' &&
    MOONS.includes(x.moon as Moon) &&
    typeof x.input === 'string' &&
    x.input !== '' &&
    isStrings(x.alts) &&
    (x.image === null || typeof x.image === 'string')
  );
}

/** Whether `x` is an answer file the game can run on. */
export function isAnswer(x: unknown): x is Answer {
  return (
    isObject(x) &&
    Number.isInteger(x.number) &&
    (x.number as number) >= 1 &&
    Array.isArray(x.moves) &&
    x.moves.length > 0 &&
    x.moves.every(isAnswerMove) &&
    Array.isArray(x.boxes) &&
    x.boxes.every((b) => isNumbers(b, 5)) &&
    isObject(x.view) &&
    isNumbers([x.view.x1, x.view.y1, x.view.x2, x.view.y2], 4)
  );
}

/** Whether `x` is a list of valid guesses: at least one character, each moon a list of moves' names. */
export function isMoveNames(x: unknown): x is MoveNames {
  return (
    isObject(x) &&
    Object.keys(x).length > 0 &&
    Object.values(x).every((moons) => isObject(moons) && Object.entries(moons).every(([moon, moves]) => MOONS.includes(moon as Moon) && Array.isArray(moves) && moves.every((names) => isStrings(names) && names.length > 0)))
  );
}
