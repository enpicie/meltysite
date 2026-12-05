import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import type { IncomingMessage, ServerResponse } from "node:http";
import { GetCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from "aws-lambda";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LAUNCH, dayOf, puzzleNumber } from "../../current-codle/src/daily.ts";
import { AHEAD, BEHIND, inZone } from "../../current-codle/test/helpers/zone.ts";
import { isTally, MAX_BODY_BYTES, type Tally } from "../../current-codle/src/tally.ts";
import { tallyTableFromEnv } from "../api/src/config.ts";
import {
  ALLOW,
  countersFor,
  createTallyHandler,
  SOLVED_IN,
  TALLY_MESSAGES,
  type Row,
  type TallyOptions,
  type TallyStore,
} from "../api/src/current-codle-stats.ts";
import { dynamoTally } from "../api/src/dynamo.ts";
import { createRouter } from "../api/src/handler.ts";
import { BODY_LIMIT, devListener, readBody } from "../api/dev/request.ts";
import { fileTally } from "../api/dev/tally-file.ts";

const DAY_MS = 86_400_000;
const launchMs = Date.parse(LAUNCH);
/** Midday UTC on puzzle `n`'s day. */
const noonOf = (n: number) => launchMs + (n - 1) * DAY_MS + DAY_MS / 2;
const TODAY = 10;
const NOW = noonOf(TODAY);

/** The made-up table: rows in a Map, every call recorded. */
function memoryStore() {
  const rows = new Map<number, Record<string, number>>();
  const calls: { op: "add" | "get"; puzzle: number; counters?: readonly string[] }[] = [];
  const store: TallyStore = {
    async add(puzzle, counters) {
      calls.push({ op: "add", puzzle, counters });
      const row = { ...rows.get(puzzle), puzzle };
      for (const name of counters) (row as Record<string, number>)[name] = ((row as Record<string, number>)[name] ?? 0) + 1;
      rows.set(puzzle, row as Record<string, number>);
      return { ...row };
    },
    async get(puzzle) {
      calls.push({ op: "get", puzzle });
      const row = rows.get(puzzle);
      return row ? { ...row } : undefined;
    },
  };
  return { store, rows, calls };
}

function makeHandler(overrides: Partial<TallyOptions> = {}) {
  const memory = memoryStore();
  const log = { error: vi.fn() };
  const handler = createTallyHandler({ allowedOrigins: ["*"], cacheSeconds: 0, store: memory.store, now: () => NOW, log, ...overrides });
  return { handler, log, ...memory };
}

interface EventOptions {
  headers?: Record<string, string>;
  body?: string;
  query?: string;
  base64?: boolean;
}

function event(method: string, { headers = {}, body, query = "", base64 = false }: EventOptions = {}): APIGatewayProxyEventV2 {
  return {
    rawPath: "/prod/current-codle-stats",
    rawQueryString: query,
    headers,
    body,
    isBase64Encoded: base64,
    requestContext: { http: { method, path: "/prod/current-codle-stats" } },
  } as unknown as APIGatewayProxyEventV2;
}

const JSON_TYPE = { "content-type": "application/json" };
const post = (body: unknown, headers: Record<string, string> = JSON_TYPE) => event("POST", { headers, body: typeof body === "string" ? body : JSON.stringify(body) });
const get = (query: string) => event("GET", { query });
const bodyOf = (r: APIGatewayProxyStructuredResultV2): unknown => JSON.parse(r.body ?? "null");

