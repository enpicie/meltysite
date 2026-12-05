import { afterEach, describe, expect, it, vi } from 'vitest';
import { LAUNCH, dayOf, dayOfPuzzle, puzzleNumber } from '../../src/daily.ts';
import { MAX_GUESSES, giveUp, openDay, play, storageKey, type Day, type Store } from '../../src/game.ts';
import type { Guess } from '../../src/guess.ts';
import { STATS_KEY, readResults, recordResult } from '../../src/stats.ts';
import { canRead, isFinished, isTally, takesResults, utcPuzzle, type Tally } from '../../src/tally.ts';
import { PENDING_KEY, SENDING_HOLD_MS, SENDING_KEY, SENT_KEY, TIMEOUT_MS, finishedOf, sendPending, tallyFor, tallyUrl, type TallyDeps } from '../../src/tally-client.ts';
import { answerFor, names } from '../helpers/fixture.ts';
import { AHEAD, BEHIND, inZone } from '../helpers/zone.ts';

const DAY_MS = 86_400_000;
const noonOf = (n: number): Date => new Date(Date.parse(LAUNCH) + (n - 1) * DAY_MS + DAY_MS / 2);
const TODAY = 10;
const URL = 'https://api.example/prod/current-codle-stats';

const akiha = (moon: Guess['moon'], typed: string): Guess => ({ moon, character: 'Akiha_Tohno', move: typed });
const RIGHT = akiha('crescent', '5A');
const WRONG = akiha('full', 'j.2C');

function memory(): NonNullable<Store> & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) };
}

/** Puzzle `number` played in `store` with `wrong` wrong guesses, then ended the given way. */
function played(store: Store, number: number, wrong: number, end: 'solve' | 'give up' | 'leave'): Day {
  let d = openDay(names, dayOfPuzzle(number), answerFor('akiha:crescent:5A', number), store);
  for (let i = 0; i < wrong; i++) d = play(d, WRONG, names, store);
  if (end === 'solve') d = play(d, RIGHT, names, store);
  if (end === 'give up') d = giveUp(d, store);
  return d;
}

/** A row nobody has added to yet. */
const emptyTally = (puzzle: number): Tally => ({ puzzle, finished: 0, solved: 0, gaveUp: 0, ranOut: 0, solvedIn: Array.from({ length: MAX_GUESSES }, () => 0) });
const row = (puzzle: number, patch: Partial<Tally> = {}): Tally => ({ ...emptyTally(puzzle), finished: 1, solved: 1, solvedIn: [0, 0, 1, ...Array(7).fill(0)], ...patch });
const answer = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));

/** A fetch stand-in that answers with the row for whatever puzzle was asked about. */
function service(reply: (puzzle: number, init: RequestInit) => Promise<Response> = (p) => answer(row(p))) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch = vi.fn(async (url: string | URL | Request, init: RequestInit = {}) => {
    calls.push({ url: String(url), init });
    const puzzle = init.body ? JSON.parse(String(init.body)).puzzle : Number(new globalThis.URL(String(url)).searchParams.get('puzzle'));
    return reply(puzzle, init);
  });
  return { fetch: fetch as unknown as typeof globalThis.fetch, calls };
}

const deps = (store: Store, fetch: typeof globalThis.fetch, now = noonOf(TODAY)): TallyDeps => ({ url: URL, store, fetch, now: () => now });

afterEach(() => {
  vi.useRealTimers();
});

