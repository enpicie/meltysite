// The move-name editor (docs/design/2026-11-21-viewer-fixes-and-editor.md §Editor): pick a
// character and a moon, edit its moves' names (all moons, or one moon only) and notes, then Save
// writes names/<key>.json through the local server. Pattern ids and game names come from the game
// data, composed with the viewer's own code. The characters, and their names, are the viewer's
// list, site-shared/characters.ts (2026-11-26); a character's name is edited there, not here.
// The site's tokens first: the viewer's style.css, shared with this editor, is built on them.
import 'meltysite-site-shared/site.css';
import '../src/style.css';
import './editor.css';
import { httpSource } from '../src/data/httpSource';
import { CHARACTERS } from 'meltysite-site-shared/characters';
import { defaultMoon, findEntry, moonLabel, offeredCharacters, resolveFiles, type Character, type MoonIndex } from '../src/data/roster';
import { composeLayers } from '../src/formats/compose';
import { parseHa6, type CharacterData } from '../src/formats/ha6';
import { parseManifest } from '../src/formats/manifest';
import { checkNamesText, emptyNames, type NamesFile } from '../src/names/names';
import { el } from '../src/view/dom';
import { filterOptions } from 'meltysite-site-shared/combobox/filter';
import { saveText, setMoveField, type MoveField } from './draft';
import type { LoadedFile, NamesSnapshot, SaveBody } from './namesApi';

const charSel = el<HTMLSelectElement>('char');
const moonsEl = el<HTMLElement>('moons');
const saveBtn = el<HTMLButtonElement>('save');
const rows = el<HTMLTableSectionElement>('rows');
const moonCol = el<HTMLElement>('moon-col');
const statusEl = el<HTMLElement>('status');

const source = httpSource('/__data', 'game data');
let roster: Character[] = [];
let fileNames: string[] = [];
/** names/<key>.json as on disk when loaded or last saved. */
const saved = new Map<string, LoadedFile>();
/** Files that fail the check: not editable until fixed by hand (the error is shown). */
const broken = new Map<string, string>();
/** The edited state per character; absent = same as saved. */
const drafts = new Map<string, NamesFile>();
let entry: Character | null = null;
let moon: MoonIndex = 0;

function status(text: string, error = false): void {
  statusEl.textContent = text;
  statusEl.title = text;
  statusEl.classList.toggle('error', error);
}

function draftFor(key: string): NamesFile {
  let d = drafts.get(key);
  if (!d) {
    const s = saved.get(key);
    d = s ? checkNamesText(s.text).file : emptyNames();
    drafts.set(key, d);
  }
  return d;
}

function isDirty(key: string): boolean {
  if (broken.has(key)) return false; // never overwritten from here
  const d = drafts.get(key);
  return d !== undefined && saveText(d) !== (saved.get(key)?.text ?? null);
}

function dirtyKeys(): string[] {
  return [...drafts.keys()].filter(isDirty);
}

function syncSave(): void {
  const n = dirtyKeys().length;
  saveBtn.disabled = n === 0;
  saveBtn.textContent = n ? `Save (${n})` : 'Save';
}

// ---------------------------------------------------------------------------
// Game data: a moon's patterns, composed as the viewer does (cached per file and per moon)
// ---------------------------------------------------------------------------

const parsed = new Map<string, Promise<CharacterData>>();
const composed = new Map<string, Promise<{ id: number; name: string }[]>>();

function ha6(name: string): Promise<CharacterData> {
  let p = parsed.get(name);
  if (!p) {
    p = source.read(name).then(parseHa6);
    parsed.set(name, p);
  }
  return p;
}

function patternsOf(e: Character, m: MoonIndex): Promise<{ id: number; name: string }[]> {
  const k = `${e.key}:${m}`;
  let p = composed.get(k);
  if (!p) {
    p = (async () => {
      const v = e.variants.find((x) => x.index === m);
      if (!v) return [];
      const files = resolveFiles(parseManifest(await source.read(v.manifest)), e.base, fileNames);
      if (files.missing.length) throw new Error(`${v.manifest}: missing ${files.missing.join(', ')}`);
      const layers = await Promise.all(files.layers.map(async (name) => ({ name, data: await ha6(name) })));
      return composeLayers(layers).patterns.map((x) => ({ id: x.id, name: x.name }));
    })();
    composed.set(k, p);
    p.catch(() => composed.delete(k));
  }
  return p;
}

// ---------------------------------------------------------------------------
// UI
// ---------------------------------------------------------------------------

/** The listed characters by display name, alphabetical as the viewer's field lists them. */
function fillRoster(): void {
  const options = filterOptions(roster.map((e) => ({ value: e.key, label: e.name })), '');
  charSel.replaceChildren(
    ...options.map(({ value, label }) => {
      const o = document.createElement('option');
      o.value = value;
      o.textContent = label;
      return o;
    }),
  );
  charSel.disabled = false;
}

function fillMoons(): void {
  if (!entry) return;
  moonsEl.replaceChildren(
    ...entry.variants.map((v) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.dataset.index = String(v.index);
      b.textContent = moonLabel(v.index);
      b.setAttribute('aria-checked', String(v.index === moon));
      return b;
    }),
  );
  moonCol.textContent = `${moonLabel(moon)} only`;
}

function input(field: string, value: string, placeholder: string, disabled: boolean): HTMLTableCellElement {
  const td = document.createElement('td');
  const i = document.createElement('input');
  i.type = 'text';
  i.dataset.field = field;
  i.value = value;
  i.placeholder = placeholder;
  i.autocomplete = 'off';
  i.spellcheck = false;
  i.disabled = disabled;
  td.append(i);
  return td;
}

