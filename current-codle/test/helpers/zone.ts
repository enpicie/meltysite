// A time zone for a test, whatever the machine's own is (this PC's, or UTC on CI): the player's
// own date (daily.ts localDay) follows the device's zone, so a test of it sets one.

/**
 * Runs `f` with the process's time zone set to `zone` (an IANA name such as `Pacific/Kiritimati`),
 * then leaves TZ as it found it: unset when it was unset. Node reads TZ again whenever it is set or
 * deleted, so a Date's local fields follow it. Throws when the zone didn't take, so a test can't
 * quietly run in the machine's own zone.
 */
export function inZone<T>(zone: string, f: () => T): T {
  const was = process.env.TZ;
  process.env.TZ = zone;
  try {
    const now = new Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (now !== zone) throw new Error(`the time zone didn't change to ${zone} (it is ${now})`);
    return f();
  } finally {
    if (was === undefined) delete process.env.TZ;
    else process.env.TZ = was;
  }
}

/** The zones the tests play in: furthest ahead of UTC, furthest behind, and one whose clocks change. */
export const AHEAD = 'Pacific/Kiritimati'; // UTC+14
export const BEHIND = 'Etc/GMT+12'; // UTC-12 (the sign is POSIX's: + is west of Greenwich)
export const CHANGING = 'America/New_York'; // UTC-5, UTC-4 from 2026-03-08 02:00 to 2026-11-01 02:00
