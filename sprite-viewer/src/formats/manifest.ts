// Moon project file (`<base>_<N>.txt`) parser (docs/design/phase-2-poc.md §Model: Manifest;
// §Evidence (a); D24). Pure TypeScript, no DOM. The file is a Shift-JIS INI: `[Section]` lines
// and `key = value` lines. The manifest gives the HA6 layer order ([DataFile]), the .cg
// ([BmpcutFile]) and any .pat ([PAniFile]). Names are kept verbatim: their case often differs
// from the file on disk, so callers resolve them case-insensitively.

export interface Manifest {
  /** [System] ProjectName. Informational only; never used for identity (§Evidence a). */
  projectName: string;
  /** [DataFile] File00…FileNN in index order = HA6 layer order. */
  dataFiles: string[];
  /** [BmpcutFile] entries; 0 or 1 measured. Callers use the first. */
  cgFiles: string[];
  /** [PAniFile] entries; recorded, never loaded (R10). */
  patFiles: string[];
  /** Tolerated oddities, e.g. FileNum ≠ number of FileNN keys, an unknown section. */
  warnings: string[];
}

const KNOWN_SECTIONS = ['system', 'datafile', 'bmpcutfile', 'panifile'];
const FILE_KEY = /^file(\d+)$/i;

let sjis: TextDecoder | null = null;

/**
 * Is `name` a plain basename? Entries with a path separator (`/`, `\`, `¥`) or `..` are kept
 * verbatim in the manifest but can never resolve, because both data sources look up basenames.
 */
export function isBasename(name: string): boolean {
  return name.length > 0 && !/[/\\¥]/.test(name) && !name.includes('..');
}

/** The FileNN values of one section in numeric order, with FileNum checked against them. */
function fileList(section: Map<string, string> | undefined, label: string, warnings: string[]): string[] {
  if (!section) return [];
  const entries: [number, string][] = [];
  for (const [key, value] of section) {
    const m = FILE_KEY.exec(key);
    if (m) entries.push([Number(m[1]), value]);
  }
  entries.sort((a, b) => a[0] - b[0]);
  entries.forEach(([n], i) => {
    if (n !== i) warnings.push(`[${label}] File${String(n).padStart(2, '0')} found where File${String(i).padStart(2, '0')} was expected`);
  });
  const num = section.get('filenum');
  if (num !== undefined && Number(num) !== entries.length) {
    warnings.push(`[${label}] FileNum ${num} ≠ ${entries.length} FileNN keys (the keys are used)`);
  }
  return entries.map(([, v]) => v);
}

/**
 * Parses a manifest. Throws when it has no [DataFile] section or no [DataFile] entries (the
 * manifest is unusable); everything else is tolerated and reported in `warnings` (D24).
 */
export function parseManifest(buf: ArrayBuffer): Manifest {
  sjis ??= new TextDecoder('shift_jis', { fatal: false });
  const text = sjis.decode(new Uint8Array(buf));
  const warnings: string[] = [];
  const sections = new Map<string, Map<string, string>>();
  let cur: Map<string, string> | null = null;
  for (const raw of text.split(/\r\n|\r|\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const sec = /^\[([^\]]*)\]/.exec(line);
    if (sec) {
      const name = sec[1].trim().toLowerCase();
      if (!KNOWN_SECTIONS.includes(name)) warnings.push(`unknown section [${sec[1].trim()}]`);
      cur = sections.get(name) ?? new Map();
      sections.set(name, cur);
      continue;
    }
    const eq = line.indexOf('=');
    if (eq < 0 || !cur) continue; // lines without "=", and keys before any section, are ignored
    const key = line.slice(0, eq).trim().toLowerCase();
    if (cur.has(key)) warnings.push(`repeated key ${line.slice(0, eq).trim()} (the last one is used)`);
    cur.set(key, line.slice(eq + 1).trim());
  }

  const data = sections.get('datafile');
  if (!data) throw new Error('manifest has no [DataFile] section');
  const dataFiles = fileList(data, 'DataFile', warnings);
  if (dataFiles.length === 0) throw new Error('manifest has no [DataFile] entries');
  const cgFiles = fileList(sections.get('bmpcutfile'), 'BmpcutFile', warnings);
  if (cgFiles.length > 1) warnings.push(`[BmpcutFile] has ${cgFiles.length} entries; File00 is used`);
  const patFiles = fileList(sections.get('panifile'), 'PAniFile', warnings);
  for (const name of [...dataFiles, ...cgFiles]) {
    if (!isBasename(name)) warnings.push(`entry "${name}" is not a plain file name and can't be resolved`);
  }
  return {
    projectName: sections.get('system')?.get('projectname') ?? '',
    dataFiles,
    cgFiles,
    patFiles,
    warnings,
  };
}