describe("the send", () => {
  it("adds 1 to finished, solved and the guess count when solved, and answers with the whole row", async () => {
    const { handler, calls } = makeHandler();
    const r = await handler(post({ puzzle: TODAY, finish: "solved", guesses: 4 }));
    expect(r.statusCode).toBe(200);
    expect(r.headers?.["cache-control"]).toBe("no-store");
    expect(calls).toEqual([{ op: "add", puzzle: TODAY, counters: ["finished", "solved", "solved_in_4"] }]);
    const tally = bodyOf(r) as Tally;
    expect(isTally(tally)).toBe(true);
    expect(tally).toEqual({ puzzle: TODAY, finished: 1, solved: 1, gaveUp: 0, ranOut: 0, solvedIn: [0, 0, 0, 1, 0, 0, 0, 0, 0, 0] });
  });

  it("adds 1 to finished and gave_up when the player gave up, and to no guess count", async () => {
    const { handler, calls } = makeHandler();
    const r = await handler(post({ puzzle: TODAY, finish: "gave-up", guesses: 7 }));
    expect(r.statusCode).toBe(200);
    expect(calls[0]?.counters).toEqual(["finished", "gave_up"]);
    expect(bodyOf(r)).toMatchObject({ finished: 1, solved: 0, gaveUp: 1, ranOut: 0 });
  });

  it("adds 1 to finished and ran_out when the player used all 10 guesses", async () => {
    const { handler, calls } = makeHandler();
    const r = await handler(post({ puzzle: TODAY, finish: "ran-out", guesses: 10 }));
    expect(r.statusCode).toBe(200);
    expect(calls[0]?.counters).toEqual(["finished", "ran_out"]);
    expect(bodyOf(r)).toMatchObject({ finished: 1, solved: 0, gaveUp: 0, ranOut: 1 });
  });

  it("counts on: the returned row is everyone's so far", async () => {
    const { handler } = makeHandler();
    await handler(post({ puzzle: TODAY, finish: "solved", guesses: 1 }));
    await handler(post({ puzzle: TODAY, finish: "solved", guesses: 10 }));
    await handler(post({ puzzle: TODAY, finish: "gave-up", guesses: 5 }));
    const r = await handler(post({ puzzle: TODAY, finish: "ran-out", guesses: 10 }));
    expect(bodyOf(r)).toEqual({ puzzle: TODAY, finished: 4, solved: 2, gaveUp: 1, ranOut: 1, solvedIn: [1, 0, 0, 0, 0, 0, 0, 0, 0, 1] });
  });

  it("picks every counter from the fixed list: 14 names in all, never anything from the request", () => {
    const all = new Set<string>();
    for (let g = 1; g <= 10; g++) countersFor("solved", g).forEach((c) => all.add(c));
    countersFor("gave-up", 5).forEach((c) => all.add(c));
    countersFor("ran-out", 10).forEach((c) => all.add(c));
    expect([...all].sort()).toEqual(["finished", "gave_up", "ran_out", "solved", ...SOLVED_IN].sort());
    expect(all.size).toBe(14);
  });

  it("accepts a base64-encoded body (API Gateway may encode one) and a charset on the content type", async () => {
    const { handler } = makeHandler();
    const body = Buffer.from(JSON.stringify({ puzzle: TODAY, finish: "solved", guesses: 2 })).toString("base64");
    const r = await handler(event("POST", { headers: { "content-type": "application/json; charset=utf-8" }, body, base64: true }));
    expect(r.statusCode).toBe(200);
  });
});

