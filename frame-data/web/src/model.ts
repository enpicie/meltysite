/**
 * Pure display helpers: no DOM, no fetch. Adapted (copied, not imported) from
 * the scraper repo's viewer/shared/workspace.ts and dataset.ts, minus editing,
 * diffs and saving.
 */
import type { ListedCharacter } from "meltysite-site-shared/characters";
import type { ComboOption } from "meltysite-site-shared/combobox/filter";
import { moonRank, type FrameDataItem, type Json, type Move } from "../../shared/types.ts";
import { aliasesFor, shortName } from "./characters.ts";

/** Canonical move key order (dataset._MOVE_ORDER). Other keys follow, sorted. */
export const MOVE_ORDER = [
  "input", "image", "first_active", "active", "recovery", "frame_adv",
  "proration", "guard", "invuln", "alts",
] as const;

/**
 * Known fields a card draws no row for: `input` is its title, `image` its picture, and `alts`
 * (other ways of writing the input) are for searching only: moveMatches finds a move by them.
 */
const NOT_CARD_ROWS: ReadonlySet<string> = new Set(["input", "image", "alts"]);

const FIELD_LABELS: Record<string, string> = {
  first_active: "First active",
  active: "Active",
  recovery: "Recovery",
  frame_adv: "Frame adv.",
  proration: "Proration",
  guard: "Guard",
  invuln: "Invuln",
};

/** A field's heading: a friendly label for known fields, else the key with spaces. */
export function fieldLabel(field: string): string {
  const label = FIELD_LABELS[field];
  if (label) return label;
  const spaced = field.replace(/_/g, " ");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** "Hisui_%26_Kohaku" -> "Hisui & Kohaku". */
export function displayName(characterName: string): string {
  return characterName.replace(/%26/g, "&").replace(/_/g, " ");
}

/** "Crescent_Moon" -> "Crescent Moon". */
export function moonLabel(moon: string): string {
  return moon.replace(/_/g, " ");
}

/** The moon's URL form: "Crescent_Moon" -> "crescent". Unknown moons keep their full name. */
export function moonSlug(moon: string): string {
  return /^(Crescent|Half|Full)_Moon$/.test(moon) ? moon.slice(0, moon.indexOf("_")).toLowerCase() : moon;
}

export interface Character {
  /** character_name as in the table. */
  name: string;
  /** What ?char= holds: the short name, or the full name when there is none. */
  slug: string;
  /** Every CHAR_MAPPINGS alias for this character, first (the short name) first. */
  aliases: string[];
  /** The wiki's name, from character_name: "Akiha Vermilion". */
  wikiName: string;
  /**
   * The name the page shows (the field, the heading, the title) and sorts by: the name the
   * site's character list (site-shared/characters.ts) gives the line whose `frameData` is this
   * character, else the wiki's name.
   */
  label: string;
  /** This character's moons, Crescent, Half, Full. */
  items: FrameDataItem[];
}

/** The list's name for each frame data character a line names; the first line wins. */
function listedNames(list: readonly ListedCharacter[]): Map<string, string> {
  const names = new Map<string, string>();
  for (const line of list) if (line.frameData !== undefined && !names.has(line.frameData)) names.set(line.frameData, line.name);
  return names;
}

/** The table's items as characters, each under its name from `list` (the site's character list). */
export function groupCharacters(items: readonly FrameDataItem[], list: readonly ListedCharacter[]): Character[] {
  const listed = listedNames(list);
  const groups = new Map<string, Character>();
  for (const item of items) {
    const name = item.character_name;
    let group = groups.get(name);
    if (!group) {
      const short = shortName(name);
      const wikiName = displayName(name);
      group = { name, slug: short ?? name, aliases: aliasesFor(name), wikiName, label: listed.get(name) ?? wikiName, items: [] };
      groups.set(name, group);
    }
    group.items.push(item);
  }
  for (const group of groups.values()) {
    group.items.sort((a, b) => moonRank(a.moon) - moonRank(b.moon) || (a.moon < b.moon ? -1 : a.moon > b.moon ? 1 : 0));
  }
  return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label, "en"));
}

/**
 * The character field's options: shown under the label, and also found by the wiki's name and
 * every alias, so a rename in the list loses none of the ways a character was found.
 */
