// The moon field's list keys (moons/moon-pick.ts).
import { describe, expect, it } from 'vitest';
import { optionAfterKey } from '../moons/moon-pick.ts';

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