describe('what a finished game is (shared with the endpoint)', () => {
  it('takes exactly the three fields, with the combinations the game can produce', () => {
    expect(isFinished({ puzzle: 1, finish: 'solved', guesses: 1 })).toBe(true);
    expect(isFinished({ puzzle: 1, finish: 'solved', guesses: MAX_GUESSES })).toBe(true);
    expect(isFinished({ puzzle: 1, finish: 'gave-up', guesses: 5 })).toBe(true);
    expect(isFinished({ puzzle: 1, finish: 'gave-up', guesses: 9 })).toBe(true);
    expect(isFinished({ puzzle: 1, finish: 'ran-out', guesses: 10 })).toBe(true);
    for (const bad of [
      { puzzle: 1, finish: 'gave-up', guesses: 4 },
      { puzzle: 1, finish: 'gave-up', guesses: 10 },
      { puzzle: 1, finish: 'ran-out', guesses: 9 },
      { puzzle: 1, finish: 'solved', guesses: 0 },
      { puzzle: 0, finish: 'solved', guesses: 1 },
      { puzzle: 1, finish: 'solved', guesses: 1, extra: 1 },
      { puzzle: 1, finish: 'solved' },
      null,
      [1, 'solved', 1],
    ])
      expect(isFinished(bad), JSON.stringify(bad)).toBe(false);
  });

  it('matches what the page sends for each way a day ends', () => {
    const store = memory();
    expect(finishedOf(played(store, 3, 2, 'solve'))).toEqual({ puzzle: 3, finish: 'solved', guesses: 3 });
    expect(finishedOf(played(store, 4, 6, 'give up'))).toEqual({ puzzle: 4, finish: 'gave-up', guesses: 6 });
    expect(finishedOf(played(store, 5, MAX_GUESSES, 'leave'))).toEqual({ puzzle: 5, finish: 'ran-out', guesses: 10 });
    expect(finishedOf(played(store, 6, 3, 'leave'))).toBeNull();
    for (const d of [played(store, 7, 0, 'solve'), played(store, 8, 9, 'solve'), played(store, 9, 5, 'give up'), played(store, 11, 9, 'give up')]) expect(isFinished(finishedOf(d))).toBe(true);
  });

  it('checks a row adds up before it is shown', () => {
    expect(isTally(row(3))).toBe(true);
    expect(isTally(emptyTally(3))).toBe(true);
    expect(isTally(row(3, { finished: 2 }))).toBe(false);
    expect(isTally(row(3, { solvedIn: Array(10).fill(0) }))).toBe(false);
    expect(isTally(row(3, { solvedIn: [1] }))).toBe(false);
    expect(isTally({ ...row(3), finished: '1' })).toBe(false);
    expect(isTally({ error: 'x' })).toBe(false);
  });

  it("takes from two behind the UTC date's number to one ahead, and reads up to one ahead, at the minute around UTC midnight", () => {
    const midnight = Date.parse(LAUNCH) + TODAY * DAY_MS; // puzzle TODAY + 1's first moment, UTC
    const around = [TODAY - 4, TODAY - 3, TODAY - 2, TODAY - 1, TODAY, TODAY + 1, TODAY + 2, TODAY + 3];
    const takes = (at: number) => around.filter((n) => takesResults(n, new Date(at)));
    const reads = (at: number) => around.filter((n) => canRead(n, new Date(at)));
    for (const at of [midnight - 60_000, midnight - 1]) {
      expect(utcPuzzle(new Date(at))).toBe(TODAY);
      expect(takes(at)).toEqual([TODAY - 2, TODAY - 1, TODAY, TODAY + 1]);
      expect(reads(at)).toEqual([TODAY - 4, TODAY - 3, TODAY - 2, TODAY - 1, TODAY, TODAY + 1]);
    }
    for (const at of [midnight, midnight + 59_999]) {
      expect(utcPuzzle(new Date(at))).toBe(TODAY + 1);
      expect(takes(at)).toEqual([TODAY - 1, TODAY, TODAY + 1, TODAY + 2]);
      expect(reads(at)).toEqual([TODAY - 4, TODAY - 3, TODAY - 2, TODAY - 1, TODAY, TODAY + 1, TODAY + 2]);
    }
  });

  it('never takes or reads below 1: before launch, and on launch day', () => {
    const launch = Date.parse(LAUNCH);
    expect([0, 1, 2].map((n) => takesResults(n, new Date(launch - DAY_MS - 1)))).toEqual([false, false, false]);
    expect([0, 1, 2].map((n) => takesResults(n, new Date(launch - 1)))).toEqual([false, true, false]); // UTC+14 is on launch day already
    expect([0, 1, 2].map((n) => canRead(n, new Date(launch - 1)))).toEqual([false, true, false]);
    expect([-1, 0, 1, 2, 3].map((n) => takesResults(n, new Date(launch + DAY_MS / 2)))).toEqual([false, false, true, true, false]);
  });

  it("takes today's and yesterday's puzzle, and reads today's, for a player at UTC+14 and one at UTC-12, at every hour of a UTC day", () => {
    const start = Date.parse(LAUNCH) + (TODAY - 1) * DAY_MS;
    const seen: Record<string, Set<number>> = { [AHEAD]: new Set(), [BEHIND]: new Set() };
    for (let at = start - 60_000; at <= start + DAY_MS + 60_000; at += 30 * 60_000) {
      const now = new Date(at);
      for (const zone of [AHEAD, BEHIND]) {
        // The page's own count (main.ts: dayOf on the live page, then puzzleNumber), on that player's device.
        const mine = inZone(zone, () => puzzleNumber(dayOf('', now, false).day));
        const what = `${zone} at ${now.toISOString()}`;
        expect(takesResults(mine, now), what).toBe(true);
        expect(takesResults(mine - 1, now), what).toBe(true);
        expect(canRead(mine, now), what).toBe(true);
        seen[zone].add(mine - utcPuzzle(now));
      }
    }
    // Both ends of the window are reached: UTC+14 a day ahead of UTC, UTC-12 a day behind.
    expect([...seen[AHEAD]].sort()).toEqual([0, 1]);
    expect([...seen[BEHIND]].sort()).toEqual([-1, 0]);
  });
});

