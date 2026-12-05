// The player's own stats, as Wordle keeps them: played, solved, streaks and how many guesses
// each solve took. Kept in this browser only (one storage key), so there is nothing to sign in
// to and nothing to fail; clearing site data clears them.
import { MAX_GUESSES, over, solved, type Day, type Store } from './game.ts';

/** How each finished puzzle ended, by puzzle number: the guesses it was solved in, or 0 when it wasn't (gave up, or out of guesses). */
export type Results = Record<number, number>;

export const STATS_KEY = 'current-codle:stats';

/** The stored results. Anything that doesn't read back as a result is left out. */
export function readResults(store: Store): Results {
  let saved: unknown = null;
  try {
    saved = JSON.parse(store?.getItem(STATS_KEY) ?? 'null');
  } catch {
    saved = null;
  }
  const results: Results = {};
  if (typeof saved !== 'object' || saved === null || Array.isArray(saved)) return results;
  for (const [key, value] of Object.entries(saved)) {
    const number = Number(key);
    if (Number.isInteger(number) && number >= 1 && Number.isInteger(value) && value >= 0 && value <= MAX_GUESSES) results[number] = value;
  }
  return results;
}

/**
 * Adds a finished day's result and saves. A day still being played adds nothing, and a puzzle
 * already recorded keeps its first result. Returns the results either way.
 */
export function recordResult(store: Store, d: Day): Results {
  const results = readResults(store);
  const number = d.answer.number;
  if (!over(d) || number in results) return results;
  results[number] = solved(d) ? d.guesses.length : 0;
  try {
    store?.setItem(STATS_KEY, JSON.stringify(results));
  } catch {
    // Storage full or blocked: the stats shown still include today; only a reload forgets it.
  }
  return results;
}

export interface Stats {
  played: number;
  solved: number;
  /** Solved out of played, as a whole percent; 0 when nothing was played. */
  solvedPercent: number;
  /** Puzzles solved in a row up to today's (or yesterday's, while today's isn't finished). */
  streak: number;
  maxStreak: number;
  /** How many puzzles were solved in 1, 2, … MAX_GUESSES guesses: index 0 is one guess. */
  distribution: number[];
}

/** The stats `results` add up to, on the day puzzle `today` is played. */
export function statsOf(results: Results, today: number): Stats {
  const numbers = Object.keys(results).map(Number);
  const wins = numbers.filter((n) => results[n] > 0);
  const won = new Set(wins);
  const distribution = Array.from({ length: MAX_GUESSES }, () => 0);
  for (const n of wins) distribution[results[n] - 1]++;

  let maxStreak = 0;
  for (const n of wins) {
    if (won.has(n - 1)) continue; // not the start of a run
    let length = 1;
    while (won.has(n + length)) length++;
    maxStreak = Math.max(maxStreak, length);
  }
  // Today's puzzle not finished yet doesn't break the streak; one finished and not solved does.
  let streak = 0;
  const from = today in results ? today : today - 1;
  for (let n = from; won.has(n); n--) streak++;

  return { played: numbers.length, solved: wins.length, solvedPercent: numbers.length ? Math.round((wins.length / numbers.length) * 100) : 0, streak, maxStreak, distribution };
}
