/**
 * The events page (site/src/pages/Events.tsx and site/src/events.ts): the region tabs, what each
 * tab shows and in what order, expiry, the card and modal, the empty, error and loading states,
 * and loading from the API. The record rules are site-shared/tests/events.test.ts.
 *
 * What markup can't show: opening a card's modal, focus and the arrow keys are the browser run
 * (build report).
 */
import { DISCORD, type DiscordRegion } from "meltysite-site-shared/config";
import type { EventRecord } from "meltysite-site-shared/events";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { eventsForRegion, fetchEvents, formatDates, isOver, LoadError, localToday, regionTabs, whenLine } from "../src/events.ts";
import { EventCard, EventDetails, Events, EventsView, type EventsLoad } from "../src/pages/Events.tsx";
import { escapeHtml } from "./withConfig.ts";

const noop = () => {};
const TODAY = "2026-11-30";

const online = (name: string, extra: Partial<EventRecord> = {}): EventRecord => ({ type: "online", region: "north-america", name, frequency: "Every Monday", ...extra });
const dated = (name: string, start_date: string, extra: Partial<EventRecord> = {}): EventRecord => ({
  type: "major",
  region: "north-america",
  name,
  start_date,
  event_url: "https://www.start.gg/tournament/x",
  ...extra,
});

const view = (load: EventsLoad) => renderToStaticMarkup(<EventsView load={load} today={TODAY} onRetry={noop} />);
/** Each tabpanel's inner markup, in order. */
const panels = (html: string) => [...html.matchAll(/<div role="tabpanel"[^>]*>(.*?)<\/div>(?=<div role="tabpanel"|<\/div>)/g)].map((m) => m[1]!);
const names = (list: EventRecord[]) => list.map((e) => e.name);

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

describe("localToday", () => {
  // A zone behind UTC, so local and UTC dates differ late in the evening, whatever zone the
  // tests run in (CI's is UTC). Node applies a change to process.env.TZ at once.
  const zone = process.env.TZ;
  afterEach(() => {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  });

  it("is the visitor's local date, not UTC's", () => {
    process.env.TZ = "America/Chicago";
    expect(localToday(new Date("2026-01-06T05:30:00Z"))).toBe("2026-01-05");
    expect(localToday(new Date("2026-12-31T06:00:00Z"))).toBe("2026-12-31");
  });
});

describe("expiry", () => {
  it("hides a major or regional once its last day is before today", () => {
    expect(isOver(dated("A", "2026-11-28", { end_date: "2026-11-29" }), TODAY)).toBe(true);
    expect(isOver(dated("A", "2026-11-28", { end_date: TODAY }), TODAY)).toBe(false);
    expect(isOver(dated("A", "2026-11-29"), TODAY)).toBe(true);
    expect(isOver(dated("A", TODAY), TODAY)).toBe(false);
    expect(isOver(dated("A", "2026-11-29", { type: "regional" }), TODAY)).toBe(true);
  });

  it("uses end_date, not start_date, when there is one", () => {
    expect(isOver(dated("A", "2026-11-01", { end_date: "2026-12-02" }), TODAY)).toBe(false);
  });

  it("never hides an online event, even one carrying an old date", () => {
    expect(isOver(online("A"), TODAY)).toBe(false);
    expect(isOver(online("A", { start_date: "2020-01-01", end_date: "2020-01-02" }), TODAY)).toBe(false);
  });
});

describe("eventsForRegion", () => {
  // "alpha" before "Beta": name order ignores case (by code point, "B" sorts before "a").
  const events = [
    online("Beta"),
    dated("Later Major", "2030-05-01"),
    online("alpha"),
    dated("Sooner Regional", "2030-01-01", { type: "regional" }),
    dated("Past Major", "2026-01-01"),
    online("Elsewhere", { region: "emea" }),
    dated("Same Day B", "2030-03-01"),
    dated("Same Day A", "2030-03-01"),
  ];

  it("lists majors and regionals first by start_date (then name), then online events by name, ignoring case", () => {
    expect(names(eventsForRegion(events, "north-america", TODAY))).toEqual(["Sooner Regional", "Same Day A", "Same Day B", "Later Major", "alpha", "Beta"]);
  });

  it("is only the tab's region", () => {
    expect(names(eventsForRegion(events, "emea", TODAY))).toEqual(["Elsewhere"]);
    expect(eventsForRegion(events, "asia", TODAY)).toEqual([]);
  });

  it("leaves out majors and regionals that are over", () => {
    expect(names(eventsForRegion(events, "north-america", TODAY))).not.toContain("Past Major");
  });
});

describe("formatDates and whenLine", () => {
  it.each([
    ["2030-03-14", undefined, "Mar 14, 2030"],
    ["2030-03-14", "2030-03-14", "Mar 14, 2030"],
    ["2030-03-14", "2030-03-16", "Mar 14–16, 2030"],
    ["2030-08-30", "2030-09-01", "Aug 30 – Sep 1, 2030"],
    ["2030-12-30", "2031-01-02", "Dec 30, 2030 – Jan 2, 2031"],
  ])("writes %s to %s as %j", (start, end, text) => {
    expect(formatDates(start, end)).toBe(text);
  });

  it("is the type, then the frequency or the dates", () => {
    expect(whenLine(online("A"))).toBe("Online · Every Monday");
    expect(whenLine(dated("A", "2030-03-14", { type: "regional", end_date: "2030-03-15" }))).toBe("Regional · Mar 14–15, 2030");
  });
});