describe("the send's refusals, one by one: a fixed message, nothing echoed, nothing written", () => {
  const cases: [string, APIGatewayProxyEventV2, number, string][] = [
    ["no content type", post({ puzzle: TODAY, finish: "solved", guesses: 3 }, {}), 415, TALLY_MESSAGES.contentType],
    ["a form, not JSON", post("puzzle=10", { "content-type": "application/x-www-form-urlencoded" }), 415, TALLY_MESSAGES.contentType],
    ["text/plain", post({ puzzle: TODAY, finish: "solved", guesses: 3 }, { "content-type": "text/plain" }), 415, TALLY_MESSAGES.contentType],
    ["a body over the cap", post(JSON.stringify({ puzzle: TODAY, finish: "solved", guesses: 3 }).padEnd(MAX_BODY_BYTES + 1, " ")), 413, TALLY_MESSAGES.tooLarge],
    ["a huge body", post("x".repeat(100_000)), 413, TALLY_MESSAGES.tooLarge],
    ["not JSON", post("{puzzle: 10"), 400, TALLY_MESSAGES.badRequest],
    ["an empty body", post(""), 400, TALLY_MESSAGES.badRequest],
    ["an array", post([TODAY, "solved", 3]), 400, TALLY_MESSAGES.badRequest],
    ["an extra field", post({ puzzle: TODAY, finish: "solved", guesses: 3, name: "x" }), 400, TALLY_MESSAGES.badRequest],
    ["a missing field", post({ puzzle: TODAY, finish: "solved" }), 400, TALLY_MESSAGES.badRequest],
    ["a puzzle as text", post({ puzzle: String(TODAY), finish: "solved", guesses: 3 }), 400, TALLY_MESSAGES.badRequest],
    ["a fractional puzzle", post({ puzzle: TODAY + 0.5, finish: "solved", guesses: 3 }), 400, TALLY_MESSAGES.badRequest],
    ["puzzle 0", post({ puzzle: 0, finish: "solved", guesses: 3 }), 400, TALLY_MESSAGES.badRequest],
    ["a negative puzzle", post({ puzzle: -1, finish: "solved", guesses: 3 }), 400, TALLY_MESSAGES.badRequest],
    ["an unknown finish", post({ puzzle: TODAY, finish: "won", guesses: 3 }), 400, TALLY_MESSAGES.badRequest],
    ["a counter's name as the finish", post({ puzzle: TODAY, finish: "solved_in_3", guesses: 3 }), 400, TALLY_MESSAGES.badRequest],
    ["guesses as text", post({ puzzle: TODAY, finish: "solved", guesses: "3" }), 400, TALLY_MESSAGES.badRequest],
    ["fractional guesses", post({ puzzle: TODAY, finish: "solved", guesses: 2.5 }), 400, TALLY_MESSAGES.badRequest],
    ["solved in 0", post({ puzzle: TODAY, finish: "solved", guesses: 0 }), 400, TALLY_MESSAGES.badRequest],
    ["solved in 11", post({ puzzle: TODAY, finish: "solved", guesses: 11 }), 400, TALLY_MESSAGES.badRequest],
    ["gave up before Give up is offered (4)", post({ puzzle: TODAY, finish: "gave-up", guesses: 4 }), 400, TALLY_MESSAGES.badRequest],
    ["gave up at 10 (the day is already over)", post({ puzzle: TODAY, finish: "gave-up", guesses: 10 }), 400, TALLY_MESSAGES.badRequest],
    ["ran out before 10", post({ puzzle: TODAY, finish: "ran-out", guesses: 9 }), 400, TALLY_MESSAGES.badRequest],
    ["ran out past 10", post({ puzzle: TODAY, finish: "ran-out", guesses: 11 }), 400, TALLY_MESSAGES.badRequest],
    ["the day after tomorrow's (UTC), nobody's today", post({ puzzle: TODAY + 2, finish: "solved", guesses: 3 }), 400, TALLY_MESSAGES.closed],
    ["three days before today's (UTC), nobody's yesterday", post({ puzzle: TODAY - 3, finish: "solved", guesses: 3 }), 400, TALLY_MESSAGES.closed],
    ["a far-off puzzle", post({ puzzle: 999_999, finish: "solved", guesses: 3 }), 400, TALLY_MESSAGES.closed],
    ["PUT", event("PUT", { headers: JSON_TYPE, body: "{}" }), 405, TALLY_MESSAGES.method],
    ["DELETE", event("DELETE"), 405, TALLY_MESSAGES.method],
    ["HEAD", event("HEAD"), 405, TALLY_MESSAGES.method],
  ];

  it.each(cases)("%s", async (_name, e, status, message) => {
    const { handler, calls } = makeHandler();
    const r = await handler(e);
    expect(r.statusCode).toBe(status);
    expect(bodyOf(r)).toEqual({ error: message });
    expect(r.headers?.["cache-control"]).toBe("no-store");
    expect(calls).toEqual([]);
    if (status === 405) expect(r.headers?.allow).toBe(ALLOW);
  });

  it("never echoes the request in an error", async () => {
    const { handler } = makeHandler();
    const marker = "<script>alert(1)</script>";
    for (const e of [post({ puzzle: TODAY, finish: marker, guesses: 3 }), post(marker), get(`puzzle=${encodeURIComponent(marker)}`)]) {
      expect((await handler(e)).body).not.toContain("script");
    }
  });

  it("answers a failed update with 500 and a fixed message, the cause only in the log", async () => {
    const store: TallyStore = { add: async () => Promise.reject(new Error("AccessDenied: secret detail")), get: async () => undefined };
    const { handler, log } = makeHandler({ store });
    const r = await handler(post({ puzzle: TODAY, finish: "solved", guesses: 3 }));
    expect(r.statusCode).toBe(500);
    expect(bodyOf(r)).toEqual({ error: TALLY_MESSAGES.writeFailed });
    expect(r.body).not.toContain("secret");
    expect(log.error).toHaveBeenCalledOnce();
  });
});

