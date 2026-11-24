/**
 * web/src/characters.ts is a hand copy of CHAR_MAPPINGS in the scraper repo's
 * src/data/mizuumi.py. This test reads the Python file and fails when the copy
 * has drifted. It skips (saying why) when the scraper repo isn't checked out next
 * to meltysite. Point it elsewhere with CHAR_MAPPINGS_FILE.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CHAR_MAPPINGS } from "../web/src/characters.ts";

const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const MAPPINGS_FILE = resolve(PACKAGE_ROOT, process.env.CHAR_MAPPINGS_FILE ?? "../../mizuumi-frame-data-scraper/src/data/mizuumi.py");

/**
 * The (alias, wiki name) pairs of CHAR_MAPPINGS, in source order. Adapted from
 * the scraper viewer's parseCharMappings: only the plain `"alias": "Wiki_Name",`
 * lines the file uses today are accepted; anything else fails loudly.
 */
export function parseCharMappings(pythonSource: string): [string, string][] {
  const start = pythonSource.search(/^CHAR_MAPPINGS\s*=\s*\{/m);
  if (start < 0) throw new Error("CHAR_MAPPINGS not found");
  const open = pythonSource.indexOf("{", start);
  const close = pythonSource.indexOf("}", open);
  if (close < 0) throw new Error("CHAR_MAPPINGS is not closed");
  const pairs = new Map<string, string>();
  const entry = /^\s*(?:"([^"\\]*)"|'([^'\\]*)')\s*:\s*(?:"([^"\\]*)"|'([^'\\]*)')\s*,?\s*(?:#.*)?$/;
  for (const line of pythonSource.slice(open + 1, close).split(/\r?\n/)) {
    if (/^\s*(#.*)?$/.test(line)) continue;
    const match = entry.exec(line);
    if (!match) throw new Error(`unsupported CHAR_MAPPINGS line (update this parser): ${line.trim()}`);
    // A repeated key in a dict literal keeps its first position and last value.
    pairs.set(match[1] ?? match[2]!, match[3] ?? match[4]!);
  }
  return [...pairs.entries()];
}

describe("parseCharMappings", () => {
  it("reads pairs in order, with comments and trailing spaces kept as Python would", () => {
    const source = 'X = 1\nCHAR_MAPPINGS = {\n    "a": "A_Name", # note\n\n    \'red arc \': "Red",\n    "a": "A_Again"\n}\n';
    expect(parseCharMappings(source)).toEqual([
      ["a", "A_Again"],
      ["red arc ", "Red"],
    ]);
  });

  it("fails on a line it doesn't understand", () => {
    expect(() => parseCharMappings('CHAR_MAPPINGS = {\n    "a": NAME,\n}')).toThrow(/unsupported/);
  });
});

describe("web/src/characters.ts", () => {
  it(`matches CHAR_MAPPINGS in ${MAPPINGS_FILE}`, (ctx) => {
    if (!existsSync(MAPPINGS_FILE)) {
      ctx.skip(`${MAPPINGS_FILE} not found: scraper repo not checked out beside meltysite (set CHAR_MAPPINGS_FILE to check another copy)`);
    }
    const source = parseCharMappings(readFileSync(MAPPINGS_FILE, "utf8"));
    expect(CHAR_MAPPINGS.map(([alias, wiki]) => [alias, wiki])).toEqual(source);
  });
});
