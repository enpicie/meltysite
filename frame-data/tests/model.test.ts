import type { ListedCharacter } from "meltysite-site-shared/characters";
import { describe, expect, it } from "vitest";
import type { FrameDataItem } from "../shared/types.ts";
import { CHAR_MAPPINGS, shortName } from "../web/src/characters.ts";
import {
  cardFields,
  characterKeys,
  displayName,
  displayValue,
  fieldLabel,
  groupCharacters,
  HITBOX_RETRY_WAITS_MS,
  HITBOX_START,
  hitboxStep,
  hitboxWait,
  type HitboxState,
  imageUrl,
  isEmptyValue,
  moonLabel,
  moonSlug,
  moonsForBar,
  moveLabels,
  moveMatches,
  parseViewState,
  resolveSelection,
  viewStateSearch,
  wikiPage,
} from "../web/src/model.ts";

function item(character_name: string, moon: string): FrameDataItem {
  return { character_name, moon, moves: [] };
}

/** A character list with no lines: every character is unpaired and keeps the wiki's name. */
const NO_LIST: readonly ListedCharacter[] = [];

describe("names", () => {
  it("displays wiki names readably", () => {
    expect(displayName("Hisui_%26_Kohaku")).toBe("Hisui & Kohaku");
    expect(displayName("Akiha_Tohno_(Seifuku)")).toBe("Akiha Tohno (Seifuku)");
    expect(moonLabel("Crescent_Moon")).toBe("Crescent Moon");
  });

  it("uses the first CHAR_MAPPINGS alias as the short name", () => {
    expect(shortName("Arcueid_Brunestud")).toBe("arc");
    expect(shortName("Neco_%26_Mech")).toBe("neco-mech");
    expect(shortName("Red_Arcueid")).toBe("warc");
    expect(shortName("Someone_New")).toBeNull();
  });

  it("has one short name for each of the 31 wiki names", () => {
    expect(new Set(CHAR_MAPPINGS.map(([, wiki]) => wiki)).size).toBe(31);
  });

  it("makes moon slugs for the three moons only", () => {
    expect(["Crescent_Moon", "Half_Moon", "Full_Moon"].map(moonSlug)).toEqual(["crescent", "half", "full"]);
    expect(moonSlug("Eclipse")).toBe("Eclipse");
  });

  it("labels fields", () => {
    expect(fieldLabel("first_active")).toBe("First active");
    expect(fieldLabel("frame_adv")).toBe("Frame adv.");
    expect(fieldLabel("hit_stop")).toBe("Hit stop");
  });

  it("links the wiki page, keeping the wiki's %26", () => {
    expect(wikiPage("Hisui_%26_Kohaku", "Full_Moon")).toBe("https://mizuumi.wiki/w/Melty_Blood/MBAACC/Hisui_%26_Kohaku/Full_Moon");
    expect(wikiPage("Archetype:_Earth", "Half_Moon")).toBe("https://mizuumi.wiki/w/Melty_Blood/MBAACC/Archetype:_Earth/Half_Moon");
  });
});

describe("groupCharacters", () => {
  it("groups moons under each character in moon order, characters by the wiki's name when the list names none", () => {
    const groups = groupCharacters([
      item("Len", "Full_Moon"),
      item("Hisui_%26_Kohaku", "Half_Moon"),
      item("Len", "Crescent_Moon"),
      item("Akiha_Tohno", "Full_Moon"),
      item("Len", "Half_Moon"),
    ], NO_LIST);
    expect(groups.map((g) => g.label)).toEqual(["Akiha Tohno", "Hisui & Kohaku", "Len"]);
    expect(groups[2]!.items.map((i) => i.moon)).toEqual(["Crescent_Moon", "Half_Moon", "Full_Moon"]);
    expect(groups[1]!.slug).toBe("maids");
  });

  it("shows the bar's moons as C, F, H without changing the character's own order", () => {
    const len = groupCharacters([item("Len", "Half_Moon"), item("Len", "Full_Moon"), item("Len", "Crescent_Moon")], NO_LIST)[0]!;
    expect(len.items.map((i) => i.moon)).toEqual(["Crescent_Moon", "Half_Moon", "Full_Moon"]);
    expect(moonsForBar(len.items).map((i) => i.moon)).toEqual(["Crescent_Moon", "Full_Moon", "Half_Moon"]);
    expect(moonsForBar([item("X", "Half_Moon"), item("X", "Eclipse"), item("X", "Full_Moon"), item("X", "Other")]).map((i) => i.moon)).toEqual([
      "Full_Moon", "Half_Moon", "Eclipse", "Other",
    ]);
  });

  it("falls back to the full name as the slug when there is no alias", () => {
    expect(groupCharacters([item("Someone_New", "Full_Moon")], NO_LIST)[0]!.slug).toBe("Someone_New");
  });
});

