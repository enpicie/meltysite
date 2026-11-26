// Move-name files (docs/design/2026-11-21-viewer-fixes-and-editor.md §2): the canonical format
// and its check, display resolution in the viewer, and the viewer's loader. Since 2026-11-26 the
// character's own name is in site-shared/characters.ts, and a names file has no `name` of its own.
import { describe, expect, it } from 'vitest';
import { loadNames } from '../../src/names/load';
import {
  checkNamesText,
  editedMoveName,
  isEmpty,
  serializeNames,
  validateNames,
  validKey,
  withNames,
  type NamesFile,
} from '../../src/names/names';

const sample: NamesFile = {
  moves: {
    12: { note: 'only a note' },
    1: { name: '5A', moons: { 2: '5A (Half)', 1: '5A (elbow)' }, note: 'jab' },
  },
};

const canonical = `{
  "moves": {
    "1": {
      "name": "5A",
      "moons": {
        "1": "5A (elbow)",
        "2": "5A (Half)"
      },
      "note": "jab"
    },
    "12": {
      "note": "only a note"
    }
  }
}
`;

describe('serializeNames: the canonical text', () => {
  it('one key, moves; fixed key order per move; ids and moons ascending; 2-space indent; LF at the end', () => {
    expect(serializeNames(sample)).toBe(canonical);
  });

  it('round-trips through the check unchanged', () => {
    const { file, errors } = checkNamesText(canonical);
    expect(errors).toEqual([]);
    expect(serializeNames(file)).toBe(canonical);
  });

  it('orders ids numerically, not as strings (2 before 10)', () => {
    const text = serializeNames({ moves: { 10: { name: 'b' }, 2: { name: 'a' } } });
    expect(text.indexOf('"2"')).toBeLessThan(text.indexOf('"10"'));
  });

  it('writes non-ASCII literally', () => {
    expect(serializeNames({ moves: { 0: { name: '立ち' } } })).toContain('"立ち"');
  });

  it('drops a move with no fields, and an empty file is just "moves"', () => {
    expect(serializeNames({ moves: { 3: {} } })).toBe('{\n  "moves": {}\n}\n');
    expect(isEmpty({ moves: {} })).toBe(true);
    expect(isEmpty({ moves: { 1: { note: 'x' } } })).toBe(false);
  });
});

describe('checkNamesText: valid and byte-for-byte canonical', () => {
  const bad = (text: string) => checkNamesText(text).errors;

  it('rejects text that is valid but not canonical', () => {
    expect(bad(canonical.replace(/\n/g, '\r\n'))[0]).toMatch(/canonical/); // CRLF
    expect(bad(canonical.trimEnd())[0]).toMatch(/canonical/); // no final LF
    expect(bad(JSON.stringify(JSON.parse(canonical)))[0]).toMatch(/canonical/); // one line
    expect(bad('{\n  "moves": {\n    "1": {\n      "note": "x",\n      "name": "a"\n    }\n  }\n}\n')[0]).toMatch(/canonical/); // key order
  });

  it('rejects invalid JSON', () => {
    expect(bad('{')[0]).toMatch(/not valid JSON/);
  });

  it('names every structural problem', () => {
    expect(validateNames([]).errors).toEqual(['top level: must be an object']);
    expect(validateNames({}).errors).toEqual(['moves: required, must be an object']);
    expect(validateNames({ moves: {}, extra: 1 }).errors).toEqual(['top level: unknown key "extra"']);
    expect(validateNames({ name: 'A', moves: {} }).errors).toEqual(['top level: unknown key "name"']); // the list holds it
    expect(validateNames({ moves: { 1: { name: '' } } }).errors[0]).toMatch(/^moves\.1\.name: must be non-empty/);
    expect(validateNames({ moves: { 1: { name: ' A' } } }).errors[0]).toMatch(/leading or trailing/);
    expect(validateNames({ moves: { 1: { name: 3 } } }).errors[0]).toBe('moves.1.name: must be a string');
    expect(validateNames({ moves: { '01': { name: 'a' } } }).errors[0]).toMatch(/^moves\.01: key must be a pattern id/);
    expect(validateNames({ moves: { '-1': { name: 'a' } } }).errors[0]).toMatch(/key must be a pattern id/);
    expect(validateNames({ moves: { x: { name: 'a' } } }).errors[0]).toMatch(/key must be a pattern id/);
    expect(validateNames({ moves: { 1: 'a' } }).errors).toEqual(['moves.1: must be an object']);
    expect(validateNames({ moves: { 1: {} } }).errors).toEqual(['moves.1: needs name, moons or note']);
    expect(validateNames({ moves: { 1: { name: 'a', frames: 3 } } }).errors).toEqual(['moves.1: unknown key "frames"']);
    expect(validateNames({ moves: { 1: { moons: {} } } }).errors[0]).toBe('moves.1.moons: must be a non-empty object');
    expect(validateNames({ moves: { 1: { moons: { a: 'x' } } } }).errors[0]).toMatch(/moons\.a: key must be a moon index/);
    expect(validateNames({ moves: { 1: { moons: { 1: '' } } } }).errors[0]).toMatch(/moons\.1: must be non-empty/);
  });

  it('keys are lower-case roster keys', () => {
    expect(validKey('akiha')).toBe(true);
    expect(validKey('m_hisui_p')).toBe(true);
    expect(validKey('Akiha')).toBe(false);
    expect(validKey('..')).toBe(false);
    expect(validKey('a/b')).toBe(false);
    expect(validKey('')).toBe(false);
  });
});

