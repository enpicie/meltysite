/**
 * Local API: serves the Lambda's endpoints on http://127.0.0.1:5185
 *   /api/frame-data           frame data
 *   /api/current-codle-stats  Current Codle's stats across players, counted in a local file
 *
 *   npm run dev:api                       fixture mode (offline, no AWS)
 *   npm run dev:api:dynamodb              the real frame data table, read-only, with your local AWS credentials
 *
 * Settings (plus everything in api/src/config.ts):
 *   FRAME_DATA_SOURCE       fixture | dynamodb (the --source=... flag wins)
 *   FRAME_DATA_FIXTURE_DIR  default ../../mizuumi-frame-data-scraper/data, relative to frame-data/
 *   CURRENT_CODLE_STATS_FILE  default api/dev/current-codle-stats.local (git-ignored), relative to
 *                           frame-data/: the tally's counters; delete the file to start them again
 *   FRAME_DATA_API_PORT     default 5185
 *   AWS_PROFILE             which credentials dynamodb mode uses (standard AWS SDK lookup)
 *
 * Unlike the Lambda, it defaults to CACHE_MAX_AGE=0 and MEMORY_CACHE_SECONDS=0, and never caches
 * the tally, so a reload always shows the current data, and logs a failed read as one line, no
 * stack. dynamodb mode only ever Scans frame data; it never falls back to the fixture. The tally
 * always goes to the local file, in either mode: the dev server never writes to AWS.
 */
import { createServer } from "node:http";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { configFromEnv } from "../src/config.ts";
import { createTallyHandler } from "../src/current-codle-stats.ts";
import { dynamoScan } from "../src/dynamo.ts";
import { fixtureScan } from "../src/fixture.ts";
import { createHandler, createRouter } from "../src/handler.ts";
import { apiSource, failureLine } from "./local-data.ts";
import { devListener } from "./request.ts";
import { fileTally, TALLY_FILE } from "./tally-file.ts";

export const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const HOST = "127.0.0.1";
export const DEFAULT_API_PORT = 5185;
export const API_PATHS = ["/api/frame-data", "/api/current-codle-stats"];

const source = apiSource(process.argv, process.env);
const port = Number(process.env.FRAME_DATA_API_PORT ?? DEFAULT_API_PORT);
const config = configFromEnv({ CACHE_MAX_AGE: "0", MEMORY_CACHE_SECONDS: "0", ...process.env });
const fixtureDir = resolve(PACKAGE_ROOT, process.env.FRAME_DATA_FIXTURE_DIR ?? "../../mizuumi-frame-data-scraper/data");
const tallyFile = resolve(PACKAGE_ROOT, process.env.CURRENT_CODLE_STATS_FILE?.trim() || TALLY_FILE);
const dynamodb = source === "dynamodb";

const log = { warn: console.warn, error: (message: unknown, error?: unknown) => console.error(failureLine(message, error, source)) };
// The tally file is local in either mode, so its failures never get live mode's AWS hint.
const fileLog = { error: (message: unknown, error?: unknown) => console.error(failureLine(message, error, "fixture")) };
const shared = { allowedOrigins: config.allowedOrigins, maxAgeSeconds: config.maxAgeSeconds, memoryCacheMs: config.memoryCacheMs, log };
const handler = createRouter(
  {
    "frame-data": createHandler({ ...shared, scan: dynamodb ? dynamoScan({ tableName: config.tableName, region: config.tableRegion }) : fixtureScan(fixtureDir) }),
    "current-codle-stats": createTallyHandler({ allowedOrigins: config.allowedOrigins, cacheSeconds: 0, store: fileTally(tallyFile), log: fileLog }),
  },
  config.allowedOrigins,
);

const server = createServer(devListener(handler, API_PATHS));

server.listen(port, HOST, () => {
  const profile = process.env.AWS_PROFILE ?? "default";
  const frameDataFrom = dynamodb ? `DynamoDB table ${config.tableName} (${config.tableRegion}), profile ${profile}` : fixtureDir;
  if (dynamodb) console.log(`live mode: reading the real table, read-only, with your AWS credentials (profile ${profile})`);
  console.log(`frame-data API on http://${HOST}:${port}${API_PATHS[0]} reading ${frameDataFrom}`);
  console.log(`current-codle-stats API on http://${HOST}:${port}${API_PATHS[1]} counting in ${tallyFile}`);
});
