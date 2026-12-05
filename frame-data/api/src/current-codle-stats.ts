/**
 * Current Codle's tally, its stats across players: /current-codle-stats. One row per puzzle number
 * in the game's own table, 14 counters, nothing about any player. The shape of a send and of a row,
 * and which puzzles are open, are current-codle/src/tally.ts, the same file the page is built from;
 * the launch day is current-codle/src/daily.ts.
 *
 * Names: "current-codle-stats" is only the public, already-wired name (the route, the table, the
 * environment variables, the local file, and this module named after them); everything the code
 * calls this thing is "tally", as on the page, where "stats" is the player's own (stats.ts).
 *
 *   POST     {"puzzle":N,"finish":"solved"|"gave-up"|"ran-out","guesses":G}: adds 1 to `finished`,
 *            to the way the player finished, and (when solved) to that guess count, in one
 *            UpdateItem, and answers with the whole row. From two behind the UTC date's number
 *            to one ahead of it (tally.ts takesResults): every player's today and yesterday, and
 *            a little more (one ahead before anyone has reached it, the oldest after it is
 *            nobody's yesterday). Never cached.
 *   GET      ?puzzle=N, up to one ahead of the UTC date's number (today's somewhere in the
 *            world): the row, zeros when nobody has finished it yet.
 *            Cached for `cacheSeconds` (memory and Cache-Control).
 *   OPTIONS  the CORS preflight a cross-origin JSON POST causes, by ALLOWED_ORIGINS.
 *   anything else: 405
 *
 * Every refusal is a fixed message; nothing from the request is echoed back.
 */
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from "aws-lambda";
import { MAX_GUESSES } from "../../../current-codle/src/limits.ts";
import { canRead, isFinished, MAX_BODY_BYTES, takesResults, type Finish, type Tally } from "../../../current-codle/src/tally.ts";
import { corsHeaders, header, preflight, type Handler } from "./handler.ts";

/**
 * The table's counters, the only attribute names ever written. Which ones a send adds to is
 * picked from these lists by the checked send, never built from its text.
 */
const FINISHED = "finished";
const BY_FINISH: Readonly<Record<Finish, string>> = { solved: "solved", "gave-up": "gave_up", "ran-out": "ran_out" };
export const SOLVED_IN: readonly string[] = Array.from({ length: MAX_GUESSES }, (_, i) => `solved_in_${i + 1}`);
/** The table's key: the puzzle number. */
export const KEY = "puzzle";

export type Row = Record<string, unknown> | undefined;

/** Where the rows live: DynamoDB in the Lambda (dynamo.ts), a local file on the dev server. */
export interface TallyStore {
  /** Adds 1 to each of `counters` on puzzle's row, creating it if needed, and returns the whole row. */
  add(puzzle: number, counters: readonly string[]): Promise<Row>;
  /** Puzzle's row, or undefined when it has none. */
  get(puzzle: number): Promise<Row>;
}

export interface TallyOptions {
  allowedOrigins: readonly string[];
  /** How long a read may be reused, by this instance and by the browser, in seconds. 0: never. */
  cacheSeconds: number;
  store: TallyStore;
  now?: () => number;
  log?: Pick<Console, "error">;
}

/**
 * How long the Lambda reuses a read, in memory and in the browser: 30 seconds each, so a row
 * shown is at most about a minute old. The dev server uses 0.
 */
export const TALLY_CACHE_SECONDS = 30;

export const ALLOW = "GET, POST, OPTIONS";
const PREFLIGHT_METHODS = ["GET", "POST"];

export const TALLY_MESSAGES = {
  badRequest: "That isn't a finished game.",
  closed: "That puzzle doesn't take results now.",
  badPuzzle: "Ask for one puzzle number, today's or earlier.",
  tooLarge: "The request is too large.",
  contentType: "Send JSON (Content-Type: application/json).",
  method: "Method not allowed. This endpoint answers GET and POST.",
  writeFailed: "Could not count this result. Try again shortly.",
  readFailed: "Could not load the stats. Try again shortly.",
} as const;

/** The counters a checked send adds 1 to: always `finished` and the way it finished, and when solved, its guess count. */
export function countersFor(finish: Finish, guesses: number): string[] {
  const counters = [FINISHED, BY_FINISH[finish]];
  if (finish === "solved") counters.push(SOLVED_IN[guesses - 1]!);
  return counters;
}

const count = (value: unknown): number => (typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0);

/** A stored row as the page gets it: a missing counter is 0. */
function tallyOf(puzzle: number, row: Row): Tally {
  return {
    puzzle,
    finished: count(row?.[FINISHED]),
    solved: count(row?.[BY_FINISH.solved]),
    gaveUp: count(row?.[BY_FINISH["gave-up"]]),
    ranOut: count(row?.[BY_FINISH["ran-out"]]),
    solvedIn: SOLVED_IN.map((name) => count(row?.[name])),
  };
}

