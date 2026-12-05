// Downloads the frame data images `npm run match` reads, once, resumably.
//
//   npm run match:images      (node scripts/fetch-images.ts; Node 22.18 or later)
//
// Reads every frame data file (CODLE_FRAME_DATA in current-codle/.env.local), takes each move's
// image as the full-size original (scripts/wiki-images.ts), and fetches each one not already kept,
// one at a time, PAUSE_MS apart, into match-report/images/ (git-ignored). An image already there
// is never fetched again; one the wiki answered 404 or 410 for is not asked for again either (the
// log says so). Every request is written to match-report/images/requests.jsonl as it is made: the
// address, the answer, the bytes kept. STOP_AFTER failures in a row stop the download; what was
// kept stays, and running it again carries on.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { need } from './folder.ts';
import { frameDataFiles } from './game-files.ts';
import { wikiUrl } from './moves.ts';
import { decodePng } from './png.ts';
import { CLIENT, imageFile, imagePath, IMAGES, MAX_BYTES, originalUrl, PACKAGE, PAUSE_MS, readCapped, STOP_AFTER } from './wiki-images.ts';

const LOG = path.join(IMAGES, 'requests.jsonl');

const say = (s = '') => process.stdout.write(`${s}\n`);

let frameData: string;
try {
  frameData = path.resolve(PACKAGE, need('CODLE_FRAME_DATA'));
} catch (error) {
  process.stderr.write(`${(error as Error).message}\nNothing was fetched.\n`);
  process.exit(1);
}

// Every image the frame data names, once, in the frame data's order.
const wanted = new Map<string, string>(); // file → address
const notFetched: string[] = [];
for (const { where, fd } of frameDataFiles(frameData)) {
  for (const move of fd.moves) {
    const address = wikiUrl(move.image);
    const url = address && originalUrl(address);
    const file = url && imageFile(url);
    if (url && file) wanted.set(file, url);
    else notFetched.push(`${where} ${move.input}: ${move.image || 'no image'}`);
  }
}

fs.mkdirSync(IMAGES, { recursive: true });
/** Images the wiki said are not there (404, 410): not asked for again. */
const gone = new Set<string>();
if (fs.existsSync(LOG)) {
  for (const line of fs.readFileSync(LOG, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const entry = JSON.parse(line) as { file: string; status: number | null };
    if (entry.status === 404 || entry.status === 410) gone.add(entry.file);
  }
}
const todo = [...wanted].filter(([file]) => !fs.existsSync(imagePath(IMAGES, file)) && !gone.has(file));
say(`${wanted.size} images named by the frame data; ${wanted.size - todo.length - gone.size} already kept, ${gone.size} the wiki said are not there, ${todo.length} to fetch`);
if (notFetched.length) say(`not fetched, not a wiki PNG address this takes (${notFetched.length}):\n  ${notFetched.join('\n  ')}`);

const log = (entry: Record<string, unknown>) => fs.appendFileSync(LOG, `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`);
let made = 0;
let kept = 0;
let failedInRow = 0;
for (const [file, url] of todo) {
  if (made++) await new Promise((r) => setTimeout(r, PAUSE_MS));
  let status: number | null = null;
  let problem: string | null = null;
  let bytes: Uint8Array | null = null;
  try {
    const res = await fetch(url, { headers: { 'User-Agent': CLIENT }, redirect: 'error' });
    status = res.status;
    if (!res.ok) problem = `answered ${res.status}`;
    else {
      bytes = await readCapped(res, MAX_BYTES);
      decodePng(bytes);
    }
  } catch (error) {
    problem = (error as Error).message + ((error as Error).cause ? ` (${String((error as { cause: unknown }).cause)})` : '');
    bytes = null;
  }
  if (!problem && bytes) {
    const to = imagePath(IMAGES, file);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(`${to}.part`, bytes);
    fs.renameSync(`${to}.part`, to);
    kept++;
    failedInRow = 0;
    log({ file, url, status, bytes: bytes.length });
  } else {
    failedInRow++;
    log({ file, url, status, problem });
    say(`failed: ${url}: ${problem}`);
    if (failedInRow >= STOP_AFTER || status === 429) {
      say(`${failedInRow} failures in a row${status === 429 ? ' (the wiki asked to slow down)' : ''}: stopping. ${kept} kept this run; run again later to carry on.`);
      process.exit(1);
    }
  }
  if (made % 50 === 0) say(`${made} of ${todo.length} requested, ${kept} kept`);
}
say(`done: ${made} requests, ${kept} kept, ${made - kept} failed (see ${LOG})`);