describe("which puzzles take results: from two behind the UTC date's number to one ahead, at the minute around UTC midnight", () => {
  const solve = (puzzle: number) => post({ puzzle, finish: "solved", guesses: 3 });
  // Puzzle TODAY's last minute (UTC), and puzzle TODAY + 1's first.
  const lastMinute = launchMs + TODAY * DAY_MS - 60_000;
  const midnight = launchMs + TODAY * DAY_MS;
  const around = [TODAY - 4, TODAY - 3, TODAY - 2, TODAY - 1, TODAY, TODAY + 1, TODAY + 2, TODAY + 3];
  async function window(at: number) {
    const { handler } = makeHandler({ now: () => at });
    const takes: number[] = [];
    const reads: number[] = [];
    for (const n of around) {
      if ((await handler(solve(n))).statusCode === 200) takes.push(n);
      if ((await handler(get(`puzzle=${n}`))).statusCode === 200) reads.push(n);
    }
    return { takes, reads };
  }

  it("in the last minute of a UTC day: that day's, one ahead and two behind; reads up to one ahead", async () => {
    for (const at of [lastMinute, midnight - 1]) {
      expect(await window(at)).toEqual({ takes: [TODAY - 2, TODAY - 1, TODAY, TODAY + 1], reads: [TODAY - 4, TODAY - 3, TODAY - 2, TODAY - 1, TODAY, TODAY + 1] });
    }
  });

  it("from UTC midnight: the window moves up by one", async () => {
    for (const at of [midnight, midnight + 59_999]) {
      expect(await window(at)).toEqual({ takes: [TODAY - 1, TODAY, TODAY + 1, TODAY + 2], reads: [TODAY - 4, TODAY - 3, TODAY - 2, TODAY - 1, TODAY, TODAY + 1, TODAY + 2] });
    }
  });

  it("on launch day takes puzzle 1 and 2 (UTC+14 is a day ahead); before launch day only puzzle 1, from the UTC day before it", async () => {
    const launchDay = makeHandler({ now: () => noonOf(1) }).handler;
    expect((await launchDay(solve(1))).statusCode).toBe(200);
    expect((await launchDay(solve(2))).statusCode).toBe(200);
    expect((await launchDay(solve(3))).statusCode).toBe(400);
    const dayBefore = makeHandler({ now: () => launchMs - 60_000 }).handler;
    expect((await dayBefore(solve(1))).statusCode).toBe(200);
    expect((await dayBefore(solve(2))).statusCode).toBe(400);
    const twoBefore = makeHandler({ now: () => launchMs - DAY_MS - 60_000 }).handler;
    expect((await twoBefore(solve(1))).statusCode).toBe(400);
    expect(bodyOf(await twoBefore(solve(1)))).toEqual({ error: TALLY_MESSAGES.closed });
  });

  it("takes and reads the page's own puzzle and its yesterday's for a player at UTC+14 and one at UTC-12, around midnight UTC included", async () => {
    for (const at of [noonOf(1), noonOf(TODAY), lastMinute, midnight - 1, midnight, midnight + 1, midnight + 60_000, midnight + 10 * 3_600_000, midnight + 12 * 3_600_000, launchMs + 400 * DAY_MS]) {
      const now = new Date(at);
      for (const zone of [AHEAD, BEHIND]) {
        // The page's own count (main.ts: dayOf on the live page, then puzzleNumber), on that player's device.
        const pages = inZone(zone, () => puzzleNumber(dayOf("?day=2030-01-01", now, false).day));
        const what = `${zone} at ${now.toISOString()}`;
        const { handler } = makeHandler({ now: () => at });
        expect((await handler(solve(pages))).statusCode, what).toBe(200);
        if (pages > 1) expect((await handler(solve(pages - 1))).statusCode, what).toBe(200);
        expect((await handler(get(`puzzle=${pages}`))).statusCode, what).toBe(200);
      }
    }
  });

  it("a device whose clock is wrong by more than a day gets the plain refusal, and nothing is counted", async () => {
    // The service's clock is right (puzzle TODAY, UTC); the device's is three days ahead, or behind.
    const { handler, calls } = makeHandler({ now: () => NOW });
    for (const off of [3, -3]) {
      const number = puzzleNumber(dayOf("", new Date(NOW + off * DAY_MS), false).day);
      const r = await handler(solve(number));
      expect(r.statusCode).toBe(400);
      expect(bodyOf(r)).toEqual({ error: TALLY_MESSAGES.closed });
    }
    expect(calls).toEqual([]);
  });
});

