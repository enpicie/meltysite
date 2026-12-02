/**
 * The events page (site/src/pages/Events.tsx and site/src/events.ts): the region pills, each
 * region's two dated slots and its online series, expiry, how close an event is, the card,
 * the row and the modal, the empty, error and loading states, and loading from the API. The
 * shared components the page is built from are components.test.tsx; the record rules are
 * site-shared/tests/events.test.ts.
 *
 * What markup can't show: opening a card's modal, focus and the arrow keys are the browser
 * run (build report).
 */
import { DISCORD, type DiscordRegion } from "meltysite-site-shared/config";
import type { EventRecord, RegionId } from "meltysite-site-shared/events";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { dateBlock, fetchEvents, formatDates, isOver, LoadError, localDate, localToday, proximityLine, regionEvents, regionTabs, startTime, whenLine } from "../src/events.ts";
import { EventCard, EventDetails, EventRow, Events, EventsView, RegionBand, type EventsLoad } from "../src/pages/Events.tsx";
import { escapeHtml } from "./withConfig.ts";

// The visitor's zone, for every test here: Chicago, behind UTC (6 hours in winter, 5 in
// summer), so a UTC date is never right by accident (CI runs in UTC). Node applies a change
// to process.env.TZ at once, to Date and to Intl.DateTimeFormat.
const ZONE = process.env.TZ;
const VISITOR = "America/Chicago";
const restoreZone = () => {
  if (ZONE === undefined) delete process.env.TZ;
  else process.env.TZ = ZONE;
};
beforeAll(() => {
  process.env.TZ = VISITOR;
});
afterAll(restoreZone);
/** Runs `check` as a visitor in `zone`, then goes back to Chicago. */
const inZone = (zone: string, check: () => void) => {
  process.env.TZ = zone;
  try {
    check();
  } finally {
    process.env.TZ = VISITOR;
  }
};

const noop = () => {};
const TODAY = "2026-11-30"; // a Monday, so the weekend that ends this week is Dec 5 and 6
const NOW = Date.parse("2026-11-30T18:00:00Z"); // noon that Monday in Chicago

/** A UTC time on `date`: 16:00 UTC, which is 10 or 11 in the morning of that day in Chicago. */
const at = (date: string) => `${date}T16:00:00Z`;
/** An icon link as the record carries it: already past cleanImageLink, so https on images.start.gg. */
const ICON = "https://images.start.gg/images/tournament/0/image.jpg";
// The icon box's placeholder as the page renders it (site/public/notfound.png, design section 9).
const PLACEHOLDER_IMG = '<img src="/notfound.png" alt="" loading="lazy"/>';
const online = (name: string, extra: Partial<EventRecord> = {}): EventRecord => ({ type: "online", region: "north-america", name, frequency: "Every Monday", ...extra });
/** A major starting at 16:00 UTC on `date` (see `at`). */
const dated = (name: string, date: string, extra: Partial<EventRecord> = {}): EventRecord => ({
  type: "major",
  region: "north-america",
  name,
  start_at: at(date),
  event_url: "https://www.start.gg/tournament/x",
  ...extra,
});

const view = (load: EventsLoad) => renderToStaticMarkup(<EventsView load={load} now={NOW} onRetry={noop} />);
/**
 * One region's band, as the page draws it once that region's pill is picked. The page opens on
 * North America and markup can't click a pill, so the other regions' bands are drawn here;
 * picking a pill is the browser run.
 */
