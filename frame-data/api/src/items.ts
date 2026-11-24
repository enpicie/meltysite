/**
 * Reading the whole table and turning raw items into what the page gets.
 * No AWS imports here: a source is just a function that returns one Scan page,
 * so DynamoDB, the fixture directory and the tests all plug in the same way.
 */
import { compareCodePoints, moonRank, type FrameDataItem, type Json, type JsonObject } from "../../shared/types.ts";

/** The bookkeeping attribute the push workflow writes; never shown. */
export const HASH_ATTR = "content_hash";

export type RawItem = Record<string, unknown>;
export type StartKey = Record<string, unknown>;

export interface ScanPage {
  items: RawItem[];
  /** DynamoDB's LastEvaluatedKey: present when there is another page. */
  lastKey?: StartKey;
}

/** One Scan call. `startKey` is the previous page's lastKey (undefined for the first). */
export type ScanFn = (startKey?: StartKey) => Promise<ScanPage>;

/** Every item, following pagination to the end (like dynamo.scan_all in the scraper). */
export async function scanAll(scan: ScanFn): Promise<RawItem[]> {
  const items: RawItem[] = [];
  let startKey: StartKey | undefined;
  do {
    const page = await scan(startKey);
    items.push(...page.items);
    startKey = page.lastKey;
  } while (startKey);
  return items;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * A DynamoDB value as plain JSON. The document client gives strings, numbers,
 * booleans, null, arrays and objects, which pass through. Sets (SS/NS) become
 * sorted arrays; anything else (binary, undefined) is dropped.
 */
export function toJson(value: unknown): Json | undefined {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Set) {
    return [...value].map(toJson).filter((v): v is Json => v !== undefined).sort((a, b) => compareCodePoints(String(a), String(b)));
  }
  if (Array.isArray(value)) return value.map(toJson).filter((v): v is Json => v !== undefined);
  if (isRecord(value) && !ArrayBuffer.isView(value)) {
    const out: JsonObject = {};
    for (const [key, inner] of Object.entries(value)) {
      const converted = toJson(inner);
      if (converted !== undefined) out[key] = converted;
    }
    return out;
  }
  return undefined;
}

export interface Normalized {
  items: FrameDataItem[];
  /** Items left out because they had no string character_name and moon. */
  skipped: number;
}

/**
 * What the page gets: `content_hash` stripped, items without a usable key left
 * out (counted), `moves` always a list of objects in table order, and items
 * sorted by character_name then moon (Crescent, Half, Full) so the response is
 * deterministic whatever order Scan returned.
 */
export function normalizeItems(raw: readonly RawItem[]): Normalized {
  const items: FrameDataItem[] = [];
  let skipped = 0;
  for (const entry of raw) {
    const { [HASH_ATTR]: _hash, ...rest } = entry;
    const characterName = rest.character_name;
    const moon = rest.moon;
    if (typeof characterName !== "string" || characterName === "" || typeof moon !== "string" || moon === "") {
      skipped += 1;
      continue;
    }
    const plain = (toJson(rest) ?? {}) as JsonObject;
    const moves = Array.isArray(rest.moves) ? rest.moves.filter(isRecord).map((move) => toJson(move) as JsonObject) : [];
    items.push({ ...plain, character_name: characterName, moon, moves });
  }
  items.sort(
    (a, b) =>
      compareCodePoints(a.character_name, b.character_name) ||
      moonRank(a.moon) - moonRank(b.moon) ||
      compareCodePoints(a.moon, b.moon),
  );
  return { items, skipped };
}