describe("the read", () => {
  it("answers an unplayed puzzle with zeros, not an error", async () => {
    const { handler, calls } = makeHandler();
    const r = await handler(get(`puzzle=${TODAY - 3}`));
    expect(r.statusCode).toBe(200);
    expect(bodyOf(r)).toEqual({ puzzle: TODAY - 3, finished: 0, solved: 0, gaveUp: 0, ranOut: 0, solvedIn: Array(10).fill(0) });
    expect(calls).toEqual([{ op: "get", puzzle: TODAY - 3 }]);
  });

  it("reads what the sends added", async () => {
    const { handler } = makeHandler();
    await handler(post({ puzzle: TODAY, finish: "solved", guesses: 2 }));
    await handler(post({ puzzle: TODAY, finish: "gave-up", guesses: 9 }));
    expect(bodyOf(await handler(get(`puzzle=${TODAY}`)))).toMatchObject({ finished: 2, solved: 1, gaveUp: 1, solvedIn: [0, 1, 0, 0, 0, 0, 0, 0, 0, 0] });
  });

  it("refuses a future puzzle, a malformed number, a missing one, two of them and anything extra", async () => {
    const { handler, calls } = makeHandler();
    for (const query of [`puzzle=${TODAY + 2}`, "puzzle=0", "puzzle=-1", "puzzle=01", "puzzle=1.0", "puzzle=1e3", "puzzle=", "", "puzzle=1&puzzle=2", "puzzle=1&x=1", "x=1"]) {
      const r = await handler(get(query));
      expect(r.statusCode, query).toBe(400);
      expect(bodyOf(r)).toEqual({ error: TALLY_MESSAGES.badPuzzle });
    }
    expect(calls).toEqual([]);
  });

  it("answers a failed read with 500 and a fixed message", async () => {
    const store: TallyStore = { add: async () => undefined, get: async () => Promise.reject(new Error("throttled")) };
    const { handler } = makeHandler({ store });
    const r = await handler(get(`puzzle=${TODAY}`));
    expect(r.statusCode).toBe(500);
    expect(bodyOf(r)).toEqual({ error: TALLY_MESSAGES.readFailed });
  });

  it("reuses a read for cacheSeconds, with a matching Cache-Control; a send is never cached and refreshes it", async () => {
    let now = NOW;
    const { handler, calls } = makeHandler({ cacheSeconds: 30, now: () => now });
    const first = await handler(get(`puzzle=${TODAY}`));
    expect(first.headers?.["cache-control"]).toBe("public, max-age=30");
    await handler(get(`puzzle=${TODAY}`));
    expect(calls.filter((c) => c.op === "get")).toHaveLength(1);
    const sent = await handler(post({ puzzle: TODAY, finish: "solved", guesses: 3 }));
    expect(sent.headers?.["cache-control"]).toBe("no-store");
    expect(bodyOf(await handler(get(`puzzle=${TODAY}`)))).toMatchObject({ finished: 1 });
    expect(calls.filter((c) => c.op === "get")).toHaveLength(1);
    now += 30_000;
    await handler(get(`puzzle=${TODAY}`));
    expect(calls.filter((c) => c.op === "get")).toHaveLength(2);
  });

  it("sends no-cache and reads every time with cacheSeconds 0 (the dev server)", async () => {
    const { handler, calls } = makeHandler();
    const r = await handler(get(`puzzle=${TODAY}`));
    await handler(get(`puzzle=${TODAY}`));
    expect(r.headers?.["cache-control"]).toBe("no-cache");
    expect(calls).toHaveLength(2);
  });

  it("answers zeros for counters a stored row lacks or holds as something other than a count", async () => {
    const store: TallyStore = { add: async () => undefined, get: async (): Promise<Row> => ({ puzzle: TODAY, finished: 2, solved: 2, solved_in_3: 2, gave_up: "x", ran_out: -1 }) };
    const { handler } = makeHandler({ store });
    expect(bodyOf(await handler(get(`puzzle=${TODAY}`)))).toEqual({ puzzle: TODAY, finished: 2, solved: 2, gaveUp: 0, ranOut: 0, solvedIn: [0, 0, 2, 0, 0, 0, 0, 0, 0, 0] });
  });
});

