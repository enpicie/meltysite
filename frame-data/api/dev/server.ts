/**
 * Local API: serves the Lambda's endpoint on http://127.0.0.1:5185
 *   /api/frame-data  frame data
 *
 *   npm run dev:api                       fixture mode (offline, no AWS)
 *   npm run dev:api:dynamodb              the real table, read-only, with your local AWS credentials
 *
 * Settings (plus everything in api/src/config.ts):
 *   FRAME_DATA_SOURCE       fixture | dynamodb (the --source=... flag wins)
 *   FRAME_DATA_FIXTURE_DIR  default ../../mizuumi-frame-data-scraper/data, relative to frame-data/
 *   FRAME_DATA_API_PORT     default 5185
 *   AWS_PROFILE             which credentials dynamodb mode uses (standard AWS SDK lookup)
 *
 * Unlike the Lambda, it defaults to CACHE_MAX_AGE=0 and MEMORY_CACHE_SECONDS=0,
 * so a reload always shows the current data, and logs a failed read as one line, no stack.
 * dynamodb mode only ever Scans; it never falls back to the fixture.
 */
import { createServer, type IncomingHttpHeaders } from "node:http";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { configFromEnv } from "../src/config.ts";
import { dynamoScan } from "../src/dynamo.ts";
import { fixtureScan } from "../src/fixture.ts";
import { createHandler, createRouter } from "../src/handler.ts";
import { apiSource, failureLine } from "./local-data.ts";

export const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const HOST = "127.0.0.1";
export const DEFAULT_API_PORT = 5185;
export const API_PATHS = ["/api/frame-data"];

const source = apiSource(process.argv, process.env);
const port = Number(process.env.FRAME_DATA_API_PORT ?? DEFAULT_API_PORT);
const config = configFromEnv({ CACHE_MAX_AGE: "0", MEMORY_CACHE_SECONDS: "0", ...process.env });
const fixtureDir = resolve(PACKAGE_ROOT, process.env.FRAME_DATA_FIXTURE_DIR ?? "../../mizuumi-frame-data-scraper/data");
const dynamodb = source === "dynamodb";

const log = { warn: console.warn, error: (message: unknown, error?: unknown) => console.error(failureLine(message, error, source)) };
const shared = { allowedOrigins: config.allowedOrigins, maxAgeSeconds: config.maxAgeSeconds, memoryCacheMs: config.memoryCacheMs, log };
const handler = createRouter(
  { "frame-data": createHandler({ ...shared, scan: dynamodb ? dynamoScan({ tableName: config.tableName, region: config.tableRegion }) : fixtureScan(fixtureDir) }) },
  config.allowedOrigins,
);

function flatHeaders(headers: IncomingHttpHeaders): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) if (value !== undefined) out[key] = Array.isArray(value) ? value.join(",") : value;
  return out;
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${HOST}`);
  if (!API_PATHS.includes(url.pathname)) {
    res.writeHead(404, { "content-type": "application/json" }).end(JSON.stringify({ error: "Not found" }));
    return;
  }
  // The fields the handler reads, shaped like an API Gateway HTTP API (payload 2.0) event.
  const event = {
    version: "2.0",
    rawPath: url.pathname,
    rawQueryString: url.search.slice(1),
    headers: flatHeaders(req.headers),
    requestContext: { http: { method: req.method ?? "GET", path: url.pathname } },
    isBase64Encoded: false,
  } as unknown as APIGatewayProxyEventV2;
  let result;
  try {
    result = await handler(event);
  } catch (error) {
    console.error(error);
    res.writeHead(500, { "content-type": "application/json" }).end(JSON.stringify({ error: "Internal error" }));
    return;
  }
  const body = result.body ? Buffer.from(result.body, result.isBase64Encoded ? "base64" : "utf8") : undefined;
  res.writeHead(result.statusCode ?? 200, result.headers as Record<string, string>).end(body);
  console.log(`${req.method} ${url.pathname} -> ${result.statusCode}`);
});

server.listen(port, HOST, () => {
  const profile = process.env.AWS_PROFILE ?? "default";
  const frameDataFrom = dynamodb ? `DynamoDB table ${config.tableName} (${config.tableRegion}), profile ${profile}` : fixtureDir;
  if (dynamodb) console.log(`live mode: reading the real table, read-only, with your AWS credentials (profile ${profile})`);
  console.log(`frame-data API on http://${HOST}:${port}${API_PATHS[0]} reading ${frameDataFrom}`);
});
