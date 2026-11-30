/**
 * The events page's data and rules (pages/Events.tsx shows them): loading the list from the
 * API, the region tabs, what each tab shows and in what order, and the date and type wording.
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

/**
 * One tab's list: majors and regionals first, soonest first (then by name), then online
 * events by name. Majors and regionals that are over are left out.
 */
export function eventsForRegion(events: readonly EventRecord[], region: RegionId, today: string): EventRecord[] {
  const here = events.filter((event) => event.region === region && !isOver(event, today));
  const dated = here
    .filter((event) => event.type !== "online")
    .sort((a, b) => (a.start_date! < b.start_date! ? -1 : a.start_date! > b.start_date! ? 1 : byName(a, b)));
  const online = here.filter((event) => event.type === "online").sort(byName);
  return [...dated, ...online];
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

/** The card's and modal's second line: the type, then the frequency (online) or the dates. */
export function whenLine(event: EventRecord): string {
  const when = event.type === "online" ? event.frequency : event.start_date ? formatDates(event.start_date, event.end_date) : undefined;
  return when ? `${TYPE_LABELS[event.type]} · ${when}` : TYPE_LABELS[event.type];
}

/** The host's Discord profile, which opens in Discord. */
export function hostProfileUrl(hostDiscordId: string): string {
  return `https://discord.com/users/${hostDiscordId}`;
}
