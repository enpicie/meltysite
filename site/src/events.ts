/**
 * The events page's data and rules (pages/Events.tsx shows them): loading the list from the
 * API, the regions and their order, what each region's band shows, how close an event is,
 * and the date and type wording.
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

/** The visitor's own date, YYYY-MM-DD, in their time zone. */
export function localToday(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** A major or regional whose last day (end_date, else start_date) is before `today`. Online events never end. */
export function isOver(event: EventRecord, today: string): boolean {
  if (event.type === "online") return false;
  const last = event.end_date ?? event.start_date;
  return last !== undefined && last < today;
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
 * Majors and regionals that are over are left out, and so is one with no start_date — a
 * record the API should never send, which would otherwise take a slot ahead of a real event.
 * Past events, and the majors behind the next one, are not shown and not reachable.
 */
export function regionEvents(events: readonly EventRecord[], region: RegionId, today: string): RegionEvents {
  const here = events.filter((event) => event.region === region && !isOver(event, today));
  const soonest = (type: EventType) =>
    here
      .filter((event) => event.type === type && event.start_date !== undefined)
      .sort((a, b) => (a.start_date! < b.start_date! ? -1 : a.start_date! > b.start_date! ? 1 : byName(a, b)))[0];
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
 * weeks, months and years away. No new data: it is `start_date` against `today`. Nothing
 * at all when there is no usable start date, so an online event and a broken record show
 * no line rather than a wrong one.
 */
export function proximityLine(start: string | undefined, today: string): string | undefined {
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

/**
 * "Mar 14, 2030"; "Mar 14–16, 2030"; "Aug 30 – Sep 1, 2030"; "Dec 30, 2030 – Jan 2, 2031".
 * Written out here rather than with the browser's locale, so every visitor sees the same.
 */
export function formatDates(start: string, end?: string): string {
  const [sy, sm, sd] = start.split("-").map(Number) as [number, number, number];
  const month = (m: number) => MONTHS[m - 1] ?? "";
  if (!end || end === start) return `${month(sm)} ${sd}, ${sy}`;
  const [ey, em, ed] = end.split("-").map(Number) as [number, number, number];
  if (sy !== ey) return `${month(sm)} ${sd}, ${sy} – ${month(em)} ${ed}, ${ey}`;
  if (sm !== em) return `${month(sm)} ${sd} – ${month(em)} ${ed}, ${sy}`;
  return `${month(sm)} ${sd}–${ed}, ${sy}`;
}

/** The three lines of a card's date block: `MAR` over `14`, with `–16` (or `–SEP 1`) beneath for a range. */
export interface DateBlock {
  month: string;
  day: string;
  through?: string;
}

/** The date block an event card's media slot holds. An unknown month leaves its name empty rather than reading "undefined". */
export function dateBlock(start: string, end?: string): DateBlock {
  const [, sm, sd] = start.split("-").map(Number) as [number, number, number];
  const month = (m: number) => (MONTHS[m - 1] ?? "").toUpperCase();
  const day = (d: number) => String(d).padStart(2, "0");
  const block: DateBlock = { month: month(sm), day: day(sd) };
  if (!end || end === start) return block;
  const [, em, ed] = end.split("-").map(Number) as [number, number, number];
  return { ...block, through: em === sm ? `–${day(ed)}` : `–${month(em)} ${day(ed)}` };
}

/** The card's and modal's second line: the type, then the frequency (online) or the dates. */
export function whenLine(event: EventRecord): string {
  const when = event.type === "online" ? event.frequency : event.start_date ? formatDates(event.start_date, event.end_date) : undefined;
  return when ? `${TYPE_LABELS[event.type]} · ${when}` : TYPE_LABELS[event.type];
}

/** The host's Discord profile, which opens in Discord. */
export function hostProfileUrl(hostDiscordId: string): string {
  return `https://discord.com/users/${hostDiscordId}`;
}
