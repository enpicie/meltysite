import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { ScanCommand } from "@aws-sdk/lib-dynamodb";
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from "aws-lambda";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FrameDataResponse } from "../shared/types.ts";
import { configFromEnv } from "../api/src/config.ts";
import { dynamoScan } from "../api/src/dynamo.ts";
import { fixtureScan } from "../api/src/fixture.ts";
import { createHandler, ERROR_MESSAGES, type HandlerOptions } from "../api/src/handler.ts";
import { normalizeItems, scanAll, toJson, type RawItem, type ScanFn, type StartKey } from "../api/src/items.ts";

function event(method = "GET", headers: Record<string, string | undefined> = {}): APIGatewayProxyEventV2 {
  return { headers, requestContext: { http: { method } } } as unknown as APIGatewayProxyEventV2;
}

function item(character: string, moon: string, extra: RawItem = {}): RawItem {
  return { character_name: character, moon, moves: [{ input: "5A", alts: [] }], content_hash: "abc123", ...extra };
}

/** A fake Scan: serves `pages` in order, recording the start key of each call. */
function pagedScan(pages: RawItem[][]) {
  const calls: (StartKey | undefined)[] = [];
  const scan: ScanFn = async (startKey) => {
    calls.push(startKey);
    const index = startKey ? Number(startKey.page) : 0;
    const next = index + 1;
    return { items: pages[index] ?? [], lastKey: next < pages.length ? { page: next } : undefined };
  };
  return { scan, calls };
}

const quietLog = { error: vi.fn(), warn: vi.fn() };

function makeHandler(overrides: Partial<HandlerOptions> & { scan: ScanFn }) {
  return createHandler({ allowedOrigins: ["*"], maxAgeSeconds: 300, memoryCacheMs: 0, log: quietLog, ...overrides });
}

function bodyOf(result: APIGatewayProxyStructuredResultV2): string {
  const raw = result.body ?? "";
  return result.isBase64Encoded ? gunzipSync(Buffer.from(raw, "base64")).toString("utf8") : raw;
}

afterEach(() => {
  quietLog.error.mockClear();
  quietLog.warn.mockClear();
});

describe("scanAll", () => {
  it("follows LastEvaluatedKey across pages until there is none", async () => {
    const { scan, calls } = pagedScan([[item("A", "Full_Moon")], [item("B", "Full_Moon")], [item("C", "Full_Moon")]]);
    const items = await scanAll(scan);
    expect(items.map((i) => i.character_name)).toEqual(["A", "B", "C"]);
    expect(calls).toEqual([undefined, { page: 1 }, { page: 2 }]);
  });

  it("keeps going past an empty page that still has a LastEvaluatedKey", async () => {
    const { scan } = pagedScan([[], [item("A", "Half_Moon")]]);
    expect(await scanAll(scan)).toHaveLength(1);
  });
});

