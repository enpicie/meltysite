// The tally: how a puzzle went for everyone who finished it. One row per puzzle number, 14
// counters and nothing about any player. This file is the one definition both sides use: the page
// (tally-client.ts) sends a finished game and checks the row it gets back, and the endpoint
// (frame-data/api/src/current-codle-stats.ts) checks the send and writes the row. The player's own
// stats are stats.ts, kept in the browser; nothing here touches them.
import { puzzleNumber, utcDay } from './daily.ts';
import { GIVE_UP_AFTER, MAX_GUESSES } from './limits.ts';

/** How a player finished: solved it, gave up, or used all 10 guesses without solving it. */
export type Finish = 'solved' | 'gave-up' | 'ran-out';

/** What the page sends when the player finishes, and all it sends. */
export interface Finished {
  puzzle: number;
  finish: Finish;
  /** Guesses made, the solving one included. */
  guesses: number;
}

/** A puzzle's row as the endpoint returns it. */
export interface Tally {
  puzzle: number;
  /** Players who finished the puzzle: solved + gaveUp + ranOut. */
  finished: number;
  solved: number;
  gaveUp: number;
  ranOut: number;
  /** How many solved it in 1, 2, … MAX_GUESSES guesses: index 0 is one guess. Adds up to `solved`. */
  solvedIn: number[];
}

/** The largest body the endpoint reads, in bytes. A real send is about 50. */
export const MAX_BODY_BYTES = 256;

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isCount = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) >= 0;
const isPuzzle = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) >= 1;

/**
 * Whether `x` is exactly a finished game the page can produce (game.ts): the three fields and no
 * others; solved in 1 to 10 guesses; gave up after 5 to 9 (Give up is offered from the 5th guess
 * and the day is over at the 10th); ran out at exactly 10.
 */
export function isFinished(x: unknown): x is Finished {
  if (!isObject(x) || Object.keys(x).length !== 3 || !isPuzzle(x.puzzle) || !Number.isInteger(x.guesses)) return false;
  const guesses = x.guesses as number;
  switch (x.finish) {
    case 'solved':
      return guesses >= 1 && guesses <= MAX_GUESSES;
    case 'gave-up':
      return guesses >= GIVE_UP_AFTER && guesses < MAX_GUESSES;
    case 'ran-out':
      return guesses === MAX_GUESSES;
    default:
      return false;
  }
}

/** Whether `x` is a puzzle's row that adds up: every count a whole number, the parts summing to the whole. */
export function isTally(x: unknown): x is Tally {
  if (!isObject(x) || !isPuzzle(x.puzzle) || !isCount(x.finished) || !isCount(x.solved) || !isCount(x.gaveUp) || !isCount(x.ranOut)) return false;
  const solvedIn = x.solvedIn;
  if (!Array.isArray(solvedIn) || solvedIn.length !== MAX_GUESSES || !solvedIn.every(isCount)) return false;
  return x.finished === x.solved + x.gaveUp + x.ranOut && solvedIn.reduce((a: number, b: number) => a + b, 0) === x.solved;
}

/**
 * The puzzle number of the UTC date at `now` (daily.ts). Below 1 before launch. A player's own
 * number (their device's date, daily.ts localDay) is this one, or one ahead (as far ahead as
 * UTC+14), or one behind (as far behind as UTC-12).
 */
export const utcPuzzle = (now: Date): number => puzzleNumber(utcDay(now));

/**
 * Whether a finished game of `puzzle` is still counted at `now`: from two behind the UTC date's
 * number to one ahead of it, never before launch. That is today's or yesterday's puzzle for a
 * player anywhere from UTC-12 to UTC+14.
 */
export function takesResults(puzzle: number, now: Date): boolean {
  const utc = utcPuzzle(now);
  return puzzle >= 1 && puzzle >= utc - 2 && puzzle <= utc + 1;
}

/** Whether `puzzle`'s row can be read at `now`: up to one ahead of the UTC date's number (today's anywhere in the world), never before launch. */
export const canRead = (puzzle: number, now: Date): boolean => puzzle >= 1 && puzzle <= utcPuzzle(now) + 1;