export function characterOptions(characters: readonly Character[]): ComboOption[] {
  return characters.map((c) => ({ value: c.name, label: c.label, terms: [c.wikiName, ...c.aliases] }));
}

/**
 * The order the moon buttons are shown in: Crescent, Full, Half (C, F, H). This is only what the
 * bar shows; Character.items, the API and the URLs keep the table's Crescent, Half, Full order.
 * Any other moon goes last, in the order it came.
 */
export const MOON_BAR_ORDER = ["Crescent_Moon", "Full_Moon", "Half_Moon"] as const;

export function moonsForBar(items: readonly FrameDataItem[]): FrameDataItem[] {
  const rank = (moon: string) => {
    const index = (MOON_BAR_ORDER as readonly string[]).indexOf(moon);
    return index < 0 ? MOON_BAR_ORDER.length : index;
  };
  return items.map((item, at) => ({ item, at })).sort((a, b) => rank(a.item.moon) - rank(b.item.moon) || a.at - b.at).map(({ item }) => item);
}

/** A move's title: "5A", or "2C (#2)" for the second 2C in the list. */
export function moveLabels(moves: readonly Move[]): string[] {
  const seen = new Map<string, number>();
  return moves.map((move) => {
    const input = move.input;
    const text = typeof input === "string" && input !== "" ? input : input === undefined ? "(no input)" : JSON.stringify(input);
    const occurrence = seen.get(text) ?? 0;
    seen.set(text, occurrence + 1);
    return occurrence === 0 ? text : `${text} (#${occurrence + 1})`;
  });
}

/**
 * The rows a move card shows, in order: the canonical fields (minus NOT_CARD_ROWS: input, the
 * title; image, shown as the picture; alts, search only) always, so every card lines up even
 * when one is missing; then any other fields the move has, sorted.
 */
export function cardFields(move: Move): string[] {
  const known = MOVE_ORDER.filter((field) => !NOT_CARD_ROWS.has(field)) as string[];
  const extra = Object.keys(move)
    .filter((field) => !(MOVE_ORDER as readonly string[]).includes(field))
    .sort();
  return [...known, ...extra];
}

/** Absent, null, "" or an empty list: shown muted. */
export function isEmptyValue(value: Json | undefined): boolean {
  return value === undefined || value === null || value === "" || (Array.isArray(value) && value.length === 0);
}

/** How a value reads on the page. */
export function displayValue(value: Json | undefined): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value) && value.every((v) => typeof v === "string")) return value.join(", ");
  return JSON.stringify(value);
}

/**
 * The wiki moved from wiki.gbl.gg to mizuumi.wiki. Most stored picture addresses still name the
 * old host, which only answers with a redirect to the same path on the new one; asking the new
 * host directly saves that hop and leaves one server, not two, between the page and a picture.
 */
const OLD_WIKI_HOST = "wiki.gbl.gg";
const WIKI_HOST = "mizuumi.wiki";

/**
 * The hitbox image URL, when the move has a usable one. An address on exactly the wiki's old
 * host comes back on its current host, the rest of the address untouched; any other host
 * (lookalikes included) comes back as stored.
 */