/** A whole puzzle number as a query gives it: digits, no leading zero, no sign. */
const PUZZLE = /^[1-9]\d{0,8}$/;

function json(status: number, body: unknown, cors: Record<string, string>, cacheControl = "no-store", extra: Record<string, string> = {}): APIGatewayProxyStructuredResultV2 {
  return { statusCode: status, headers: { ...cors, "content-type": "application/json; charset=utf-8", "cache-control": cacheControl, ...extra }, body: JSON.stringify(body) };
}

const refuse = (status: number, message: string, cors: Record<string, string>, extra: Record<string, string> = {}) => json(status, { error: message }, cors, "no-store", extra);

/** The request body as text, or null when it is over `MAX_BODY_BYTES`. */
function bodyText(event: APIGatewayProxyEventV2): string | null {
  const raw = event.body ?? "";
  // Cheap guard before decoding: base64 is 4/3 the size of what it holds.
  if (raw.length > Math.ceil((MAX_BODY_BYTES * 4) / 3) + 4) return null;
  const bytes = event.isBase64Encoded ? Buffer.from(raw, "base64") : Buffer.from(raw, "utf8");
  return bytes.length > MAX_BODY_BYTES ? null : bytes.toString("utf8");
}

export function createTallyHandler(options: TallyOptions): Handler {
  const now = options.now ?? Date.now;
  const log = options.log ?? console;
  const cacheMs = options.cacheSeconds * 1000;
  const cache = new Map<number, { expires: number; tally: Tally }>();

  function remember(tally: Tally, at: number): void {
    if (cacheMs <= 0) return;
    for (const [puzzle, entry] of cache) if (entry.expires <= at) cache.delete(puzzle);
    cache.set(tally.puzzle, { expires: at + cacheMs, tally });
  }

  async function send(event: APIGatewayProxyEventV2, cors: Record<string, string>): Promise<APIGatewayProxyStructuredResultV2> {
    const type = header(event.headers, "content-type") ?? "";
    if (!/^application\/json\s*(;\s*charset=utf-8\s*)?$/i.test(type.trim())) return refuse(415, TALLY_MESSAGES.contentType, cors);
    const text = bodyText(event);
    if (text === null) return refuse(413, TALLY_MESSAGES.tooLarge, cors);
    let sent: unknown;
    try {
      sent = JSON.parse(text);
    } catch {
      return refuse(400, TALLY_MESSAGES.badRequest, cors);
    }
    if (!isFinished(sent)) return refuse(400, TALLY_MESSAGES.badRequest, cors);
    const at = now();
    if (!takesResults(sent.puzzle, new Date(at))) return refuse(400, TALLY_MESSAGES.closed, cors);
    let tally: Tally;
    try {
      tally = tallyOf(sent.puzzle, await options.store.add(sent.puzzle, countersFor(sent.finish, sent.guesses)));
    } catch (error) {
      log.error("current-codle-stats: update failed", error);
      return refuse(500, TALLY_MESSAGES.writeFailed, cors);
    }
    remember(tally, at);
    return json(200, tally, cors);
  }

  async function read(event: APIGatewayProxyEventV2, cors: Record<string, string>): Promise<APIGatewayProxyStructuredResultV2> {
    const query = new URLSearchParams(event.rawQueryString ?? "");
    const asked = query.getAll("puzzle");
    const at = now();
    if ([...query.keys()].length !== 1 || asked.length !== 1 || !PUZZLE.test(asked[0]!) || !canRead(Number(asked[0]), new Date(at))) {
      return refuse(400, TALLY_MESSAGES.badPuzzle, cors);
    }
    const puzzle = Number(asked[0]);
    const cacheControl = cacheMs > 0 ? `public, max-age=${options.cacheSeconds}` : "no-cache";
    const hit = cache.get(puzzle);
    if (hit && at < hit.expires) return json(200, hit.tally, cors, cacheControl);
    let tally: Tally;
    try {
      tally = tallyOf(puzzle, await options.store.get(puzzle));
    } catch (error) {
      log.error("current-codle-stats: read failed", error);
      return refuse(500, TALLY_MESSAGES.readFailed, cors);
    }
    remember(tally, at);
    return json(200, tally, cors, cacheControl);
  }

  return async (event) => {
    const method = event.requestContext?.http?.method?.toUpperCase() ?? "GET";
    const cors = corsHeaders(header(event.headers, "origin"), options.allowedOrigins);
    if (method === "OPTIONS") return preflight(event, cors, PREFLIGHT_METHODS, ALLOW);
    if (method === "POST") return send(event, cors);
    if (method === "GET") return read(event, cors);
    return refuse(405, TALLY_MESSAGES.method, cors, { allow: ALLOW });
  };
}