describe("the page", () => {
  it("starts out loading, with no tabs", () => {
    const html = renderToStaticMarkup(<Events />);
    expect(html).toContain('role="status"');
    expect(html).toContain("Loading events…");
    expect(html).not.toContain('role="tab"');
  });

  it("on an API failure says events couldn't load, with the reason and a Try again button", () => {
    const html = view({ status: "error", message: "Could not load events. Try again shortly." });
    expect(html).toContain('<div role="alert" class="stack">');
    expect(html).toContain("Events couldn&#x27;t load.");
    expect(html).toContain("Could not load events. Try again shortly.");
    expect(html).toContain('<button type="button" class="big">Try again</button>');
    expect(html).not.toContain('role="tab"');
  });

  it("calls onRetry from its Try again button", () => {
    const onRetry = vi.fn();
    const element = EventsView({ load: { status: "error", message: "x" }, today: TODAY, onRetry });
    const button = findElement(element, (el) => el.type === "button");
    (button?.props as { onClick: () => void }).onClick();
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("shows the region tabs in the Discord modal's order, the first open", () => {
    const html = view({ status: "ready", events: [] });
    const tabs = [...html.matchAll(/role="tab"[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]);
    expect(tabs).toEqual(DISCORD.regions.map((region) => escapeHtml(region.name)));
    expect(html).toMatch(/id="events-tab-0" aria-controls="events-panel-0" aria-selected="true"/);
  });

  it("says so in one line in a tab with nothing to show, including when every event there is over", () => {
    const html = view({ status: "ready", events: [online("NA event"), dated("Over", "2026-01-01", { region: "emea" })] });
    const byName = Object.fromEntries(regionTabs().map((tab, index) => [tab.id, panels(html)[index]!]));
    expect(byName["north-america"]).toContain("NA event");
    expect(byName.emea).toBe('<p class="muted">No events listed for EMEA yet.</p>');
    expect(byName.asia).toBe('<p class="muted">No events listed for Asia yet.</p>');
  });

  it("puts each event in its region's tab, in order", () => {
    const html = view({ status: "ready", events: [online("Online One"), dated("Major One", "2030-01-01"), online("Euro", { region: "emea" })] });
    const na = panels(html)[regionTabs().findIndex((tab) => tab.id === "north-america")]!;
    expect([...na.matchAll(/<strong>([^<]*)<\/strong>/g)].map((m) => m[1])).toEqual(["Major One", "Online One"]);
  });
});

describe("a card", () => {
  it("is a button with the name, type and frequency, and host, opening a closed modal", () => {
    const html = renderToStaticMarkup(<EventCard event={online("Example Weekly", { host_name: "Example Host" })} titleId="t" />);
    expect(html).toBe(
      '<button type="button" class="rowlink event-card" aria-haspopup="dialog"><strong>Example Weekly</strong><span class="sub">Online · Every Monday</span><span class="sub">Hosted by Example Host</span></button>' +
        '<dialog class="modal" aria-labelledby="t"></dialog>',
    );
  });

  it("shows a major's dates, and no host line when there is no host", () => {
    const html = renderToStaticMarkup(<EventCard event={dated("Example Major", "2030-03-14", { end_date: "2030-03-16" })} titleId="t" />);
    expect(html).toContain('<span class="sub">Major · Mar 14–16, 2030</span>');
    expect(html).not.toContain("Hosted by");
  });

  it("renders every value as text, never as markup", () => {
    const attack = '<img src=x onerror="alert(1)">';
    const event = online(attack, { host_name: attack, frequency: attack, description: attack });
    for (const html of [renderToStaticMarkup(<EventCard event={event} titleId="t" />), renderToStaticMarkup(<EventDetails event={event} titleId="t" onClose={noop} />)]) {
      expect(html).not.toContain("<img");
      expect(html).toContain(escapeHtml(attack));
    }
  });
});

describe("the modal", () => {
  const full = online("Example Weekly", {
    host_name: "Example Host",
    host_discord_id: "100000000000000001",
    description: "Line one.\nLine two.",
    event_url: "https://www.start.gg/tournament/example",
    community_url: "https://discord.gg/example",
  });
  const OUT = 'target="_blank" rel="noopener noreferrer"';

  it("has the name as its heading, the type and when, the host linked to their Discord profile, and the description", () => {
    const html = renderToStaticMarkup(<EventDetails event={full} titleId="t" onClose={noop} />);
    expect(html).toContain('<h2 id="t">Example Weekly</h2>');
    expect(html).toContain('<p class="muted">Online · Every Monday</p>');
    expect(html).toContain(`<p>Hosted by <a href="https://discord.com/users/100000000000000001" ${OUT}><span class="ext">Example Host</span></a></p>`);
    expect(html).toContain('<p class="event-description">Line one.\nLine two.</p>');
  });

  it("has Event and Community buttons when the links exist", () => {
    const html = renderToStaticMarkup(<EventDetails event={full} titleId="t" onClose={noop} />);
    expect(html).toContain(
      `<div class="event-links"><a class="big fill" href="https://www.start.gg/tournament/example" ${OUT}><span class="ext">Event</span></a><a class="big" href="https://discord.gg/example" ${OUT}><span class="ext">Community</span></a></div>`,
    );
  });

  it("leaves out each button, the host link and the description when they're missing", () => {
    const html = renderToStaticMarkup(<EventDetails event={online("Bare", { host_name: "Plain Host" })} titleId="t" onClose={noop} />);
    expect(html).not.toContain("event-links");
    expect(html).not.toContain("<a ");
    expect(html).toContain("<p>Hosted by Plain Host</p>");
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
