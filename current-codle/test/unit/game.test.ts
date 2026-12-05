import { describe, expect, it } from 'vitest';
import { GIVE_UP_AFTER, MAX_GUESSES, canGiveUp, ending, giveUp, openDay, outOfGuesses, over, play, sameBoxes, shareText, solved, squares, storageKey, type Store } from '../../src/game.ts';
import type { Guess } from '../../src/guess.ts';
import { answerFor, names } from '../helpers/fixture.ts';

const akiha = (moon: Guess['moon'], typed: string): Guess => ({ moon, character: 'Akiha_Tohno', move: typed });

/** An in-memory Storage. */
function memory(): Store & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) };
}

describe('a day played end to end', () => {
  it('plays a wrong guess, then solves with another move of the group, keeps it over a reload, and shares it', () => {
    const store = memory();
    const answer = answerFor('akiha:half:214A', 17);
    let d = openDay(names, '2026-12-20', answer, store);

    d = play(d, akiha('half', '236C'), names, store);
    expect(d.rows[0].marks).toEqual(['green', 'green', 'red']);
    expect(over(d)).toBe(false);

    d = play(d, akiha('crescent', '214B'), names, store);
    expect(d.rows[1].marks).toEqual(['green', 'green', 'green']);
    expect(solved(d)).toBe(true);

    // Nothing more is taken once it is over.
    expect(play(d, akiha('full', '5A'), names, store)).toBe(d);

    const reloaded = openDay(names, '2026-12-20', answer, store);
    expect(reloaded.guesses).toEqual(d.guesses);
    expect(reloaded.rows).toEqual(d.rows);
    expect(solved(reloaded)).toBe(true);

    // The game's name on a line of its own, first (Noah, 2026-12-03), then the puzzle number.
    expect(shareText(reloaded)).toBe('Current Codle\n#17: solved in 2 guesses\n🟩🟩🟥\n🟩🟩🟩');
  });

  it('offers Give up from the 5th guess, then ends the day and shares it', () => {
    const store = memory();
    const answer = answerFor('akiha:crescent:5A', 3);
    let d = openDay(names, '2026-12-05', answer, store);
    const wrong = akiha('full', 'j.2C');
    for (let i = 1; i < GIVE_UP_AFTER; i++) d = play(d, wrong, names, store);
    expect(canGiveUp(d)).toBe(false);
    expect(giveUp(d, store)).toBe(d);

    d = play(d, wrong, names, store);
    expect(d.guesses).toHaveLength(5);
    expect(canGiveUp(d)).toBe(true);

    d = giveUp(d, store);
    expect(over(d)).toBe(true);
    expect(solved(d)).toBe(false);
    expect(canGiveUp(d)).toBe(false);

    const reloaded = openDay(names, '2026-12-05', answer, store);
    expect(reloaded.gaveUp).toBe(true);
    expect(shareText(reloaded)).toBe(['Current Codle', '#3: gave up after 5 guesses', ...Array(5).fill('🟥🟩🟥')].join('\n'));
  });

  it('says "guess" for one', () => {
    let d = openDay(names, '2026-12-06', answerFor('akiha:crescent:5A', 2), null);
    d = play(d, akiha('crescent', '5A'), names, null);
    expect(ending(d)).toBe('solved in 1 guess');
    expect(shareText(d)).toBe('Current Codle\n#2: solved in 1 guess\n🟩🟩🟩');
  });

  it('shares a first-step-right move as a yellow square', () => {
    let d = openDay(names, '2026-12-06', answerFor('akiha:crescent:236A'), null);
    d = play(d, { moon: 'crescent', character: 'Shiki_Ryougi', move: '236A~214A' }, names, null);
    expect(squares(d)).toBe('🟩🟥🟨');
  });

  it('keeps days apart', () => {
    const store = memory();
    const answer = answerFor('akiha:crescent:5A');
    play(openDay(names, '2026-12-07', answer, store), akiha('crescent', '5B'), names, store);
    expect([...store.map.keys()]).toEqual([storageKey('2026-12-07')]);
    expect(storageKey('2026-12-07')).toBe('current-codle:2026-12-07');
    expect(openDay(names, '2026-12-08', answer, store).guesses).toEqual([]);
  });
});

