// The workspace's settings (.env.local) and folders. Every path setting is read from this
// package's folder, whatever folder a command runs in.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { loadEnv } from 'vite';

/** This package's folder. */
export const PACKAGE = path.join(import.meta.dirname, '..');

/** The data folder: what `npm run moves` and `npm run stages` write, and the dev server and the preview serve. Git-ignored. */
export const DATA = path.join(PACKAGE, 'data');

/**
 * The game's stage folder (MBAACC_STAGES in .env.local: the folder holding BgList.ini and the
 * bg*.dat files), only ever read; '' when it isn't set.
 */
export function stageFolder(): string {
  const value = (loadEnv('development', PACKAGE, '').MBAACC_STAGES ?? '').trim();
  return value && path.resolve(PACKAGE, value);
}

export const isFolder = (p: string): boolean => fs.statSync(p, { throwIfNoEntry: false })?.isDirectory() ?? false;

/**
 * The game's extracted data folder the sprite viewer serves (MBAACC_DATA in sprite-viewer/.env.local),
 * only ever read; '' when it isn't set.
 */
export function gameData(): string {
  const viewer = path.join(PACKAGE, '..', 'sprite-viewer');
  const value = (loadEnv('development', viewer, '').MBAACC_DATA ?? '').trim();
  return value && path.resolve(viewer, value);
}
