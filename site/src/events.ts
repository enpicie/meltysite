/**
 * The events page's data and rules (pages/Events.tsx shows them): loading the list from the
 * API, the regions and their order, what each region's band shows, how close an event is,
 * and the date and type wording. An event's times arrive in UTC and are shown on the
 * visitor's own calendar and clock (localDate, startTime).
 * What an event is, and which records and fields are kept, is site-shared/events.ts.
 */
import { DISCORD, type DiscordRegion } from "meltysite-site-shared/config";
import { cleanEvent, REGION_IDS, REGION_NAMES, type EventRecord, type EventType, type RegionId } from "meltysite-site-shared/events";

/**
 * Where the events come from. Set VITE_EVENTS_URL at build time to the deployed endpoint
 * (Terraform output events_url; the release pipeline does this). Unset, it is the same-origin
 * path that `npm run dev` and `npm run preview` send to the local API.
 */
export const EVENTS_URL: string = import.meta.env.VITE_EVENTS_URL || "/api/events";

export class LoadError extends Error {}

/**
 * Every event the API sends, each checked again by the shared rules (so a broken response
 * can't break the page). A failure is a LoadError whose message the page shows.
 */
export async function fetchEvents(signal?: AbortSignal, url: string = EVENTS_URL): Promise<EventRecord[]> {
  let res: Response;
  try {
    res = await fetch(url, { signal, headers: { accept: "application/json" } });
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    // PLACEHOLDER: wording
    throw new LoadError("Couldn't reach the events server. Check your connection and try again.");
  }
  if (!res.ok) {
    // PLACEHOLDER: wording
    let message = `The events server answered ${res.status}.`;
    try {
      const body = (await res.json()) as { error?: unknown };
      if (typeof body.error === "string") message = body.error;
    } catch {
      // Not JSON (a gateway error page, say): keep the status message.
    }
    throw new LoadError(message);
  }
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  const events = (body as { events?: unknown } | null)?.events;
  // PLACEHOLDER: wording
  if (!Array.isArray(events)) throw new LoadError("The events server sent something unexpected.");
  return events.map(cleanEvent).filter((event): event is EventRecord => event !== null);
}

// PLACEHOLDER: wording (the card and modal say the type with these)
export const TYPE_LABELS: Readonly<Record<EventType, string>> = { online: "Online", major: "Major", regional: "Regional" };

export interface RegionTab {
  id: RegionId;
  name: string;
}

/**
 * One tab per region, in the order of the home page's Discord modal, named as there. A region
 * whose name isn't in DISCORD.regions (renamed there, say) still gets its tab, at the end, so
 * its events never disappear; a test catches the rename.
 */
export function regionTabs(regions: readonly DiscordRegion[] = DISCORD.regions): RegionTab[] {
  const position = (id: RegionId) => {
    const at = regions.findIndex((region) => region.name === REGION_NAMES[id]);
    return at < 0 ? regions.length : at;
  };
  return REGION_IDS.map((id) => ({ id, name: REGION_NAMES[id] })).sort((a, b) => position(a.id) - position(b.id));
}

/**
 * The date, YYYY-MM-DD, a moment falls on in the visitor's own time zone (the browser's
 * Intl.DateTimeFormat, with no zone named, uses theirs). A start_at or end_at is a UTC time,
 * so this is where an event's days become the visitor's days. Undefined when `at` isn't a time.
 */
export function localDate(at: string | Date): string | undefined {
  const time = typeof at === "string" ? new Date(at) : at;
  if (Number.isNaN(time.getTime())) return undefined;
  const parts = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(time);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year").padStart(4, "0")}-${part("month")}-${part("day")}`;
}

/** The visitor's own date, YYYY-MM-DD, in their time zone. */
export function localToday(now: Date = new Date()): string {
  return localDate(now) ?? "";
}

/**
 * A major or regional whose end (end_at, else start_at) has passed at `now` (milliseconds,
 * as Date.now() gives). A moment, so the same for every visitor. Online events never end.
 */
