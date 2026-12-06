import { describe, expect, it } from 'vitest';
import { LAUNCH, archiveDays, dayOf, dayOfPuzzle, isDay, localDay, localPuzzle, puzzleNumber, utcDay } from '../../src/daily.ts';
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

  it('takes any real ?day=YYYY-MM-DD on the dev server, and ignores anything else', () => {
    // Noon UTC is the same date in every zone from UTC-12 to UTC+11, the machine's included.
    const now = new Date('2026-12-02T12:00:00Z');
    expect(dayOf('', now, true)).toEqual({ day: '2026-12-02', picked: false });
    expect(dayOf('?day=2027-01-15', now, true)).toEqual({ day: '2027-01-15', picked: true });
    expect(dayOf('?day=tomorrow', now, true)).toEqual({ day: '2026-12-02', picked: false, ignored: 'tomorrow' });
    expect(dayOf('?day=2026-02-30', now, true)).toEqual({ day: '2026-12-02', picked: false, ignored: '2026-02-30' });
  });

  describe('on the live page, ?day= plays a past day from the archive and nothing else', () => {
    const launch = '2026-12-05';
    // Every case names its zone, so none depends on the machine's: 20:00 UTC on the 10th is 08:00 on the 10th at UTC-12.
    const now = new Date('2026-12-10T20:00:00Z');
    const live = (search: string) => inZone(BEHIND, () => dayOf(search, now, false, launch));

    it('plays any day from the launch day to yesterday', () => {
      for (const day of ['2026-12-05', '2026-12-07', '2026-12-09']) expect(live(`?day=${day}`), day).toEqual({ day, picked: true });
    });

    it("plays today as today's game: it counts, as with no ?day= at all", () => {
      expect(live('?day=2026-12-10')).toEqual({ day: '2026-12-10', picked: false });
      expect(live('')).toEqual({ day: '2026-12-10', picked: false });
    });

    it('never plays a day ahead, a day before launch, or anything that is not a date: today is played, and the page is told', () => {
      for (const asked of ['2026-12-11', '2027-01-15', '2026-12-04', '2020-01-01', 'tomorrow', '2026-02-30', '', '2026-12-9'])
        expect(live(`?day=${asked}`), asked).toEqual({ day: '2026-12-10', picked: false, ignored: asked });
    });

    it('reads only the parameter named day', () => {
      expect(live('?DAY=2026-12-06')).toEqual({ day: '2026-12-10', picked: false });
    });

    it("goes by the player's own date: yesterday there may be today here", () => {
      // 04:00 UTC on the 10th is still the 9th at UTC-12, and already the 10th at UTC+14.
      const early = new Date('2026-12-10T04:00:00Z');
      expect(inZone(BEHIND, () => dayOf('?day=2026-12-09', early, false, launch))).toEqual({ day: '2026-12-09', picked: false });
      expect(inZone(AHEAD, () => dayOf('?day=2026-12-09', early, false, launch))).toEqual({ day: '2026-12-09', picked: true });
    });
  });
});

describe('the archive', () => {
  // 20:00 UTC is 08:00 the same day at UTC-12, the zone every case here runs in.
  const on = (day: string) => inZone(BEHIND, () => archiveDays(new Date(`${day}T20:00:00Z`), '2026-12-05'));

  it('runs from the launch day to yesterday', () => {
    expect(on('2026-12-10')).toEqual({ first: '2026-12-05', last: '2026-12-09' });
    expect(on('2026-12-06')).toEqual({ first: '2026-12-05', last: '2026-12-05' });
  });

  it('is empty on the launch day and before it: no day is past yet', () => {
    expect(on('2026-12-05')).toBeNull();
    expect(on('2026-12-01')).toBeNull();
  });

  it('crosses a month and a year end', () => {
    expect(on('2027-01-01')).toEqual({ first: '2026-12-05', last: '2026-12-31' });
    expect(on('2027-03-01')).toEqual({ first: '2026-12-05', last: '2027-02-28' });
  });

  it("is the player's own yesterday, not UTC's", () => {
    // 04:00 UTC on the 10th: the 9th at UTC-12 (yesterday is the 8th), the 10th at UTC+14 (yesterday is the 9th).
    const early = new Date('2026-12-10T04:00:00Z');
    expect(inZone(BEHIND, () => archiveDays(early, '2026-12-05'))).toEqual({ first: '2026-12-05', last: '2026-12-08' });
    expect(inZone(AHEAD, () => archiveDays(early, '2026-12-05'))).toEqual({ first: '2026-12-05', last: '2026-12-09' });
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
