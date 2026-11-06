// <input type="file" webkitdirectory> data source (doc §Data source; rulings 10–12).
import type { DataSource } from './DataSource';

/**
 * Wraps the FileList from a webkitdirectory input. Files are indexed by lower-cased basename at
 * any depth; the shallowest path wins, at equal depth the first in FileList order wins, and each
 * duplicate is warned about (ruling 11). Nothing is read until read() is called.
 */
export function directorySource(files: FileList | File[]): DataSource {
  const list = Array.from(files);
  const index = new Map<string, { file: File; path: string; depth: number }>();
  let top = '';
  for (const file of list) {
    const rel = file.webkitRelativePath || file.name;
    const parts = rel.split('/');
    if (!top && parts.length > 1) top = parts[0];
    const key = file.name.toLowerCase();
    const depth = parts.length;
    const prev = index.get(key);
    if (prev) {
      console.warn(`Duplicate basename "${file.name}": ${prev.path} and ${rel}`);
      if (depth >= prev.depth) continue;
    }
    index.set(key, { file, path: rel, depth });
  }
  const label = `Folder: ${top || '(selection)'}`;
  return {
    label,
    async list() {
      return [...index.values()].map((e) => e.file.name);
    },
    async read(name: string) {
      const hit = index.get(name.toLowerCase());
      if (!hit) throw new Error(`Not found: ${name} (${label})`);
      return hit.file.arrayBuffer();
    },
  };
}