export function isOver(event: EventRecord, now: number): boolean {
  if (event.type === "online") return false;
  const last = event.end_at ?? event.start_at;
  return last !== undefined && Date.parse(last) < now;
}

const byName = (a: EventRecord, b: EventRecord) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

/** What one region's band shows (docs/events-resources-design.md, section 2.1). */
export interface RegionEvents {
  /** The soonest major that isn't over, if there is one. The `NEXT MAJOR` slot holds only this. */
  nextMajor?: EventRecord;
  /** The same for regionals. */
  nextRegional?: EventRecord;
  /** Every online event in the region, by name. Online events never end. */
  online: EventRecord[];
  /** What the band shows, counted: the region's pill carries this, so the two can't disagree. */
  count: number;
}

/**
 * One region's band: the next major, the next regional, and the online events by name.
 * Majors and regionals that are over at `now` are left out, and so is one with no start_at —
 * a record the API should never send, which would otherwise take a slot ahead of a real event.
 * Past events, and the majors behind the next one, are not shown and not reachable. The shared
 * rules keep every start_at in one UTC format, so the strings sort as the times do.
 */
export function regionEvents(events: readonly EventRecord[], region: RegionId, now: number): RegionEvents {
  const here = events.filter((event) => event.region === region && !isOver(event, now));
  const soonest = (type: EventType) =>
    here
      .filter((event) => event.type === type && event.start_at !== undefined)
      .sort((a, b) => (a.start_at! < b.start_at! ? -1 : a.start_at! > b.start_at! ? 1 : byName(a, b)))[0];
  const nextMajor = soonest("major");
  const nextRegional = soonest("regional");
  const online = here.filter((event) => event.type === "online").sort(byName);
  return { nextMajor, nextRegional, online, count: (nextMajor ? 1 : 0) + (nextRegional ? 1 : 0) + online.length };
}

const DAY_MS = 86_400_000;

/** Whole days from `today` to `date`, both YYYY-MM-DD; negative when the date is past, undefined when either isn't a date. */
function daysBetween(today: string, date: string): number | undefined {
  const utc = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
    const [year, month, day] = value.split("-").map(Number) as [number, number, number];
    return Date.UTC(year, month - 1, day);
  };
  const from = utc(today);
  const to = utc(date);
  if (from === undefined || to === undefined) return undefined;
  return Math.round((to - from) / DAY_MS);
}