describe("normalizeItems", () => {
  it("strips content_hash at the top level and keeps everything else", () => {
    const { items } = normalizeItems([item("Ciel", "Full_Moon", { notes: "kept" })]);
    expect(items[0]).toEqual({ character_name: "Ciel", moon: "Full_Moon", notes: "kept", moves: [{ input: "5A", alts: [] }] });
    expect(JSON.stringify(items)).not.toContain("content_hash");
  });

  it("sorts by character_name, then Crescent, Half, Full, whatever order Scan returned", () => {
    const { items } = normalizeItems([
      item("Len", "Full_Moon"),
      item("Akiha_Tohno", "Half_Moon"),
      item("Len", "Crescent_Moon"),
      item("Akiha_Tohno", "Full_Moon"),
      item("Akiha_Tohno", "Crescent_Moon"),
    ]);
    expect(items.map((i) => `${i.character_name}/${i.moon}`)).toEqual([
      "Akiha_Tohno/Crescent_Moon",
      "Akiha_Tohno/Half_Moon",
      "Akiha_Tohno/Full_Moon",
      "Len/Crescent_Moon",
      "Len/Full_Moon",
    ]);
  });

  it("keeps move order and drops items without a usable key", () => {
    const moves = [{ input: "5C" }, { input: "5A" }, { input: "2B" }];
    const { items, skipped } = normalizeItems([
      { character_name: "Roa", moon: "Half_Moon", moves },
      { character_name: "", moon: "Half_Moon", moves },
      { moon: "Half_Moon", moves },
      { character_name: "Roa", moon: 3, moves },
    ]);
    expect(skipped).toBe(3);
    expect(items[0]!.moves.map((m) => m.input)).toEqual(["5C", "5A", "2B"]);
  });

  it("turns a missing or malformed moves attribute into a list of objects", () => {
    const { items } = normalizeItems([
      { character_name: "A", moon: "Full_Moon" },
      { character_name: "B", moon: "Full_Moon", moves: [{ input: "5A" }, "junk", null] },
    ]);
    expect(items[0]!.moves).toEqual([]);
    expect(items[1]!.moves).toEqual([{ input: "5A" }]);
  });

  it("converts DynamoDB sets to sorted lists", () => {
    expect(toJson({ tags: new Set(["b", "a"]) })).toEqual({ tags: ["a", "b"] });
  });
});

