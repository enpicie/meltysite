/**
 * GET /events: the events Teatime keeps in its table (teatime-data-prod), as the events page
 * lists them. The table also holds each organizer's PROFILE and the bot's CONFIG; only EVENT#
 * records are read, and each goes through the shared rules (site-shared/events.ts) before it
 * can leave: unknown type or region, missing required fields and bad dates leave a record out;
 * unlisted fields and bad links are dropped; long text is cut.
 */
import { cleanEvent, REGION_IDS, type EventRecord, type EventsResponse } from "meltysite-site-shared/events";
import { createReadHandler, type Handler, type ReadOptions } from "./handler.ts";
import { scanAll, type RawItem, type ScanFn } from "./items.ts";

export const EVENTS_FAILURE = "Could not load events. Try again shortly.";

export interface EventsHandlerOptions extends ReadOptions {
  scan: ScanFn;
}

export interface NormalizedEvents {
  events: EventRecord[];
  /** EVENT# records left out by the rules (PROFILE, CONFIG and other records aren't counted). */
  skipped: number;
}

/** An organizer's event record: PK ORG#<organizer_id>, SK EVENT#<event_id> (design 3). */
export function isEventItem(item: RawItem): boolean {
  return typeof item.PK === "string" && item.PK.startsWith("ORG#") && typeof item.SK === "string" && item.SK.startsWith("EVENT#");
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The events the page may show, in a fixed order (region, then name, then start date) so the
 * response is the same whatever order Scan returned. The page does its own ordering per tab.
 */
export function normalizeEvents(raw: readonly RawItem[]): NormalizedEvents {
  const events: EventRecord[] = [];
  let skipped = 0;
  for (const item of raw) {
    if (!isEventItem(item)) continue;
    const event = cleanEvent(item);
    if (event) events.push(event);
    else skipped += 1;
  }
  events.sort(
    (a, b) =>
      REGION_IDS.indexOf(a.region) - REGION_IDS.indexOf(b.region) ||
      compare(a.name, b.name) ||
      compare(a.start_date ?? "", b.start_date ?? ""),
  );
  return { events, skipped };
}

export function createEventsHandler(options: EventsHandlerOptions): Handler {
  return createReadHandler(
    {
      name: "events",
      failure: EVENTS_FAILURE,
      read: async (now, log) => {
        const { events, skipped } = normalizeEvents(await scanAll(options.scan));
        if (skipped > 0) log.warn(`events: left out ${skipped} event record(s) that break the rules (unknown type or region, or a required field missing)`);
        const body: EventsResponse = { events, generatedAt: new Date(now).toISOString() };
        return JSON.stringify(body);
      },
    },
    options,
  );
}
