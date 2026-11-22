// The check over the repo's names/ folder (design note §2, "Canonical format, and the check"):
// every entry is <key>.json with a valid key, and every file is valid and byte-for-byte
// canonical. Part of `npm test`; `npm run names:check` runs it alone. No folder: nothing to check.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkNamesText, validKey } from '../../src/names/names';

const dir = path.resolve(import.meta.dirname, '../../names');
const entries = fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : [];

describe('names/ files', () => {
  it('holds only <key>.json files', () => {
    const bad = entries.filter((e) => !e.isFile() || !e.name.endsWith('.json') || !validKey(e.name.slice(0, -5))).map((e) => e.name);
    expect(bad, 'not <lower-case key>.json').toEqual([]);
  });

  for (const e of entries.filter((x) => x.isFile() && x.name.endsWith('.json'))) {
    it(`${e.name} is valid and canonical`, () => {
      const text = fs.readFileSync(path.join(dir, e.name), 'utf8');
      expect(checkNamesText(text).errors).toEqual([]);
    });
  }
});
