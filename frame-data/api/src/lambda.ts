/**
 * The Lambda entry point (bundled to api/dist/index.mjs, handler "index.handler").
 * Built once per cold start, so each endpoint's memory cache lives as long as the instance.
 *   /frame-data  MBAACC-Frame-Data
 *   /events      teatime-data-prod's events
 */
import { configFromEnv } from "./config.ts";
import { dynamoScan } from "./dynamo.ts";
import { createEventsHandler } from "./events.ts";
import { createHandler, createRouter } from "./handler.ts";

const config = configFromEnv();
const shared = { allowedOrigins: config.allowedOrigins, maxAgeSeconds: config.maxAgeSeconds, memoryCacheMs: config.memoryCacheMs };

export const handler = createRouter(
  {
    "frame-data": createHandler({ ...shared, scan: dynamoScan({ tableName: config.tableName, region: config.tableRegion }) }),
    events: createEventsHandler({ ...shared, scan: dynamoScan({ tableName: config.eventsTableName, region: config.tableRegion }) }),
  },
  config.allowedOrigins,
);