describe("handler", () => {
  it("returns every item from every page, sorted, without content_hash", async () => {
    const { scan } = pagedScan([[item("Len", "Full_Moon"), item("Akiha_Tohno", "Full_Moon")], [item("Akiha_Tohno", "Crescent_Moon")]]);
    const now = Date.parse("2026-11-24T12:00:00Z");
    const result = await makeHandler({ scan, now: () => now })(event());
    expect(result.statusCode).toBe(200);
    expect(result.headers?.["content-type"]).toBe("application/json; charset=utf-8");
    const body = JSON.parse(bodyOf(result)) as FrameDataResponse;
    expect(body.generatedAt).toBe("2026-11-24T12:00:00.000Z");
    expect(body.items.map((i) => `${i.character_name}/${i.moon}`)).toEqual([
      "Akiha_Tohno/Crescent_Moon",
      "Akiha_Tohno/Full_Moon",
      "Len/Full_Moon",
    ]);
    expect(bodyOf(result)).not.toContain("content_hash");
  });

  it("sends Cache-Control from maxAgeSeconds, and no-cache when it is 0", async () => {
    const { scan } = pagedScan([[item("A", "Full_Moon")]]);
    expect((await makeHandler({ scan, maxAgeSeconds: 300 })(event())).headers?.["cache-control"]).toBe("public, max-age=300");
    expect((await makeHandler({ scan, maxAgeSeconds: 0 })(event())).headers?.["cache-control"]).toBe("no-cache");
  });

  it("gzips when the client accepts it, and says so", async () => {
    const { scan } = pagedScan([[item("A", "Full_Moon")]]);
    const handler = makeHandler({ scan });
    const zipped = await handler(event("GET", { "accept-encoding": "gzip, deflate, br" }));
    expect(zipped.isBase64Encoded).toBe(true);
    expect(zipped.headers?.["content-encoding"]).toBe("gzip");
    expect(zipped.headers?.vary).toContain("Accept-Encoding");
    const plain = await handler(event("GET", {}));
    expect(plain.isBase64Encoded).toBeFalsy();
    expect(plain.headers?.["content-encoding"]).toBeUndefined();
    expect(JSON.parse(bodyOf(zipped)).items).toEqual(JSON.parse(bodyOf(plain)).items);
  });

  it.each(["POST", "PUT", "DELETE", "PATCH", "TRACE"])("answers %s with 405 and never scans", async (method) => {
    const scan = vi.fn<ScanFn>();
    const result = await makeHandler({ scan })(event(method));
    expect(result.statusCode).toBe(405);
    expect(result.headers?.allow).toBe("GET, HEAD, OPTIONS");
    expect(result.headers?.["cache-control"]).toBe("no-store");
    expect(JSON.parse(result.body!)).toEqual({ error: ERROR_MESSAGES[405] });
    expect(scan).not.toHaveBeenCalled();
  });

  it("answers a failed read with a fixed 500 body: no stack, no AWS detail", async () => {
    const failure = Object.assign(new Error("User: arn:aws:sts::123456789012:assumed-role/x is not authorized to perform: dynamodb:Scan"), {
      name: "AccessDeniedException",
    });
    const scan: ScanFn = async () => {
      throw failure;
    };
    const result = await makeHandler({ scan })(event());
    expect(result.statusCode).toBe(500);
    expect(result.headers?.["cache-control"]).toBe("no-store");
    expect(JSON.parse(result.body!)).toEqual({ error: ERROR_MESSAGES[500] });
    expect(result.body).not.toMatch(/arn:|AccessDenied|dynamodb|at .*\.ts/);
    expect(quietLog.error).toHaveBeenCalledWith("frame-data: table read failed", failure);
  });

  it("fails on a later page too, rather than returning a partial table", async () => {
    let calls = 0;
    const scan: ScanFn = async () => {
      calls += 1;
      if (calls === 2) throw new Error("ProvisionedThroughputExceededException");
      return { items: [item("A", "Full_Moon")], lastKey: { page: calls } };
    };
    expect((await makeHandler({ scan })(event())).statusCode).toBe(500);
  });

  describe("HEAD", () => {
    it("answers like GET, same headers, no body", async () => {
      const { scan } = pagedScan([[item("A", "Full_Moon")]]);
      const handler = makeHandler({ scan });
      for (const accept of [{}, { "accept-encoding": "gzip" }]) {
        const get = await handler(event("GET", accept));
        const head = await handler(event("HEAD", accept));
        expect(head.statusCode).toBe(200);
        expect(head.headers).toEqual(get.headers);
        expect(head.body).toBe("");
        expect(head.isBase64Encoded).toBeFalsy();
      }
    });

    it("reports a failed read as 500 with no body", async () => {
      const scan: ScanFn = async () => {
        throw new Error("boom");
      };
      const result = await makeHandler({ scan })(event("HEAD"));
      expect(result.statusCode).toBe(500);
      expect(result.body).toBe("");
    });
  });

  describe("OPTIONS (CORS preflight)", () => {
    const preflight = (headers: Record<string, string | undefined>) => event("OPTIONS", headers);

    it("grants an allowed origin GET or HEAD, echoing the requested headers, without scanning", async () => {
      const scan = vi.fn<ScanFn>();
      const handler = makeHandler({ scan, allowedOrigins: ["https://melty.example"] });
      const result = await handler(
        preflight({
          origin: "https://melty.example",
          "access-control-request-method": "GET",
          "access-control-request-headers": "x-client-version, accept",
        }),
      );
      expect(result.statusCode).toBe(204);
      expect(result.headers).toMatchObject({
        "access-control-allow-origin": "https://melty.example",
        "access-control-allow-methods": "GET, HEAD",
        "access-control-allow-headers": "x-client-version, accept",
        "access-control-max-age": "7200",
        allow: "GET, HEAD, OPTIONS",
      });
      expect(result.headers?.vary).toMatch(/Origin.*Access-Control-Request-Headers/);
      expect(result.body).toBeUndefined();
      expect(scan).not.toHaveBeenCalled();
    });

    it("works with * too", async () => {
      const { scan } = pagedScan([[]]);
      const result = await makeHandler({ scan, allowedOrigins: ["*"] })(
        preflight({ origin: "https://any.example", "access-control-request-method": "HEAD" }),
      );
      expect(result.headers?.["access-control-allow-origin"]).toBe("*");
      expect(result.headers?.["access-control-allow-methods"]).toBe("GET, HEAD");
      expect(result.headers?.["access-control-allow-headers"]).toBeUndefined();
    });

    it("grants nothing to an unlisted origin, a write method, or a plain OPTIONS", async () => {
      const { scan } = pagedScan([[]]);
      const handler = makeHandler({ scan, allowedOrigins: ["https://melty.example"] });
      const cases = [
        { origin: "https://evil.example", "access-control-request-method": "GET" },
        { origin: "https://melty.example", "access-control-request-method": "DELETE" },
        { origin: "https://melty.example" },
      ];
      for (const headers of cases) {
        const result = await handler(preflight(headers));
        expect(result.statusCode).toBe(204);
        expect(result.headers?.["access-control-allow-methods"]).toBeUndefined();
        expect(result.headers?.allow).toBe("GET, HEAD, OPTIONS");
      }
      expect((await handler(preflight(cases[0]!))).headers?.["access-control-allow-origin"]).toBeUndefined();
    });

    it("doesn't echo a requested-headers value that isn't a list of header names", async () => {
      const { scan } = pagedScan([[]]);
      const result = await makeHandler({ scan })(
        preflight({ origin: "https://a.example", "access-control-request-method": "GET", "access-control-request-headers": "x-a, <script>" }),
      );
      expect(result.headers?.["access-control-allow-methods"]).toBe("GET, HEAD");
      expect(result.headers?.["access-control-allow-headers"]).toBeUndefined();
    });
  });

  describe("CORS", () => {
    const { scan } = pagedScan([[item("A", "Full_Moon")]]);

    it("allows any origin with *", async () => {
      const result = await makeHandler({ scan, allowedOrigins: ["*"] })(event("GET", { origin: "https://anything.example" }));
      expect(result.headers?.["access-control-allow-origin"]).toBe("*");
    });

    it("echoes a listed origin and varies on Origin", async () => {
      const handler = makeHandler({ scan, allowedOrigins: ["https://melty.example", "http://127.0.0.1:5184"] });
      const result = await handler(event("GET", { Origin: "https://melty.example" }));
      expect(result.headers?.["access-control-allow-origin"]).toBe("https://melty.example");
      expect(result.headers?.vary).toMatch(/Origin/);
    });

    it("leaves the header off for an unlisted origin, on errors too", async () => {
      const handler = makeHandler({ scan, allowedOrigins: ["https://melty.example"] });
      expect((await handler(event("GET", { origin: "https://evil.example" }))).headers?.["access-control-allow-origin"]).toBeUndefined();
      expect((await handler(event("POST", { origin: "https://melty.example" }))).headers?.["access-control-allow-origin"]).toBe(
        "https://melty.example",
      );
    });
  });

  describe("memory cache", () => {
    it("reuses a read within the TTL and reads again after it", async () => {
      let clock = 0;
      const scan = vi.fn<ScanFn>(async () => ({ items: [item("A", "Full_Moon")] }));
      const handler = makeHandler({ scan, memoryCacheMs: 60_000, now: () => clock });
      await handler(event());
      clock = 59_999;
      await handler(event());
      expect(scan).toHaveBeenCalledTimes(1);
      clock = 60_000;
      await handler(event());
      expect(scan).toHaveBeenCalledTimes(2);
    });

    it("shares one read between concurrent requests", async () => {
      const scan = vi.fn<ScanFn>(async () => ({ items: [item("A", "Full_Moon")] }));
      const handler = makeHandler({ scan, memoryCacheMs: 60_000 });
      await Promise.all([handler(event()), handler(event()), handler(event())]);
      expect(scan).toHaveBeenCalledTimes(1);
    });

    it("never caches a failure", async () => {
      const scan = vi
        .fn<ScanFn>()
        .mockRejectedValueOnce(new Error("boom"))
        .mockResolvedValue({ items: [item("A", "Full_Moon")] });
      const handler = makeHandler({ scan, memoryCacheMs: 60_000 });
      expect((await handler(event())).statusCode).toBe(500);
      expect((await handler(event())).statusCode).toBe(200);
    });
  });
});

