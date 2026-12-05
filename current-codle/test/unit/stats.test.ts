import { describe, expect, it } from 'vitest';
import { MAX_GUESSES, giveUp, openDay, play, type Day, type Store } from '../../src/game.ts';
import type { Guess } from '../../src/guess.ts';
import { STATS_KEY, readResults, recordResult, statsOf } from '../../src/stats.ts';
import { answerFor, names } from '../helpers/fixture.ts';

const akiha = (moon: Guess['moon'], typed: string): Guess => ({ moon, character: 'Akiha_Tohno', move: typed });
const RIGHT = akiha('crescent', '5A');
const WRONG = akiha('full', 'j.2C');

function memory(): NonNullable<Store> & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) };
}

/** Puzzle `number` played with `wrong` wrong guesses, then ended the given way. */
function played(number: number, wrong: number, end: 'solve' | 'give up' | 'leave'): Day {
  let d = openDay(names, '2026-12-10', answerFor('akiha:crescent:5A', number), null);
  for (let i = 0; i < wrong; i++) d = play(d, WRONG, names, null);
  if (end === 'solve') d = play(d, RIGHT, names, null);
  if (end === 'give up') d = giveUp(d, null);
  return d;
}

describe("recording a day's result", () => {
  it('records a solve by its number of guesses, and anything else finished as not solved', () => {
    const store = memory();
    recordResult(store, played(1, 2, 'solve'));
    recordResult(store, played(2, 5, 'give up'));
    recordResult(store, played(3, MAX_GUESSES, 'leave'));
    recordResult(store, played(4, 0, 'solve'));
    expect(readResults(store)).toEqual({ 1: 3, 2: 0, 3: 0, 4: 1 });
    expect([...store.map.keys()]).toEqual([STATS_KEY]);
  });

  it('records nothing for a day still being played', () => {
    const store = memory();
    expect(recordResult(store, played(1, 3, 'leave'))).toEqual({});
    expect(store.map.size).toBe(0);
  });

  it("keeps a puzzle's first result", () => {
    const store = memory();
    recordResult(store, played(1, 5, 'give up'));
    expect(recordResult(store, played(1, 0, 'solve'))).toEqual({ 1: 0 });
  });

  it('still returns the result when there is no storage, or storage throws', () => {
    expect(recordResult(null, played(7, 1, 'solve'))).toEqual({ 7: 2 });
    const broken: Store = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('full');
      },
    };
    expect(recordResult(broken, played(7, 1, 'solve'))).toEqual({ 7: 2 });
    expect(readResults(broken)).toEqual({});
  });

  it('reads back only what is a result', () => {
    const store = memory();
    for (const bad of ['not json', '[1,2]', '"x"', 'null']) {
      store.setItem(STATS_KEY, bad);
      expect(readResults(store)).toEqual({});
    }
    store.setItem(STATS_KEY, JSON.stringify({ 1: 3, 2: 0, 0: 2, '-1': 2, x: 2, 4: 11, 5: -1, 6: 2.5, 7: '3', 8: null, 9: 10 }));
    expect(readResults(store)).toEqual({ 1: 3, 2: 0, 9: 10 });
  });
});

describe('the stats', () => {
  it('are all zero before anything is played', () => {
    expect(statsOf({}, 1)).toEqual({ played: 0, solved: 0, solvedPercent: 0, streak: 0, maxStreak: 0, distribution: Array(MAX_GUESSES).fill(0) });
  });

  it('count played and solved, with the percent rounded', () => {
    const stats = statsOf({ 1: 3, 2: 0, 3: 4 }, 3);
    expect(stats.played).toBe(3);
    expect(stats.solved).toBe(2);
    expect(stats.solvedPercent).toBe(67);
    expect(statsOf({ 1: 0 }, 1).solvedPercent).toBe(0);
    expect(statsOf({ 1: 1 }, 1).solvedPercent).toBe(100);
  });

  it('count how many guesses each solve took, 1 to 10', () => {
    const { distribution } = statsOf({ 1: 3, 2: 0, 3: 3, 4: 1, 5: 10 }, 5);
    expect(distribution).toHaveLength(MAX_GUESSES);
    expect(distribution[0]).toBe(1);
    expect(distribution[2]).toBe(2);
    expect(distribution[9]).toBe(1);
    expect(distribution.reduce((a, b) => a + b)).toBe(4);
  });

  it('count the streak up to today, or up to yesterday while today is not finished', () => {
    const results = { 5: 2, 6: 4, 7: 1 };
    expect(statsOf(results, 7).streak).toBe(3);
    expect(statsOf(results, 8).streak).toBe(3);
    // A day missed breaks it.
    expect(statsOf(results, 9).streak).toBe(0);
  });

  it('end the streak on a day finished and not solved, or skipped', () => {
    expect(statsOf({ 5: 2, 6: 4, 7: 0 }, 7).streak).toBe(0);
    expect(statsOf({ 5: 2, 6: 0, 7: 3 }, 7).streak).toBe(1);
    expect(statsOf({ 4: 2, 5: 2, 7: 3 }, 7).streak).toBe(1);
  });

  it('keep the longest streak ever', () => {
    expect(statsOf({ 1: 2, 2: 2, 3: 2, 4: 0, 5: 1, 6: 1, 8: 1 }, 20)).toMatchObject({ streak: 0, maxStreak: 3 });
    expect(statsOf({ 1: 0, 2: 0 }, 2).maxStreak).toBe(0);
    expect(statsOf({ 9: 4 }, 9)).toMatchObject({ streak: 1, maxStreak: 1 });
  });
});
