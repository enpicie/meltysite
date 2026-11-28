/**
 * No two characters the site shows share a name (Noah, 2026-11-28: the names "shouldnt conflict
 * (e.g. no v_akiha and v.akiha or something like that)"). A character may be in one tool only,
 * and two names for one character are fine; one name for two characters is not.
 *
 * The names checked are every name either tool can show:
 * - the sprite viewer: each listed line's `name` (characters.ts);
 * - frame data: each character under the name frame data's own code gives it (groupCharacters in
 *   frame-data/web/src/model.ts): the `name` of the line whose `frameData` it is, else the wiki's
 *   name ("Koha_%26_Mech" shows as "Koha & Mech"). Frame data's characters are the wiki names in
 *   CHAR_MAPPINGS (frame-data/web/src/characters.ts).
 * Two names are one name when they match without case, spaces or punctuation: "V. Akiha",
 * "v_akiha" and "V Akiha" are one name.
 *
 * It also fails when two lines share a `base` (matched without case, as the sprite viewer matches
 * it) or a `frameData` (matched exactly, as frame data matches it).
 *
 * To see it fail, edit LIST or WIKI_NAMES below (a copy, never characters.ts): for example
 * `const LIST = [...CHARACTERS, { base: "x", name: "v_akiha" }];`.
 */
import { expect, it } from "vitest";
import { CHARACTERS, type ListedCharacter } from "../characters.ts";
import { CHAR_MAPPINGS } from "../../frame-data/web/src/characters.ts";
import { groupCharacters } from "../../frame-data/web/src/model.ts";

const LIST: readonly ListedCharacter[] = CHARACTERS;
const WIKI_NAMES: readonly string[] = [...new Set(CHAR_MAPPINGS.map(([, wikiName]) => wikiName))];

/** A name without case, spaces or punctuation. */
function nameKey(name: string): string {
  return name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

/** Each value that appears on more than one line, with the lines' numbers (1-based). */
function repeated(values: (string | undefined)[]): string[] {
  const lines = new Map<string, number[]>();
  values.forEach((v, i) => {
    if (v !== undefined) lines.set(v, [...(lines.get(v) ?? []), i + 1]);
  });
  return [...lines].filter(([, at]) => at.length > 1).map(([v, at]) => `${v} (lines ${at.join(", ")})`);
}

function problems(list: readonly ListedCharacter[], wikiNames: readonly string[]) {
  // Who each shown name belongs to: a listed line (by its base), or a frame data character no
  // line names (by its wiki name).
  const shown: { name: string; who: string }[] = list.map((line) => ({ name: line.name, who: `base ${line.base.toLowerCase()}` }));
  const items = wikiNames.map((character_name) => ({ character_name, moon: "Crescent_Moon", moves: [] }));
  for (const c of groupCharacters(items, list)) {
    const line = list.find((l) => l.frameData === c.name);
    shown.push({ name: c.label, who: line ? `base ${line.base.toLowerCase()}` : `frame data ${c.name}` });
  }

  const byKey = new Map<string, { name: string; who: string }[]>();
  for (const s of shown) byKey.set(nameKey(s.name), [...(byKey.get(nameKey(s.name)) ?? []), s]);
  const names = [...byKey.values()]
    .filter((group) => new Set(group.map((s) => s.who)).size > 1)
    .map((group) => [...new Set(group.map((s) => `"${s.name}" (${s.who})`))].join(" = "));

  return {
    names,
    bases: repeated(list.map((line) => line.base.toLowerCase())),
    frameData: repeated(list.map((line) => line.frameData)),
  };
}

it("no two characters share a name, a base or a frameData", () => {
  expect(problems(LIST, WIKI_NAMES)).toEqual({ names: [], bases: [], frameData: [] });
});
