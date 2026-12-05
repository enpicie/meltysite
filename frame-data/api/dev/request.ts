/**
 * How the dev API turns a Node request into the Lambda's event and the handler's answer back into
 * a response: the method, path, query, headers and body, shaped like an API Gateway HTTP API
 * (payload 2.0) event. server.ts serves with it; the tests drive it without a port.
 */
import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from "node:http";
import type { APIGatewayProxyEventV2 } from "aws-lambda";
import type { Handler } from "../src/handler.ts";

/** At most this much of a body is kept; past it the rest is read and dropped, and the handler sees an oversized body. */
export const BODY_LIMIT = 4096;

function flatHeaders(headers: IncomingHttpHeaders): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) if (value !== undefined) out[key] = Array.isArray(value) ? value.join(",") : value;
  return out;
}

/** The request body as text, kept up to BODY_LIMIT bytes (+1, so the handler can tell it was over). */
export async function readBody(req: AsyncIterable<Buffer | string>): Promise<string> {
  const chunks: Buffer[] = [];
  let kept = 0;
  for await (const chunk of req) {
    if (kept > BODY_LIMIT) continue; // drain the rest
    const buffer = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
    chunks.push(buffer.subarray(0, BODY_LIMIT + 1 - kept));
    kept += buffer.length;
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** The Node request listener: `paths` go to `handler`, anything else is a 404. */
export function devListener(handler: Handler, paths: readonly string[], log: Pick<Console, "log" | "error"> = console) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (!paths.includes(url.pathname)) {
      req.resume();
      res.writeHead(404, { "content-type": "application/json" }).end(JSON.stringify({ error: "Not found" }));
      return;
    }
    const method = req.method ?? "GET";
    const body = await readBody(req);
    const event = {
      version: "2.0",
      rawPath: url.pathname,
      rawQueryString: url.search.slice(1),
      headers: flatHeaders(req.headers),
      requestContext: { http: { method, path: url.pathname } },
      ...(body ? { body } : {}),
      isBase64Encoded: false,
    } as unknown as APIGatewayProxyEventV2;
    let result;
    try {
      result = await handler(event);
    } catch (error) {
      log.error(error);
      res.writeHead(500, { "content-type": "application/json" }).end(JSON.stringify({ error: "Internal error" }));
      return;
    }
    const out = result.body ? Buffer.from(result.body, result.isBase64Encoded ? "base64" : "utf8") : undefined;
    res.writeHead(result.statusCode ?? 200, result.headers as Record<string, string>).end(out);
    log.log(`${method} ${url.pathname} -> ${result.statusCode}`);
  };
}
