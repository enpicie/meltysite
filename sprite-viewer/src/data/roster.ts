// Characters and moon variants (docs/design/phase-2-poc.md §Model: Roster, Moons, Graphics for a
// manifest; R4, D3, D4, D6–D8). What the data has comes from its top-level file names; which of
// those the viewer shows, and under what name, comes from the hand-edited list, site-shared/characters.ts
// (2026-11-26). Pure: no DOM, no I/O. Manifests are read only when a character or moon is selected.
// The same list decides which game files are served at all (servedNames, 2026-11-27).
// The two local imports name their `.ts` files: vite.config.ts loads this module for the data
// server, and scripts/copy-data.ts and the root dev and preview scripts load that config under
// plain `node`, which needs explicit file extensions.
import type { ListedCharacter } from 'meltysite-site-shared/characters';
import { isBasename, type Manifest } from '../formats/manifest.ts';
import { MANIFEST_RE } from './manifestName.ts';

/** A base the data has moon manifests for. */
export interface RosterEntry {
  /** Lower-cased base. */
  key: string;
  /** The base as written in the lowest-index manifest's file name (no tidying, D4). */
  base: string;
  /** Ascending index; `manifest` is the file name as listed. */
  variants: { index: number; manifest: string }[];
}

/** What a moon is called, and what its button shows: an icon under public/moons/ and a letter. */
export interface Moon {
  label: string;
  icon: string;
  letter: string;
}

/**
 * The moons the viewer offers, by variant index, and the one place that says so: the moon
 * buttons, their labels and the console note for a missing character all come from here
 * (2026-11-26: Crescent, Full and Half only; numbered extras such as 9 are not offered).
 *
 * To offer another moon, add its index here with its label, icon and letter (and put the icon
 * in public/moons/); a line without them fails the type check, and an icon that isn't in
 * public/moons/ fails a test. Two things outside this table cover 0, 1 and 2 only: the number
 * keys 1 / 2 / 3 (KEYMAP in src/view/transport.ts, `run` in src/main.ts) and the key number the
 * button's tooltip names (`moonButton` in src/view/picker.ts, index + 1). A moon beyond them
 * gets its button but no key until those change. The tests that pin Crescent, Full and Half as
 * the only moons offered (test/unit/roster.test.ts, and the `odd_9` base in
 * test/unit/character-list.test.ts) change with it.
 */
export const MOONS = {
  0: { label: 'Crescent', icon: 'crescent.png', letter: 'C' },
  1: { label: 'Full', icon: 'full.png', letter: 'F' },
  2: { label: 'Half', icon: 'half.png', letter: 'H' },
} as const satisfies Record<number, Moon>;

/** A variant index the viewer offers (a key of MOONS). */
export type MoonIndex = keyof typeof MOONS;

/** The offered moons' indices, ascending. */
export const MOON_INDICES = Object.keys(MOONS).map(Number) as MoonIndex[];

/** Is this variant index one the viewer offers? */
export function isMoon(index: number): index is MoonIndex {
  return Object.hasOwn(MOONS, index);
}

/** A listed character whose data is present: what the viewer shows. `variants` holds only MOONS. */
export interface Character extends RosterEntry {
  variants: { index: MoonIndex; manifest: string }[];
  /** The display name from the list. */
  name: string;
  /** Only patterns in which a frame draws a sprite are listed. */
  drawnOnly: boolean;
}

/**
 * Every base with moon manifests in the top-level names (D3), sorted by key. Bases merge
 * case-insensitively. When two names give the same base and index (only possible with case
 * variants), the first listed is kept.
 */
