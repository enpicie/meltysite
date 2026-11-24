/**
 * The API's response shape, shared by the Lambda and the page. Anything the
 * table holds passes through (minus `content_hash`), so every value is JSON.
 */
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };

/** One move. `input` is its name; the other known keys are listed in MOVE_ORDER. */
export type Move = JsonObject;

/** One table item: a character in one moon. Moves are in display order. */
export interface FrameDataItem {
  character_name: string;
  moon: string;
  moves: Move[];
  [key: string]: Json;
}

export interface FrameDataResponse {
  items: FrameDataItem[];
  /** ISO 8601 time the table was read (not the time of this response, when cached). */
  generatedAt: string;
}

/** Display order of moons. Others (none today) sort after these, alphabetically. */
export const MOON_ORDER = ["Crescent_Moon", "Half_Moon", "Full_Moon"] as const;

export function moonRank(moon: string): number {
  const index = (MOON_ORDER as readonly string[]).indexOf(moon);
  return index < 0 ? MOON_ORDER.length : index;
}

/** Code-point comparison, so ordering never depends on the runtime's locale. */
export function compareCodePoints(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
