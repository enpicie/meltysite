/**
 * The Lambda entry point (bundled to api/dist/index.mjs, handler "index.handler").
 * Built once per cold start, so the memory cache lives as long as the instance.
 */
import { configFromEnv } from "./config.ts";
import { dynamoScan } from "./dynamo.ts";
import { createHandler } from "./handler.ts";

const config = configFromEnv();

export const handler = createHandler({
  scan: dynamoScan({ tableName: config.tableName, region: config.tableRegion }),
  allowedOrigins: config.allowedOrigins,
  maxAgeSeconds: config.maxAgeSeconds,
  memoryCacheMs: config.memoryCacheMs,
});
