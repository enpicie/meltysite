/**
 * The HTTP layer: read-only endpoints that each return one whole table as JSON.
 * createReadHandler is the mechanics they share; createHandler is frame data's endpoint,
 * and createRouter picks an endpoint by path. Current Codle's stats endpoint
 * (current-codle-stats.ts), which also writes, uses corsHeaders, header and preflight from here.
 *
 * Takes the Lambda payload format 2.0 event, which both a Function URL and an
 * API Gateway HTTP API send, so either can sit in front of it.
 *   GET      the data
 *   HEAD     the same status and headers, no body
 *   OPTIONS  a CORS preflight answer (the page's own GET doesn't need one, but a
 *            future custom request header would)
 *   anything else: 405
 */
import { gzipSync } from "node:zlib";
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from "aws-lambda";
import type { FrameDataResponse } from "../../shared/types.ts";
import { normalizeItems, scanAll, type ScanFn } from "./items.ts";

export type Handler = (event: APIGatewayProxyEventV2) => Promise<APIGatewayProxyStructuredResultV2>;

/** What every endpoint shares: CORS, caching and the clock. */
export interface ReadOptions {
  /** Origins allowed to read the response from a browser. "*" allows any. */
  allowedOrigins: readonly string[];
  /** Cache-Control max-age for successful responses, in seconds. 0 sends no-cache. */
  maxAgeSeconds: number;
  /** How long a warm instance reuses its last table read, in ms. 0 reads on every request. */
  memoryCacheMs: number;
  now?: () => number;
  log?: Pick<Console, "error" | "warn">;
}

export interface HandlerOptions extends ReadOptions {
  scan: ScanFn;
}

/** One endpoint: its name in the logs, its fixed 500 text, and how it reads its table into a JSON body. */
export interface ReadEndpoint {
  name: string;
  failure: string;
  read: (now: number, log: Pick<Console, "error" | "warn">) => Promise<string>;
}

export const ALLOW = "GET, HEAD, OPTIONS";
/** Methods a preflight may ask for. */
const READ_METHODS = ["GET", "HEAD"];
/** How long a browser may reuse a preflight answer (Chromium caps this at 7200). */
export const PREFLIGHT_MAX_AGE = "7200";

/** Error bodies are fixed strings: no stack traces, no AWS error text. */
export const ERROR_MESSAGES = {
  404: "Not found.",
  405: "Method not allowed. This endpoint answers GET and HEAD.",
  500: "Could not load frame data. Try again shortly.",
} as const;

interface Payload {
  json: string;
  gzip: Buffer;
}

export function header(headers: APIGatewayProxyEventV2["headers"] | undefined, name: string): string | undefined {
  if (!headers) return undefined;
  for (const [key, value] of Object.entries(headers)) if (key.toLowerCase() === name) return value;
  return undefined;
}

export function corsHeaders(origin: string | undefined, allowed: readonly string[]): Record<string, string> {
  if (allowed.includes("*")) return { "access-control-allow-origin": "*" };
  // The answer depends on Origin, so caches must key on it.
  const headers: Record<string, string> = { vary: "Origin" };
  if (origin && allowed.includes(origin)) headers["access-control-allow-origin"] = origin;
  return headers;
}

function mergeVary(headers: Record<string, string>, value: string): Record<string, string> {
  return { ...headers, vary: headers.vary ? `${headers.vary}, ${value}` : value };
}