export function buildRoster(topLevelNames: string[]): RosterEntry[] {
  const byKey = new Map<string, { variants: Map<number, { manifest: string; base: string }> }>();
  for (const name of topLevelNames) {
    const m = MANIFEST_RE.exec(name);
    if (!m) continue;
    const base = m[1];
    const index = Number(m[2]);
    const key = base.toLowerCase();
    let e = byKey.get(key);
    if (!e) {
      e = { variants: new Map() };
      byKey.set(key, e);
    }
    if (!e.variants.has(index)) e.variants.set(index, { manifest: name, base });
  }
  const out: RosterEntry[] = [];
  for (const [key, e] of byKey) {
    const sorted = [...e.variants.entries()].sort((a, b) => a[0] - b[0]);
    const variants = sorted.map(([index, v]) => ({ index, manifest: v.manifest }));
    out.push({ key, base: sorted[0][1].base, variants });
  }
  return out.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

/**
 * The listed characters whose data is present, in list order, each with its display name and
 * only its MOONS variants; a base in the data but not in the list is left out. `missing` names the
 * listed bases the data has no Crescent, Full or Half manifest for. A base listed twice (case
 * ignored) keeps its first line.
 */
export function listRoster(data: RosterEntry[], list: readonly ListedCharacter[]): { characters: Character[]; missing: string[] } {
  const characters: Character[] = [];
  const missing: string[] = [];
  const seen = new Set<string>();
  for (const c of list) {
    const key = c.base.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const entry = data.find((e) => e.key === key);
    const variants = entry?.variants.filter((v): v is Character['variants'][number] => isMoon(v.index)) ?? [];
    if (entry && variants.length) characters.push({ ...entry, variants, name: c.name, drawnOnly: c.drawnOnly === true });
    else missing.push(c.base);
  }
  return { characters, missing };
}

/**
 * The console note for a listed base that isn't offered because the data has none of its
 * offered moons (MOONS). It may have other variants (a `_9`), so it names what is missing, not
 * the base. The viewer and the editor both use it.
 */
export function missingNote(base: string): string {
  const or = (items: string[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}`);
  const labels = or(MOON_INDICES.map((i) => MOONS[i].label));
  const files = or(MOON_INDICES.map((i) => `${base}_${i}.txt`));
  return `characters.ts: ${base} is listed but the game data has no ${labels} file for it (${files}); not offered`;
}

/**
 * What the page offers, from the data's top-level file names and the hand-edited list: the
 * listed characters the data has (listRoster), and a console note (missingNote) for each listed
 * base it doesn't. The viewer and the editor call this once, with site-shared/characters.ts.
 */
export function offeredCharacters(topLevelNames: string[], list: readonly ListedCharacter[]): { characters: Character[]; notes: string[] } {
  const { characters, missing } = listRoster(buildRoster(topLevelNames), list);
  return { characters, notes: missing.map(missingNote) };
}

/** Finds an entry by base, case-insensitively. */
export function findEntry<E extends RosterEntry>(entries: E[], base: string): E | undefined {
  const key = base.toLowerCase();
  return entries.find((e) => e.key === key);
}

/**
 * The character the viewer opens first: the one `?char=<base>` names (any case), else akiha,
 * else the first offered (list order). A `?char` that names no offered character (not listed,
 * unknown, or listed but not in the data) is treated as absent, and `note` says so for the
 * console (2026-11-27; the single-file route that opened such a base, D18, is gone).
 * `entry` is undefined only when nothing is offered.
 */
export function firstCharacter(offered: Character[], charParam: string | null): { entry: Character | undefined; note: string | null } {
  const asked = charParam === null ? undefined : findEntry(offered, charParam);
  const entry = asked ?? findEntry(offered, 'akiha') ?? offered[0];
  if (charParam === null || asked) return { entry, note: null };
  const opening = entry ? `opening ${entry.name}` : 'nothing to open';
  return { entry, note: `?char=${charParam}: the viewer offers no character with that base (site-shared/characters.ts); ${opening}` };
}

// ---------------------------------------------------------------------------
// Moons (R4; §Evidence d: _type.txt names Type_0/1/2 Crescent/Full/Half; D7)
// ---------------------------------------------------------------------------

/** An offered moon's label (MOONS): Crescent / Full / Half for 0 / 1 / 2. */
export function moonLabel(index: MoonIndex): string {
  return MOONS[index].label;
}

/** Index 0 if the character has it, otherwise the lowest index (D7). */
export function defaultMoon<V extends { index: number }>(entry: { variants: V[] }): V['index'] {
  return (entry.variants.find((v) => v.index === 0) ?? entry.variants[0]).index;
}

// ---------------------------------------------------------------------------
// Resolving a manifest's files against the source (§Graphics for a manifest; D8)
// ---------------------------------------------------------------------------

export interface ResolvedFiles {
  /** HA6 layers in [DataFile] order, as names that exist in the source. */
  layers: string[];
  /** The .cg to use, or null when the manifest lists none (.pat-only, D17). */
  cg: string | null;
  /** `<base>.pal` if present, else `<CG stem>.pal`; null when there is no CG. */
  pal: string | null;
  /** Names the manifest needs that the source doesn't have (or can't, for non-basenames). */
  missing: string[];
}

/** Case-insensitive lookup of a basename among the listed names. */
export function resolveName(names: string[], want: string): string | undefined {
  if (!isBasename(want)) return undefined;
  const w = want.toLowerCase();
  return names.find((n) => n.toLowerCase() === w);
}

export function resolveFiles(manifest: Manifest, base: string, topLevelNames: string[]): ResolvedFiles {
  const missing: string[] = [];
  const layers: string[] = [];
  for (const f of manifest.dataFiles) {
    const hit = resolveName(topLevelNames, f);
    if (hit) layers.push(hit);
    else missing.push(f);
  }
  let cg: string | null = null;
  let pal: string | null = null;
  const cgEntry = manifest.cgFiles[0];
  if (cgEntry !== undefined) {
    cg = resolveName(topLevelNames, cgEntry) ?? null;
    if (!cg) missing.push(cgEntry);
    const stem = cgEntry.replace(/\.[^.]*$/, '');
    pal = resolveName(topLevelNames, `${base}.pal`) ?? resolveName(topLevelNames, `${stem}.pal`) ?? null;
    if (!pal) missing.push(`${base}.pal`);
  }
  return { layers, cg, pal, missing };
}

// ---------------------------------------------------------------------------
// What is served (2026-11-27: unlisted game files are not served)
// ---------------------------------------------------------------------------

/**
 * Every game file a listed character reads, from the data's top-level file names and the list:
 * for each character the page offers (offeredCharacters) and each of its offered moons, the
 * moon's manifest, the .HA6 layers it names, its .cg and the .pal resolveFiles picks. This is
 * exactly what the page and the editor read (openMoon in src/main.ts, patternsOf in
 * editor/main.ts), so it is all the data server lists and serves and all the data copy uploads.
 * A file several characters read is in it once. `readManifest` returns a manifest parsed, or
 * null when it can't be read or parsed; that manifest is still in the set, so the page can say
 * what is wrong with it. Names as listed, sorted.
 */
export function servedNames(topLevelNames: string[], list: readonly ListedCharacter[], readManifest: (name: string) => Manifest | null): string[] {
  const served = new Set<string>();
  for (const c of offeredCharacters(topLevelNames, list).characters) {
    for (const v of c.variants) {
      served.add(v.manifest);
      const manifest = readManifest(v.manifest);
      if (!manifest) continue;
      const files = resolveFiles(manifest, c.base, topLevelNames);
      for (const name of [...files.layers, files.cg, files.pal]) if (name) served.add(name);
    }
  }
  return [...served].sort();
}
