// The viewer's copy of names/*.json (design note §What the viewer shows). Bundled at build time;
// in dev, Vite reloads the page when a file changes. No folder or no files: an empty map.
import { checkNamesText, validKey, type NamesFile } from './names';

const raw = import.meta.glob('/names/*.json', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

export interface LoadedNames {
  byKey: Map<string, NamesFile>;
  /** Files skipped because they fail the check, with the first problem. */
  skipped: string[];
}

export function loadNames(files: Record<string, string> = raw): LoadedNames {
  const byKey = new Map<string, NamesFile>();
  const skipped: string[] = [];
  for (const [path, text] of Object.entries(files)) {
    const key = path.replace(/^.*\//, '').replace(/\.json$/, '');
    if (!validKey(key)) {
      skipped.push(`${path}: not a character key`);
      continue;
    }
    const { file, errors } = checkNamesText(text);
    if (errors.length) {
      skipped.push(`${path}: ${errors[0]}`);
      continue;
    }
    byKey.set(key, file);
  }
  return { byKey, skipped };
}
