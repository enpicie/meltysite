/**
 * GET /events (api/src/events.ts) and the router that puts it beside /frame-data in one
 * Lambda. The field rules themselves are tested once, in site-shared/tests/events.test.ts;
 * here: only EVENT# records leave, the response shape, the shared HTTP behaviour
 * (CORS, caching, the error shape), the router, and the example events file.
 */
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { APIGatewayProxyEventV2 } from "aws-lambda";
import type { EventsResponse } from "meltysite-site-shared/events";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createEventsHandler, EVENTS_FAILURE, isEventItem, normalizeEvents } from "../api/src/events.ts";
import { fixtureFileScan } from "../api/src/fixture.ts";
import { createRouter, ERROR_MESSAGES, type Handler } from "../api/src/handler.ts";
import { scanAll, type RawItem, type ScanFn } from "../api/src/items.ts";

function event(method = "GET", headers: Record<string, string> = {}, rawPath?: string): APIGatewayProxyEventV2 {
  return { rawPath, headers, requestContext: { http: { method, path: rawPath } } } as unknown as APIGatewayProxyEventV2;
}

function record(id: string, fields: RawItem): RawItem {
  return {
    PK: "ORG#d100000000000000001",
    SK: `EVENT#${id}`,
    event_id: id,
    owner_id: "d100000000000000001",
    created_at: "2026-12-01T03:12:44Z",
    updated_at: "2026-12-01T03:12:44Z",
    ...fields,
  };
}

const online = (id: string, name: string, region = "north-america") =>
  record(id, { type: "online", region, name, organizer_name: "Organizer", organizer_discord_id: "100000000000000001", frequency: "Every Monday" });
const major = (id: string, name: string, start_at: string, region = "north-america") =>
  record(id, { type: "major", region, name, start_at, event_url: "https://www.start.gg/tournament/x" });

const quietLog = { error: vi.fn(), warn: vi.fn() };
afterEach(() => {
  quietLog.error.mockClear();
  quietLog.warn.mockClear();
});

const scanOf = (items: RawItem[]): ScanFn => async () => ({ items });
const makeHandler = (scan: ScanFn, now = () => Date.parse("2026-11-30T12:00:00Z")) =>
  createEventsHandler({ scan, allowedOrigins: ["*"], maxAgeSeconds: 300, memoryCacheMs: 0, now, log: quietLog });

describe("isEventItem", () => {
  it("is an organizer's EVENT# record and nothing else", () => {
    expect(isEventItem({ PK: "ORG#d1", SK: "EVENT#a" })).toBe(true);
    expect(isEventItem({ PK: "ORG#d1", SK: "PROFILE" })).toBe(false);
    expect(isEventItem({ PK: "SETTINGS", SK: "SETTINGS" })).toBe(false);
    expect(isEventItem({ PK: "SETTINGS", SK: "EVENT#a" })).toBe(false);
    expect(isEventItem({ SK: "EVENT#a" })).toBe(false);
    expect(isEventItem({ PK: "ORG#d1" })).toBe(false);
  });
});

describe("normalizeEvents", () => {
  it("never lets a PROFILE or any record outside an organizer's events out, even one that looks like an event", () => {
    const profile = { PK: "ORG#d1", SK: "PROFILE", key_hash: "secret-hash", type: "online", region: "emea", name: "Profile", frequency: "x" };
    const other = { PK: "SETTINGS", SK: "EVENT#a", secret: "other-secret", type: "online", region: "emea", name: "Other", frequency: "x" };
    const { events, skipped } = normalizeEvents([profile, other, online("a", "Real")]);
    expect(events.map((e) => e.name)).toEqual(["Real"]);
    expect(skipped).toBe(0);
    expect(JSON.stringify(events)).not.toMatch(/secret-hash|other-secret|Profile|Other/);
  });

  it("counts the event records the rules leave out", () => {
    const bad = record("b", { type: "online", region: "the-moon", name: "Bad", frequency: "x" });
    expect(normalizeEvents([online("a", "Good"), bad])).toEqual({ events: [expect.objectContaining({ name: "Good" })], skipped: 1 });
  });

  it("orders by region, then name, then start time, whatever order Scan returned", () => {
    const items = [online("1", "B", "emea"), major("2", "A", "2030-01-01T18:00:00Z", "emea"), online("3", "Z"), major("4", "A", "2030-01-01T09:00:00Z", "emea")];
    const names = (list: RawItem[]) => normalizeEvents(list).events.map((e) => `${e.region}/${e.name}/${e.start_at ?? ""}`);
    expect(names(items)).toEqual(["north-america/Z/", "emea/A/2030-01-01T09:00:00Z", "emea/A/2030-01-01T18:00:00Z", "emea/B/"]);
    expect(names([...items].reverse())).toEqual(names(items));
  });
});

