// The settings in .env.local, and the files the scripts read through them: the move data, the data
// folder and its record. `npm run match`, `npm run answers`, `npm run answers:check` and
// `npm run answers:upload` read their settings here, and so do the dev server and the preview
// (vite.config.ts dataDir). Every path setting is read from this package's folder, whatever folder
// a command runs in.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { loadEnv } from 'vite';
import { LAUNCH, utcDay } from '../src/daily.ts';
import { RECORD_NAME } from '../src/data.ts';
import { isMoveData, type MoveData } from './moves.ts';
import { checkFolder, isQueueRecord, type QueueRecord } from './queue.ts';

/** This package's folder: relative settings are read from it. */
export const PACKAGE = path.join(import.meta.dirname, '..');
const env = loadEnv('development', PACKAGE, '');

/** A setting from .env.local, or '' when it isn't set. */
export const optional = (name: string): string => (env[name] ?? '').trim();

/** A setting from .env.local that must be set. */
export function need(name: string): string {
  const value = optional(name);
  if (!value) throw new Error(`${name} is not set: name it in current-codle/.env.local (see current-codle/README.md)`);
  return value;
}

/** A path setting that must be set, read from this package's folder. */
export const needPath = (name: string): string => path.resolve(PACKAGE, need(name));

/**
 * The data folder (CODLE_DATA) as `mode` reads the settings, from this package's folder; '' when
 * it isn't set. The dev server reads it in its own mode, the preview in `production`.
 */
export function dataDir(mode = 'development'): string {
  const value = (loadEnv(mode, PACKAGE, '').CODLE_DATA ?? '').trim();
  return value && path.resolve(PACKAGE, value);
}

const where = (name: string, what: string): string => `name ${what} as ${name} in current-codle/.env.local (see current-codle/README.md)`;
export const isFolder = (p: string): boolean => fs.statSync(p, { throwIfNoEntry: false })?.isDirectory() ?? false;

/** A folder setting: it must be a folder holding every file in `needs`. Its real path. */
export function folderSetting(name: string, what: string, needs: string[]): string {
  const dir = needPath(name);
  if (!isFolder(dir)) throw new Error(`${name} (${dir}) is not a folder: ${where(name, what)}`);
  const missing = needs.filter((file) => !fs.statSync(path.join(dir, file), { throwIfNoEntry: false })?.isFile());
  if (missing.length) throw new Error(`${name} (${dir}) has no ${missing.join(', ')}: ${where(name, what)}`);
  return fs.realpathSync(dir);
}

/** Whether `file` is `dir` or under it. */
function inside(file: string, dir: string): boolean {
  const rel = path.relative(dir, file);
  return rel === '' || (rel.split(path.sep)[0] !== '..' && !path.isAbsolute(rel));
}

/**
 * A file to write, named by setting `name`: a .json file, new or a plain file, in a folder that
 * exists, and not inside any folder of `keepOut` (one that is only ever read, or that is served
 * to players).
 */
export function outputSetting(name: string, what: string, keepOut: { name: string; dir: string; why: string }[]): string {
  const file = needPath(name);
  if (path.extname(file).toLowerCase() !== '.json') throw new Error(`${name} (${file}) is not a .json file: ${where(name, what)}`);
  if (!isFolder(path.dirname(file))) throw new Error(`${name} (${file}) is in a folder that doesn't exist: ${where(name, what)}`);
  const there = fs.lstatSync(file, { throwIfNoEntry: false });
  if (there && !there.isFile()) throw new Error(`${name} (${file}) is there and is not a plain file: ${where(name, what)}`);
  const real = path.join(fs.realpathSync(path.dirname(file)), path.basename(file));
  for (const k of keepOut) if (inside(real, k.dir)) throw new Error(`${name} (${file}) is inside ${k.name} (${k.dir}), ${k.why}: ${where(name, what)}`);
  return file;
}

/** The record of what is omitted, beside the move data file `moveData`: `<name>-omitted.json`. */
export const omittedFile = (moveData: string): string => moveData.replace(/\.json$/i, '-omitted.json');

/** The move data (CODLE_MOVE_DATA), read and checked. It is only ever read here. */
export function readMoveData(): MoveData {
  const file = needPath('CODLE_MOVE_DATA');
  const moveData: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!isMoveData(moveData)) throw new Error(`${file} isn't move data this script can read: run npm run match`);
  return moveData;
}

/** A file of the data folder as text, or null when it isn't there. */
export function readFile(dir: string, name: string): string | null {
  try {
    return fs.readFileSync(path.join(dir, name), 'utf8');
  } catch {
    return null;
  }
}

/** The record (queue.json), or null when there is none yet. A record that doesn't read back throws: it is never replaced blind. */
export function readQueueRecord(dir: string): QueueRecord | null {
  const text = readFile(dir, RECORD_NAME);
  if (text === null) return null;
  const record: unknown = JSON.parse(text);
  if (!isQueueRecord(record)) throw new Error(`${path.join(dir, RECORD_NAME)} isn't a record this script can read; nothing was written`);
  return record;
}

/**
 * A copy of the data folder `dir` checked against `dir`'s record today (scripts/queue.ts
 * checkFolder): the folder itself, or with `read`, a copy served elsewhere. The record and
 * everything wrong; a folder with no record throws.
 */
export async function checkAgainstRecord(dir: string, read: (name: string) => Promise<string | null> = async (name) => readFile(dir, name)): Promise<{ record: QueueRecord; problems: string[] }> {
  const record = readQueueRecord(dir);
  if (!record) throw new Error(`${dir} has no record (${RECORD_NAME}): run npm run answers first`);
  return { record, problems: await checkFolder(record, LAUNCH, utcDay(new Date()), read) };
}