describe('the 10-guess cap (Noah, 2026-12-03: "you\'re forcibly given the answer at that point"; 10 since 2026-12-05)', () => {
  const answer = answerFor('akiha:crescent:5A', 9);
  const wrong = akiha('full', 'j.2C');

  it('ends the day after the 10th wrong guess, and takes no 11th', () => {
    const store = memory();
    let d = openDay(names, '2026-12-12', answer, store);
    for (let i = 1; i < MAX_GUESSES; i++) d = play(d, wrong, names, store);
    expect(d.guesses).toHaveLength(9);
    expect(over(d)).toBe(false);
    expect(canGiveUp(d)).toBe(true);

    d = play(d, wrong, names, store);
    expect(d.guesses).toHaveLength(10);
    expect(outOfGuesses(d)).toBe(true);
    expect(over(d)).toBe(true);
    expect(solved(d)).toBe(false);
    expect(d.gaveUp).toBe(false);
    // Nothing left to give up, and nothing more is taken.
    expect(canGiveUp(d)).toBe(false);
    expect(giveUp(d, store)).toBe(d);
    expect(play(d, akiha('crescent', '5A'), names, store)).toBe(d);

    expect(shareText(d)).toBe(['Current Codle', '#9: not solved in 10 guesses', ...Array(10).fill('🟥🟩🟥')].join('\n'));
    // A reload is still over, with the same 10.
    const reloaded = openDay(names, '2026-12-12', answer, store);
    expect(reloaded.guesses).toHaveLength(10);
    expect(outOfGuesses(reloaded)).toBe(true);
  });

  it('counts a 10th guess that solves it as solved', () => {
    let d = openDay(names, '2026-12-12', answer, null);
    for (let i = 1; i < MAX_GUESSES; i++) d = play(d, wrong, names, null);
    d = play(d, akiha('crescent', '5A'), names, null);
    expect(solved(d)).toBe(true);
    expect(outOfGuesses(d)).toBe(false);
    expect(ending(d)).toBe('solved in 10 guesses');
  });

  it('reads back no more than 10 stored guesses', () => {
    const store = memory();
    store.setItem(storageKey('2026-12-12'), JSON.stringify({ guesses: [...Array(20).fill(wrong), akiha('crescent', '5A')], gaveUp: false }));
    const d = openDay(names, '2026-12-12', answer, store);
    expect(d.guesses).toHaveLength(10);
    expect(solved(d)).toBe(false);
    expect(outOfGuesses(d)).toBe(true);
  });
});

describe("the end screen's Same boxes line", () => {
  it('lists each other name once, never the name shown as the answer (answer #141 holds Kj.214(Hisui) twice)', () => {
    expect(sameBoxes(['C-Maids Kj.214(Hisui)', 'C-Maids Kj.214(Hisui)', 'C-Maids Kj.214C'])).toBe('Same boxes as C-Maids Kj.214C');
    expect(sameBoxes(['H-Akiha 5B', 'C-Akiha 5B', 'H-Akiha 5B', 'C-Akiha 5B'])).toBe('Same boxes as C-Akiha 5B');
    expect(sameBoxes(['H-Akiha 5B', 'C-Akiha 5B', 'F-Akiha 5B'])).toBe('Same boxes as C-Akiha 5B, F-Akiha 5B');
  });

  it('is empty with nothing left to list', () => {
    expect(sameBoxes(['C-Akiha 5A'])).toBe('');
    expect(sameBoxes(['C-Maids Kj.214(Hisui)', 'C-Maids Kj.214(Hisui)'])).toBe('');
  });
});

describe('storage that misbehaves', () => {
  const answer = answerFor('akiha:crescent:5A');

  it('works with no storage at all', () => {
    const d = play(openDay(names, '2026-12-02', answer, null), akiha('crescent', '5B'), names, null);
    expect(d.guesses).toHaveLength(1);
  });

  it('works when storage throws', () => {
    const broken: Store = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('full');
      },
    };
    const d = play(openDay(names, '2026-12-02', answer, broken), akiha('crescent', '5B'), names, broken);
    expect(d.guesses).toHaveLength(1);
  });

  it('ignores stored data it cannot read, and guesses after a solve', () => {
    const store = memory();
    store.setItem(storageKey('2026-12-02'), 'not json');
    expect(openDay(names, '2026-12-02', answer, store).guesses).toEqual([]);

    store.setItem(storageKey('2026-12-02'), JSON.stringify({ guesses: [{ character: 'akiha', moon: 'crescent', jump: false, direction: '5', button: 'A' }, akiha('crescent', '5A'), akiha('full', '5B')], gaveUp: true }));
    const d = openDay(names, '2026-12-02', answer, store);
    expect(d.guesses).toEqual([akiha('crescent', '5A')]);
    expect(solved(d)).toBe(true);
    expect(d.gaveUp).toBe(false);
  });

  it('ignores a stored give-up when fewer than 5 guesses read back', () => {
    const store = memory();
    const unreadable = { character: 'akiha', moon: 'crescent', jump: false, direction: '5', button: 'A' };
    store.setItem(storageKey('2026-12-04'), JSON.stringify({ guesses: Array(5).fill(unreadable), gaveUp: true }));
    const d = openDay(names, '2026-12-04', answer, store);
    expect(d.guesses).toEqual([]);
    expect(over(d)).toBe(false);
  });
});