describe("dynamoScan", () => {
  it("sends a Scan of the table, passing each page's LastEvaluatedKey back as ExclusiveStartKey", async () => {
    const sent: ScanCommand[] = [];
    const pages = [
      { Items: [{ character_name: "A", moon: "Full_Moon", moves: [] }], LastEvaluatedKey: { character_name: "A", moon: "Full_Moon" } },
      { Items: [{ character_name: "B", moon: "Full_Moon", moves: [] }] },
    ];
    const client = { send: vi.fn(async (command: ScanCommand) => (sent.push(command), pages[sent.length - 1])) };
    const items = await scanAll(dynamoScan({ tableName: "MBAACC-Frame-Data", region: "us-east-2", client: client as never }));
    expect(items).toHaveLength(2);
    expect(sent.map((c) => c.input)).toEqual([
      { TableName: "MBAACC-Frame-Data", ExclusiveStartKey: undefined },
      { TableName: "MBAACC-Frame-Data", ExclusiveStartKey: { character_name: "A", moon: "Full_Moon" } },
    ]);
    expect(sent.every((c) => c instanceof ScanCommand)).toBe(true);
  });
});

describe("fixtureScan", () => {
  let dir: string | null = null;
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
    dir = null;
  });

  it("reads every .json file under the directory, in pages", async () => {
    dir = await mkdtemp(join(tmpdir(), "frame-data-"));
    for (const name of ["a", "b", "c"]) {
      await mkdir(join(dir, name));
      await writeFile(join(dir, name, `full_${name}.json`), JSON.stringify(item(name, "Full_Moon")));
    }
    await writeFile(join(dir, "README.txt"), "not json");
    const scan = vi.fn(fixtureScan(dir, 2));
    const items = await scanAll(scan);
    expect(items.map((i) => i.character_name).sort()).toEqual(["a", "b", "c"]);
    expect(scan).toHaveBeenCalledTimes(2);
  });

  it("names the file that isn't valid JSON", async () => {
    dir = await mkdtemp(join(tmpdir(), "frame-data-"));
    await writeFile(join(dir, "broken.json"), "{");
    await expect(scanAll(fixtureScan(dir))).rejects.toThrow(/broken\.json/);
  });

  it("fails on an empty directory rather than serving an empty table", async () => {
    dir = await mkdtemp(join(tmpdir(), "frame-data-"));
    await expect(scanAll(fixtureScan(dir))).rejects.toThrow(/no \.json files/);
  });
});

