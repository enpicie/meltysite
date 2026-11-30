/**
 * The event rules (events.ts), which both the events API and the events page apply:
 * which records are left out, which fields are kept, which links are dropped, and the caps.
 */
import { describe, expect, it } from "vitest";
import { DISCORD } from "../config.ts";
import {
  cleanDate,
  cleanEvent,
  cleanLink,
  cleanText,
  EVENT_TYPES,
  LINK_HOSTS,
  MAX_LINK_LENGTH,
  REGION_IDS,
  REGION_NAMES,
  TEXT_CAPS,
  type EventRecord,
} from "../events.ts";

const ONLINE = {
  type: "online",
  region: "north-america",
  name: "Example Weekly",
  host_discord_id: "123456789012345678",
  host_name: "Example Host",
  frequency: "Every Monday",
  description: "A weekly bracket.",
  event_url: "https://www.start.gg/tournament/example-weekly",
  community_url: "https://discord.gg/example",
};

const MAJOR = {
  type: "major",
  region: "emea",
  name: "Example Major",
  host_discord_id: "123456789012345678",
  host_name: "Example Host",
  start_date: "2030-03-14",
  end_date: "2030-03-16",
  description: "Three days.",
  event_url: "https://www.start.gg/tournament/example-major",
  community_url: "https://discord.gg/example",
};

/** A table record: the keys and bookkeeping Teatime stores around the event's fields. */
const stored = (fields: Record<string, unknown>) => ({
  PK: "ORG#d123456789012345678",
  SK: "EVENT#k7q2mz",
  event_id: "k7q2mz",
  organizer_id: "d123456789012345678",
  created_at: "2026-12-01T03:12:44Z",
  updated_at: "2026-12-01T03:12:44Z",
  ...fields,
});

describe("REGION_NAMES", () => {
  it("maps every region id to a region of the home page's Discord modal, each to a different one", () => {
    const discordNames = DISCORD.regions.map((region) => region.name);
    for (const id of REGION_IDS) expect(discordNames, id).toContain(REGION_NAMES[id]);
    expect(new Set(REGION_IDS.map((id) => REGION_NAMES[id])).size).toBe(REGION_IDS.length);
  });

  it("has exactly the five ids of design 3.2", () => {
    expect(Object.keys(REGION_NAMES).sort()).toEqual([...REGION_IDS].sort());
    expect(REGION_IDS).toEqual(["north-america", "latam-north", "south-america", "emea", "asia"]);
  });
});

describe("cleanEvent: which records are listed", () => {
  it("keeps a full online event and a full major, with only the page's fields", () => {
    expect(cleanEvent(stored(ONLINE))).toEqual(ONLINE);
    expect(cleanEvent(stored(MAJOR))).toEqual(MAJOR);
  });

  it("never passes the keys, ids, timestamps or any field the page doesn't list", () => {
    const out = cleanEvent(stored({ ...ONLINE, key_hash: "secret", discord_user_id: "1", extra: "x" }))!;
    expect(Object.keys(out).sort()).toEqual(Object.keys(ONLINE).sort());
    expect(JSON.stringify(out)).not.toMatch(/PK|SK|event_id|organizer_id|created_at|updated_at|key_hash|secret|extra/);
  });

  it.each(EVENT_TYPES)("knows the type %s", (type) => {
    expect(cleanEvent(type === "online" ? { ...ONLINE, type } : { ...MAJOR, type })?.type).toBe(type);
  });

  it.each([undefined, "", "Online", "series", "tournament", 1, null])("leaves out a record whose type is %j", (type) => {
    // Both shapes: an unknown type on a record that would otherwise list as online or as a major.
    expect(cleanEvent({ ...ONLINE, type })).toBeNull();
    expect(cleanEvent({ ...MAJOR, type })).toBeNull();
  });

  it.each([undefined, "", "North America", "europe", "na", 1])("leaves out a record whose region is %j", (region) => {
    expect(cleanEvent({ ...ONLINE, region })).toBeNull();
  });

  it.each([undefined, "", "   ", 42, ["Name"]])("leaves out a record whose name is %j", (name) => {
    expect(cleanEvent({ ...ONLINE, name })).toBeNull();
    expect(cleanEvent({ ...MAJOR, name })).toBeNull();
  });

  it.each([undefined, "", " ", 7])("leaves out an online event whose frequency is %j", (frequency) => {
    expect(cleanEvent({ ...ONLINE, frequency })).toBeNull();
  });

  it.each([undefined, "", "2030-3-14", "14/03/2030", "2030-02-30", "2030-13-01", 20300314])(
    "leaves out a major or regional whose start_date is %j",
    (start_date) => {
      expect(cleanEvent({ ...MAJOR, start_date })).toBeNull();
      expect(cleanEvent({ ...MAJOR, type: "regional", start_date })).toBeNull();
    },
  );

  it("leaves out a major or regional with no usable event_url (it is required for them)", () => {
    expect(cleanEvent({ ...MAJOR, event_url: undefined })).toBeNull();
    expect(cleanEvent({ ...MAJOR, type: "regional", event_url: "http://www.start.gg/tournament/x" })).toBeNull();
  });

  it.each([null, undefined, "event", 3, [MAJOR]])("leaves out %j, which isn't a record", (raw) => {
    expect(cleanEvent(raw)).toBeNull();
  });

  it("keeps the host optional: no host fields, the event still lists", () => {
    const { host_discord_id: _id, host_name: _name, ...noHost } = ONLINE;
    expect(cleanEvent(noHost)).toEqual(noHost);
  });

  it("drops a host id that isn't a Discord id, keeping the event and the host's name", () => {
    for (const host_discord_id of ["abc", "123", "12345678901234567890123", 123456789012345678, "1234567890123456789 "]) {
      const out = cleanEvent({ ...ONLINE, host_discord_id })!;
      expect(out.host_discord_id).toBeUndefined();
      expect(out.host_name).toBe(ONLINE.host_name);
    }
  });
});