let showToken = 0;

async function show(): Promise<void> {
  if (!entry) return;
  const e = entry;
  const m = moon;
  const token = ++showToken;
  charSel.value = e.key;
  fillMoons();
  const err = broken.get(e.key);
  const d = draftFor(e.key);
  status(`${e.name} ${moonLabel(m)}: loading…`);
  let list: { id: number; name: string }[];
  try {
    list = await patternsOf(e, m);
  } catch (x) {
    if (token === showToken) status(`${e.name} ${moonLabel(m)}: ${(x as Error).message}`, true);
    return;
  }
  if (token !== showToken) return;
  rows.replaceChildren(
    ...list.map((p) => {
      const mv = d.moves[p.id];
      const tr = document.createElement('tr');
      tr.dataset.id = String(p.id);
      tr.classList.toggle('edited', mv !== undefined);
      const id = document.createElement('td');
      id.className = 'id';
      id.textContent = String(p.id);
      const game = document.createElement('td');
      game.className = 'game';
      game.textContent = p.name;
      game.title = p.name;
      tr.append(
        id,
        game,
        input('name', mv?.name ?? '', p.name || String(p.id), err !== undefined),
        input('moon', mv?.moons?.[m] ?? '', '', err !== undefined),
        input('note', mv?.note ?? '', '', err !== undefined),
      );
      return tr;
    }),
  );
  if (!list.length) {
    const tr = document.createElement('tr');
    tr.innerHTML = '<td class="empty" colspan="5">No patterns with frames in this moon.</td>';
    rows.replaceChildren(tr);
  }
  if (err) status(`names/${e.key}.json fails the check, so it can't be edited here until it is fixed by hand: ${err}`, true);
  else status(`${e.name} ${moonLabel(m)} · ${list.length} patterns · edits go to names/${e.key}.json`);
}

rows.addEventListener('input', (ev) => {
  const i = ev.target as HTMLInputElement;
  const tr = i.closest('tr');
  if (!entry || !tr?.dataset.id || !i.dataset.field) return;
  const id = Number(tr.dataset.id);
  const field: MoveField = i.dataset.field === 'moon' ? { moon } : (i.dataset.field as 'name' | 'note');
  const d = setMoveField(draftFor(entry.key), id, field, i.value);
  drafts.set(entry.key, d);
  tr.classList.toggle('edited', d.moves[id] !== undefined);
  syncSave();
});

charSel.addEventListener('change', () => {
  const e = findEntry(roster, charSel.value);
  if (!e) return;
  entry = e;
  moon = defaultMoon(e);
  void show();
});

moonsEl.addEventListener('click', (ev) => {
  const b = (ev.target as HTMLElement).closest('button');
  const variant = b?.dataset.index ? entry?.variants.find((v) => v.index === Number(b.dataset.index)) : undefined;
  if (!variant) return;
  moon = variant.index;
  void show();
});

saveBtn.addEventListener('click', () => void save());

async function save(): Promise<void> {
  const keys = dirtyKeys();
  saveBtn.disabled = true;
  const done: string[] = [];
  for (const key of keys) {
    const body: SaveBody = { text: saveText(drafts.get(key)!), baseHash: saved.get(key)?.hash ?? null };
    let res: Response;
    let out: { hash?: string | null; error?: string; problems?: string[] };
    try {
      res = await fetch(`/__names/${encodeURIComponent(key)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      out = await res.json();
    } catch (e) {
      status(`Saving ${key}.json failed: ${(e as Error).message}${done.length ? ` (saved before it: ${done.join(', ')})` : ''}`, true);
      syncSave();
      return;
    }
    if (!res.ok) {
      const problems = out.problems?.length ? ` ${out.problems.join('; ')}` : '';
      status(`${out.error ?? `HTTP ${res.status}`}${problems}${done.length ? ` (saved before it: ${done.join(', ')})` : ''}`, true);
      syncSave();
      return;
    }
    if (body.text === null) saved.delete(key);
    else saved.set(key, { text: body.text, hash: out.hash! });
    done.push(body.text === null ? `removed names/${key}.json` : `names/${key}.json`);
  }
  syncSave();
  status(`Saved: ${done.join(', ')}. Commit names/ with git to keep the change.`);
}

window.addEventListener('beforeunload', (e) => {
  if (dirtyKeys().length) e.preventDefault();
});

async function start(): Promise<void> {
  try {
    const res = await fetch('/__names');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const snap = (await res.json()) as NamesSnapshot;
    for (const [key, f] of Object.entries(snap.files)) {
      saved.set(key, f);
      const { errors } = checkNamesText(f.text);
      if (errors.length) broken.set(key, errors[0]);
    }
  } catch (e) {
    status(`Can't read names/: ${(e as Error).message}`, true);
    return;
  }
  try {
    fileNames = await source.list();
  } catch {
    status('No game data. Put MBAACC_DATA=<the extracted data folder> in .env.local and restart npm run editor.', true);
    return;
  }
  const offered = offeredCharacters(fileNames, CHARACTERS);
  for (const note of offered.notes) console.warn(note);
  roster = offered.characters;
  const want = new URLSearchParams(location.search).get('char') ?? 'akiha';
  entry = findEntry(roster, want) ?? roster[0] ?? null;
  if (!entry) {
    status('None of the characters in site-shared/characters.ts is in the data folder (no <base>_<n>.txt files).', true);
    return;
  }
  moon = defaultMoon(entry);
  fillRoster();
  syncSave();
  await show();
}

void start();