describe("CORS", () => {
  const origins = ["https://site.example"];

  it("grants the preflight a cross-origin JSON POST causes, for an allowed origin", async () => {
    const { handler } = makeHandler({ allowedOrigins: origins });
    const r = await handler(event("OPTIONS", { headers: { origin: origins[0]!, "access-control-request-method": "POST", "access-control-request-headers": "content-type" } }));
    expect(r.statusCode).toBe(204);
    expect(r.headers).toMatchObject({
      "access-control-allow-origin": origins[0],
      "access-control-allow-methods": "GET, POST",
      "access-control-allow-headers": "content-type",
      allow: ALLOW,
    });
  });

  it("grants no preflight to another origin, or for another method", async () => {
    const { handler } = makeHandler({ allowedOrigins: origins });
    const other = await handler(event("OPTIONS", { headers: { origin: "https://evil.example", "access-control-request-method": "POST" } }));
    expect(other.headers?.["access-control-allow-origin"]).toBeUndefined();
    const del = await handler(event("OPTIONS", { headers: { origin: origins[0]!, "access-control-request-method": "DELETE" } }));
    expect(del.headers?.["access-control-allow-methods"]).toBeUndefined();
  });

  it("puts the allowed origin on sends, reads and refusals alike", async () => {
    const { handler } = makeHandler({ allowedOrigins: origins });
    const headers = { ...JSON_TYPE, origin: origins[0]! };
    for (const e of [event("POST", { headers, body: JSON.stringify({ puzzle: TODAY, finish: "solved", guesses: 1 }) }), event("POST", { headers, body: "{}" }), event("GET", { headers: { origin: origins[0]! }, query: `puzzle=${TODAY}` })]) {
      expect((await handler(e)).headers?.["access-control-allow-origin"]).toBe(origins[0]);
    }
  });
});