describe('where the page sends', () => {
  it('to the build-time address, else the same-origin path the local API answers', () => {
    expect(tallyUrl({ VITE_CURRENT_CODLE_STATS_URL: ` ${URL} ` })).toBe(URL);
    expect(tallyUrl({ VITE_CURRENT_CODLE_STATS_URL: ' ' })).toBe('/api/current-codle-stats');
    expect(tallyUrl({})).toBe('/api/current-codle-stats');
  });
});

describe('the send and the read', () => {
  it('makes no request while the day is being played', async () => {
    const store = memory();
    const { fetch, calls } = service();
    expect(await tallyFor(played(store, TODAY, 3, 'leave'), false, deps(store, fetch))).toBeNull();
    expect(calls).toEqual([]);
  });

  it('makes no request for a day played by ?day=, finished or not', async () => {
    const store = memory();
    const { fetch, calls } = service();
    for (const d of [played(store, TODAY, 2, 'solve'), played(store, TODAY - 1, 6, 'give up'), played(store, TODAY, 2, 'leave')]) expect(await tallyFor(d, true, deps(store, fetch))).toBeNull();
    expect(calls).toEqual([]);
    expect(store.map.has(SENT_KEY) || store.map.has(PENDING_KEY)).toBe(false);
  });

  it('sends once when the player finishes: the three fields as JSON, and shows the row it answers with', async () => {
    const store = memory();
    const { fetch, calls } = service();
    const d = played(store, TODAY, 2, 'solve');
    expect(await tallyFor(d, false, deps(store, fetch))).toEqual(row(TODAY));
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(URL);
    expect(calls[0]!.init.method).toBe('POST');
    expect(new Headers(calls[0]!.init.headers).get('content-type')).toBe('application/json');
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ puzzle: TODAY, finish: 'solved', guesses: 3 });
    expect(JSON.parse(store.map.get(SENT_KEY)!)).toEqual([TODAY]);
    expect(JSON.parse(store.map.get(PENDING_KEY)!)).toEqual([]);
  });

  it('never sends twice for a puzzle once counted (a reload, a second tab): it reads instead', async () => {
    const store = memory();
    const { fetch, calls } = service();
    const d = played(store, TODAY, 1, 'solve');
    await tallyFor(d, false, deps(store, fetch));
    // The reload: the day is opened again from storage.
    const reopened = openDay(names, d.day, d.answer, store);
    expect(await tallyFor(reopened, false, deps(store, fetch))).toEqual(row(TODAY));
    await tallyFor(reopened, false, deps(store, fetch));
    expect(calls.map((c) => c.init.method)).toEqual(['POST', 'GET', 'GET']);
    expect(calls[1]!.url).toBe(`${URL}?puzzle=${TODAY}`);
  });

  it('retries a failed send on the next load while the puzzle takes results, then drops it', async () => {
    const store = memory();
    const down = service(() => Promise.reject(new TypeError('Failed to fetch')));
    const d = played(store, TODAY, 6, 'give up');
    expect(await tallyFor(d, false, deps(store, down.fetch))).toBeNull();
    expect(JSON.parse(store.map.get(PENDING_KEY)!)).toEqual([{ puzzle: TODAY, finish: 'gave-up', guesses: 6 }]);
    expect(store.map.has(SENT_KEY)).toBe(false);

    // Next load, same day: today's own is sent again by tallyFor.
    const up = service();
    expect(await tallyFor(d, false, deps(store, up.fetch))).toEqual(row(TODAY));
    expect(up.calls.map((c) => c.init.method)).toEqual(['POST']);
    expect(JSON.parse(store.map.get(PENDING_KEY)!)).toEqual([]);
  });

  it("sends yesterday's failed result on a load after midnight, once, while it is still open", async () => {
    const store = memory();
    const down = service(() => answer({ error: 'x' }, 500));
    await tallyFor(played(store, TODAY, 2, 'solve'), false, deps(store, down.fetch));
    const tomorrow = noonOf(TODAY + 1);
    const up = service();
    await sendPending(TODAY + 1, deps(store, up.fetch, tomorrow));
    await sendPending(TODAY + 1, deps(store, up.fetch, tomorrow));
    expect(up.calls).toHaveLength(1);
    expect(JSON.parse(String(up.calls[0]!.init.body))).toEqual({ puzzle: TODAY, finish: 'solved', guesses: 3 });
    expect(JSON.parse(store.map.get(SENT_KEY)!)).toEqual([TODAY]);
  });

  it("sends a result finished just before the player's midnight, whose send failed, on their next load, as far behind UTC as UTC-12", async () => {
    const store = memory();
    // Puzzle TODAY at 23:59 at UTC-12 is 11:59 UTC the next day; the send fails.
    const finishedAt = new Date(Date.parse(LAUNCH) + TODAY * DAY_MS + DAY_MS / 2 - 60_000);
    expect(inZone(BEHIND, () => puzzleNumber(dayOf('', finishedAt, false).day))).toBe(TODAY);
    const down = service(() => Promise.reject(new TypeError('Failed to fetch')));
    await tallyFor(played(store, TODAY, 2, 'solve'), false, deps(store, down.fetch, finishedAt));
    // Their next load is late the next evening: 23:00 at UTC-12, two UTC days after the puzzle's.
    const nextLoad = new Date(finishedAt.getTime() + 23 * 3_600_000);
    expect(inZone(BEHIND, () => puzzleNumber(dayOf('', nextLoad, false).day))).toBe(TODAY + 1);
    expect(utcPuzzle(nextLoad)).toBe(TODAY + 2);
    const up = service();
    await sendPending(TODAY + 1, deps(store, up.fetch, nextLoad));
    expect(up.calls).toHaveLength(1);
    expect(JSON.parse(String(up.calls[0]!.init.body))).toEqual({ puzzle: TODAY, finish: 'solved', guesses: 3 });
    expect(JSON.parse(store.map.get(SENT_KEY)!)).toEqual([TODAY]);
  });

  it('drops a failed result once its puzzle no longer takes results, without a request', async () => {
    const store = memory();
    const down = service(() => answer({ error: 'x' }, 503));
    await tallyFor(played(store, TODAY, 2, 'solve'), false, deps(store, down.fetch));
    const up = service();
    await sendPending(TODAY + 3, deps(store, up.fetch, noonOf(TODAY + 3)));
    expect(up.calls).toEqual([]);
    expect(JSON.parse(store.map.get(PENDING_KEY)!)).toEqual([]);
  });

  it('makes no request on load when nothing is pending', async () => {
    const store = memory();
    const { fetch, calls } = service();
    await sendPending(TODAY, deps(store, fetch));
    expect(calls).toEqual([]);
    expect(store.map.size).toBe(0);
  });

  it('reads, never sends, a finished day whose puzzle no longer takes results', async () => {
    const store = memory();
    const { fetch, calls } = service();
    expect(await tallyFor(played(store, TODAY - 3, 2, 'solve'), false, deps(store, fetch))).toEqual(row(TODAY - 3));
    expect(calls.map((c) => c.init.method)).toEqual(['GET']);
  });
});

