// Phase 2 acceptance 1 (docs/design/phase-2-poc.md §Test plan 1, §Model: Manifest, D24):
// the moon project file parser on synthetic Shift-JIS bytes. No game data.
import { describe, expect, it } from 'vitest';
import { isBasename, parseManifest } from '../../src/formats/manifest';

/** ASCII text plus raw byte runs, as one ArrayBuffer (Node has no Shift-JIS encoder). */
function bytes(...parts: (string | number[])[]): ArrayBuffer {
  const out: number[] = [];
  for (const p of parts) {
    if (typeof p === 'string') for (let i = 0; i < p.length; i++) out.push(p.charCodeAt(i));
    else out.push(...p);
  }
  return new Uint8Array(out).buffer;
}

/** "立ち" in Shift-JIS (立 = 0x97A7, ち = 0x82BF). */
const TACHI = [0x97, 0xa7, 0x82, 0xbf];

const AKIHA_0 = [
  '[System]',
  'ProjectName=akiha_0',
  '[DataFile]',
  'FileNum=4',
  'File00=akiha.HA6',
  'File01=akiha_r.HA6',
  'File02=akiha_0.HA6',
  'File03=akiha_0_r.HA6',
  '[BmpcutFile]',
  'FileNum=1',
  'File00=akiha.CG',
  '[PAniFile]',
  'FileNum=1',
  'File00=akiha.pat',
  '',
];

describe('parseManifest (phase-2-poc.md §Model: Manifest)', () => {
  it('reads the four sections of a CRLF manifest in FileNN order, names verbatim (mixed case kept)', () => {
    const m = parseManifest(bytes(AKIHA_0.join('\r\n')));
    expect(m.projectName).toBe('akiha_0');
    expect(m.dataFiles).toEqual(['akiha.HA6', 'akiha_r.HA6', 'akiha_0.HA6', 'akiha_0_r.HA6']);
    expect(m.cgFiles).toEqual(['akiha.CG']);
    expect(m.patFiles).toEqual(['akiha.pat']);
    expect(m.warnings).toEqual([]);
  });

  it('LF line endings give the same result as CRLF', () => {
    const crlf = parseManifest(bytes(AKIHA_0.join('\r\n')));
    const lf = parseManifest(bytes(AKIHA_0.join('\n')));
    expect(lf).toEqual(crlf);
  });

  it('decodes Shift-JIS: a Japanese ProjectName', () => {
    const m = parseManifest(bytes('[System]\r\nProjectName=', TACHI, '\r\n[DataFile]\r\nFileNum=1\r\nFile00=x.HA6\r\n'));
    expect(m.projectName).toBe('立ち');
    expect(m.dataFiles).toEqual(['x.HA6']);
  });

  it('trims whitespace on both sides of "=" (`FileNum= 4`, `File00 =x`) and matches keys and sections case-insensitively', () => {
    const m = parseManifest(
      bytes(
        [
          '[datafile]',
          'FileNum= 2',
          'File00 =g_akiha.HA6',
          '  file01   =   g_akiha_9.HA6  ',
          '[BMPCUTFILE]',
          'filenum = 0',
          '[PAniFile]',
          'FileNum =1',
          'File00 =g_akiha.pat',
        ].join('\r\n'),
      ),
    );
    expect(m.dataFiles).toEqual(['g_akiha.HA6', 'g_akiha_9.HA6']);
    expect(m.cgFiles).toEqual([]);
    expect(m.patFiles).toEqual(['g_akiha.pat']);
    expect(m.warnings).toEqual([]);
  });

  it('FileNN keys win over FileNum and the mismatch is a warning', () => {
    const m = parseManifest(bytes('[DataFile]\nFileNum=3\nFile00=a.HA6\nFile01=b.HA6\n'));
    expect(m.dataFiles).toEqual(['a.HA6', 'b.HA6']);
    expect(m.warnings.some((w) => w.includes('FileNum 3') && w.includes('2 FileNN'))).toBe(true);
  });

  it('FileNN keys are ordered numerically, not by position in the file, and a gap is a warning', () => {
    const m = parseManifest(bytes('[DataFile]\nFileNum=3\nFile02=c.HA6\nFile00=a.HA6\nFile03=d.HA6\n'));
    expect(m.dataFiles).toEqual(['a.HA6', 'c.HA6', 'd.HA6']);
    expect(m.warnings.some((w) => w.includes('File02'))).toBe(true);
  });

  it('no [DataFile] section is an error', () => {
    expect(() => parseManifest(bytes('[System]\nProjectName=x\n[BmpcutFile]\nFileNum=1\nFile00=x.CG\n'))).toThrow(/\[DataFile\]/);
  });

  it('a [DataFile] section with zero entries is an error', () => {
    expect(() => parseManifest(bytes('[DataFile]\nFileNum=0\n'))).toThrow(/no \[DataFile\] entries/);
  });

  it('zero [BmpcutFile] entries is valid (a .pat-only character) and gives cgFiles = []', () => {
    const m = parseManifest(bytes('[DataFile]\nFileNum=1\nFile00=g_akiha.HA6\n[BmpcutFile]\nFileNum=0\n'));
    expect(m.cgFiles).toEqual([]);
    expect(m.warnings).toEqual([]);
  });

  it('a missing [BmpcutFile] section also gives cgFiles = []', () => {
    expect(parseManifest(bytes('[DataFile]\nFileNum=1\nFile00=a.HA6\n')).cgFiles).toEqual([]);
  });

  it('more than one [BmpcutFile] entry keeps them all and warns that File00 is used', () => {
    const m = parseManifest(bytes('[DataFile]\nFileNum=1\nFile00=a.HA6\n[BmpcutFile]\nFileNum=2\nFile00=a.CG\nFile01=b.CG\n'));
    expect(m.cgFiles).toEqual(['a.CG', 'b.CG']);
    expect(m.warnings.some((w) => w.includes('File00 is used'))).toBe(true);
  });

  it('a `..¥x.HA6` entry (0x5C in Shift-JIS) is kept verbatim and flagged as unresolvable', () => {
    const m = parseManifest(bytes('[DataFile]\r\nFileNum=1\r\nFile00 =..', [0x5c], 'b_arc.HA6\r\n'));
    expect(m.dataFiles).toHaveLength(1);
    expect(m.dataFiles[0].endsWith('b_arc.HA6')).toBe(true);
    expect(m.dataFiles[0].startsWith('..')).toBe(true);
    expect(isBasename(m.dataFiles[0])).toBe(false);
    expect(m.warnings.some((w) => w.includes("can't be resolved"))).toBe(true);
  });

  it('an unknown section is a warning; lines without "=" are ignored', () => {
    const m = parseManifest(bytes('; comment\n[Extra]\nfoo=bar\n[DataFile]\njust text\nFileNum=1\nFile00=a.HA6\n'));
    expect(m.dataFiles).toEqual(['a.HA6']);
    expect(m.warnings).toEqual(['unknown section [Extra]']);
  });
});

describe('isBasename', () => {
  it('accepts plain names and rejects separators and ".."', () => {
    expect(isBasename('akiha.HA6')).toBe(true);
    expect(isBasename('a/b.HA6')).toBe(false);
    expect(isBasename('a\\b.HA6')).toBe(false);
    expect(isBasename('..¥b.HA6')).toBe(false);
    expect(isBasename('..')).toBe(false);
    expect(isBasename('')).toBe(false);
  });
});
