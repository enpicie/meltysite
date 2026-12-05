// The page's side of the stats across players (the tally, tally.ts): when the player finishes,
// one send; when a finished player opens the page, one read. The player's own stats (stats.ts) are
// saved before any of this runs and never depend on it. Any failure, a slow answer (3 seconds), a
// wrong-shaped answer, no address, a send already in flight or storage that can't record a send:
// nothing to show, no error, nothing else changes.
import { outOfGuesses, over, solved, type Day, type Store } from './game.ts';
import { isFinished, isTally, takesResults, type Finished, type Tally } from './tally.ts';

/** How long a send or a read may take before the page stops waiting. */
export const TIMEOUT_MS = 3000;

/**
 * How long a send that has started holds off every other send for its puzzle (a reload, a second
 * tab): the 3-second limit with room to spare for a slow page. A send whose page was closed before
 * it was answered is tried again only after this, as a failed one is.
 */
export const SENDING_HOLD_MS = 10_000;

/**
 * What this browser keeps about the sends: puzzles it has been counted for (the endpoint answered a
 * send), sends started and not yet answered (puzzle and when), and results not yet counted.
 */
export const SENT_KEY = 'current-codle:tally-sent';
export const SENDING_KEY = 'current-codle:tally-sending';
export const PENDING_KEY = 'current-codle:tally-pending';

/**
 * The endpoint's address: VITE_CURRENT_CODLE_STATS_URL when it was set at build time (the
 * release sets it to Terraform's current_codle_stats_url output), else the same-origin path the
 * dev server and `npm run preview` proxy to the local API, as the frame data page does.
 */
export function tallyUrl(env: { VITE_CURRENT_CODLE_STATS_URL?: string }): string {
  return env.VITE_CURRENT_CODLE_STATS_URL?.trim() || '/api/current-codle-stats';
}

export interface TallyDeps {
  url: string;
  store: Store;
  fetch: typeof fetch;
  now: () => Date;
}

/** The finished game the page sends for `d`, or null while it is still being played. */
export function finishedOf(d: Day): Finished | null {
  if (!over(d)) return null;
  const finish = solved(d) ? 'solved' : outOfGuesses(d) ? 'ran-out' : 'gave-up';
  return { puzzle: d.answer.number, finish, guesses: d.guesses.length };
}