describe('what the viewer shows', () => {
  it('move: the moon override, else the all-moons name, else nothing', () => {
    expect(editedMoveName(sample, 1, 0)).toBe('5A');
    expect(editedMoveName(sample, 1, 1)).toBe('5A (elbow)');
    expect(editedMoveName(sample, 1, 2)).toBe('5A (Half)');
    expect(editedMoveName(sample, 1, null)).toBe('5A'); // single-file mode has no moon
    expect(editedMoveName(sample, 12, 0)).toBeUndefined(); // a note alone renames nothing
    expect(editedMoveName(sample, 99, 0)).toBeUndefined();
    expect(editedMoveName(undefined, 1, 0)).toBeUndefined();
    expect(editedMoveName({ moves: { 5: { moons: { 2: 'only Half' } } } }, 5, 0)).toBeUndefined();
  });

  it('withNames: edited names replace the game name and clear the borrowed marker; game names stay alongside', () => {
    const game = [
      { id: 0, name: '立ち' },
      { id: 1, name: '立ち弱攻撃' },
      { id: 12, name: '', nameLayer: 0 },
      { id: 13, name: '借り', nameLayer: 1 },
    ];
    const out = withNames(game, sample, 1);
    expect(out).toEqual([
      { id: 0, name: '立ち', gameName: '立ち' },
      { id: 1, name: '5A (elbow)', gameName: '立ち弱攻撃', note: 'jab' },
      { id: 12, name: '', nameLayer: 0, gameName: '', note: 'only a note' }, // unnamed: the list shows its id
      { id: 13, name: '借り', nameLayer: 1, gameName: '借り' }, // borrowed game name kept as is
    ]);
    expect(game[1].name).toBe('立ち弱攻撃'); // input untouched
  });

  it('withNames with no file is the current behaviour', () => {
    const game = [{ id: 0, name: '立ち' }];
    expect(withNames(game, undefined, 0)).toEqual([{ id: 0, name: '立ち', gameName: '立ち' }]);
  });
});

describe('loadNames (the viewer reads names/*.json)', () => {
  it('no files: empty, nothing skipped', () => {
    expect(loadNames({})).toEqual({ byKey: new Map(), skipped: [] });
  });

  it('loads valid files by key and skips the rest with a reason', () => {
    const { byKey, skipped } = loadNames({
      '/names/akiha.json': canonical,
      '/names/arc.json': '{"moves":{}}',
      '/names/Bad.json': canonical,
    });
    expect([...byKey.keys()]).toEqual(['akiha']);
    expect(byKey.get('akiha')?.moves[1].name).toBe('5A');
    expect(skipped).toHaveLength(2);
    expect(skipped[0]).toMatch(/^\/names\/arc\.json: not in the canonical format/);
    expect(skipped[1]).toBe('/names/Bad.json: not a character key');
  });

  it('the repo has no invalid name files (bundled glob)', () => {
    expect(loadNames().skipped).toEqual([]);
  });
});