function errorResponse(
  status: 404 | 405 | 500,
  message: string,
  cors: Record<string, string>,
  head: boolean,
  extra: Record<string, string> = {},
): APIGatewayProxyStructuredResultV2 {
  return {
    statusCode: status,
    headers: { ...cors, "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
    body: head ? "" : JSON.stringify({ error: message }),
  };
}

/**
 * A preflight succeeds only for an allowed origin asking for one of `methods` (frame data: GET or
 * HEAD). The requested headers are echoed back (no credentials are involved), as long as they are
 * plain header names. `allow` is the endpoint's Allow header.
 */
export function preflight(
  event: APIGatewayProxyEventV2,
  cors: Record<string, string>,
  methods: readonly string[] = READ_METHODS,
  allow: string = ALLOW,
): APIGatewayProxyStructuredResultV2 {
  const base = { allow, "cache-control": "no-store" };
  const method = header(event.headers, "access-control-request-method")?.trim().toUpperCase();
  if (!method || !cors["access-control-allow-origin"] || !methods.includes(method)) {
    // Not a preflight, or one we refuse: no CORS grant, so the browser blocks the real request.
    return { statusCode: 204, headers: { ...cors, ...base } };
  }
  const headers: Record<string, string> = {
    ...cors,
    ...base,
    "access-control-allow-methods": methods.join(", "),
    "access-control-max-age": PREFLIGHT_MAX_AGE,
  };
  const requested = header(event.headers, "access-control-request-headers")?.trim();
  if (requested && /^[A-Za-z0-9!#$%&'*+.^_`|~-]+(\s*,\s*[A-Za-z0-9!#$%&'*+.^_`|~-]+)*$/.test(requested)) {
    headers["access-control-allow-headers"] = requested;
  }
  return { statusCode: 204, headers: mergeVary(headers, "Access-Control-Request-Method, Access-Control-Request-Headers") };
}

/** Frame data: every item of MBAACC-Frame-Data, normalised and sorted. */
export function createHandler(options: HandlerOptions): Handler {
  return createReadHandler(
    {
      name: "frame-data",
      failure: ERROR_MESSAGES[500],
      read: async (now, log) => {
        const { items, skipped } = normalizeItems(await scanAll(options.scan));
        if (skipped > 0) log.warn(`frame-data: skipped ${skipped} item(s) with no string character_name and moon`);
        const body: FrameDataResponse = { items, generatedAt: new Date(now).toISOString() };
        return JSON.stringify(body);
      },
    },
    options,
  );
}

/** An endpoint's handler: methods, CORS, the in-memory cache, caching headers, gzip and the error shape. */
export function createReadHandler(endpoint: ReadEndpoint, options: ReadOptions): Handler {
  const now = options.now ?? Date.now;
  const log = options.log ?? console;
  let cached: { expires: number; payload: Promise<Payload> } | null = null;

  async function read(): Promise<Payload> {
    const json = await endpoint.read(now(), log);
    return { json, gzip: gzipSync(json) };
  }

  function load(): Promise<Payload> {
    const at = now();
    if (cached && at < cached.expires) return cached.payload;
    const payload = read();
    // Concurrent requests to this instance share one read; a failed read is never reused.
    const entry = { expires: at + options.memoryCacheMs, payload };
    cached = entry;
    payload.catch(() => {
      if (cached === entry) cached = null;
    });
    return payload;
  }

  return async (event) => {
    const method = event.requestContext?.http?.method?.toUpperCase() ?? "GET";
    const cors = corsHeaders(header(event.headers, "origin"), options.allowedOrigins);
    if (method === "OPTIONS") return preflight(event, cors);
    const head = method === "HEAD";
    if (method !== "GET" && !head) return errorResponse(405, ERROR_MESSAGES[405], cors, false, { allow: ALLOW });

    let payload: Payload;
    try {
      payload = await load();
    } catch (error) {
      // Full detail goes to the logs (CloudWatch), never to the client.
      log.error(`${endpoint.name}: table read failed`, error);
      return errorResponse(500, endpoint.failure, cors, head);
    }

    const headers = mergeVary(
      {
        ...cors,
        "content-type": "application/json; charset=utf-8",
        "cache-control": options.maxAgeSeconds > 0 ? `public, max-age=${options.maxAgeSeconds}` : "no-cache",
      },
      "Accept-Encoding",
    );
    // Frame data: ~864 KB of JSON gzips to ~68 KB (measured on the 93-item table); API Gateway HTTP APIs don't compress for us.
    if (/\bgzip\b/i.test(header(event.headers, "accept-encoding") ?? "")) {
      const gzipHeaders = { ...headers, "content-encoding": "gzip" };
      if (head) return { statusCode: 200, headers: gzipHeaders, body: "" };
      return { statusCode: 200, headers: gzipHeaders, body: payload.gzip.toString("base64"), isBase64Encoded: true };
    }
    return { statusCode: 200, headers, body: head ? "" : payload.json };
  };
}

/**
 * One Lambda, one or more endpoints: picks the handler by the path's last segment, so it works
 * behind API Gateway (/<stage>/frame-data), a Function URL (/frame-data) and the dev server
 * (/api/frame-data). Any other path gets a 404 in the same error shape.
 */
export function createRouter(routes: Readonly<Record<string, Handler>>, allowedOrigins: readonly string[]): Handler {
  return async (event) => {
    const path = event.rawPath ?? event.requestContext?.http?.path ?? "";
    const segment = path.replace(/\/+$/, "").split("/").pop() ?? "";
    const handler = Object.hasOwn(routes, segment) ? routes[segment] : undefined;
    if (handler) return handler(event);
    const head = event.requestContext?.http?.method?.toUpperCase() === "HEAD";
    return errorResponse(404, ERROR_MESSAGES[404], corsHeaders(header(event.headers, "origin"), allowedOrigins), head);
  };
}
