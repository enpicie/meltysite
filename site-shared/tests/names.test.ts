/**
 * No two lines in CHARACTERS (characters.ts) clash. Both tools take the names they show from this
 * list, so it is the one list to check. It fails when two lines share:
 * - a `name`, compared without case, spaces or punctuation ("V. Akiha", "v_akiha" and "V Akiha");
 * - a `base`, compared without case;
 * - a `frameData`.
 */
import { expect, it } from "vitest";
import { CHARACTERS } from "../characters.ts";

/** Each group of two or more values with the same key, written as `"a" = "b"`. */
function clashes(values: (string | undefined)[], key: (value: string) => string): string[] {
  const byKey = new Map<string, string[]>();
  for (const v of values) {
    if (v !== undefined) byKey.set(key(v), [...(byKey.get(key(v)) ?? []), v]);
  }
  return [...byKey.values()].filter((group) => group.length > 1).map((group) => group.map((v) => `"${v}"`).join(" = "));
}

it("no two characters share a name, a base or a frameData", () => {
  expect({
    names: clashes(CHARACTERS.map((c) => c.name), (n) => n.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")),
    bases: clashes(CHARACTERS.map((c) => c.base), (b) => b.toLowerCase()),
    frameData: clashes(CHARACTERS.map((c) => c.frameData), (f) => f),
  }).toEqual({ names: [], bases: [], frameData: [] });
});
