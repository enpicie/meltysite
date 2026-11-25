// The editor's save server (docs/design/2026-11-21-viewer-fixes-and-editor.md §Editor): reads
// and writes names/<key>.json and nothing else. Same approach as the mizuumi viewer's server:
// local requests only, every write checked (valid, canonical, and unchanged on disk since the
// editor loaded it), each file written atomically.
import { createHash, randomBytes } from 'node:crypto';
import * as fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import * as path from 'node:path';
import { checkNamesText, isEmpty, validKey } from '../src/names/names';

export type Middleware = (req: IncomingMessage, res: ServerResponse, next: (err?: unknown) => void) => void;

export const NAMES_PREFIX = '/__names';
const MAX_BODY = 1024 * 1024;
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

/** One file as loaded: its text and the sha256 of its bytes (the save's staleness check). */
export interface LoadedFile {
  text: string;
  hash: string;
}

/** GET /__names */
export interface NamesSnapshot {
  files: Record<string, LoadedFile>;
}

/** PUT /__names/<key>: the canonical text, or null to remove the file (nothing left in it). */
export interface SaveBody {
  text: string | null;
  /** Hash of the file when the editor loaded it; null when it didn't exist. */
  baseHash: string | null;
}

export const sha256 = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');

function hostname(value: string): string {
  try {
    return new URL(value.includes('://') ? value : `http://${value}`).hostname;
  } catch {
    return '';
  }
}

/**
 * Local requests only (mizuumi's rule). Binding 127.0.0.1 keeps other machines out; checking
 * Host and Origin keeps out web pages in the browser (DNS rebinding, cross-site requests).
 */
export function isLocalRequest(headers: { host?: string; origin?: string }): boolean {
  const host = headers.host ?? '';
  const origin = headers.origin;
  return LOCAL_HOSTS.has(hostname(host)) && (origin === undefined || LOCAL_HOSTS.has(hostname(origin)));
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error('body too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export function snapshot(dir: string): NamesSnapshot {
  const files: Record<string, LoadedFile> = {};
  if (!fs.existsSync(dir)) return { files };
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!e.isFile() || !e.name.endsWith('.json')) continue;
    const key = e.name.slice(0, -5);
    if (!validKey(key)) continue;
    const bytes = fs.readFileSync(path.join(dir, e.name));
    files[key] = { text: bytes.toString('utf8'), hash: sha256(bytes) };
  }
  return { files };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Temp file in the same folder, flushed, then renamed over the target; a failure leaves the old
 * file and removes the temp. Windows can briefly refuse a rename while another process holds the
 * target, so EPERM/EBUSY/EACCES retry (as in mizuumi's store.ts).
 */
export async function atomicWrite(file: string, bytes: Uint8Array): Promise<void> {
  const tmp = path.join(path.dirname(file), `.${randomBytes(6).toString('hex')}.names.tmp`);
  try {
    const h = await fs.promises.open(tmp, 'wx');
    try {
      await h.writeFile(bytes);
      await h.sync();
    } finally {
      await h.close();
    }
    for (let attempt = 0; ; attempt++) {
      try {
        await fs.promises.rename(tmp, file);
        return;
      } catch (e) {
        const code = (e as NodeJS.ErrnoException).code ?? '';
        if (attempt >= 4 || !['EPERM', 'EBUSY', 'EACCES'].includes(code)) throw e;
        await sleep(50 * (attempt + 1));
      }
    }
  } catch (e) {
    await fs.promises.rm(tmp, { force: true });
    throw e;
  }
}

class Refused extends Error {
  readonly status: number;
  readonly problems: string[];
  constructor(status: number, message: string, problems: string[] = []) {
    super(message);
    this.status = status;
    this.problems = problems;
  }
}

/** Checks then writes or removes names/<key>.json. Returns the new hash (null: no file). */
export async function saveFile(dir: string, key: string, body: unknown): Promise<{ hash: string | null }> {
  if (!validKey(key)) throw new Refused(400, `"${key}" is not a character key`);
  const b = body as Partial<SaveBody> | null;
  if (!b || typeof b !== 'object' || !(b.text === null || typeof b.text === 'string') || !(b.baseHash === null || typeof b.baseHash === 'string')) {
    throw new Refused(400, 'expected { text: string | null, baseHash: string | null }');
  }
  let bytes: Buffer | null = null;
  if (b.text !== null) {
    const { file, errors } = checkNamesText(b.text);
    if (errors.length) throw new Refused(422, `${key}.json fails the check. Nothing was written.`, errors);
    if (!isEmpty(file)) bytes = Buffer.from(b.text, 'utf8');
  }
  const target = path.join(dir, `${key}.json`);
  const current = fs.existsSync(target) ? fs.readFileSync(target) : null;
  if ((current ? sha256(current) : null) !== b.baseHash) {
    throw new Refused(409, `${key}.json changed on disk since the editor loaded it. Reload and redo the edit. Nothing was written.`);
  }
  if (bytes === null) {
    if (current) await fs.promises.rm(target);
    return { hash: null };
  }
  await fs.promises.mkdir(dir, { recursive: true });
  await atomicWrite(target, bytes);
  return { hash: sha256(bytes) };
}

/** GET /__names and PUT /__names/<key>, one save at a time. Other paths go to `next()`. */
export function namesApi(dir: string): Middleware {
  let queue: Promise<unknown> = Promise.resolve();
  return (req, res, next) => {
    const url = (req.url ?? '').replace(/[?#].*$/, '');
    if (url !== NAMES_PREFIX && !url.startsWith(`${NAMES_PREFIX}/`)) {
      next();
      return;
    }
    if (!isLocalRequest(req.headers)) {
      json(res, 403, { error: 'The editor only answers local requests.' });
      return;
    }
    if (url === NAMES_PREFIX) {
      if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        json(res, 405, { error: 'Method Not Allowed' });
        return;
      }
      try {
        json(res, 200, snapshot(dir));
      } catch (e) {
        json(res, 500, { error: (e as Error).message });
      }
      return;
    }
    if (req.method !== 'PUT') {
      res.setHeader('Allow', 'PUT');
      json(res, 405, { error: 'Method Not Allowed' });
      return;
    }
    let key: string;
    try {
      key = decodeURIComponent(url.slice(NAMES_PREFIX.length + 1));
    } catch {
      json(res, 400, { error: 'Bad Request' });
      return;
    }
    const run = queue.then(async () => {
      let body: unknown;
      try {
        body = JSON.parse(await readBody(req));
      } catch (e) {
        throw new Refused(400, `body: ${(e as Error).message}`);
      }
      return saveFile(dir, key, body);
    });
    queue = run.catch(() => undefined);
    run.then(
      (r) => json(res, 200, r),
      (e) => {
        if (e instanceof Refused) json(res, e.status, { error: e.message, problems: e.problems });
        else json(res, 500, { error: `Writing ${key}.json failed (${(e as Error).message}); it is unchanged.` });
      },
    );
  };
}
