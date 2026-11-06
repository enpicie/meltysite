// Acceptance 1 (docs/design/phase-1.md §Acceptance): a Shift-JIS name.
// Module: src/formats/sjis.ts (doc §Repository layout). Ruling 9: truncate at the first NUL.
import { describe, expect, it } from 'vitest';
import { decodeName } from '../../src/formats/sjis';

describe('Shift-JIS names (ha6.md §Header 0x1F, §Golden values names)', () => {
  it('decodes Shift-JIS bytes and truncates at the first NUL', () => {
    // 立ち上がり = 97 A7 82 BF 8F E3 82 AA 82 E8, then NUL padding with junk after the NUL.
    const bytes = new Uint8Array(32);
    bytes.set([0x97, 0xa7, 0x82, 0xbf, 0x8f, 0xe3, 0x82, 0xaa, 0x82, 0xe8, 0x00, 0x41, 0x42]);
    expect(decodeName(bytes)).toBe('立ち上がり');
  });
});