describe("the router", () => {
  it("sends /current-codle-stats to the tally handler behind API Gateway and the dev server", async () => {
    const { handler, calls } = makeHandler();
    const router = createRouter({ "current-codle-stats": handler }, ["*"]);
    for (const path of ["/prod/current-codle-stats", "/api/current-codle-stats"]) {
      const e = { ...get(`puzzle=${TODAY}`), rawPath: path } as APIGatewayProxyEventV2;
      expect((await router(e)).statusCode).toBe(200);
    }
    expect(calls).toHaveLength(2);
  });
});

describe("dynamoTally", () => {
  function fakeClient(answer: unknown) {
    const sent: unknown[] = [];
    return { sent, client: { send: async (command: unknown) => (sent.push(command), answer) } as never };
  }

  it("adds with one UpdateItem: ADD on aliased counter names, the key, ALL_NEW", async () => {
    const { sent, client } = fakeClient({ Attributes: { puzzle: 3, finished: 1 } });
    const row = await dynamoTally({ tableName: "stats", region: "us-east-2", client }).add(3, ["finished", "solved", "solved_in_2"]);
    expect(row).toEqual({ puzzle: 3, finished: 1 });
    expect(sent).toHaveLength(1);
    const command = sent[0] as UpdateCommand;
    expect(command).toBeInstanceOf(UpdateCommand);
    expect(command.input).toEqual({
      TableName: "stats",
      Key: { puzzle: 3 },
      UpdateExpression: "ADD #c0 :one, #c1 :one, #c2 :one",
      ExpressionAttributeNames: { "#c0": "finished", "#c1": "solved", "#c2": "solved_in_2" },
      ExpressionAttributeValues: { ":one": 1 },
      ReturnValues: "ALL_NEW",
    });
  });

  it("reads with one GetItem by key", async () => {
    const { sent, client } = fakeClient({ Item: { puzzle: 3 } });
    expect(await dynamoTally({ tableName: "stats", region: "us-east-2", client }).get(3)).toEqual({ puzzle: 3 });
    expect(sent[0]).toBeInstanceOf(GetCommand);
    expect((sent[0] as GetCommand).input).toEqual({ TableName: "stats", Key: { puzzle: 3 } });
  });

  it("fails every call when the table name is not set, so the handler answers 500", async () => {
    const { sent, client } = fakeClient({});
    const store = dynamoTally({ tableName: "", region: "us-east-2", client });
    await expect(store.add(1, ["finished"])).rejects.toThrow(/CURRENT_CODLE_STATS_TABLE/);
    await expect(store.get(1)).rejects.toThrow(/CURRENT_CODLE_STATS_TABLE/);
    expect(sent).toEqual([]);
  });

  it("takes the table name from CURRENT_CODLE_STATS_TABLE and the region from AWS_REGION", () => {
    expect(tallyTableFromEnv({ CURRENT_CODLE_STATS_TABLE: " t ", AWS_REGION: "eu-west-1" })).toEqual({ tableName: "t", region: "eu-west-1" });
    expect(tallyTableFromEnv({})).toEqual({ tableName: "", region: "us-east-2" });
  });
});

describe("the dev server's stand-in: a local file", () => {
  let dir = "";
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
    dir = "";
  });

  it("adds, returns the whole row, keeps it across instances, and counts concurrent adds", async () => {
    dir = await mkdtemp(join(tmpdir(), "codle-tally-"));
    const file = join(dir, "stats.local");
    const store = fileTally(file);
    expect(await store.get(4)).toBeUndefined();
    await Promise.all([store.add(4, ["finished", "solved"]), store.add(4, ["finished", "gave_up"])]);
    expect(await fileTally(file).get(4)).toEqual({ puzzle: 4, finished: 2, solved: 1, gave_up: 1 });
    expect(JSON.parse(await readFile(file, "utf8"))).toHaveProperty("4");
  });

  it("reads a broken file as empty and replaces it on the next add", async () => {
    dir = await mkdtemp(join(tmpdir(), "codle-tally-"));
    const file = join(dir, "stats.local");
    await writeFile(file, "not json");
    const store = fileTally(file);
    expect(await store.get(1)).toBeUndefined();
    expect(await store.add(1, ["finished"])).toEqual({ puzzle: 1, finished: 1 });
  });
});