/** Sunday is 0; the day of the week a YYYY-MM-DD date falls on, read in UTC so no time zone shifts it. */
function weekday(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

// PLACEHOLDER: wording. "This weekend", "In 3 weeks" and "Today" are Noah's
// (docs/events-resources-design.md, section 2.1); the rest follow the same shape.
const away = (count: number, unit: string) => `In ${count} ${unit}${count === 1 ? "" : "s"}`;

/**
 * How close a dated event is, for the card's corner: `Today` (it has started and isn't
 * over), `Tomorrow`, `This weekend` (the Saturday or Sunday ending this week), then days,
 * weeks, months and years away. No new data: it is the visitor's date of `startAt` (a UTC
 * time) against `today` (theirs, YYYY-MM-DD). Nothing at all when there is no usable start,
 * so an online event and a broken record show no line rather than a wrong one.
 */
export function proximityLine(startAt: string | undefined, today: string): string | undefined {
  const start = startAt === undefined ? undefined : localDate(startAt);
  const days = start === undefined ? undefined : daysBetween(today, start);
  if (days === undefined) return undefined;
  if (days <= 0) return "Today";
  if (days === 1) return "Tomorrow";
  // The weekend that ends the visitor's current week: Sunday is its last day.
  if ((weekday(start!) === 6 || weekday(start!) === 0) && days <= (7 - weekday(today)) % 7) return "This weekend";
  if (days <= 6) return away(days, "day");
  if (days <= 27) return away(Math.round(days / 7), "week");
  const months = Math.round(days / 30.44);
  if (months < 12) return away(months, "month");
  return away(Math.max(1, Math.round(days / 365.25)), "year");
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** [year, month, day] of a UTC time on the visitor's calendar, or undefined when it isn't a time. */
function localDay(at: string): [number, number, number] | undefined {
  const date = localDate(at);
  return date === undefined ? undefined : (date.split("-").map(Number) as [number, number, number]);
}

/**
 * The days a major or regional runs, on the visitor's calendar: "Mar 14, 2030";
 * "Mar 14–16, 2030"; "Aug 30 – Sep 1, 2030"; "Dec 30, 2030 – Jan 2, 2031". The days are
 * theirs (localDate); the words are written out here rather than in the browser's locale,
 * so every visitor reads the same English. Undefined when `startAt` isn't a time.
 */
export function formatDates(startAt: string, endAt?: string): string | undefined {
  const start = localDay(startAt);
  if (!start) return undefined;
  const [sy, sm, sd] = start;
  const month = (m: number) => MONTHS[m - 1] ?? "";
  const end = endAt === undefined ? undefined : localDay(endAt);
  if (!end || end.join() === start.join()) return `${month(sm)} ${sd}, ${sy}`;
  const [ey, em, ed] = end;
  if (sy !== ey) return `${month(sm)} ${sd}, ${sy} – ${month(em)} ${ed}, ${ey}`;
  if (sm !== em) return `${month(sm)} ${sd} – ${month(em)} ${ed}, ${sy}`;
  return `${month(sm)} ${sd}–${ed}, ${sy}`;
}

/**
 * When it starts on the visitor's clock, with their zone's short name so nobody reads it as
 * the organizer's: "10:00 AM CDT", "1:00 AM GMT+9". Intl.DateTimeFormat in the visitor's own
 * zone; any space it puts in (some versions use a narrow one before AM) becomes a plain one.
 */
export function startTime(startAt: string): string | undefined {
  const time = new Date(startAt);
  if (Number.isNaN(time.getTime())) return undefined;
  return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(time).replace(/\s+/g, " ");
}

/** The three lines of a card's date block: `MAR` over `14`, with `–16` (or `–SEP 01`) beneath for a range. */
export interface DateBlock {
  month: string;
  day: string;
  through?: string;
}

/** The date block an event card's media slot holds, on the visitor's calendar; undefined when `startAt` isn't a time. */
export function dateBlock(startAt: string, endAt?: string): DateBlock | undefined {
  const start = localDay(startAt);
  if (!start) return undefined;
  const [, sm, sd] = start;
  const month = (m: number) => (MONTHS[m - 1] ?? "").toUpperCase();
  const day = (d: number) => String(d).padStart(2, "0");
  const block: DateBlock = { month: month(sm), day: day(sd) };
  const end = endAt === undefined ? undefined : localDay(endAt);
  if (!end || end.join() === start.join()) return block;
  const [, em, ed] = end;
  return { ...block, through: em === sm ? `–${day(ed)}` : `–${month(em)} ${day(ed)}` };
}

/**
 * The modal's second line: the type, then the frequency (online) or the days and the start
 * time on the visitor's own calendar and clock: "Major · Mar 14–16, 2030 · Starts 10:00 AM CDT".
 */
export function whenLine(event: EventRecord): string {
  const type = TYPE_LABELS[event.type];
  if (event.type === "online") return event.frequency ? `${type} · ${event.frequency}` : type;
  const days = event.start_at === undefined ? undefined : formatDates(event.start_at, event.end_at);
  if (days === undefined) return type;
  // PLACEHOLDER: wording ("Starts")
  return `${type} · ${days} · Starts ${startTime(event.start_at!)}`;
}

/** The organizer's Discord profile, which opens in Discord. */
export function organizerProfileUrl(organizerDiscordId: string): string {
  return `https://discord.com/users/${organizerDiscordId}`;
}
