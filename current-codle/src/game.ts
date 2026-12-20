// One day's game: the answer, the guesses so far, and how it ended. Kept per day in storage so a
// reload keeps it; works the same with no storage at all.
import type { Answer, MoveNames } from './data.ts';
import { grade, isGuess, type Guess, type Mark, type Row } from './guess.ts';
import { GIVE_UP_AFTER, MAX_GUESSES } from './limits.ts';

/** Give up is offered from the 5th guess; a day takes at most 10 (limits.ts). */
export { GIVE_UP_AFTER, MAX_GUESSES };

/** The part of Web Storage the game uses; `null` when the browser has none to give. */
export type Store = Pick<Storage, 'getItem' | 'setItem'> | null;

export interface Day {
  day: string;
  answer: Answer;
  guesses: Guess[];
  /** One graded row per guess (see grade). Never stored: graded again from the guesses on opening. */
  rows: Row[];
  gaveUp: boolean;
}

/** The game's name, as the share text prints it. */
const NAME = 'Current Codle';

export const storageKey = (day: string): string => `current-codle:${day}`;
export const solved = (d: Day): boolean => d.rows.some((row) => row.marks.every((m) => m === 'green'));
/** Every guess used without solving it. */
export const outOfGuesses = (d: Day): boolean => !solved(d) && d.guesses.length >= MAX_GUESSES;
export const over = (d: Day): boolean => solved(d) || d.gaveUp || outOfGuesses(d);
export const canGiveUp = (d: Day): boolean => !over(d) && d.guesses.length >= GIVE_UP_AFTER;

/**
 * The game for `day` with `answer`, restored from storage. Anything stored that doesn't read back
 * as guesses is ignored, and guesses after the day was over (a solving one, or the 10th) are
 * dropped. A stored give-up counts only when the guesses that read back would have allowed it.
 */
export function openDay(names: MoveNames, day: string, answer: Answer, store: Store): Day {
  let d: Day = { day, answer, guesses: [], rows: [], gaveUp: false };
  let saved: { guesses?: unknown; gaveUp?: unknown } | null = null;
  try {
    saved = JSON.parse(store?.getItem(storageKey(day)) ?? 'null');
  } catch {
    saved = null;
  }
  if (saved && Array.isArray(saved.guesses)) {
    for (const g of saved.guesses) if (isGuess(g) && !over(d)) d = withGuess(d, g, names);
    d = { ...d, gaveUp: saved.gaveUp === true && canGiveUp(d) };
  }
  return d;
}

const withGuess = (d: Day, g: Guess, names: MoveNames): Day => ({
  ...d,
  guesses: [...d.guesses, g],
  rows: [...d.rows, grade(g, d.answer, names)],
});

function save(d: Day, store: Store): void {
  try {
    store?.setItem(storageKey(d.day), JSON.stringify({ guesses: d.guesses, gaveUp: d.gaveUp }));
  } catch {
    // Storage full or blocked: the game goes on; only a reload forgets it.
  }
}

/** Whether `g` has been guessed already: the same moon, character and move as typed. */
export const guessed = (d: Day, g: Guess): boolean => d.guesses.some((had) => had.moon === g.moon && had.character === g.character && had.move === g.move);

/** Adds a guess, unless the day is over or the guess is a repeat. */
export function play(d: Day, g: Guess, names: MoveNames, store: Store): Day {
  if (over(d) || guessed(d, g)) return d;
  const next = withGuess(d, g, names);
  save(next, store);
  return next;
}

/** Ends the day without solving it, once Give up is offered. */
export function giveUp(d: Day, store: Store): Day {
  if (!canGiveUp(d)) return d;
  const next = { ...d, gaveUp: true };
  save(next, store);
  return next;
}

/** How the day ended, in words: for the page (with a capital and a full stop there) and the share text. */
export function ending(d: Day): string {
  const n = d.guesses.length;
  const count = `${n} ${n === 1 ? 'guess' : 'guesses'}`;
  return solved(d) ? `solved in ${count}` : d.gaveUp ? `gave up after ${count}` : outOfGuesses(d) ? `not solved in ${count}` : count;
}

const SQUARE: Record<Mark, string> = { green: '🟩', yellow: '🟨', red: '🟥' };

/** One line of squares per guess, a square per field: 🟩 right, 🟨 partly right, 🟥 wrong. */
export const squares = (d: Day): string => d.rows.map((row) => row.marks.map((m) => SQUARE[m]).join('')).join('\n');

/**
 * The end screen's line under the answer, from the names of the answer's moves (the first is the
 * one shown): the others, each once and never the name shown, or '' when none is left. A name can
 * come twice when the frame data lists an input more than once.
 */
export function sameBoxes(names: readonly string[]): string {
  const others = [...new Set(names)].filter((name) => name !== names[0]);
  return others.length ? `Same boxes as ${others.join(', ')}` : '';
}

/** What Copy result copies: the game's name on a line of its own, the puzzle number and how it ended, then the squares. */
export const shareText = (d: Day): string => `${NAME}\n#${d.answer.number}: ${ending(d)}\n${squares(d)}`;