export function imageUrl(move: Move): string | null {
  const image = move.image;
  if (typeof image !== "string") return null;
  const address = image.trim();
  const parts = /^(https?:\/\/)([^/?#]*)(.*)$/is.exec(address);
  if (!parts) return null;
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return address;
  }
  // The authority must be the bare host: no user, password or port.
  const bareOldHost = url.hostname === OLD_WIKI_HOST && parts[2]!.toLowerCase() === OLD_WIKI_HOST;
  return bareOldHost ? `${parts[1]}${WIKI_HOST}${parts[3]}` : address;
}

/**
 * How long a failed hitbox picture waits before each further try, in ms: two more tries, at
 * 1 s then 2 s. A passing blip gets two chances spread over three seconds; a dead picture
 * reaches its failed state about three seconds (plus three request times) after its first
 * failure; and a struggling wiki gets at most three requests per picture from one visitor.
 */
export const HITBOX_RETRY_WAITS_MS: readonly number[] = [1000, 2000];

/**
 * A hitbox picture's life: "loading" (a request is out), "waiting" (it failed and a further try
 * is due; shown as loading), "loaded", "failed" (no tries left). `failures` counts failed tries;
 * `attempt` names the current request, so a new one is a new <img>.
 */
export interface HitboxState {
  status: "loading" | "waiting" | "loaded" | "failed";
  failures: number;
  attempt: number;
}

export const HITBOX_START: HitboxState = { status: "loading", failures: 0, attempt: 0 };

/** What the <img> reports ("load", "error"), and the wait running out ("retry"). */
export type HitboxEvent = "load" | "error" | "retry";

export function hitboxStep(
  state: HitboxState,
  event: HitboxEvent,
  waits: readonly number[] = HITBOX_RETRY_WAITS_MS,
): HitboxState {
  switch (event) {
    case "load":
      return state.status === "loading" ? { ...state, status: "loaded" } : state;
    case "error": {
      if (state.status !== "loading") return state;
      const failures = state.failures + 1;
      return { ...state, failures, status: failures > waits.length ? "failed" : "waiting" };
    }
    case "retry":
      return state.status === "waiting" ? { ...state, status: "loading", attempt: state.attempt + 1 } : state;
  }
}

/** The wait before the next try, while the picture is waiting for one. */
export function hitboxWait(state: HitboxState, waits: readonly number[] = HITBOX_RETRY_WAITS_MS): number | null {
  return state.status === "waiting" ? (waits[state.failures - 1] ?? null) : null;
}

/**
 * The wiki page the data was scraped from (the scraper's BASE_URL plus
 * /w/Melty_Blood/MBAACC/<character_name>/<moon>). character_name already holds
 * the wiki's %26 for "&", which is kept as is.
 */
export function wikiPage(characterName: string, moon: string): string {
  const path = (segment: string) => encodeURI(segment).replace(/%25([0-9A-F]{2})/gi, "%$1");
  return `https://mizuumi.wiki/w/Melty_Blood/MBAACC/${path(characterName)}/${path(moon)}`;
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, "");
}

/**
 * Does the move's input or one of its alts contain the query? Case and spaces ignored. The
 * search is the only place alts are used: cards don't show them (NOT_CARD_ROWS).
 */
export function moveMatches(move: Move, query: string): boolean {
  const q = normalize(query);
  if (!q) return true;
  const names = [move.input, ...(Array.isArray(move.alts) ? move.alts : [])];
  return names.some((name) => typeof name === "string" && normalize(name).includes(q));
}

// --- URL state ------------------------------------------------------------------------

export interface ViewState {
  char: string | null;
  moon: string | null;
  q: string;
}

export function parseViewState(search: string): ViewState {
  const params = new URLSearchParams(search);
  return { char: params.get("char"), moon: params.get("moon"), q: params.get("q") ?? "" };
}

/** "?char=akiha&moon=crescent", plus &q= when searching. */
export function viewStateSearch(state: ViewState): string {
  const params = new URLSearchParams();
  if (state.char) params.set("char", state.char);
  if (state.moon) params.set("moon", state.moon);
  if (state.q) params.set("q", state.q);
  const text = params.toString();
  return text ? `?${text}` : "";
}

export interface Selection {
  character: Character;
  item: FrameDataItem;
}

function lookupKey(text: string): string {
  return text.trim().toLowerCase();
}

/**
 * Everything ?char= may hold for this character: any CHAR_MAPPINGS alias, the
 * full wiki name as stored ("Hisui_%26_Kohaku") or decoded ("Hisui_&_Kohaku",
 * which is what the browser hands back for a typed %26), and the wiki's name. Not the list's
 * name: a rename in the list never changes what an address opens.
 */
export function characterKeys(character: Character): Set<string> {
  const keys = [character.slug, ...character.aliases, character.name, character.name.replace(/%26/g, "&"), character.wikiName];
  return new Set(keys.map(lookupKey));
}

/**
 * The character and moon the URL asks for, falling back to the first character
 * and to the first moon that character has. Any case. The page then rewrites
 * the URL to the canonical short name (Character.slug).
 */
export function resolveSelection(characters: readonly Character[], state: ViewState): Selection | null {
  const first = characters[0];
  if (!first) return null;
  const want = state.char ? lookupKey(state.char) : "";
  const character = (want && characters.find((c) => characterKeys(c).has(want))) || first;
  const moon = state.moon?.toLowerCase();
  const item =
    (moon && character.items.find((it) => moonSlug(it.moon).toLowerCase() === moon || it.moon.toLowerCase() === moon)) ||
    character.items[0]!;
  return { character, item };
}
