// The guess's two pickers: the moon list's keys, and the character grid's portraits and rows.
import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '../../src/bot.ts';
import { PORTRAITS, ROWS, rows } from '../../src/character-pick.ts';
import { optionAfterKey } from '../../src/moon-pick.ts';

describe("the moon list's keys", () => {
  it('step with the arrows and stop at the ends', () => {
    expect(optionAfterKey('ArrowDown', -1, 3)).toBe(0);
    expect(optionAfterKey('ArrowDown', 0, 3)).toBe(1);
    expect(optionAfterKey('ArrowDown', 2, 3)).toBe(2);
    expect(optionAfterKey('ArrowUp', 2, 3)).toBe(1);
    expect(optionAfterKey('ArrowUp', 0, 3)).toBe(0);
    expect(optionAfterKey('ArrowUp', -1, 3)).toBe(0);
  });

  it('go to the ends with Home and End, and leave every other key alone', () => {
    expect(optionAfterKey('Home', 2, 3)).toBe(0);
    expect(optionAfterKey('End', 0, 3)).toBe(2);
    for (const key of ['Enter', ' ', 'Tab', 'Escape', 'a']) expect(optionAfterKey(key, 1, 3)).toBeUndefined();
  });
});

describe('the character grid', () => {
  it('has one portrait for every character a guess can name, and no other', () => {
    expect(PORTRAITS.map((p) => p.path).sort()).toEqual(CHARACTERS.map((c) => c.path).sort());
    expect(new Set(PORTRAITS.map((p) => p.path)).size).toBe(PORTRAITS.length);
  });

  it("names each portrait as a file under the wiki's images folder", () => {
    for (const p of PORTRAITS) expect(p.image, p.path).toMatch(/^[0-9a-f]\/[0-9a-f]{2}\/MBAACC_[A-Za-z]+_Icon\.png$/);
  });

  it('is laid out as the character select: rows of 5, 7, 7, 7 and 5, holding every portrait in order', () => {
    expect(ROWS).toEqual([5, 7, 7, 7, 5]);
    expect(rows().map((r) => r.length)).toEqual([5, 7, 7, 7, 5]);
    expect(rows().flat()).toEqual(PORTRAITS);
    expect(rows()[0][0].path).toBe('Aoko_Aozaki');
    expect(rows()[4][4].path).toBe('Neco_%26_Mech');
  });
});
