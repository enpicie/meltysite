// Display-name files (docs/design/2026-11-21-viewer-fixes-and-editor.md §2): names/<key>.json,
// one per character, edited by editor/ and read by the viewer. Pure: no DOM, no I/O, so the
// viewer, the editor, its server and the tests share one parser, check and serialiser.

/** One move's edits. At least one field is set. */
export interface MoveNames {
  /** Name in every moon. */
  name?: string;
  /** Per-moon override, by moon index. */
  moons?: Record<number, string>;
  /** Free text, every moon. */
  note?: string;
}

export interface NamesFile {
  /** Character display name. */
  name?: string;
  /** By pattern id. */
  moves: Record<number, MoveNames>;
}

/** A roster key: the lower-cased base (src/data/roster.ts), used as the file name. */
export const KEY_RE = /^[a-z0-9_.-]+$/;
const INDEX_RE = /^(0|[1-9][0-9]{0,8})$/;

export function validKey(key: string): boolean {
  return KEY_RE.test(key) && !key.includes('..');
}

export function emptyNames(): NamesFile {
  return { moves: {} };
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function checkString(v: unknown, where: string, errors: string[]): string | undefined {
  if (typeof v !== 'string') {
    errors.push(`${where}: must be a string`);
    return undefined;
  }
  if (v === '' || v.trim() !== v) {
    errors.push(`${where}: must be non-empty with no leading or trailing spaces`);
    return undefined;
  }
  return v;
}

function onlyKeys(o: Record<string, unknown>, allowed: string[], where: string, errors: string[]): void {
  for (const k of Object.keys(o)) if (!allowed.includes(k)) errors.push(`${where}: unknown key "${k}"`);
}

/** Validates parsed JSON. Returns the file and a list of problems (empty when valid). */
export function validateNames(data: unknown): { file: NamesFile; errors: string[] } {
  const errors: string[] = [];
  const file = emptyNames();
  if (!isObject(data)) return { file, errors: ['top level: must be an object'] };
  onlyKeys(data, ['name', 'moves'], 'top level', errors);
  if ('name' in data) file.name = checkString(data.name, 'name', errors);
  if (!isObject(data.moves)) {
    errors.push('moves: required, must be an object');
    return { file, errors };
  }
  for (const [id, raw] of Object.entries(data.moves)) {
    const where = `moves.${id}`;
    if (!INDEX_RE.test(id)) {
      errors.push(`${where}: key must be a pattern id (a whole number, no leading zeros)`);
      continue;
    }
    if (!isObject(raw)) {
      errors.push(`${where}: must be an object`);
      continue;
    }
    onlyKeys(raw, ['name', 'moons', 'note'], where, errors);
    const move: MoveNames = {};
    if ('name' in raw) move.name = checkString(raw.name, `${where}.name`, errors);
    if ('note' in raw) move.note = checkString(raw.note, `${where}.note`, errors);
    if ('moons' in raw) {
      if (!isObject(raw.moons) || Object.keys(raw.moons).length === 0) {
        errors.push(`${where}.moons: must be a non-empty object`);
      } else {
        const moons: Record<number, string> = {};
        for (const [m, v] of Object.entries(raw.moons)) {
          if (!INDEX_RE.test(m)) {
            errors.push(`${where}.moons.${m}: key must be a moon index`);
            continue;
          }
          const s = checkString(v, `${where}.moons.${m}`, errors);
          if (s !== undefined) moons[Number(m)] = s;
        }
        move.moons = moons;
      }
    }
    if (!('name' in raw) && !('moons' in raw) && !('note' in raw)) errors.push(`${where}: needs name, moons or note`);
    file.moves[Number(id)] = move;
  }
  return { file, errors };
}

const byNumber = (a: string, b: string) => Number(a) - Number(b);

/** True when nothing is set: the file can be removed. */
export function isEmpty(file: NamesFile): boolean {
  return file.name === undefined && Object.keys(file.moves).length === 0;
}

/**
 * The canonical text: 2-space JSON, fixed key order (name, moves; per move name, moons, note),
 * ids and moon indices ascending, LF at the end. Fields that are unset are left out, and a move
 * with no fields is dropped.
 */
export function serializeNames(file: NamesFile): string {
  const out: Record<string, unknown> = {};
  if (file.name !== undefined) out.name = file.name;
  // Integer-like keys enumerate in ascending numeric order, but sort explicitly anyway.
  const moves: [string, Record<string, unknown>][] = [];
  for (const id of Object.keys(file.moves).sort(byNumber)) {
    const m = file.moves[Number(id)];
    const o: Record<string, unknown> = {};
    if (m.name !== undefined) o.name = m.name;
    const moonKeys = Object.keys(m.moons ?? {}).sort(byNumber);
    if (moonKeys.length) o.moons = Object.fromEntries(moonKeys.map((k) => [k, m.moons![Number(k)]]));
    if (m.note !== undefined) o.note = m.note;
    if (Object.keys(o).length) moves.push([id, o]);
  }
  out.moves = Object.fromEntries(moves);
  return `${JSON.stringify(out, null, 2)}\n`;
}

/** Parses `text` and checks it is valid and byte-for-byte canonical. */
export function checkNamesText(text: string): { file: NamesFile; errors: string[] } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return { file: emptyNames(), errors: [`not valid JSON (${(e as Error).message})`] };
  }
  const { file, errors } = validateNames(data);
  if (!errors.length && serializeNames(file) !== text) {
    errors.push('not in the canonical format (2-space JSON, fixed key order, ids ascending, LF line ends, one LF at the end)');
  }
  return { file, errors };
}

// ---------------------------------------------------------------------------
// What the viewer shows
// ---------------------------------------------------------------------------

/** Edited character name, or the fallback (the roster's display name). */
export function characterName(file: NamesFile | undefined, fallback: string): string {
  return file?.name ?? fallback;
}

/** Edited move name for `moon` (its override, then the all-moons name), or undefined. */
export function editedMoveName(file: NamesFile | undefined, id: number, moon: number | null): string | undefined {
  const m = file?.moves[id];
  if (!m) return undefined;
  return (moon !== null ? m.moons?.[moon] : undefined) ?? m.name;
}

/**
 * Patterns as the viewer shows them: `name` is the edited name when there is one (the borrowed
 * marker `nameLayer` is dropped then), and `gameName` keeps the game's own. `note` is attached.
 */
export function withNames<P extends { id: number; name: string; nameLayer?: number }>(
  patterns: P[],
  file: NamesFile | undefined,
  moon: number | null,
): (P & { gameName: string; note?: string })[] {
  return patterns.map((p) => {
    const edited = editedMoveName(file, p.id, moon);
    const note = file?.moves[p.id]?.note;
    const out: P & { gameName: string; note?: string } = { ...p, gameName: p.name };
    if (edited !== undefined) {
      out.name = edited;
      delete out.nameLayer;
    }
    if (note !== undefined) out.note = note;
    return out;
  });
}