describe("moves", () => {
  it("numbers repeated inputs like describe_identity", () => {
    expect(moveLabels([{ input: "2C" }, { input: "5A" }, { input: "2C" }, { input: "2C" }])).toEqual(["2C", "5A", "2C (#2)", "2C (#3)"]);
    expect(moveLabels([{}])).toEqual(["(no input)"]);
  });

  it("lists canonical fields always (minus input, image and alts), then extras sorted", () => {
    expect(cardFields({ input: "5A", zeta: "1", alts: [], hit_stop: "2", recovery: "8" })).toEqual([
      "first_active", "active", "recovery", "frame_adv", "proration", "guard", "invuln", "hit_stop", "zeta",
    ]);
  });

  it("gives a move with alts the same rows as the move without them", () => {
    const move = { input: "Made-up", recovery: "8", extra_field: "x" };
    expect(cardFields({ ...move, alts: ["Alt one", "Alt two"] })).toEqual(cardFields(move));
    expect(cardFields({ ...move, alts: [] })).toEqual(cardFields(move));
    expect(cardFields({ ...move, alts: ["Alt one"] })).not.toContain("alts");
  });

  it("finds a move by a text only one of its alts contains", () => {
    const move = { input: "Made-up~X", alts: ["Spare spelling"] };
    expect(moveMatches(move, "spare SPELLING")).toBe(true);
    expect(moveMatches({ input: move.input }, "spare SPELLING")).toBe(false);
  });

  it("treats absent, null, empty string and empty list as empty", () => {
    expect([undefined, null, "", []].every(isEmptyValue)).toBe(true);
    expect(["0", "-", 0, ["x"]].some(isEmptyValue)).toBe(false);
  });

  it("shows values as text", () => {
    expect(displayValue("75% (O)")).toBe("75% (O)");
    expect(displayValue(12)).toBe("12");
    expect(displayValue(["5[B]B", "5BB"])).toBe("5[B]B, 5BB");
    expect(displayValue({ a: 1 })).toBe('{"a":1}');
  });

  it("only uses http(s) image URLs", () => {
    expect(imageUrl({ image: " https://example.com/a.png " })).toBe("https://example.com/a.png");
    expect(imageUrl({ image: "javascript:alert(1)" })).toBeNull();
    expect(imageUrl({ image: "" })).toBeNull();
    expect(imageUrl({})).toBeNull();
  });

  it("asks the wiki's current host for a picture stored on its old host, the rest of the address unchanged", () => {
    const stored = "https://wiki.gbl.gg/images/thumb/2/29/Fpciel-63214A.png/173px-Fpciel-63214A.png?x=1#y";
    const current = "https://mizuumi.wiki/images/thumb/2/29/Fpciel-63214A.png/173px-Fpciel-63214A.png";
    const asked = new URL(imageUrl({ image: stored })!);
    const before = new URL(stored);
    // The old host maps to the host the wiki's current addresses already use.
    expect(asked.host).toBe(new URL(current).host);
    expect(asked.host).not.toBe(before.host);
    expect(asked.pathname + asked.search + asked.hash).toBe(before.pathname + before.search + before.hash);
    expect(asked.protocol).toBe(before.protocol);
    // An address already on the current host, lookalikes and any other host come back as stored.
    for (const kept of [
      current,
      "https://wiki.gbl.gg.example.com/images/a.png",
      "https://notwiki.gbl.gg/images/a.png",
      "https://example.com/wiki.gbl.gg/a.png",
      "https://user@wiki.gbl.gg/images/a.png",
    ]) {
      expect(imageUrl({ image: kept })).toBe(kept);
    }
  });

  it("searches input and alts, ignoring case and spaces", () => {
    const move = { input: "5[B]~B", alts: ["5[B]B"] };
    expect(moveMatches(move, "")).toBe(true);
    expect(moveMatches(move, "5[b]")).toBe(true);
    expect(moveMatches(move, " 5[B] B ")).toBe(true);
    expect(moveMatches(move, "~b")).toBe(true);
    expect(moveMatches(move, "236")).toBe(false);
    expect(moveMatches({ input: "j.236C" }, "J.236c")).toBe(true);
  });
});