const regionBand = (events: readonly EventRecord[], region: RegionId) => {
  const tab = regionTabs().find((candidate) => candidate.id === region)!;
  return renderToStaticMarkup(<RegionBand region={region} name={tab.name} shown={regionEvents(events, region, NOW)} today={TODAY} />);
};
/** Each region's band, by region id: the markup inside it (no band holds another). */
const bands = (html: string) =>
  Object.fromEntries([...html.matchAll(/<section class="band" id="events-([^"]+)"[^>]*>(.*?)<\/section>/g)].map((m) => [m[1]!, m[2]!]));
/** The headings of the cards and rows in a band's markup, in order. */
const headings = (markup: string) => [...markup.matchAll(/<strong class="item-heading">([^<]*)<\/strong>/g)].map((m) => m[1]);
/** A band's sub-group labels, in order. */
const labels = (markup: string) => [...markup.matchAll(/<h3 class="subgroup-label">([^<]*)<\/h3>/g)].map((m) => m[1]);
const names = (list: readonly EventRecord[]) => list.map((e) => e.name);

describe("regionTabs", () => {
  it("is the home page's Discord tabs: same order, same names", () => {
    expect(regionTabs().map((tab) => tab.name)).toEqual(DISCORD.regions.map((region) => region.name));
  });

  it("follows the Discord modal's order when that changes", () => {
    const reversed: DiscordRegion[] = [...DISCORD.regions].reverse();
    expect(regionTabs(reversed).map((tab) => tab.name)).toEqual(reversed.map((region) => region.name));
  });

  it("keeps a region whose Discord name changed, at the end, so its events stay reachable", () => {
    const renamed = DISCORD.regions.map((region) => (region.name === "EMEA" ? { ...region, name: "Europe" } : region));
    const tabs = regionTabs(renamed);
    expect(tabs).toHaveLength(5);
    expect(tabs.at(-1)).toEqual({ id: "emea", name: "EMEA" });
  });
});

describe("localToday and localDate", () => {
  it("is the visitor's local date, not UTC's", () => {
    expect(localToday(new Date("2026-01-06T05:30:00Z"))).toBe("2026-01-05");
    expect(localToday(new Date("2026-12-31T06:00:00Z"))).toBe("2026-12-31");
  });

  it("puts a UTC time on the visitor's own calendar, wherever they are", () => {
    // 03:00 UTC on Dec 1 is still the evening of Nov 30 in Chicago, and already Dec 1 in Tokyo.
    expect(localDate("2026-12-01T03:00:00Z")).toBe("2026-11-30");
    inZone("Asia/Tokyo", () => expect(localDate("2026-12-01T03:00:00Z")).toBe("2026-12-01"));
    inZone("UTC", () => expect(localDate("2026-12-01T03:00:00Z")).toBe("2026-12-01"));
  });

  it("is nothing for a value that isn't a time", () => {
    expect(localDate("soon")).toBeUndefined();
    expect(localDate(new Date(Number.NaN))).toBeUndefined();
  });
});

describe("expiry", () => {
  it("hides a major or regional once its end_at has passed", () => {
    expect(isOver(dated("A", "2026-11-28", { end_at: at("2026-11-29") }), NOW)).toBe(true);
    expect(isOver(dated("A", "2026-11-28", { end_at: "2026-11-30T17:59:59Z" }), NOW)).toBe(true);
    expect(isOver(dated("A", "2026-11-28", { end_at: "2026-11-30T18:00:01Z" }), NOW)).toBe(false);
    expect(isOver(dated("A", "2026-11-28", { type: "regional", end_at: at("2026-11-29") }), NOW)).toBe(true);
  });

  it("uses start_at when there is no end_at", () => {
    expect(isOver(dated("A", "2026-11-29"), NOW)).toBe(true);
    expect(isOver({ ...dated("A", TODAY), start_at: "2026-11-30T17:00:00Z" }, NOW)).toBe(true);
    expect(isOver({ ...dated("A", TODAY), start_at: "2026-11-30T19:00:00Z" }, NOW)).toBe(false);
  });

  it("uses end_at, not start_at, when there is one", () => {
    expect(isOver(dated("A", "2026-11-01", { end_at: at("2026-12-02") }), NOW)).toBe(false);
  });

  it("is the same moment for every visitor, wherever they are", () => {
    const event = dated("A", "2026-11-28", { end_at: "2026-11-30T17:59:59Z" });
    for (const zone of ["Asia/Tokyo", "Pacific/Honolulu", "UTC"]) inZone(zone, () => expect(isOver(event, NOW), zone).toBe(true));
  });

  it("never hides an online event, even one carrying an old time", () => {
    expect(isOver(online("A"), NOW)).toBe(false);
    expect(isOver(online("A", { start_at: at("2020-01-01"), end_at: at("2020-01-02") }), NOW)).toBe(false);
  });
});

describe("regionEvents", () => {
  // "alpha" before "Beta": name order ignores case (by code point, "B" sorts before "a").
  const events = [
    online("Beta"),
    dated("Later Major", "2030-05-01"),
    online("alpha"),
    dated("Sooner Regional", "2030-01-01", { type: "regional" }),
    dated("Later Regional", "2030-02-01", { type: "regional" }),
    dated("Sooner Major", "2030-03-01"),
    dated("Past Major", "2026-01-01"),
    online("Elsewhere", { region: "emea" }),
  ];
  const here = regionEvents(events, "north-america", NOW);

  it("takes the soonest major and the soonest regional that aren't over, one each", () => {
    expect(here.nextMajor?.name).toBe("Sooner Major");
    expect(here.nextRegional?.name).toBe("Sooner Regional");
  });

  it("leaves out a major that is over, even when it is the soonest date in the list", () => {
    expect(names(events)).toContain("Past Major");
    expect(here.nextMajor?.name).not.toBe("Past Major");
  });

  it("breaks a tie on the same start time by name, ignoring case", () => {
    const same = [dated("same day b", "2030-03-01"), dated("Same Day A", "2030-03-01")];
    expect(regionEvents(same, "north-america", NOW).nextMajor?.name).toBe("Same Day A");
  });

  it("never lets a dated event with no start_at take a slot", () => {
    const broken = { type: "major", region: "north-america", name: "No Date" } as EventRecord;
    expect(regionEvents([broken], "north-america", NOW).nextMajor).toBeUndefined();
    expect(regionEvents([broken, dated("Real", "2030-03-01")], "north-america", NOW).nextMajor?.name).toBe("Real");
  });

  it("lists the region's online events by name, ignoring case", () => {
    expect(names(here.online)).toEqual(["alpha", "Beta"]);
  });

  it("is only this region", () => {
    const emea = regionEvents(events, "emea", NOW);
    expect(names(emea.online)).toEqual(["Elsewhere"]);
    expect(emea.nextMajor).toBeUndefined();
  });

  it("gives a region with a major but no regional only the major", () => {
    const split = regionEvents([dated("Only Major", "2030-03-01"), online("Weekly")], "north-america", NOW);
    expect(split.nextMajor?.name).toBe("Only Major");
    expect(split.nextRegional).toBeUndefined();
    expect(split.count).toBe(2);
  });

  it("gives a region with neither nothing, and a count of 0", () => {
    expect(regionEvents(events, "asia", NOW)).toEqual({ nextMajor: undefined, nextRegional: undefined, online: [], count: 0 });
  });

  it("counts exactly what the band shows, so a pill can't disagree with it", () => {
    expect(here.count).toBe(1 + 1 + here.online.length);
  });
});

describe("proximityLine", () => {
  it.each([
    [TODAY, "Today"],
    ["2026-12-01", "Tomorrow"],
    ["2026-12-05", "This weekend"], // the Saturday of this week
    ["2026-12-06", "This weekend"], // and its Sunday
    ["2026-12-02", "In 2 days"],
    ["2026-12-04", "In 4 days"], // the Friday: close, but not the weekend
    ["2026-12-12", "In 2 weeks"], // the next weekend is not this one
    ["2026-12-07", "In 1 week"],
    ["2026-12-28", "In 1 month"],
    ["2027-02-01", "In 2 months"],
    ["2027-10-31", "In 11 months"],
    ["2030-03-14", "In 3 years"],
  ])("reads a start on %s as %j", (date, line) => {
    expect(proximityLine(at(date), TODAY)).toBe(line);
  });

  it("says Today for an event that has already started and isn't over", () => {
    expect(proximityLine(at("2026-11-28"), TODAY)).toBe("Today");
  });

  it("reads the start on the visitor's own calendar", () => {
    // 03:00 UTC on Dec 1: the evening of Nov 30 in Chicago, the morning of Dec 1 in Tokyo.
    expect(proximityLine("2026-12-01T03:00:00Z", TODAY)).toBe("Today");
    inZone("Asia/Tokyo", () => expect(proximityLine("2026-12-01T03:00:00Z", TODAY)).toBe("Tomorrow"));
  });

  it("is nothing at all with no start, or a start or today that isn't one", () => {
    expect(proximityLine(undefined, TODAY)).toBeUndefined();
    expect(proximityLine("soon", TODAY)).toBeUndefined();
    expect(proximityLine(at("2026-12-05"), "not-a-date")).toBeUndefined();
  });

  it("reads the weekend from the visitor's own week, not from a fixed day", () => {
    // Sunday 2026-12-06: the coming Saturday is next week's, so it is not "this weekend".
    expect(proximityLine(at("2026-12-12"), "2026-12-06")).toBe("In 6 days");
    // Friday 2026-12-04: tomorrow wins over the weekend, and the Sunday is this weekend.
    expect(proximityLine(at("2026-12-05"), "2026-12-04")).toBe("Tomorrow");
    expect(proximityLine(at("2026-12-06"), "2026-12-04")).toBe("This weekend");
  });
});

describe("dateBlock", () => {
  it.each([
    ["2030-03-14", undefined, { month: "MAR", day: "14" }],
    ["2030-03-14", "2030-03-14", { month: "MAR", day: "14" }],
    ["2030-03-14", "2030-03-16", { month: "MAR", day: "14", through: "–16" }],
    ["2030-08-30", "2030-09-01", { month: "AUG", day: "30", through: "–SEP 01" }],
    ["2030-12-30", "2031-01-02", { month: "DEC", day: "30", through: "–JAN 02" }],
  ])("writes %s to %s as %j", (start, end, block) => {
    expect(dateBlock(at(start), end && at(end))).toEqual(block);
  });

  it("shows the visitor's days, not UTC's", () => {
    // 02:00 UTC on Mar 15 to 04:00 UTC on Mar 17 is the evening of Mar 14 to the night of Mar 16 in Chicago.
    expect(dateBlock("2030-03-15T02:00:00Z", "2030-03-17T04:00:00Z")).toEqual({ month: "MAR", day: "14", through: "–16" });
    inZone("UTC", () => expect(dateBlock("2030-03-15T02:00:00Z", "2030-03-17T04:00:00Z")).toEqual({ month: "MAR", day: "15", through: "–17" }));
  });

  it("is one day, with no range, when start and end fall on the same day for the visitor", () => {
    expect(dateBlock("2030-03-14T14:00:00Z", "2030-03-15T04:00:00Z")).toEqual({ month: "MAR", day: "14" });
  });

  it("is nothing, never the word undefined, when the start isn't a time", () => {
    expect(dateBlock("soon")).toBeUndefined();
    expect(dateBlock(at("2030-03-14"), "soon")).toEqual({ month: "MAR", day: "14" });
  });
});

describe("formatDates, startTime and whenLine", () => {
  it.each([
    ["2030-03-14", undefined, "Mar 14, 2030"],
    ["2030-03-14", "2030-03-14", "Mar 14, 2030"],
    ["2030-03-14", "2030-03-16", "Mar 14–16, 2030"],
    ["2030-08-30", "2030-09-01", "Aug 30 – Sep 1, 2030"],
    ["2030-12-30", "2031-01-02", "Dec 30, 2030 – Jan 2, 2031"],
  ])("writes %s to %s as %j", (start, end, text) => {
    expect(formatDates(at(start), end && at(end))).toBe(text);
  });

  it("writes the visitor's days, not UTC's", () => {
    // Aug 31 02:00 UTC to Sep 1 04:00 UTC is Aug 30 evening to Aug 31 night in Chicago.
    expect(formatDates("2030-08-31T02:00:00Z", "2030-09-01T04:00:00Z")).toBe("Aug 30–31, 2030");
    inZone("UTC", () => expect(formatDates("2030-08-31T02:00:00Z", "2030-09-01T04:00:00Z")).toBe("Aug 31 – Sep 1, 2030"));
    expect(formatDates("soon")).toBeUndefined();
  });

  it("writes the start on the visitor's clock, naming their zone", () => {
    expect(startTime("2030-03-14T16:00:00Z")).toBe("11:00 AM CDT"); // summer time in Chicago from Mar 10, 2030
    expect(startTime("2026-12-05T16:00:00Z")).toBe("10:00 AM CST");
    inZone("Asia/Tokyo", () => expect(startTime("2030-03-14T16:00:00Z")).toBe("1:00 AM GMT+9"));
    expect(startTime("soon")).toBeUndefined();
  });

  it("is the type, then the frequency, or the days and the start time", () => {
    expect(whenLine(online("A"))).toBe("Online · Every Monday");
    expect(whenLine(dated("A", "2030-03-14", { type: "regional", end_at: at("2030-03-15") }))).toBe("Regional · Mar 14–15, 2030 · Starts 11:00 AM CDT");
    expect(whenLine(dated("A", "2030-03-14", { start_at: "soon" }))).toBe("Major");
  });
});

describe("the page", () => {
  it("starts out loading, with no pills", () => {
    const html = renderToStaticMarkup(<Events />);
    expect(html).toContain('role="status"');
    expect(html).toContain("Loading events…");
    expect(html).not.toContain('role="radio"');
  });

  it("on an API failure says events couldn't load, with the reason and a Try again button", () => {
    const html = view({ status: "error", message: "Could not load events. Try again shortly." });
    expect(html).toContain('<div role="alert" class="stack">');
    expect(html).toContain("Events couldn&#x27;t load.");
    expect(html).toContain("Could not load events. Try again shortly.");
    expect(html).toContain('<button type="button" class="big">Try again</button>');
    expect(html).not.toContain('role="radio"');
  });

  it("calls onRetry from its Try again button", () => {
    const onRetry = vi.fn();
    const element = EventsView({ load: { status: "error", message: "x" }, now: NOW, onRetry });
    const button = findElement(element, (el) => el.type === "button");
    (button?.props as { onClick: () => void }).onClick();
    expect(onRetry).toHaveBeenCalledOnce();
  });

  // Noah, 2026-12-01: no blurb under the title, and no submission form; organizers use the bot.
  it("has the title and nothing else above each state: no intro line and no submit action", () => {
    const states: [EventsLoad, string][] = [
      [{ status: "loading" }, '<p class="muted" role="status">'],
      [{ status: "error", message: "x" }, '<div role="alert" class="stack">'],
      [{ status: "ready", events: [] }, '<div class="pills" role="radiogroup"'],
    ];
    for (const [load, first] of states) {
      const html = view(load);
      expect(html).toContain(`<section class="panel wide" aria-labelledby="panel-title"><h1 id="panel-title">Events</h1>${first}`);
      expect(html).not.toContain("Submit");
    }
  });

  it("filters with one group of pills, not with tabs: the five regions in the Discord modal's order, North America selected", () => {
    const html = view({ status: "ready", events: [] });
    expect(html).toContain('<div class="pills" role="radiogroup" aria-label="Regions">');
    expect(html).not.toContain('role="tab"');
    expect(html).not.toContain("tabpanel");
    const pills = [...html.matchAll(/role="radio" class="pill[^"]*" aria-checked="(true|false)" tabindex="(0|-1)">([^<]*)</g)].map((m) => [m[3], m[1], m[2]]);
    expect(pills.map((pill) => pill[0])).toEqual(DISCORD.regions.map((region) => escapeHtml(region.name)));
    expect(pills[0]).toEqual(["North America", "true", "0"]);
    // One tab stop for the group: every other pill is out of the Tab order.
    expect(pills.slice(1).every((pill) => pill[1] === "false" && pill[2] === "-1")).toBe(true);
    expect(html).not.toContain("All");
  });

  it("carries each region's count on its pill, and dims a region with none without disabling it", () => {
    const html = view({ status: "ready", events: [online("One"), online("Two"), dated("Three", "2030-03-01")] });
    expect(html).toContain('class="pill" aria-checked="true" tabindex="0">North America<span class="pill-count">3</span>');
    expect(html).toContain('class="pill empty" aria-checked="false" tabindex="-1">Asia<span class="pill-count">0</span>');
    expect(html).not.toContain("disabled");
  });

  it("shows one band, North America's, numbered 01", () => {
    const html = view({ status: "ready", events: [online("Euro", { region: "emea" })] });
    const shown = [...html.matchAll(/<span class="band-index">(\d\d)<\/span><h2 class="band-name" id="events-([^"]+)-title">([^<]*)</g)];
    expect(shown.map((m) => [m[1], m[2], m[3]])).toEqual([["01", "north-america", "North America"]]);
    expect(html).not.toContain("Euro");
  });

  it("puts the next major and the next regional in their own slots, then the online series as rows", () => {
    const html = view({
      status: "ready",
      events: [online("Online Two"), online("Online One"), dated("Major One", "2030-01-01"), dated("Regional One", "2030-02-01", { type: "regional" })],
    });
    const na = bands(html)["north-america"]!;
    expect(labels(na)).toEqual(["Next Major", "Next Regional", "Online Series"]);
    expect(headings(na)).toEqual(["Major One", "Regional One", "Online One", "Online Two"]);
    expect(na.match(/class="item-card"/g)).toHaveLength(2);
    expect(na.match(/class="item-row"/g)).toHaveLength(2);
  });

  it("leaves out a slot's label when the region has no event for it (Noah's rule, in SubGroup)", () => {
    const events = [dated("Only Major", "2030-01-01"), online("Euro", { region: "emea" })];
    expect(labels(bands(view({ status: "ready", events }))["north-america"]!)).toEqual(["Next Major"]);
    expect(labels(regionBand(events, "emea"))).toEqual(["Online Series"]);
  });

  it("says so in one line, and only that, in a region with nothing to show, including when every event there is over", () => {
    const events = [online("NA event"), dated("Over", "2026-01-01", { region: "emea" })];
    expect(bands(view({ status: "ready", events }))["north-america"]).toContain("NA event");
    for (const [region, name] of [["emea", "EMEA"], ["asia", "Asia"]] as const) {
      expect(regionBand(events, region)).toContain(`<div class="band-body"><p class="muted">No events listed for ${name} yet.</p></div>`);
    }
  });

  it("says so on the page itself when North America has nothing to show", () => {
    const html = view({ status: "ready", events: [online("Euro", { region: "emea" })] });
    expect(bands(html)["north-america"]).toContain('<div class="band-body"><p class="muted">No events listed for North America yet.</p></div>');
  });

  it("puts each event in its own region's band", () => {
    const events = [online("Online One"), dated("Major One", "2030-01-01"), online("Euro", { region: "emea" })];
    expect(headings(bands(view({ status: "ready", events }))["north-america"]!)).toEqual(["Major One", "Online One"]);
    expect(headings(regionBand(events, "emea"))).toEqual(["Euro"]);
  });
});

describe("a card and a row", () => {
  it("is a card with the icon box, the date box, the name, the type and how close it is, opening a closed modal", () => {
    const event = dated("Example Major", "2030-03-14", { end_at: at("2030-03-16"), icon_url: ICON });
    const html = renderToStaticMarkup(<EventCard event={event} titleId="t" today={TODAY} />);
    expect(html).toBe(
      '<button type="button" class="item-card" aria-haspopup="dialog">' +
        '<span class="item-media">' +
        `<span class="event-box"><img src="${ICON}" alt="" loading="lazy"/></span>` +
        '<span class="event-box date-block"><span class="date-month">MAR</span><span class="date-day">14</span><span class="date-through">–16</span></span>' +
        "</span>" +
        '<span class="item-text"><strong class="item-heading">Example Major</strong></span>' +
        '<span class="item-meta"><span class="item-badge">Major</span><span class="item-note">In 3 years</span></span>' +
        "</button>" +
        '<dialog class="modal" aria-labelledby="t"></dialog>',
    );
  });

  it("keeps the icon box and shows the placeholder, so the date boxes line up, when the event has no icon", () => {
    const html = renderToStaticMarkup(<EventCard event={dated("Example Major", "2030-03-14")} titleId="t" today={TODAY} />);
    expect(html).toContain(`<span class="item-media"><span class="event-box">${PLACEHOLDER_IMG}</span><span class="event-box date-block">`);
  });

  it("is a row with the name and how often it runs for an online event, and no date block", () => {
    const html = renderToStaticMarkup(<EventRow event={online("Example Weekly", { organizer_name: "Example Organizer" })} titleId="t" />);
    expect(html).toBe(
      '<button type="button" class="item-row" aria-haspopup="dialog">' +
        '<span class="item-text"><strong class="item-heading">Example Weekly</strong></span>' +
        '<span class="item-meta"><span class="item-note">Every Monday</span></span>' +
        "</button>" +
        '<dialog class="modal" aria-labelledby="t"></dialog>',
    );
  });

  it("shows the event's description on the card, as the clamped line, and on no row", () => {
    const description = "Two days of brackets, with a side bracket on the Sunday.";
    const card = renderToStaticMarkup(<EventCard event={dated("Example Major", "2030-03-14", { description })} titleId="t" today={TODAY} />);
    expect(card).toContain(`<span class="item-sub item-blurb">${description}</span>`);
    expect(renderToStaticMarkup(<EventRow event={online("Example Weekly", { description })} titleId="t" />)).not.toContain("item-blurb");
  });

  it("never has an organizer line: majors and regionals list no organizer", () => {
    const html = renderToStaticMarkup(
      <EventCard event={dated("Example Major", "2030-03-14", { organizer_name: "Example Organizer" })} titleId="t" today={TODAY} />,
    );
    expect(html).not.toContain("Organized by");
    expect(html).not.toContain("item-sub");
  });

  it("renders every value as text, never as markup", () => {
    const attack = '<img src=x onerror="alert(1)">';
    const event = online(attack, { organizer_name: attack, frequency: attack, description: attack });
    const rendered = [
      renderToStaticMarkup(<EventRow event={event} titleId="t" />),
      renderToStaticMarkup(<EventCard event={{ ...event, type: "major", start_at: at("2030-03-14") }} titleId="t" today={TODAY} />),
      renderToStaticMarkup(<EventDetails event={event} titleId="t" onClose={noop} />),
    ];
    for (const html of rendered) {
      // The card's own placeholder img is markup the page renders (section 9, 2026-12-01);
      // every other <img in the output would have come from the record, which is the attack.
      expect(html.replaceAll(PLACEHOLDER_IMG, "")).not.toContain("<img");
      expect(html).toContain(escapeHtml(attack));
    }
  });
});

describe("the modal", () => {
  const full = online("Example Weekly", {
    organizer_name: "Example Organizer",
    organizer_discord_id: "100000000000000001",
    description: "Line one.\nLine two.",
    event_url: "https://www.start.gg/tournament/example",
    community_url: "https://discord.gg/example",
  });
  const OUT = 'target="_blank" rel="noopener noreferrer"';

  it("has the name as its heading, the type and when, the organizer linked to their Discord profile, and the description", () => {
    const html = renderToStaticMarkup(<EventDetails event={full} titleId="t" onClose={noop} />);
    expect(html).toContain('<h2 id="t">Example Weekly</h2>');
    expect(html).toContain('<p class="muted">Online · Every Monday</p>');
    expect(html).toContain(`<p>Organized by <a href="https://discord.com/users/100000000000000001" ${OUT}><span class="ext">Example Organizer</span></a></p>`);
    expect(html).toContain('<p class="event-description">Line one.\nLine two.</p>');
  });

  it("has Event and Community buttons when the links exist", () => {
    const html = renderToStaticMarkup(<EventDetails event={full} titleId="t" onClose={noop} />);
    expect(html).toContain(
      `<div class="event-links"><a class="big fill" href="https://www.start.gg/tournament/example" ${OUT}><span class="ext">Event</span></a><a class="big" href="https://discord.gg/example" ${OUT}><span class="ext">Community</span></a></div>`,
    );
  });

  it("leaves out each button, the organizer link and the description when they're missing", () => {
    const html = renderToStaticMarkup(<EventDetails event={online("Bare", { organizer_name: "Plain Organizer" })} titleId="t" onClose={noop} />);
    expect(html).not.toContain("event-links");
    expect(html).not.toContain("<a ");
    expect(html).toContain("<p>Organized by Plain Organizer</p>");
    expect(html).not.toContain("event-description");
    const onlyCommunity = renderToStaticMarkup(<EventDetails event={online("C", { community_url: "https://discord.gg/x" })} titleId="t" onClose={noop} />);
    expect(onlyCommunity).toContain(">Community<");
    expect(onlyCommunity).not.toContain(">Event<");
  });
});

describe("fetchEvents", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const respond = (status: number, body: unknown) =>
    vi.stubGlobal("fetch", vi.fn(async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status })));

  it("returns the events, each checked again by the shared rules", async () => {
    respond(200, { events: [online("Good"), { type: "online", region: "the-moon", name: "Bad", frequency: "x" }, { ...online("Link"), community_url: "javascript:alert(1)" }], generatedAt: "" });
    const events = await fetchEvents(undefined, "/api/events");
    expect(names(events)).toEqual(["Good", "Link"]);
    expect(events[1]!.community_url).toBeUndefined();
  });

  it("asks the given URL for JSON", async () => {
    respond(200, { events: [] });
    await fetchEvents(undefined, "https://api.example/prod/events");
    expect(fetch).toHaveBeenCalledWith("https://api.example/prod/events", expect.objectContaining({ headers: { accept: "application/json" } }));
  });

  it("uses the API's error text when it answers with an error", async () => {
    respond(500, { error: "Could not load events. Try again shortly." });
    await expect(fetchEvents()).rejects.toThrow(new LoadError("Could not load events. Try again shortly."));
  });

  it("names the status when the error isn't the API's JSON", async () => {
    respond(502, "<html>Bad Gateway</html>");
    await expect(fetchEvents()).rejects.toThrow("The events server answered 502.");
  });

  it.each([["not JSON", "<html>"], ["no events list", { items: [] }], ["events not a list", { events: "x" }], ["null", "null"]])(
    "says the response was unexpected when it is %s",
    async (_why, body) => {
      respond(200, body);
      await expect(fetchEvents()).rejects.toThrow("The events server sent something unexpected.");
    },
  );

  it("says the server couldn't be reached when fetch fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    await expect(fetchEvents()).rejects.toThrow("Couldn't reach the events server. Check your connection and try again.");
  });

  it("passes an abort through, so the page ignores it", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new DOMException("aborted", "AbortError"))));
    await expect(fetchEvents()).rejects.toMatchObject({ name: "AbortError" });
  });
});

type Element = { type: unknown; props: { children?: unknown } & Record<string, unknown> };
/** The first React element in the tree (not rendered: plain elements only) that `match` accepts. */
function findElement(node: unknown, match: (el: Element) => boolean): Element | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findElement(child, match);
      if (found) return found;
    }
    return undefined;
  }
  if (!node || typeof node !== "object" || !("props" in node)) return undefined;
  const el = node as Element;
  if (match(el)) return el;
  return findElement(el.props.children, match);
}
