/**
 * The event rules (events.ts), which both the events API and the events page apply:
 * which records are left out, which fields are kept, which links are dropped, and the caps.
 */
import { describe, expect, it } from "vitest";
import { DISCORD } from "../config.ts";
import {
  cleanEvent,
  cleanImageLink,
  cleanLink,
  cleanText,
  cleanTimestamp,
  EVENT_TYPES,
  IMAGE_HOSTS,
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
  organizer_discord_id: "123456789012345678",
  organizer_name: "Example Organizer",
  frequency: "Every Monday",
  description: "A weekly bracket.",
  event_url: "https://www.start.gg/tournament/example-weekly",
  community_url: "https://discord.gg/example",
};

const MAJOR = {
  type: "major",
  region: "emea",
  name: "Example Major",
  start_at: "2030-03-14T16:00:00Z",
  end_at: "2030-03-17T02:00:00Z",
  description: "Three days.",
  event_url: "https://www.start.gg/tournament/example-major",
  community_url: "https://discord.gg/example",
};

/** Links to a start.gg tournament's images, as Teatime stores them. */
const IMAGES = {
  icon_url: "https://images.start.gg/images/tournament/953720/image-2816b1594ed3a99465656ebed8add8cc.jpg",
  banner_url: "https://images.start.gg/images/tournament/953720/image-d6eb32305ed2ed4ebfdaea9f48d45cdd.jpg",
};

/** A table record: the keys and bookkeeping Teatime stores around the event's fields. */
const stored = (fields: Record<string, unknown>) => ({
  PK: "ORG#d123456789012345678",
  SK: "EVENT#k7q2mz",
  event_id: "k7q2mz",
  owner_id: "d123456789012345678",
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
    expect(JSON.stringify(out)).not.toMatch(/PK|SK|event_id|owner_id|organizer_id|created_at|updated_at|key_hash|secret|extra/);
  });

  it("lists an event Teatime 1.1.1 saved, without its old owner and host attributes", () => {
    // Before the rename: the owner as organizer_id, and a host_* pair on every type.
    const legacy = { organizer_id: "d123456789012345678", host_discord_id: "123456789012345678", host_name: "Old Host" };
    const { organizer_discord_id: _id, organizer_name: _name, ...noOrganizer } = ONLINE;
    expect(cleanEvent({ ...stored(noOrganizer), owner_id: undefined, ...legacy })).toEqual(noOrganizer);
    expect(cleanEvent({ ...stored(MAJOR), owner_id: undefined, ...legacy })).toEqual(MAJOR);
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

  it.each([undefined, "", "2030-03-14", "2030-03-14T16:00:00", "2030-02-30T16:00:00Z", 1899734400])(
    "leaves out a major or regional whose start_at is %j",
    (start_at) => {
      expect(cleanEvent({ ...MAJOR, start_at })).toBeNull();
      expect(cleanEvent({ ...MAJOR, type: "regional", start_at })).toBeNull();
    },
  );

  it("leaves out a major or regional that still has the old start_date and no start_at", () => {
    const { start_at: _, end_at: __, ...dateless } = MAJOR;
    expect(cleanEvent({ ...dateless, start_date: "2030-03-14", end_date: "2030-03-16" })).toBeNull();
  });

  it("leaves out a major or regional with no usable event_url (it is required for them)", () => {
    expect(cleanEvent({ ...MAJOR, event_url: undefined })).toBeNull();
    expect(cleanEvent({ ...MAJOR, type: "regional", event_url: "http://www.start.gg/tournament/x" })).toBeNull();
  });

  it.each([null, undefined, "event", 3, [MAJOR]])("leaves out %j, which isn't a record", (raw) => {
    expect(cleanEvent(raw)).toBeNull();
  });

  it("keeps the organizer optional: no organizer fields, the event still lists", () => {
    const { organizer_discord_id: _id, organizer_name: _name, ...noOrganizer } = ONLINE;
    expect(cleanEvent(noOrganizer)).toEqual(noOrganizer);
  });

  it("drops an organizer id that isn't a Discord id, keeping the event and the organizer's name", () => {
    for (const organizer_discord_id of ["abc", "123", "12345678901234567890123", 123456789012345678, "1234567890123456789 "]) {
      const out = cleanEvent({ ...ONLINE, organizer_discord_id })!;
      expect(out.organizer_discord_id).toBeUndefined();
      expect(out.organizer_name).toBe(ONLINE.organizer_name);
    }
  });

  it("drops an organizer from a major or regional, which list none", () => {
    const organizer = { organizer_discord_id: "123456789012345678", organizer_name: "Example Organizer" };
    expect(cleanEvent({ ...MAJOR, ...organizer })).toEqual(MAJOR);
    expect(cleanEvent({ ...MAJOR, type: "regional", ...organizer })).toEqual({ ...MAJOR, type: "regional" });
  });
});