describe("URL state", () => {
  it("round-trips through the query string", () => {
    const state = { char: "akiha", moon: "crescent", q: "5 A" };
    expect(viewStateSearch(state)).toBe("?char=akiha&moon=crescent&q=5+A");
    expect(parseViewState(viewStateSearch(state))).toEqual(state);
    expect(viewStateSearch({ char: null, moon: null, q: "" })).toBe("");
    expect(parseViewState("")).toEqual({ char: null, moon: null, q: "" });
  });

  it("encodes characters that need it", () => {
    expect(parseViewState(viewStateSearch({ char: "Hisui_%26_Kohaku", moon: null, q: "&" }))).toEqual({
      char: "Hisui_%26_Kohaku",
      moon: null,
      q: "&",
    });
  });

  const characters = groupCharacters([
    item("Akiha_Tohno", "Crescent_Moon"),
    item("Akiha_Tohno", "Full_Moon"),
    item("Len", "Half_Moon"),
  ], NO_LIST);

  it("resolves slugs, full names and any case", () => {
    const pick = (char: string | null, moon: string | null) => {
      const sel = resolveSelection(characters, { char, moon, q: "" })!;
      return `${sel.character.name}/${sel.item.moon}`;
    };
    expect(pick("akiha", "full")).toBe("Akiha_Tohno/Full_Moon");
    expect(pick("Akiha_Tohno", "Full_Moon")).toBe("Akiha_Tohno/Full_Moon");
    expect(pick("LEN", "HALF")).toBe("Len/Half_Moon");
  });

  it("accepts every alias, the stored and decoded full name, and the wiki's name with spaces", () => {
    const all = groupCharacters(
      [...new Set(CHAR_MAPPINGS.map(([, wiki]) => wiki))].map((name) => item(name, "Full_Moon")),
      NO_LIST,
    );
    const pick = (char: string) => resolveSelection(all, { char, moon: null, q: "" })!.character.name;
    // Every alias, not just the first (arcueid, nrvnqsr, tony, ...), and the space-padded one.
    for (const [alias, wiki] of CHAR_MAPPINGS) {
      expect(pick(alias)).toBe(wiki);
      expect(pick(alias.toUpperCase())).toBe(wiki);
    }
    expect(pick("red arc")).toBe("Red_Arcueid");
    // ?char=Hisui_%26_Kohaku reaches the page as "Hisui_&_Kohaku" (URLSearchParams decodes %26).
    expect(parseViewState("?char=Hisui_%26_Kohaku").char).toBe("Hisui_&_Kohaku");
    expect(pick(parseViewState("?char=Hisui_%26_Kohaku").char!)).toBe("Hisui_%26_Kohaku");
    expect(pick("Hisui_%26_Kohaku")).toBe("Hisui_%26_Kohaku");
    expect(pick(parseViewState("?char=Neco_%2526_Mech").char!)).toBe("Neco_%26_Mech");
    expect(pick("Hisui & Kohaku")).toBe("Hisui_%26_Kohaku");
    expect(pick("Archetype:_Earth")).toBe("Archetype:_Earth");
  });

  it("never lets one character's lookup keys collide with another's", () => {
    const all = groupCharacters([...new Set(CHAR_MAPPINGS.map(([, wiki]) => wiki))].map((name) => item(name, "Full_Moon")), NO_LIST);
    const owner = new Map<string, string>();
    for (const character of all) {
      for (const key of characterKeys(character)) {
        expect(owner.get(key) ?? character.name, `key "${key}"`).toBe(character.name);
        owner.set(key, character.name);
      }
    }
  });

  it("still writes the canonical short name: the slug is the first alias", () => {
    const all = groupCharacters([item("Arcueid_Brunestud", "Full_Moon"), item("Nero_Chaos", "Full_Moon")], NO_LIST);
    expect(resolveSelection(all, { char: "arcueid", moon: null, q: "" })!.character.slug).toBe("arc");
    expect(resolveSelection(all, { char: "nrvnqsr", moon: null, q: "" })!.character.slug).toBe("nero");
  });

  it("falls back to the first character and that character's first moon", () => {
    expect(resolveSelection(characters, { char: "nobody", moon: "full", q: "" })!.item.moon).toBe("Full_Moon");
    const sel = resolveSelection(characters, { char: "len", moon: "crescent", q: "" })!;
    expect(`${sel.character.name}/${sel.item.moon}`).toBe("Len/Half_Moon");
    expect(resolveSelection(characters, { char: null, moon: null, q: "" })!.character.name).toBe("Akiha_Tohno");
    expect(resolveSelection([], { char: null, moon: null, q: "" })).toBeNull();
  });
});

