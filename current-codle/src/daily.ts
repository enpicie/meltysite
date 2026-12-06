// Which day it is and which puzzle that day plays. Nothing is picked here: the day's puzzle number
// is counted from the launch day, and the answer with that number was put in the queue ahead of
// time (scripts/queue.ts).
//
// A player's day is the date on their own device, as Wordle's is: the move changes at their own
// midnight (localDay). So the same puzzle is live somewhere in the world for about 50 hours (from
// midnight at UTC+14 to midnight at UTC-12), and a player ahead can tell the answer to one behind.
// The build and the stats service count in UTC (utcDay), and allow for players up to a day either
// side of it (scripts/queue.ts LEAD_DAYS, tally.ts).

/**
 * The day puzzle #1 is played, on each player's own calendar: the release day.
 * It never changes: it decides every day's number, and the build stops if the record was made
 * for another day (scripts/queue.ts).
 */
export const LAUNCH = '2026-12-05';

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

/** `YYYY-MM-DD` naming a real calendar date. */
export function isDay(s: string): boolean {
  const m = DAY.exec(s);
  if (!m) return false;
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return date.toISOString().slice(0, 10) === s;
}

/** The date in UTC at `now`, `YYYY-MM-DD`: the build's day and the stats service's (tally.ts), never a player's. */
export const utcDay = (now: Date): string => now.toISOString().slice(0, 10);

const pad = (n: number, width: number): string => String(n).padStart(width, '0');

/** The player's date at `now`, `YYYY-MM-DD`: the year, month and day on the device's clock, in the device's time zone. */
export const localDay = (now: Date): string => `${pad(now.getFullYear(), 4)}-${pad(now.getMonth() + 1, 2)}-${pad(now.getDate(), 2)}`;

/**
 * The day to play: the player's date today (localDay), or with `?day=YYYY-MM-DD` a past day from
 * the archive (`picked` is then true). The archive is every day from the launch day to yesterday
 * (the page's Archive button picks one off a calendar); today and the days ahead can't be picked,
 * so players can't go to days not yet played. A `?day` that is not such a
 * day is returned as `ignored`, so the page can say so, and today is played. With `anyDay` (the
 * dev server only) any real date can be picked, for testing.
 */
export function dayOf(search: string, now: Date, anyDay: boolean, launch: string = LAUNCH): { day: string; picked: boolean; ignored?: string } {
  const today = localDay(now);
  const asked = new URLSearchParams(search).get('day');
  if (asked === null || asked === today) return { day: today, picked: false };
  const inArchive = isDay(asked) && (anyDay || (asked >= launch && asked < today));
  return inArchive ? { day: asked, picked: true } : { day: today, picked: false, ignored: asked };
}

/**
 * The moment the page takes as now: the clock's. On the dev server (`dev`), `?today=YYYY-MM-DD`
 * makes it noon on that day instead, to try another day's page: its game and its archive. The
 * built page never reads it.
 */
export function nowOf(search: string, clock: Date, dev: boolean): Date {
  const asked = new URLSearchParams(search).get('today');
  if (!dev || asked === null || !isDay(asked)) return clock;
  const m = DAY.exec(asked)!;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
}

/** The puzzle number `day` plays: 1 on the launch day, one more each day after. Below 1 before launch. */
export function puzzleNumber(day: string, launch: string = LAUNCH): number {
  return Math.round((Date.parse(day) - Date.parse(launch)) / DAY_MS) + 1;
}

/** The page's today: the puzzle number of the player's date at `now` (localDay), for their own stats and streak. */
export const localPuzzle = (now: Date, launch: string = LAUNCH): number => puzzleNumber(localDay(now), launch);

/** The day puzzle `number` is played. */
export function dayOfPuzzle(number: number, launch: string = LAUNCH): string {
  return utcDay(new Date(Date.parse(launch) + (number - 1) * DAY_MS));
}
