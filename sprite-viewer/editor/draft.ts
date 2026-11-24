// Edits to a names file as the editor makes them (pure; design note §Editor). Values are trimmed;
// an empty value removes the field, a move left with nothing is removed, and so is an empty
// `moons`. What remains is what serializeNames writes.
import { isEmpty, serializeNames, type MoveNames, type NamesFile } from '../src/names/names';

/** Which field of a move: the all-moons name, the note, or one moon's override. */
export type MoveField = 'name' | 'note' | { moon: number };

function copy(file: NamesFile): NamesFile {
  const moves: Record<number, MoveNames> = {};
  for (const [id, m] of Object.entries(file.moves)) moves[Number(id)] = { ...m, ...(m.moons ? { moons: { ...m.moons } } : {}) };
  return file.name === undefined ? { moves } : { name: file.name, moves };
}

export function setCharacterName(file: NamesFile, value: string): NamesFile {
  const out = copy(file);
  const v = value.trim();
  if (v) out.name = v;
  else delete out.name;
  return out;
}

export function setMoveField(file: NamesFile, id: number, field: MoveField, value: string): NamesFile {
  const out = copy(file);
  const v = value.trim();
  const m: MoveNames = out.moves[id] ?? {};
  if (field === 'name' || field === 'note') {
    if (v) m[field] = v;
    else delete m[field];
  } else {
    const moons = { ...(m.moons ?? {}) };
    if (v) moons[field.moon] = v;
    else delete moons[field.moon];
    if (Object.keys(moons).length) m.moons = moons;
    else delete m.moons;
  }
  if (m.name === undefined && m.note === undefined && m.moons === undefined) delete out.moves[id];
  else out.moves[id] = m;
  return out;
}

/** What a save sends: the canonical text, or null when nothing is left (the file is removed). */
export function saveText(file: NamesFile): string | null {
  return isEmpty(file) ? null : serializeNames(file);
}
