import { describe, expect, it } from 'vitest';
import { LAUNCH, dayOf, dayOfPuzzle, isDay, localDay, localPuzzle, puzzleNumber, utcDay } from '../../src/daily.ts';
import { AHEAD, BEHIND, CHANGING, inZone } from '../helpers/zone.ts';

describe('day', () => {
  it('accepts real dates only', () => {
    expect(isDay('2026-12-02')).toBe(true);
    expect(isDay('2028-02-29')).toBe(true);
    for (const bad of ['2026-02-30', '2026-13-01', '2026-1-2', '2026-12-02x', '', 'today']) expect(isDay(bad)).toBe(false);
  });

  it('for the build and the stats service, is the UTC date', () => {
    expect(utcDay(new Date('2026-12-02T23:30:00-05:00'))).toBe('2026-12-03');
  });

  // Each zone is set by the test (helpers/zone.ts), so these hold, and fail if the page reads the
  // UTC date, on this PC and on a machine whose clock is UTC alike.
  it("for the page, is the player's own date: in a zone ahead of UTC, the next day before UTC's midnight", () => {
    inZone(AHEAD, () => {
      expect(localDay(new Date('2026-12-02T09:59:59Z'))).toBe('2026-12-02'); // 23:59:59 at UTC+14
      expect(localDay(new Date('2026-12-02T10:00:00Z'))).toBe('2026-12-03'); // midnight at UTC+14
      expect(dayOf('', new Date('2026-12-02T10:00:00Z'), false)).toEqual({ day: '2026-12-03', picked: false });
    });
  });

  it("in a zone behind UTC, still the day before after UTC's midnight", () => {
    inZone(BEHIND, () => {
      expect(localDay(new Date('2026-12-03T11:59:59Z'))).toBe('2026-12-02'); // 23:59:59 at UTC-12
      expect(localDay(new Date('2026-12-03T12:00:00Z'))).toBe('2026-12-03');
      expect(dayOf('', new Date('2026-12-03T11:59:59Z'), false)).toEqual({ day: '2026-12-02', picked: false });
    });
  });

  it('changes at local midnight on a day the clocks change, and not at the change itself', () => {
    inZone(CHANGING, () => {
      // 2026-03-08: 02:00 EST becomes 03:00 EDT; the day is 23 hours long.
      expect(localDay(new Date('2026-03-08T04:59:59Z'))).toBe('2026-03-07'); // 23:59:59 EST
      expect(localDay(new Date('2026-03-08T05:00:00Z'))).toBe('2026-03-08'); // midnight EST
      expect(localDay(new Date('2026-03-08T07:00:00Z'))).toBe('2026-03-08'); // 03:00 EDT, just after the change
      expect(localDay(new Date('2026-03-09T03:59:59Z'))).toBe('2026-03-08'); // 23:59:59 EDT, UTC is already the 9th
      expect(localDay(new Date('2026-03-09T04:00:00Z'))).toBe('2026-03-09'); // midnight EDT
      // 2026-11-01: 02:00 EDT becomes 01:00 EST; the day is 25 hours long.
      expect(localDay(new Date('2026-11-01T03:59:59Z'))).toBe('2026-10-31');
      expect(localDay(new Date('2026-11-02T04:59:59Z'))).toBe('2026-11-01'); // 23:59:59 EST
      expect(localDay(new Date('2026-11-02T05:00:00Z'))).toBe('2026-11-02');
      expect(puzzleNumber(dayOf('', new Date('2026-03-09T03:59:59Z'), false).day, '2026-03-01')).toBe(8);
    });
  });

  it('crosses the year end at local midnight, ahead of UTC and behind it, with the puzzle number', () => {
    inZone(AHEAD, () => {
      expect(localDay(new Date('2026-12-31T09:59:59Z'))).toBe('2026-12-31'); // 23:59:59 on the 31st at UTC+14
      expect(localPuzzle(new Date('2026-12-31T09:59:59Z'), '2026-12-10')).toBe(22);
      expect(localDay(new Date('2026-12-31T10:00:00Z'))).toBe('2027-01-01'); // midnight at UTC+14; UTC is still the 31st
      expect(localPuzzle(new Date('2026-12-31T10:00:00Z'), '2026-12-10')).toBe(23);
    });
    inZone(BEHIND, () => {
      expect(localDay(new Date('2027-01-01T11:59:59Z'))).toBe('2026-12-31'); // 23:59:59 on the 31st at UTC-12; UTC is already the 1st
      expect(localPuzzle(new Date('2027-01-01T11:59:59Z'), '2026-12-10')).toBe(22);
      expect(localDay(new Date('2027-01-01T12:00:00Z'))).toBe('2027-01-01');
      expect(localPuzzle(new Date('2027-01-01T12:00:00Z'), '2026-12-10')).toBe(23);
    });
  });

  it("for the player's own stats, today's number is their own date's (the page's today)", () => {
    // 2026-12-04T10:00Z is the 5th at UTC+14 and still the 3rd at UTC-12; the UTC date is the 4th.
    const now = new Date('2026-12-04T10:00:00Z');
    expect(inZone(AHEAD, () => localPuzzle(now, '2026-12-04'))).toBe(2);
    expect(inZone(BEHIND, () => localPuzzle(now, '2026-12-04'))).toBe(0);
    expect(puzzleNumber(utcDay(now), '2026-12-04')).toBe(1);
  });

  it('takes ?day=YYYY-MM-DD where picking a day is allowed (the dev server), and ignores anything else', () => {
    // Noon UTC is the same date in every zone from UTC-12 to UTC+11, the machine's included.
    const now = new Date('2026-12-02T12:00:00Z');
    expect(dayOf('', now, true)).toEqual({ day: '2026-12-02', picked: false });
    expect(dayOf('?day=2027-01-15', now, true)).toEqual({ day: '2027-01-15', picked: true });
    expect(dayOf('?day=tomorrow', now, true)).toEqual({ day: '2026-12-02', picked: false, ignored: 'tomorrow' });
    expect(dayOf('?day=2026-02-30', now, true)).toEqual({ day: '2026-12-02', picked: false, ignored: '2026-02-30' });
  });

  it('never reads ?day= on the live page: every player gets today, forward or back', () => {
    const now = new Date('2026-12-02T12:00:00Z');
    for (const search of ['', '?day=2027-01-15', '?day=2026-12-01', '?day=2026-12-03', '?day=tomorrow', '?DAY=2027-01-15&day=2027-01-15'])
      expect(dayOf(search, now, false), search).toEqual({ day: '2026-12-02', picked: false });
  });
});