describe("configFromEnv", () => {
  it("has production defaults", () => {
    expect(configFromEnv({})).toEqual({
      tableName: "MBAACC-Frame-Data",
      eventsTableName: "teatime-data-prod",
      tableRegion: "us-east-2",
      allowedOrigins: ["*"],
      maxAgeSeconds: 300,
      memoryCacheMs: 60_000,
    });
  });

  it("parses origins and rejects bad numbers", () => {
    expect(configFromEnv({ ALLOWED_ORIGINS: " https://a.example , https://b.example ," }).allowedOrigins).toEqual([
      "https://a.example",
      "https://b.example",
    ]);
    expect(() => configFromEnv({ CACHE_MAX_AGE: "-1" })).toThrow(/CACHE_MAX_AGE/);
    expect(() => configFromEnv({ MEMORY_CACHE_SECONDS: "1.5" })).toThrow(/MEMORY_CACHE_SECONDS/);
  });

  it("takes the events table from EVENTS_TABLE_NAME, and the default when it is blank", () => {
    expect(configFromEnv({ EVENTS_TABLE_NAME: " other-table " }).eventsTableName).toBe("other-table");
    expect(configFromEnv({ EVENTS_TABLE_NAME: " " }).eventsTableName).toBe("teatime-data-prod");
  });
});
