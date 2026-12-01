/**
 * What an event is, for the events page and for the API that serves it (docs/events-design.md,
 * section 3.2). One set of rules, used twice: the API (frame-data/api/src/events.ts) applies
 * them to what the Teatime table holds, and the page applies them again to what the API sends,
 * so neither the page nor the API has to trust the table.
 *
 * Running cleanEvent on its own output gives the same output, so the second pass only ever
 * removes what a broken or tampered response added.
 */

export const EVENT_TYPES = ["online", "major", "regional"] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const REGION_IDS = ["north-america", "latam-north", "south-america", "emea", "asia"] as const;
export type RegionId = (typeof REGION_IDS)[number];

/**
 * Each region id's tab, by the name it has in DISCORD.regions (site-shared/config.ts), so the
 * events page's tabs are the home page's Discord tabs. The one place ids meet names; a test
 * checks every id here names a region there.
 */
export const REGION_NAMES: Readonly<Record<RegionId, string>> = {
  "north-america": "North America",
  "latam-north": "LATAM North",
  "south-america": "South America",
  emea: "EMEA",
  asia: "Asia",
};

/** Hosts a link may point at (a host or any subdomain of it), https only. Noah adds hosts here. */
export const LINK_HOSTS = ["start.gg", "challonge.com", "tonamel.com", "discord.gg", "discord.com", "discordapp.com"] as const;

/** Hosts an image link may point at, exactly (not subdomains), https only. Never LINK_HOSTS. */
export const IMAGE_HOSTS = ["images.start.gg"] as const;

/** The longest text each field keeps, in characters; longer text is cut. */
export const TEXT_CAPS = { name: 80, organizer_name: 80, frequency: 60, description: 500 } as const;

/** A link longer than this is dropped (cutting a link would break it). */
export const MAX_LINK_LENGTH = 2000;

/**
 * One event as the page gets it. Online events have `frequency` and may have an organizer (the
 * person shown); majors and regionals have times, may have images, and never an organizer.
 */
export interface EventRecord {
  type: EventType;
  region: RegionId;
  name: string;
  organizer_discord_id?: string;
  organizer_name?: string;
  frequency?: string;
  /** When it starts, in UTC: YYYY-MM-DDTHH:MM:SSZ, straight from start.gg. */
  start_at?: string;
  /** When it ends, the same way; on or after start_at. */
  end_at?: string;
  description?: string;
  event_url?: string;
  community_url?: string;
  /** The square icon of its start.gg tournament (start.gg's "profile" image); majors and regionals only. */
  icon_url?: string;
  /** The wide header of its start.gg tournament (start.gg's "banner" image); majors and regionals only. */
  banner_url?: string;
}

export interface EventsResponse {
  events: EventRecord[];
  /** ISO 8601 time the table was read (not the time of this response, when cached). */
  generatedAt: string;
}

function isOneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (list as readonly string[]).includes(value);
}

/** Trimmed text cut to `cap` characters (code points, so no emoji is split), or undefined when empty. */
export function cleanText(value: unknown, cap: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const chars = Array.from(value.trim());
  if (chars.length === 0) return undefined;
  return chars.length > cap ? chars.slice(0, cap).join("").trimEnd() : chars.join("");
}

/** The link, normalised, when it is https with no login or port on a host `allowed` accepts. */
function cleanHttpsLink(value: unknown, allowed: (host: string) => boolean): string | undefined {
  if (typeof value !== "string" || value.length > MAX_LINK_LENGTH) return undefined;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return undefined;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return undefined;
  return allowed(url.hostname) ? url.href : undefined;
}

/** The link, normalised, when it is https on one of LINK_HOSTS with no login or port; otherwise undefined. */
export function cleanLink(value: unknown): string | undefined {
  return cleanHttpsLink(value, (host) => LINK_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`)));
}

/** The image link, normalised, when it is https on one of IMAGE_HOSTS exactly with no login or port; otherwise undefined. */
export function cleanImageLink(value: unknown): string | undefined {
  return cleanHttpsLink(value, (host) => isOneOf(IMAGE_HOSTS, host));
}

/**
 * A real UTC time written the one way Teatime stores it, YYYY-MM-DDTHH:MM:SSZ, or undefined.
 * Kept strings compare as the times do.
 */
export function cleanTimestamp(value: unknown): string | undefined {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)) return undefined;
  const time = new Date(value);
  // A date or time that doesn't exist (Feb 30, 25:00) either fails to parse or rolls over.
  return !Number.isNaN(time.getTime()) && time.toISOString() === value.replace("Z", ".000Z") ? value : undefined;
}

/** A Discord user id (a snowflake: 17 to 20 digits), or undefined. */
function cleanDiscordId(value: unknown): string | undefined {
  return typeof value === "string" && /^\d{17,20}$/.test(value) ? value : undefined;
}

/**
 * The event as the page may show it, or null when it can't be listed:
 *   - left out: a type or region that isn't known; no name; an online event with no frequency;
 *     a major or regional with no usable start_at or no usable event_url (both required);
 *   - dropped from it: every field not on EventRecord, and the fields of the other type
 *     (an online event's times and images, a major's frequency and organizer); a link that isn't
 *     https on LINK_HOSTS; an image link that isn't https on IMAGE_HOSTS; an organizer id that
 *     isn't a Discord id; an end_at that isn't a UTC time on or after start_at;
 *   - cut: text longer than TEXT_CAPS.
 */
export function cleanEvent(raw: unknown): EventRecord | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const { type, region } = record;
  if (!isOneOf(EVENT_TYPES, type) || !isOneOf(REGION_IDS, region)) return null;
  const name = cleanText(record.name, TEXT_CAPS.name);
  if (!name) return null;

  const event: EventRecord = { type, region, name };
  const optional: Partial<Record<keyof EventRecord, string>> = {
    description: cleanText(record.description, TEXT_CAPS.description),
    event_url: cleanLink(record.event_url),
    community_url: cleanLink(record.community_url),
  };

  if (type === "online") {
    const frequency = cleanText(record.frequency, TEXT_CAPS.frequency);
    if (!frequency) return null;
    event.frequency = frequency;
    optional.organizer_discord_id = cleanDiscordId(record.organizer_discord_id);
    optional.organizer_name = cleanText(record.organizer_name, TEXT_CAPS.organizer_name);
  } else {
    const start = cleanTimestamp(record.start_at);
    if (!start || !optional.event_url) return null;
    event.start_at = start;
    const end = cleanTimestamp(record.end_at);
    if (end && end >= start) event.end_at = end;
    optional.icon_url = cleanImageLink(record.icon_url);
    optional.banner_url = cleanImageLink(record.banner_url);
  }

  for (const [key, value] of Object.entries(optional)) {
    if (value !== undefined) (event as unknown as Record<string, string>)[key] = value;
  }
  return event;
}