function readJson(store: Store, key: string): unknown {
  try {
    return JSON.parse(store?.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

/** Writes `value` and reads it back: false when storage is missing, full or doesn't keep it. */
function record(store: Store, key: string, value: unknown): boolean {
  if (!store) return false;
  const text = JSON.stringify(value);
  try {
    store.setItem(key, text);
    return store.getItem(key) === text;
  } catch {
    return false;
  }
}

/** The puzzles sent for, still open at `now` (older ones can never be sent again, so they are dropped). */
function sentFor(store: Store, now: Date): number[] {
  const saved = readJson(store, SENT_KEY);
  return Array.isArray(saved) ? saved.filter((n): n is number => Number.isInteger(n) && takesResults(n, now)) : [];
}

/** Results not yet counted, still open at `now`; the rest are dropped. */
function pendingFor(store: Store, now: Date): Finished[] {
  const saved = readJson(store, PENDING_KEY);
  return Array.isArray(saved) ? saved.filter((f): f is Finished => isFinished(f) && takesResults(f.puzzle, now)) : [];
}

interface Sending {
  puzzle: number;
  /** When the send started, in milliseconds since 1970. */
  at: number;
}

const isSending = (x: unknown): x is Sending =>
  typeof x === 'object' && x !== null && Number.isInteger((x as Sending).puzzle) && Number.isFinite((x as Sending).at);

/** Sends started and not yet answered, for puzzles still open at `now`; the rest are dropped. */
function sendingFor(store: Store, now: Date): Sending[] {
  const saved = readJson(store, SENDING_KEY);
  return Array.isArray(saved) ? saved.filter((s): s is Sending => isSending(s) && takesResults(s.puzzle, now)) : [];
}

/** Whether a send for `puzzle` started less than SENDING_HOLD_MS from `now` (either way, so a clock set back can't hold it off for good). */
const inFlight = (store: Store, puzzle: number, now: Date): boolean =>
  sendingFor(store, now).some((s) => s.puzzle === puzzle && Math.abs(now.getTime() - s.at) < SENDING_HOLD_MS);

/** Forgets the send `mine` started, and only that one: another tab's later send for the same puzzle stays. */
function forgetSending(store: Store, mine: Sending, now: Date): void {
  record(store, SENDING_KEY, sendingFor(store, now).filter((s) => s.puzzle !== mine.puzzle || s.at !== mine.at));
}

/** One request with the 3-second limit; the row it answers with, or null. The timer is always cleared. */
async function ask(deps: TallyDeps, puzzle: number, init: RequestInit, url: string): Promise<Tally | null> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    const response = await deps.fetch(url, { ...init, signal: abort.signal });
    if (!response.ok) return null;
    const body: unknown = await response.json();
    return isTally(body) && body.puzzle === puzzle ? body : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Sends one finished game, at most once at a time per puzzle across this browser's tabs and
 * reloads: not while another send for it is in flight, and not at all when storage can't record
 * that the send started (a count that can't be kept to once isn't sent). The check and the record
 * happen before the request, with nothing awaited between them. On success the puzzle is
 * remembered as sent and its pending result dropped; on failure the started send is forgotten, so
 * the next load tries again.
 */
async function send(deps: TallyDeps, f: Finished): Promise<Tally | null> {
  const started = deps.now();
  if (inFlight(deps.store, f.puzzle, started)) return null;
  const mine: Sending = { puzzle: f.puzzle, at: started.getTime() };
  if (!record(deps.store, SENDING_KEY, [...sendingFor(deps.store, started).filter((s) => s.puzzle !== f.puzzle), mine])) return null;
  const tally = await ask(deps, f.puzzle, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(f) }, deps.url);
  const now = deps.now();
  if (tally) {
    // If "sent" can't be kept, the started send is kept instead, so nothing is sent again for SENDING_HOLD_MS.
    if (!record(deps.store, SENT_KEY, [...sentFor(deps.store, now).filter((n) => n !== f.puzzle), f.puzzle])) return tally;
    record(deps.store, PENDING_KEY, pendingFor(deps.store, now).filter((p) => p.puzzle !== f.puzzle));
  }
  forgetSending(deps.store, mine, now);
  return tally;
}

const read = (deps: TallyDeps, puzzle: number): Promise<Tally | null> =>
  ask(deps, puzzle, { method: 'GET', headers: { accept: 'application/json' } }, `${deps.url}?puzzle=${puzzle}`);

/**
 * The row to show under the result of `d`, or null to show nothing from the service. Makes no
 * request while the day is being played or when it was played by `?day=` (`picked`). For a
 * finished day: when this browser has already been counted for it, one read; otherwise, while the
 * puzzle still takes results, the result is kept as pending and sent once (a failed send stays
 * pending for the next load; while another send for it is in flight, or when storage can't record
 * the send, nothing is sent and nothing shown); past that, one read.
 */
export async function tallyFor(d: Day, picked: boolean, deps: TallyDeps): Promise<Tally | null> {
  const f = finishedOf(d);
  if (!f || picked) return null;
  const now = deps.now();
  if (sentFor(deps.store, now).includes(f.puzzle)) return read(deps, f.puzzle);
  if (!takesResults(f.puzzle, now)) return read(deps, f.puzzle);
  record(deps.store, PENDING_KEY, [...pendingFor(deps.store, now).filter((p) => p.puzzle !== f.puzzle), f]);
  return send(deps, f);
}

/**
 * On load: sends any result still pending for a puzzle other than `today` (in practice
 * yesterday's, finished just before the player's midnight when the send failed) while it still
 * takes results, once each; anything no longer open is dropped. Today's own is `tallyFor`'s.
 */
export async function sendPending(today: number, deps: TallyDeps): Promise<void> {
  const now = deps.now();
  const pending = pendingFor(deps.store, now);
  const saved = readJson(deps.store, PENDING_KEY);
  if (Array.isArray(saved) && saved.length !== pending.length) record(deps.store, PENDING_KEY, pending);
  const sent = sentFor(deps.store, now);
  for (const f of pending) if (f.puzzle !== today && !sent.includes(f.puzzle)) await send(deps, f);
}