describe("cleanEvent: fields by type", () => {
  it("drops an online event's dates and a major's frequency", () => {
    expect(cleanEvent({ ...ONLINE, start_date: "2030-01-01", end_date: "2030-01-02" })).toEqual(ONLINE);
    expect(cleanEvent({ ...MAJOR, frequency: "Yearly" })).toEqual(MAJOR);
  });

  it("drops an end_date that isn't a date, or is before the start", () => {
    expect(cleanEvent({ ...MAJOR, end_date: "2030-03-13" })?.end_date).toBeUndefined();
    expect(cleanEvent({ ...MAJOR, end_date: "soon" })?.end_date).toBeUndefined();
    expect(cleanEvent({ ...MAJOR, end_date: "2030-03-14" })?.end_date).toBe("2030-03-14");
  });
});

describe("cleanEvent: links", () => {
  it("drops a bad community_url or online event_url from the record, not the record from the list", () => {
    const out = cleanEvent({ ...ONLINE, event_url: "javascript:alert(1)", community_url: "https://evil.example/" })!;
    expect(out).not.toBeNull();
    expect(out.event_url).toBeUndefined();
    expect(out.community_url).toBeUndefined();
    expect(out.name).toBe(ONLINE.name);
  });
});

describe("cleanLink", () => {
  it.each(LINK_HOSTS)("keeps https on %s and its subdomains", (host) => {
    expect(cleanLink(`https://${host}/x`)).toBe(`https://${host}/x`);
    expect(cleanLink(`https://www.${host}/x`)).toBe(`https://www.${host}/x`);
  });

  it.each([
    ["http, not https", "http://www.start.gg/tournament/x"],
    ["a host off the list", "https://example.com/"],
    ["a look-alike host", "https://evilstart.gg/"],
    ["the listed host as a subdomain of another", "https://start.gg.evil.example/"],
    ["javascript:", "javascript:alert(1)"],
    ["data:", "data:text/html,<script>alert(1)</script>"],
    ["a login in the link", "https://user:pass@start.gg/"],
    ["a port", "https://start.gg:8443/"],
    ["a backslash, which a browser reads as a slash", String.raw`https://evil.com\.start.gg/x`],
    ["not a link", "start.gg/tournament/x"],
    ["empty", ""],
    ["not text", 42],
  ])("drops %s", (_why, link) => {
    expect(cleanLink(link)).toBeUndefined();
  });

  it("drops a link longer than MAX_LINK_LENGTH rather than cutting it", () => {
    const base = "https://start.gg/";
    expect(cleanLink(base + "a".repeat(MAX_LINK_LENGTH - base.length))).toBeDefined();
    expect(cleanLink(base + "a".repeat(MAX_LINK_LENGTH - base.length + 1))).toBeUndefined();
  });

  it("keeps discordapp.com invite links", () => {
    expect(cleanLink("https://discordapp.com/invite/abc")).toBe("https://discordapp.com/invite/abc");
  });

  it("normalises the host's case", () => {
    expect(cleanLink("https://WWW.Start.GG/tournament/x")).toBe("https://www.start.gg/tournament/x");
  });
});

describe("caps", () => {
  it("are the design's: name 80, frequency 60, description 500; host_name 80", () => {
    expect(TEXT_CAPS).toEqual({ name: 80, host_name: 80, frequency: 60, description: 500 });
  });

  it.each(Object.entries(TEXT_CAPS))("cuts %s to %i characters", (field, cap) => {
    const base = field === "description" ? MAJOR : ONLINE;
    const at = "x".repeat(cap);
    expect((cleanEvent({ ...base, [field]: at }) as unknown as Record<string, string>)[field]).toBe(at);
    expect((cleanEvent({ ...base, [field]: at + "yz" }) as unknown as Record<string, string>)[field]).toBe(at);
  });

  it("counts characters, not UTF-16 units, so a cut never splits an emoji", () => {
    expect(cleanText("🍵".repeat(5), 3)).toBe("🍵🍵🍵");
  });

  it("trims space at both ends, before and after cutting", () => {
    expect(cleanText("  Example  ", 80)).toBe("Example");
    expect(cleanText("abc def", 4)).toBe("abc");
  });
});

describe("cleanDate", () => {
  it("keeps a real YYYY-MM-DD date and nothing else", () => {
    expect(cleanDate("2028-02-29")).toBe("2028-02-29");
    expect(cleanDate("2027-02-29")).toBeUndefined();
    expect(cleanDate("2030-03-14T00:00:00Z")).toBeUndefined();
  });
});

describe("running the rules twice", () => {
  it("changes nothing the first run kept, so the page's pass agrees with the API's", () => {
    const messy: Record<string, unknown>[] = [
      stored(ONLINE),
      stored(MAJOR),
      { ...ONLINE, name: `  ${"n".repeat(90)} `, community_url: "http://x", event_url: "HTTPS://WWW.START.GG/tournament/a" },
      { ...MAJOR, end_date: "2030-01-01", frequency: "x", description: "d".repeat(600) },
    ];
    for (const raw of messy) {
      const once = cleanEvent(raw) as EventRecord;
      expect(once).not.toBeNull();
      expect(cleanEvent(once)).toEqual(once);
    }
  });
});