describe('the time-zone helper (helpers/zone.ts)', () => {
  it('leaves TZ as it found it: unset when it was unset, the same value when it was set', () => {
    const was = process.env.TZ;
    try {
      delete process.env.TZ;
      inZone(AHEAD, () => undefined);
      expect('TZ' in process.env).toBe(false);
      process.env.TZ = BEHIND;
      inZone(AHEAD, () => undefined);
      expect(process.env.TZ).toBe(BEHIND);
    } finally {
      if (was === undefined) delete process.env.TZ;
      else process.env.TZ = was;
    }
  });
});

describe("the day's puzzle number", () => {
  it('is 1 on the launch day and one more each day after', () => {
    expect(puzzleNumber('2026-12-10', '2026-12-10')).toBe(1);
    expect(puzzleNumber('2026-12-11', '2026-12-10')).toBe(2);
    expect(puzzleNumber('2026-12-26', '2026-12-10')).toBe(17);
    // Across a year end, a leap day and a full year.
    expect(puzzleNumber('2027-01-01', '2026-12-10')).toBe(23);
    expect(puzzleNumber('2028-03-01', '2028-02-28')).toBe(3);
    expect(puzzleNumber('2027-12-10', '2026-12-10')).toBe(366);
  });

  it('is below 1 before launch', () => {
    expect(puzzleNumber('2026-12-09', '2026-12-10')).toBe(0);
    expect(puzzleNumber('2026-11-10', '2026-12-10')).toBe(-29);
  });

  it('counts from the launch day in the code, a real date', () => {
    expect(isDay(LAUNCH)).toBe(true);
    expect(puzzleNumber(LAUNCH)).toBe(1);
  });

  it('gives each number back its day', () => {
    expect(dayOfPuzzle(1, '2026-12-10')).toBe('2026-12-10');
    expect(dayOfPuzzle(17, '2026-12-10')).toBe('2026-12-26');
    for (const day of ['2026-12-10', '2027-03-01', '2028-02-29']) expect(dayOfPuzzle(puzzleNumber(day, '2026-12-10'), '2026-12-10')).toBe(day);
  });
});
