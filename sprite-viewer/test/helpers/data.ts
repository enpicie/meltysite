// Locating the game data for `npm run test:data` (S1 ruling 56, 58).
// Read-only: this module only lists and reads files under MBAACC_DATA.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { loadEnv } from 'vite';

/**
 * MBAACC_DATA from process.env first (an explicit empty value wins and counts as unset),
 * then from .env.local through loadEnv, the same way the middleware reads it. '' = unset.
 */
export function resolveDataDir(): string {
  if (Object.prototype.hasOwnProperty.call(process.env, 'MBAACC_DATA')) {
    return (process.env.MBAACC_DATA ?? '').trim();
  }
  return (loadEnv('test', process.cwd(), '').MBAACC_DATA ?? '').trim();
}

/** Top-level regular files whose extension matches `ext` case-insensitively (e.g. '.ha6'). */
export function listByExt(dir: string, ext: string): string[] {
  const want = ext.toLowerCase();
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && path.extname(e.name).toLowerCase() === want)
    .map((e) => e.name)
    .sort();
}

/** Reads `name` (exact) as a standalone ArrayBuffer (not a view into Node's Buffer pool). */
export function readFile(dir: string, name: string): ArrayBuffer {
  const b = fs.readFileSync(path.join(dir, name));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
}

/** Case-insensitive basename lookup at the top level (doc §Data source). */
export function readCi(dir: string, name: string): ArrayBuffer {
  const hit = fs.readdirSync(dir).find((n) => n.toLowerCase() === name.toLowerCase());
  if (!hit) throw new Error(`Not found: ${name} (${dir})`);
  return readFile(dir, hit);
}