describe("GET /events", () => {
  it("returns { events, generatedAt } with only the page's fields", async () => {
    const result = await makeHandler(scanOf([online("a", "Example")]))(event());
    expect(result.statusCode).toBe(200);
    expect(result.headers?.["content-type"]).toBe("application/json; charset=utf-8");
    const body = JSON.parse(result.body!) as EventsResponse;
    expect(body).toEqual({
      events: [{ type: "online", region: "north-america", name: "Example", organizer_name: "Organizer", organizer_discord_id: "100000000000000001", frequency: "Every Monday" }],
      generatedAt: "2026-11-30T12:00:00.000Z",
    });
    expect(result.body).not.toMatch(/PK|SK|event_id|owner_id|organizer_id|created_at|updated_at/);
  });

  it("answers an empty table with an empty list, not an error", async () => {
    const result = await makeHandler(scanOf([]))(event());
    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body!).events).toEqual([]);
  });

  it("warns in the log when it leaves records out", async () => {
    await makeHandler(scanOf([record("b", { type: "x" })]))(event());
    expect(quietLog.warn).toHaveBeenCalledWith(expect.stringMatching(/^events: left out 1 event record/));
  });

  it("answers a failed read with its own fixed 500 body and logs the detail", async () => {
    const failure = new Error("ResourceNotFoundException: Requested resource not found: Table: teatime-data-prod not found");
    const result = await makeHandler(async () => {
      throw failure;
    })(event());
    expect(result.statusCode).toBe(500);
    expect(result.headers?.["cache-control"]).toBe("no-store");
    expect(JSON.parse(result.body!)).toEqual({ error: EVENTS_FAILURE });
    expect(result.body).not.toMatch(/teatime|Resource/);
    expect(quietLog.error).toHaveBeenCalledWith("events: table read failed", failure);
  });

  it("shares frame data's HTTP behaviour: cache header, CORS, 405, HEAD", async () => {
    const handler = createEventsHandler({ scan: scanOf([]), allowedOrigins: ["https://site.example"], maxAgeSeconds: 300, memoryCacheMs: 0, log: quietLog });
    const get = await handler(event("GET", { origin: "https://site.example" }));
    expect(get.headers?.["cache-control"]).toBe("public, max-age=300");
    expect(get.headers?.["access-control-allow-origin"]).toBe("https://site.example");
    expect((await handler(event("GET", { origin: "https://other.example" }))).headers?.["access-control-allow-origin"]).toBeUndefined();
    const post = await handler(event("POST"));
    expect(post.statusCode).toBe(405);
    expect(JSON.parse(post.body!)).toEqual({ error: ERROR_MESSAGES[405] });
    const head = await handler(event("HEAD"));
    expect(head.statusCode).toBe(200);
    expect(head.body).toBe("");
  });

  it("reuses a read within the memory cache's time", async () => {
    let clock = 0;
    const scan = vi.fn(scanOf([online("a", "A")]));
    const handler = createEventsHandler({ scan, allowedOrigins: ["*"], maxAgeSeconds: 0, memoryCacheMs: 60_000, now: () => clock, log: quietLog });
    await handler(event());
    clock = 59_999;
    await handler(event());
    expect(scan).toHaveBeenCalledTimes(1);
    clock = 60_000;
    await handler(event());
    expect(scan).toHaveBeenCalledTimes(2);
  });
});

