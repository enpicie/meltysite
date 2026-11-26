// Characters and moon variants (docs/design/phase-2-poc.md §Model: Roster, Moons, Graphics for a
// manifest; R4, D3, D4, D6–D8). What the data has comes from its top-level file names; which of
// those the viewer shows, and under what name, comes from the hand-edited list, src/characters.ts
// (2026-11-26). Pure: no DOM, no I/O. Manifests are read only when a character or moon is selected.
import type { ListedCharacter } from '../characters';
import { isBasename, type Manifest } from '../formats/manifest';
import { MANIFEST_RE } from './manifestName';

/** A base the data has moon manifests for. */
export interface RosterEntry {
  /** Lower-cased base. */
  key: string;
  /** The base as written in the lowest-index manifest's file name (no tidying, D4). */
  base: string;
  /** Ascending index; `manifest` is the file name as listed. */
  variants: { index: number; manifest: string }[];
}

/** The variants the viewer offers: Crescent, Full and Half (2026-11-26; numbered extras such as 9 are not offered). */
export const MOONS: readonly number[] = [0, 1, 2];

/** A listed character whose data is present: what the viewer shows. `variants` holds only MOONS. */
export interface Character extends RosterEntry {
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
    const variants = entry?.variants.filter((v) => MOONS.includes(v.index)) ?? [];
    if (entry && variants.length) characters.push({ ...entry, variants, name: c.name, drawnOnly: c.drawnOnly === true });
    else missing.push(c.base);
  }
  return { characters, missing };
}

/** Finds an entry by base, case-insensitively. */
export function findEntry<E extends RosterEntry>(entries: E[], base: string): E | undefined {
  const key = base.toLowerCase();
  return entries.find((e) => e.key === key);
}

// ---------------------------------------------------------------------------
// Moons (R4; §Evidence d: _type.txt names Type_0/1/2 Crescent/Full/Half; D7)
// ---------------------------------------------------------------------------

const MOON_LABELS: readonly string[] = ['Crescent', 'Full', 'Half'];

/** Crescent / Full / Half for 0 / 1 / 2 (the only MOONS offered since 2026-11-26; numbered extras, D6, went). */
export function moonLabel(index: number): string {
  return MOON_LABELS[index];
}

/** Index 0 if the character has it, otherwise the lowest index (D7). */
export function defaultMoon(entry: RosterEntry): number {
  return entry.variants.some((v) => v.index === 0) ? 0 : entry.variants[0].index;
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
