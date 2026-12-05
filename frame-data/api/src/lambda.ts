/**
 * The Lambda entry point (bundled to api/dist/index.mjs, handler "index.handler").
 * Built once per cold start, so each endpoint's memory cache lives as long as the instance.
 *   /frame-data           MBAACC-Frame-Data, read-only
 *   /current-codle-stats  Current Codle's stats table (CURRENT_CODLE_STATS_TABLE): counters only
 */
import { configFromEnv, tallyTableFromEnv } from "./config.ts";
import { createTallyHandler, TALLY_CACHE_SECONDS } from "./current-codle-stats.ts";
import { dynamoScan, dynamoTally } from "./dynamo.ts";
import { createHandler, createRouter } from "./handler.ts";

const config = configFromEnv();
const shared = { allowedOrigins: config.allowedOrigins, maxAgeSeconds: config.maxAgeSeconds, memoryCacheMs: config.memoryCacheMs };

export const handler = createRouter(
  {
    "frame-data": createHandler({ ...shared, scan: dynamoScan({ tableName: config.tableName, region: config.tableRegion }) }),
    "current-codle-stats": createTallyHandler({ allowedOrigins: config.allowedOrigins, cacheSeconds: TALLY_CACHE_SECONDS, store: dynamoTally(tallyTableFromEnv()) }),
  },
  config.allowedOrigins,
);