describe("createRouter", () => {
  const named = (name: string): Handler => async () => ({ statusCode: 200, body: name });
  const router = createRouter({ "frame-data": named("frame-data"), events: named("events") }, ["*"]);

  it.each([
    ["/prod/events", "events"],
    ["/events", "events"],
    ["/api/events", "events"],
    ["/api/events/", "events"],
    ["/prod/frame-data", "frame-data"],
    ["/api/frame-data", "frame-data"],
  ])("sends %s to %s", async (path, name) => {
    expect((await router(event("GET", {}, path))).body).toBe(name);
  });

  it.each(["/prod/other", "/", "", "/prod/constructor", "/prod/__proto__", "/events/x"])("answers %j with a 404 in the error shape", async (path) => {
    const result = await router(event("GET", { origin: "https://a.example" }, path));
    expect(result.statusCode).toBe(404);
    expect(result.headers?.["cache-control"]).toBe("no-store");
    expect(result.headers?.["access-control-allow-origin"]).toBe("*");
    expect(JSON.parse(result.body!)).toEqual({ error: ERROR_MESSAGES[404] });
  });

  it("answers a HEAD to an unknown path with no body", async () => {
    const result = await router(event("HEAD", {}, "/nope"));
    expect(result.statusCode).toBe(404);
    expect(result.body).toBe("");
  });
});

describe("fixtureFileScan", () => {
  let dir: string | null = null;
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
    dir = null;
  });

  it("serves a list file's items in pages", async () => {
    dir = await mkdtemp(join(tmpdir(), "events-"));
    const file = join(dir, "events.json");
    await writeFile(file, JSON.stringify([{ a: 1 }, { a: 2 }, { a: 3 }]));
    const scan = vi.fn(fixtureFileScan(file, 2));
    expect(await scanAll(scan)).toEqual([{ a: 1 }, { a: 2 }, { a: 3 }]);
    expect(scan).toHaveBeenCalledTimes(2);
  });

  it("names the file when it isn't valid JSON or isn't a list", async () => {
    dir = await mkdtemp(join(tmpdir(), "events-"));
    const file = join(dir, "broken.json");
    await writeFile(file, "{");
    await expect(scanAll(fixtureFileScan(file))).rejects.toThrow(/broken\.json/);
    await writeFile(file, "{}");
    await expect(scanAll(fixtureFileScan(file))).rejects.toThrow(/broken\.json: expected a list/);
  });
});

describe("the example events (api/dev/events-fixture.json)", () => {
  const file = fileURLToPath(new URL("../api/dev/events-fixture.json", import.meta.url));

  it("carries a major with both images", async () => {
    const { events } = normalizeEvents(await scanAll(fixtureFileScan(file)));
    expect(events.some((e) => e.type === "major" && e.icon_url && e.banner_url)).toBe(true);
  });

  it("covers every type, every region but one, a past major, a bad record, and a PROFILE that never leaves", async () => {
    const raw = await scanAll(fixtureFileScan(file));
    const { events, skipped } = normalizeEvents(raw);
    expect(new Set(events.map((e) => e.type))).toEqual(new Set(["online", "major", "regional"]));
    expect(new Set(events.map((e) => e.region)).size).toBe(4);
    expect(events.some((e) => e.type === "major" && (e.end_at ?? e.start_at)! < "2026-11-30T00:00:00Z")).toBe(true);
    expect(events.filter((e) => e.type !== "online").every((e) => e.start_at && e.end_at)).toBe(true);
    expect(skipped).toBe(1);
    expect(raw.some((item) => item.SK === "PROFILE")).toBe(true);
    expect(JSON.stringify(events)).not.toMatch(/key_hash/);
  });
});
