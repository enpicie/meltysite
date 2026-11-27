/**
 * 2026-11-26 (dispatch, character names match): frame data shows each character under the name
 * the site's one character list (site-shared/characters.ts) gives it, and a rename there loses
 * nothing that worked before: the field still finds a character by its wiki name, and every
 * address opens what it opened. The field also finds a character by its short names: new with
 * that change, kept by Noah's ruling of 2026-11-26. Made-up list lines only: nothing here depends
 * on what the real list holds, except the last block, which checks its shape.
 */
import { CHARACTERS, type ListedCharacter } from "meltysite-site-shared/characters";
import { filterOptions } from "meltysite-site-shared/combobox/filter";
import { describe, expect, it } from "vitest";
import type { FrameDataItem } from "../shared/types.ts";
import { CHAR_MAPPINGS } from "../web/src/characters.ts";
import { characterKeys, characterOptions, displayName, groupCharacters, resolveSelection, viewStateSearch, type Character } from "../web/src/model.ts";

function item(character_name: string, moon = "Full_Moon"): FrameDataItem {
  return { character_name, moon, moves: [] };
}

/** Every character frame data has short names for, as table items. */
const WIKI_NAMES = [...new Set(CHAR_MAPPINGS.map(([, wiki]) => wiki))];
const ITEMS = WIKI_NAMES.map((name) => item(name));

/** A list that renames every one of them to a made-up name. */
const RENAMED: ListedCharacter[] = WIKI_NAMES.map((wiki, i) => ({ base: `base${i}`, name: `Renamed ${i}`, frameData: wiki }));

const byName = (characters: Character[]) => new Map(characters.map((c) => [c.name, c]));

describe("names from the list", () => {
  it("shows a paired character under the list's name and sorts by it; the stored name stays", () => {
    const characters = groupCharacters([item("Zed_One"), item("Alpha_Two")], [{ base: "z", name: "Aaa Listed", frameData: "Zed_One" }]);
    expect(characters.map((c) => [c.name, c.label, c.wikiName])).toEqual([
      ["Zed_One", "Aaa Listed", "Zed One"],
      ["Alpha_Two", "Alpha Two", "Alpha Two"],
    ]);
  });

  it("shows a character no line names exactly as before: the wiki's name", () => {
    const list: ListedCharacter[] = [
      { base: "a", name: "Someone Else", frameData: "Other_Person" },
      { base: "b", name: "No Pairing" },
    ];
    const unnamed = "Made_%26_Up";
    const before = groupCharacters([item(unnamed), item("Other_Person")], []);
    const after = groupCharacters([item(unnamed), item("Other_Person")], list);
    const team = byName(after).get(unnamed)!;
    expect(team.label).toBe(displayName(unnamed));
    expect(team).toEqual(byName(before).get(unnamed));
  });

  it("the first line that names a character decides its name", () => {
    const characters = groupCharacters([item("Zed_One")], [
      { base: "a", name: "First Line", frameData: "Zed_One" },
      { base: "b", name: "Second Line", frameData: "Zed_One" },
    ]);
    expect(characters[0]!.label).toBe("First Line");
  });
});

describe("the field finds a renamed character by the list's name, the wiki's name and its short names", () => {
  const characters = groupCharacters(ITEMS, RENAMED);
  const options = characterOptions(characters);
  const finds = (typed: string) => filterOptions(options, typed).map((o) => o.value);

  it("each option shows the list's name and picks the stored name", () => {
    for (const c of characters) expect(options.find((o) => o.value === c.name)!.label).toBe(c.label);
  });

  it("by the list's name, the wiki's name and every short name", () => {
    for (const c of characters) {
      expect(finds(c.label), c.label).toContain(c.name);
      expect(finds(c.wikiName), c.wikiName).toContain(c.name);
      for (const alias of c.aliases) expect(finds(alias), alias).toContain(c.name);
    }
  });
});

describe("a rename never changes an address", () => {
  const before = groupCharacters(ITEMS, []);
  const after = groupCharacters(ITEMS, RENAMED);

  it("every key that opened a character still opens it, and the page writes the same address", () => {
    const afterByName = byName(after);
    for (const c of before) {
      const renamed = afterByName.get(c.name)!;
      expect(renamed.label).not.toBe(c.label);
      expect(characterKeys(renamed)).toEqual(characterKeys(c));
      for (const key of characterKeys(c)) expect(resolveSelection(after, { char: key, moon: null, q: "" })!.character.name).toBe(c.name);
      const written = (list: Character) => viewStateSearch({ char: list.slug, moon: "full", q: "" });
      expect(written(renamed)).toBe(written(c));
    }
  });

  it("the list's name is not an address", () => {
    for (const c of after) expect(characterKeys(c).has(c.label.toLowerCase()), c.label).toBe(false);
  });
});

// The real list, checked for shape only (no name or length is locked in).
describe("site-shared/characters.ts, as frame data reads it", () => {
  const paired = CHARACTERS.flatMap((c) => (c.frameData === undefined ? [] : [c.frameData]));

  it("names each frame data character on at most one line", () => {
    expect(new Set(paired).size).toBe(paired.length);
  });

  it("names only characters frame data knows (a wiki name in web/src/characters.ts, as stored)", () => {
    for (const name of paired) expect(WIKI_NAMES, `frameData "${name}"`).toContain(name);
  });
});
