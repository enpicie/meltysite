// Character roster and moon variants from the data source's top-level file names
// (docs/design/phase-2-poc.md §Model: Roster, Moons, Graphics for a manifest; R3, R4, D3–D8).
// Pure: no DOM, no I/O. Manifests are read only when a character or moon is selected.
import { isBasename, type Manifest } from '../formats/manifest';

/** A moon project file: `<base>_<N>.txt`, case-insensitive (§Evidence a). */
export const MANIFEST_RE = /^(.+)_(\d+)\.txt$/i;

export interface RosterEntry {
  /** Lower-cased base. */
  key: string;
  /** The base as written in the lowest-index manifest's file name (no tidying, D4). */
  display: string;
  /** Ascending index; `manifest` is the file name as listed. */
  variants: { index: number; manifest: string }[];
  /** main = has all of 0, 1 and 2; special = everything else (R3, D5). */
  group: 'main' | 'special';
}

export interface Roster {
  main: RosterEntry[];
  special: RosterEntry[];
}

/**
 * Builds the roster from top-level names (D3). Bases merge case-insensitively. When two names
 * give the same base and index (only possible with case variants), the first listed is kept.
 */
export function buildRoster(topLevelNames: string[]): Roster {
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
  const main: RosterEntry[] = [];
  const special: RosterEntry[] = [];
  for (const [key, e] of byKey) {
    const sorted = [...e.variants.entries()].sort((a, b) => a[0] - b[0]);
    const variants = sorted.map(([index, v]) => ({ index, manifest: v.manifest }));
    const has = (i: number) => e.variants.has(i);
    const group = has(0) && has(1) && has(2) ? 'main' : 'special';
    const entry: RosterEntry = { key, display: sorted[0][1].base, variants, group };
    (group === 'main' ? main : special).push(entry);
  }
  const byKeyOrder = (a: RosterEntry, b: RosterEntry) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  main.sort(byKeyOrder);
  special.sort(byKeyOrder);
  return { main, special };
}

/** Finds a roster entry by base, case-insensitively. */
export function findEntry(roster: Roster, base: string): RosterEntry | undefined {
  const key = base.toLowerCase();
  return roster.main.find((e) => e.key === key) ?? roster.special.find((e) => e.key === key);
}

// ---------------------------------------------------------------------------
// Moons (R4; §Evidence d: _type.txt names Type_0/1/2 Crescent/Full/Half; D6, D7)
// ---------------------------------------------------------------------------

const MOON_LABELS: Record<number, string> = { 0: 'Crescent', 1: 'Full', 2: 'Half' };

/** Crescent / Full / Half for 0 / 1 / 2; any other index is labelled by its number (D6). */
export function moonLabel(index: number): string {
  return MOON_LABELS[index] ?? String(index);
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