describe("the dev server's routes, body included", () => {
  /** A Node request and response pair, without a port. */
  function call(listener: ReturnType<typeof devListener>, method: string, url: string, headers: Record<string, string> = {}, body = "") {
    const req = Object.assign(new PassThrough(), { method, url, headers }) as unknown as IncomingMessage;
    let status = 0;
    let sentHeaders: Record<string, string> = {};
    let out = "";
    const done = new Promise<void>((resolve) => {
      const res = {
        writeHead(code: number, h: Record<string, string> = {}) {
          status = code;
          sentHeaders = h;
          return res;
        },
        end(chunk?: Buffer) {
          out = chunk ? chunk.toString("utf8") : "";
          resolve();
        },
      } as unknown as ServerResponse;
      void listener(req, res);
    });
    (req as unknown as PassThrough).end(body);
    return done.then(() => ({ status, headers: sentHeaders, body: out }));
  }

  async function devApi() {
    dir = await mkdtemp(join(tmpdir(), "codle-dev-api-"));
    const tally = createTallyHandler({ allowedOrigins: ["*"], cacheSeconds: 0, store: fileTally(join(dir, "stats.local")), now: () => NOW, log: { error: vi.fn() } });
    const router = createRouter({ "current-codle-stats": tally }, ["*"]);
    return devListener(router, ["/api/frame-data", "/api/current-codle-stats"], { log: vi.fn(), error: vi.fn() });
  }
  let dir = "";
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
    dir = "";
  });

  it("passes a POST's body through and counts it; a GET with a query reads it back", async () => {
    const api = await devApi();
    const sent = await call(api, "POST", "/api/current-codle-stats", JSON_TYPE, JSON.stringify({ puzzle: TODAY, finish: "solved", guesses: 6 }));
    expect(sent.status).toBe(200);
    expect(JSON.parse(sent.body)).toMatchObject({ puzzle: TODAY, finished: 1, solved: 1 });
    const read = await call(api, "GET", `/api/current-codle-stats?puzzle=${TODAY}`);
    expect(read.status).toBe(200);
    expect(JSON.parse(read.body).solvedIn[5]).toBe(1);
  });

  it("answers a refused send with the handler's status and message", async () => {
    const api = await devApi();
    const r = await call(api, "POST", "/api/current-codle-stats", JSON_TYPE, JSON.stringify({ puzzle: TODAY, finish: "ran-out", guesses: 3 }));
    expect(r.status).toBe(400);
    expect(JSON.parse(r.body)).toEqual({ error: TALLY_MESSAGES.badRequest });
  });

  it("passes an oversized body on as oversized (413), reading only what it keeps", async () => {
    const api = await devApi();
    const r = await call(api, "POST", "/api/current-codle-stats", JSON_TYPE, "x".repeat(50_000));
    expect(r.status).toBe(413);
  });

  it("answers other paths 404 without the handler", async () => {
    const api = await devApi();
    expect((await call(api, "GET", "/api/other")).status).toBe(404);
  });

  it("keeps at most BODY_LIMIT + 1 bytes of a body, over several chunks, and reads the rest to the end", async () => {
    const stream = new PassThrough();
    for (let i = 0; i < 3; i++) stream.write("a".repeat(BODY_LIMIT - 1));
    stream.end("b");
    expect(await readBody(stream)).toBe("a".repeat(BODY_LIMIT + 1));
  });
});
