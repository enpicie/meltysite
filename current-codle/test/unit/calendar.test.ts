// The archive's calendar: its months, its grid of days and its words.
import { describe, expect, it } from 'vitest';
import { dayInWords, firstPuzzleLine, monthCells, monthName, monthOf, stepMonth } from '../../src/calendar.ts';
import { LAUNCH } from '../../src/daily.ts';

describe('a month', () => {
  it('is the first seven characters of a day', () => {
    expect(monthOf('2026-12-05')).toBe('2026-12');
  });

  it('steps forward and back, over a year end', () => {
    expect(stepMonth('2026-12', 1)).toBe('2027-01');
    expect(stepMonth('2027-01', -1)).toBe('2026-12');
    expect(stepMonth('2026-12', -1)).toBe('2026-11');
    expect(stepMonth('2026-12', 14)).toBe('2028-02');
  });

  it('is headed by its name and year', () => {
    expect(monthName('2026-12')).toBe('December 2026');
    expect(monthName('2027-01')).toBe('January 2027');
  });
});

describe("a month's grid", () => {
  it('starts each week on Sunday: blanks up to the 1st, then every day in order', () => {
    // 1 December 2026 is a Tuesday.
    const december = monthCells('2026-12');
    expect(december.slice(0, 3)).toEqual([null, null, '2026-12-01']);
    expect(december).toHaveLength(2 + 31);
    expect(december[2 + 4]).toBe('2026-12-05');
    expect(december.at(-1)).toBe('2026-12-31');
  });

  it('has no blank when the 1st is a Sunday', () => {
    // 1 November 2026 is a Sunday.
    expect(monthCells('2026-11')[0]).toBe('2026-11-01');
    expect(monthCells('2026-11')).toHaveLength(30);
  });

  it('gives February its 28 or 29 days', () => {
    expect(monthCells('2027-02').filter((day) => day !== null)).toHaveLength(28);
    expect(monthCells('2028-02').filter((day) => day !== null)).toHaveLength(29);
    expect(monthCells('2028-02').at(-1)).toBe('2028-02-29');
  });

  it('puts a day in the column of its weekday', () => {
    // 5 December 2026 is a Saturday, the seventh column.
    expect(monthCells('2026-12').indexOf('2026-12-05') % 7).toBe(6);
    // 1 January 2027 is a Friday.
    expect(monthCells('2027-01').indexOf('2027-01-01') % 7).toBe(5);
  });
});

describe("the calendar's words", () => {
  it('writes a day as a short month, the day and the year', () => {
    expect(dayInWords('2026-12-05')).toBe('Dec. 5, 2026');
    expect(dayInWords('2027-05-09')).toBe('May 9, 2027');
    expect(dayInWords('2027-01-31')).toBe('Jan. 31, 2027');
  });

  it('says at its foot when puzzle #1 was', () => {
    expect(firstPuzzleLine(LAUNCH)).toBe('Puzzle #1 was Dec. 5, 2026');
  });
});