describe('a failed, slow or wrong-shaped answer changes nothing in the game or the player’s own stats', () => {
  const failures: [string, (puzzle: number) => Promise<Response>][] = [
    ['unreachable', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['a 500', () => answer({ error: 'Could not count this result.' }, 500)],
    ['a 429 from the gateway', () => Promise.resolve(new Response('Too Many Requests', { status: 429 }))],
    ['not JSON', () => Promise.resolve(new Response('<html>', { status: 200 }))],
    ['the wrong shape', () => answer({ puzzle: TODAY, finished: 'lots' })],
    ['a row that does not add up', (p) => answer(row(p, { finished: 9 }))],
    ["another puzzle's row", (p) => answer(row(p + 1))],
  ];

  it.each(failures)('%s', async (_name, reply) => {
    const store = memory();
    let d = played(store, TODAY, 2, 'solve');
    recordResult(store, d);
    const gameBefore = store.map.get(storageKey(d.day));
    const statsBefore = store.map.get(STATS_KEY);
    const dayBefore = structuredClone(d);
    const { fetch } = service(reply);
    expect(await tallyFor(d, false, deps(store, fetch))).toBeNull();
    expect(d).toEqual(dayBefore);
    expect(store.map.get(storageKey(d.day))).toBe(gameBefore);
    expect(store.map.get(STATS_KEY)).toBe(statsBefore);
    expect(readResults(store)).toEqual({ [TODAY]: 3 });
    expect(store.map.has(SENT_KEY)).toBe(false);
    // And the day plays on as before: nothing more can be added once it is over.
    d = play(d, WRONG, names, store);
    expect(d.guesses).toHaveLength(3);
  });

  it("a device whose clock is days ahead: the endpoint's refusal shows nothing, and the game and the own stats are as they were", async () => {
    const store = memory();
    // The device thinks it is three days on: it plays that day's puzzle and sends for it.
    const wrong = noonOf(TODAY + 3);
    let d = played(store, TODAY + 3, 2, 'solve');
    recordResult(store, d);
    const statsBefore = store.map.get(STATS_KEY);
    const refused = service(() => answer({ error: "That puzzle doesn't take results now." }, 400));
    expect(await tallyFor(d, false, deps(store, refused.fetch, wrong))).toBeNull();
    expect(refused.calls.map((c) => c.init.method)).toEqual(['POST']);
    expect(store.map.get(STATS_KEY)).toBe(statsBefore);
    expect(store.map.has(SENT_KEY)).toBe(false);
    expect(readResults(store)).toEqual({ [TODAY + 3]: 3 });
    d = play(d, WRONG, names, store);
    expect(d.guesses).toHaveLength(3);
  });

  it(`gives up waiting after ${TIMEOUT_MS / 1000} seconds and leaves no timer running`, async () => {
    vi.useFakeTimers();
    const store = memory();
    const d = played(store, TODAY, 2, 'solve');
    recordResult(store, d);
    const statsBefore = store.map.get(STATS_KEY);
    const hang = service((_p, init) => new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))));
    const pending = tallyFor(d, false, deps(store, hang.fetch));
    await vi.advanceTimersByTimeAsync(TIMEOUT_MS - 1);
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    expect(store.map.get(STATS_KEY)).toBe(statsBefore);
  });

  it('clears its timer when the answer comes in time', async () => {
    vi.useFakeTimers();
    const store = memory();
    const { fetch } = service();
    expect(await tallyFor(played(store, TODAY, 0, 'solve'), false, deps(store, fetch))).not.toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('with no storage at all, sends nothing (it could not be kept to once), shows nothing and throws nothing', async () => {
    const { fetch, calls } = service();
    expect(await tallyFor(played(null, TODAY, 0, 'solve'), false, deps(null, fetch))).toBeNull();
    expect(calls).toEqual([]);
  });

  it('ignores stored bookkeeping that does not read back (a started send included)', async () => {
    const store = memory();
    store.map.set(SENDING_KEY, JSON.stringify([{ puzzle: TODAY, at: 'soon' }, { puzzle: 'x', at: 1 }, null]));
    const { fetch, calls } = service();
    expect(await tallyFor(played(store, TODAY, 0, 'solve'), false, deps(store, fetch))).toEqual(row(TODAY));
    expect(calls.map((c) => c.init.method)).toEqual(['POST']);
  });

  it('ignores stored bookkeeping that does not read back', async () => {
    const store = memory();
    store.map.set(SENT_KEY, '{nope');
    store.map.set(PENDING_KEY, JSON.stringify([{ puzzle: TODAY - 1, finish: 'won', guesses: 3 }, 'x']));
    const { fetch, calls } = service();
    await sendPending(TODAY, deps(store, fetch));
    expect(calls).toEqual([]);
    expect(await tallyFor(played(store, TODAY, 0, 'solve'), false, deps(store, fetch))).toEqual(row(TODAY));
    expect(calls.map((c) => c.init.method)).toEqual(['POST']);
  });
});