describe("hitbox picture retries", () => {
  const waits = [10, 30, 70];
  const run = (events: ("load" | "error" | "retry")[], from: HitboxState = HITBOX_START) =>
    events.reduce((state, event) => hitboxStep(state, event, waits), from);
  /** Fail `times` times, taking each offered further try. */
  const failures = (times: number) => {
    let state = HITBOX_START;
    for (let i = 0; i < times; i++) {
      if (i > 0) state = hitboxStep(state, "retry", waits);
      state = hitboxStep(state, "error", waits);
    }
    return state;
  };

  it("a failure with tries left is not the failed state: it waits, then asks again with a new attempt", () => {
    for (let failed = 1; failed <= waits.length; failed++) {
      const state = failures(failed);
      expect(state.status).toBe("waiting");
      expect(hitboxWait(state, waits)).toBe(waits[failed - 1]);
      const again = hitboxStep(state, "retry", waits);
      expect(again.status).toBe("loading");
      expect(again.attempt).toBeGreaterThan(state.attempt);
    }
  });

  it("the last failure is the failed state, with nothing more to wait for", () => {
    const state = failures(waits.length + 1);
    expect(state.status).toBe("failed");
    expect(state.failures).toBe(waits.length + 1);
    expect(hitboxWait(state, waits)).toBeNull();
    expect(hitboxStep(state, "retry", waits)).toBe(state);
  });

  it("a load after a failure is the loaded state", () => {
    const loaded = hitboxStep(hitboxStep(failures(1), "retry", waits), "load", waits);
    expect(loaded.status).toBe("loaded");
    expect(hitboxWait(loaded, waits)).toBeNull();
    expect(run(["load"]).status).toBe("loaded");
  });

  it("with no further tries allowed, the first failure is the failed state", () => {
    expect(hitboxStep(HITBOX_START, "error", []).status).toBe("failed");
  });

  it("the page's waits grow from one try to the next", () => {
    expect(HITBOX_RETRY_WAITS_MS.length).toBeGreaterThan(0);
    HITBOX_RETRY_WAITS_MS.forEach((wait, i) => expect(wait).toBeGreaterThan(i === 0 ? 0 : HITBOX_RETRY_WAITS_MS[i - 1]!));
  });
});