describe("cleanEvent: fields by type", () => {
  it("drops an online event's times and a major's frequency", () => {
    expect(cleanEvent({ ...ONLINE, start_at: "2030-01-01T16:00:00Z", end_at: "2030-01-02T16:00:00Z" })).toEqual(ONLINE);
    expect(cleanEvent({ ...MAJOR, frequency: "Yearly" })).toEqual(MAJOR);
  });

  it("drops an end_at that isn't a UTC time, or is before the start", () => {
    expect(cleanEvent({ ...MAJOR, end_at: "2030-03-14T15:59:59Z" })?.end_at).toBeUndefined();
    expect(cleanEvent({ ...MAJOR, end_at: "2030-03-16" })?.end_at).toBeUndefined();
    expect(cleanEvent({ ...MAJOR, end_at: "soon" })?.end_at).toBeUndefined();
    expect(cleanEvent({ ...MAJOR, end_at: "2030-03-14T16:00:00Z" })?.end_at).toBe("2030-03-14T16:00:00Z");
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

describe("cleanEvent: images", () => {
  it("keeps both images, one, or none on any type", () => {
    expect(cleanEvent(stored({ ...MAJOR, ...IMAGES }))).toEqual({ ...MAJOR, ...IMAGES });
    expect(cleanEvent({ ...MAJOR, type: "regional", ...IMAGES })).toEqual({ ...MAJOR, type: "regional", ...IMAGES });
    expect(cleanEvent({ ...MAJOR, icon_url: IMAGES.icon_url })).toEqual({ ...MAJOR, icon_url: IMAGES.icon_url });
    expect(cleanEvent({ ...MAJOR, banner_url: IMAGES.banner_url })).toEqual({ ...MAJOR, banner_url: IMAGES.banner_url });
    expect(cleanEvent(MAJOR)).toEqual(MAJOR);
  });

  it("keeps an online event's images, from the tournament its start.gg link leads to", () => {
    expect(cleanEvent(stored({ ...ONLINE, ...IMAGES }))).toEqual({ ...ONLINE, ...IMAGES });
    expect(cleanEvent({ ...ONLINE, icon_url: IMAGES.icon_url, banner_url: "https://evil.example/a.jpg" }))
      .toEqual({ ...ONLINE, icon_url: IMAGES.icon_url });
  });

  it("drops an image on a host that isn't on IMAGE_HOSTS, keeping the event and the other image", () => {
    const off = "https://www.start.gg/images/tournament/953720/a.jpg"; // on LINK_HOSTS, not IMAGE_HOSTS
    expect(cleanEvent({ ...MAJOR, ...IMAGES, icon_url: off })).toEqual({ ...MAJOR, banner_url: IMAGES.banner_url });
    expect(cleanEvent({ ...MAJOR, ...IMAGES, banner_url: "https://evil.example/a.jpg" })).toEqual({ ...MAJOR, icon_url: IMAGES.icon_url });
  });
});

describe("cleanImageLink", () => {
  it("is images.start.gg only", () => {
    expect(IMAGE_HOSTS).toEqual(["images.start.gg"]);
  });

  it.each(IMAGE_HOSTS)("keeps https on %s", (host) => {
    expect(cleanImageLink(`https://${host}/images/a.jpg`)).toBe(`https://${host}/images/a.jpg`);
  });

  it.each([
    ["http, not https", "http://images.start.gg/a.jpg"],
    ["a subdomain of the listed host", "https://cdn.images.start.gg/a.jpg"],
    ["a link host, which images never pass on", "https://start.gg/a.jpg"],
    ["a link host's subdomain", "https://www.start.gg/a.jpg"],
    ["a look-alike host", "https://images.start.gg.evil.example/a.jpg"],
    ["a login in the link", "https://user@images.start.gg/a.jpg"],
    ["a port", "https://images.start.gg:8443/a.jpg"],
    ["a backslash, which a browser reads as a slash", String.raw`https://evil.com\.images.start.gg/a.jpg`],
    ["javascript:", "javascript:alert(1)"],
    ["data:", "data:image/png;base64,AAAA"],
    ["not a link", "images.start.gg/a.jpg"],
    ["not text", 42],
  ])("drops %s", (_why, link) => {
    expect(cleanImageLink(link)).toBeUndefined();
  });

  it("drops a link longer than MAX_LINK_LENGTH rather than cutting it", () => {
    const base = "https://images.start.gg/";
    expect(cleanImageLink(base + "a".repeat(MAX_LINK_LENGTH - base.length))).toBeDefined();
    expect(cleanImageLink(base + "a".repeat(MAX_LINK_LENGTH - base.length + 1))).toBeUndefined();
  });

  it("normalises the host's case", () => {
    expect(cleanImageLink("https://IMAGES.Start.GG/a.jpg")).toBe("https://images.start.gg/a.jpg");
  });

  it("leaves event links on LINK_HOSTS alone: images.start.gg is still a start.gg subdomain there", () => {
    expect(cleanLink("https://images.start.gg/a.jpg")).toBe("https://images.start.gg/a.jpg");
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
  it("are the design's: name 80, frequency 60, description 500; organizer_name 80", () => {
    expect(TEXT_CAPS).toEqual({ name: 80, organizer_name: 80, frequency: 60, description: 500 });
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

describe("cleanTimestamp", () => {
  it("keeps a real UTC time written YYYY-MM-DDTHH:MM:SSZ", () => {
    expect(cleanTimestamp("2028-02-29T23:59:59Z")).toBe("2028-02-29T23:59:59Z");
    expect(cleanTimestamp("2030-03-14T00:00:00Z")).toBe("2030-03-14T00:00:00Z");
  });

  it.each([
    "2027-02-29T12:00:00Z", // no such day
    "2030-03-14T24:00:00Z", // no such hour
    "2030-03-14T12:60:00Z",
    "2030-03-14", // a date, no time
    "2030-03-14T12:00:00", // no zone: which one?
    "2030-03-14T12:00:00+09:00", // not UTC
    "2030-03-14T12:00:00.000Z", // not the one format
    "2030-03-14 12:00:00Z",
    1899734400,
    null,
  ])("leaves out %j", (value) => {
    expect(cleanTimestamp(value)).toBeUndefined();
  });
});

describe("running the rules twice", () => {
  it("changes nothing the first run kept, so the page's pass agrees with the API's", () => {
    const messy: Record<string, unknown>[] = [
      stored(ONLINE),
      stored(MAJOR),
      { ...ONLINE, name: `  ${"n".repeat(90)} `, community_url: "http://x", event_url: "HTTPS://WWW.START.GG/tournament/a" },
      { ...MAJOR, end_at: "2030-01-01T00:00:00Z", frequency: "x", description: "d".repeat(600) },
      { ...MAJOR, icon_url: "HTTPS://IMAGES.START.GG/a.jpg", banner_url: "https://www.start.gg/b.jpg" },
    ];
    for (const raw of messy) {
      const once = cleanEvent(raw) as EventRecord;
      expect(once).not.toBeNull();
      expect(cleanEvent(once)).toEqual(once);
    }
  });
});