describe('one count per browser: a send in flight, or one that cannot be recorded, is not repeated', () => {
  /** A fetch stand-in whose sends wait until `answer()` is called (or forever, like a page closed mid-send). */
  function held() {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const s = service(async (p) => {
      await gate;
      return answer(row(p));
    });
    return { ...s, answer: release };
  }
  const at = (ms: number): Date => new Date(noonOf(TODAY).getTime() + ms);

  it('two loads at once (two tabs) send once; the other sends nothing and shows nothing', async () => {
    const store = memory();
    const d = played(store, TODAY, 2, 'solve');
    const { fetch, calls } = service();
    const [first, second] = await Promise.all([tallyFor(d, false, deps(store, fetch)), tallyFor(openDay(names, d.day, d.answer, store), false, deps(store, fetch))]);
    expect(first).toEqual(row(TODAY));
    expect(second).toBeNull();
    expect(calls.map((c) => c.init.method)).toEqual(['POST']);
    expect(JSON.parse(store.map.get(SENT_KEY)!)).toEqual([TODAY]);
  });

  it('a reload while the send is in flight does not send again; the first send still counts', async () => {
    const store = memory();
    const d = played(store, TODAY, 2, 'solve');
    const slow = held();
    const first = tallyFor(d, false, deps(store, slow.fetch, at(0)));
    const reload = service();
    expect(await tallyFor(openDay(names, d.day, d.answer, store), false, deps(store, reload.fetch, at(1_000)))).toBeNull();
    expect(reload.calls).toEqual([]);
    slow.answer();
    expect(await first).toEqual(row(TODAY));
    expect(JSON.parse(store.map.get(SENT_KEY)!)).toEqual([TODAY]);
    // The load after that reads; it never sends.
    expect(await tallyFor(openDay(names, d.day, d.answer, store), false, deps(store, reload.fetch, at(2_000)))).toEqual(row(TODAY));
    expect(reload.calls.map((c) => c.init.method)).toEqual(['GET']);
  });

  it.each([
    ['throws on write (full)', () => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    }],
    ["doesn't keep what is written", () => undefined],
  ])('storage that %s: no send, nothing shown, the game and the own stats as they were', async (_name, setItem) => {
    const store = memory();
    const d = played(store, TODAY, 2, 'solve');
    recordResult(store, d);
    store.map.set(PENDING_KEY, JSON.stringify([{ puzzle: TODAY - 1, finish: 'gave-up', guesses: 6 }]));
    const before = new Map(store.map);
    const full: Store = { getItem: store.getItem, setItem };
    const { fetch, calls } = service();
    expect(await tallyFor(d, false, deps(full, fetch))).toBeNull();
    await sendPending(TODAY, deps(full, fetch));
    expect(calls).toEqual([]);
    expect(store.map).toEqual(before);
    expect(readResults(store)).toEqual({ [TODAY]: 3 });
  });

  it(`a send never answered (its page closed) is held off for ${SENDING_HOLD_MS / 1000} seconds, then sent again while the puzzle takes results`, async () => {
    const store = memory();
    const d = played(store, TODAY, 2, 'solve');
    void tallyFor(d, false, deps(store, held().fetch, at(0)));
    const later = service();
    expect(await tallyFor(openDay(names, d.day, d.answer, store), false, deps(store, later.fetch, at(SENDING_HOLD_MS - 1)))).toBeNull();
    expect(later.calls).toEqual([]);
    expect(await tallyFor(openDay(names, d.day, d.answer, store), false, deps(store, later.fetch, at(SENDING_HOLD_MS)))).toEqual(row(TODAY));
    expect(later.calls.map((c) => c.init.method)).toEqual(['POST']);
    expect(JSON.parse(store.map.get(SENT_KEY)!)).toEqual([TODAY]);
    expect(JSON.parse(store.map.get(SENDING_KEY)!)).toEqual([]);
  });

  it("holds off yesterday's pending send the same way", async () => {
    const store = memory();
    store.map.set(PENDING_KEY, JSON.stringify([{ puzzle: TODAY - 1, finish: 'solved', guesses: 3 }]));
    store.map.set(SENDING_KEY, JSON.stringify([{ puzzle: TODAY - 1, at: at(0).getTime() }]));
    const { fetch, calls } = service();
    await sendPending(TODAY, deps(store, fetch, at(1_000)));
    expect(calls).toEqual([]);
    await sendPending(TODAY, deps(store, fetch, at(SENDING_HOLD_MS)));
    expect(calls).toHaveLength(1);
    expect(JSON.parse(store.map.get(SENT_KEY)!)).toEqual([TODAY - 1]);
  });
});
