// The answer queue: every answer in the order it is played, each one's place its puzzle number.
// Built ahead of time from the move data, so nothing is picked when the page runs: the page counts
// the day's number and fetches that answer's file. Everything here is a pure function of its
// inputs: the same record, move data and day always give the same queue.
//
// An answer is a group of moves whose stills have the same attack boxes. The queue is played in
// passes; a pass plays every group once, so no move comes up twice in a pass, alone or as part of
// its group (Noah, 2026-12-03). When every group has been played the next pass starts, in a
// different order (Noah, 2026-12-04, asked whether to repeat or stop: "Repeat in new order").
import { createHash } from 'node:crypto';
import { dayOfPuzzle, isDay, puzzleNumber } from '../src/daily.ts';
import { GUESSES_NAME, answerName, isAnswer, isMoveNames, isObject, isStrings, type Answer, type Bounds } from '../src/data.ts';
import type { MoveData, SourceMove } from './moves.ts';

/** One answer's place in the order of play: its number, the pass it belongs to, and its group's move ids, the one shown first. */
export interface Planned {
  number: number;
  pass: number;
  moves: string[];
}

/** The order of play: answers numbered 1, 2, 3… */
export interface Plan {
  answers: Planned[];
}

/** One answer in the record: its place, and the SHA-256 of its answer file as it was written. */
export interface QueueEntry extends Planned {
  sha256: string;
}

/**
 * The record, queue.json: what has been and will be played, and what every file the page reads
 * must be. `launch` is the day puzzle #1 is played; `guesses` is the SHA-256 of guesses.json.
 */
export interface QueueRecord {
  launch: string;
  guesses: string;
  answers: QueueEntry[];
}

/**
 * Answers this many days ahead of today are frozen along with the ones already played: a rebuild
 * never changes them. So a rebuilt folder can be uploaded any time in the following week without
 * a day's answer changing under players (Wordle had two answers on one day that way, 2022).
 */
export const LEAD_DAYS = 7;

/**
 * The queue always reaches at least this many days past today (five years), in whole passes, so
 * the game doesn't run out of answers if nobody rebuilds for a long time.
 */
export const AHEAD_DAYS = 5 * 365;

/** The check fails once the queue has fewer days than this left. */
export const LOW_DAYS = 90;

/** The SHA-256 of `text` as UTF-8, in hex. */
export const sha256 = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

const isSha = (x: unknown): boolean => typeof x === 'string' && /^[0-9a-f]{64}$/.test(x);

/** Whether `x` is a record: a launch day, the guesses' checksum, and answers numbered 1, 2, 3… each with a pass, at least one move and a checksum. */
export function isQueueRecord(x: unknown): x is QueueRecord {
  return (
    isObject(x) &&
    typeof x.launch === 'string' &&
    isDay(x.launch) &&
    isSha(x.guesses) &&
    Array.isArray(x.answers) &&
    x.answers.every((e, i) => isObject(e) && e.number === i + 1 && Number.isInteger(e.pass) && (e.pass as number) >= 1 && isStrings(e.moves) && e.moves.length > 0 && isSha(e.sha256))
  );
}

/** FNV-1a, 32 bits, over the string's UTF-16 code units. */
export function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * The answer groups: every move that can be an answer, with the moves whose stills have the same
 * attack boxes. Each move is in one group; a move with no look-alike is a group of one. In the
 * move data's order.
 */
export function groupsOf(moveData: MoveData): string[][] {
  const grouped = new Set<string>();
  const groups: string[][] = [];
  for (const m of moveData.moves) {
    if (!m.answerable || grouped.has(m.id)) continue;
    const group = moveData.lookAlikes.find((set) => set.includes(m.id)) ?? [m.id];
    for (const id of group) grouped.add(id);
    groups.push([...group]);
  }
  return groups;
}

/**
 * Scrambles a 32-bit number so that close inputs land far apart (MurmurHash3's finalizer). FNV-1a
 * alone keeps ids that differ only in their last letter next to each other, which put 5A, 5B and
 * 5C on consecutive days.
 */
function scramble(h: number): number {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** A move's or group's place in a pass: a fixed number per pass and id, so the order needs no stored seed. */
const rank = (pass: number, id: string): number => scramble(fnv1a(`${pass}:${id}`));
const byRank = (pass: number) => (a: string, b: string): number => rank(pass, a) - rank(pass, b) || (a < b ? -1 : 1);

/**
 * `groups` in the order `pass` plays them, each with the move it shows first. The order is each
 * group's rank in that pass (by its first id in sorted order), so a group's place doesn't depend on
 * which other groups are in the list: adding groups later slots them in without moving the rest.
 * The move shown is the group's lowest-ranked move that can be shown, so it varies by pass.
 */
function passOrder(groups: readonly string[][], pass: number, answerable: ReadonlySet<string>): string[][] {
  const order = byRank(pass);
  const key = (group: readonly string[]): string => [...group].sort()[0];
  return groups
    .map((group) => {
      const shown = group.filter((id) => answerable.has(id)).sort(order)[0];
      return [shown, ...group.filter((id) => id !== shown)];
    })
    .sort((a, b) => order(key(a), key(b)));
}

/**
 * The queue brought up to date for puzzle number `today` (below 1 before launch):
 * - answers numbered up to `today + LEAD_DAYS` are kept exactly as recorded;
 * - the rest is rebuilt from the move data: first what is left of the current pass (every group
 *   none of whose moves the pass has played), the groups never played in any pass ahead of the
 *   others, so a group new to the move data comes before any repeat; then whole passes until the
 *   queue reaches `today + AHEAD_DAYS`.
 * A pass never opens with the group the last one closed with.
 */
export function extendQueue(recorded: Plan, moveData: MoveData, today: number): Plan {
  const groups = groupsOf(moveData);
  if (groups.length === 0) throw new Error('the move data has no move that can be an answer');
  const answerable = new Set(moveData.moves.filter((m) => m.answerable).map((m) => m.id));
  const answers = recorded.answers.filter((e) => e.number <= today + LEAD_DAYS);
  const reach = Math.max(today, 0) + AHEAD_DAYS;

  let pass = answers.at(-1)?.pass ?? 1;
  const ever = new Set(answers.flatMap((e) => e.moves));
  const inPass = new Set(answers.filter((e) => e.pass === pass).flatMap((e) => e.moves));
  const left = groups.filter((group) => !group.some((id) => inPass.has(id)));
  const isNew = (group: readonly string[]): boolean => !group.some((id) => ever.has(id));
  let next = [...passOrder(left.filter(isNew), pass, answerable), ...passOrder(left.filter((group) => !isNew(group)), pass, answerable)];
  for (;;) {
    for (const moves of next) answers.push({ number: answers.length + 1, pass, moves });
    if (answers.length >= reach) return { answers };
    pass++;
    next = passOrder(groups, pass, answerable);
    const last = answers.at(-1)?.moves ?? [];
    if (next.length > 1 && next[0].some((id) => last.includes(id))) [next[0], next[1]] = [next[1], next[0]];
  }
}

/** The union of every box of the moves given, and the origin. */
export function boundsOf(moves: readonly Pick<SourceMove, 'boxes'>[]): Bounds {
  const b: Bounds = { x1: 0, y1: 0, x2: 0, y2: 0 };
  for (const m of moves) {
    for (const [, x1, y1, x2, y2] of m.boxes) {
      b.x1 = Math.min(b.x1, x1, x2);
      b.y1 = Math.min(b.y1, y1, y2);
      b.x2 = Math.max(b.x2, x1, x2);
      b.y2 = Math.max(b.y2, y1, y2);
    }
  }
  return b;
}

/**
 * The view every answer is drawn in: the union of every box of every move that can be an answer,
 * and the origin, so sizes and places compare from day to day. Only the stills that can be shown
 * count: a move never shown doesn't widen it.
 */
export const viewOf = (moveData: MoveData): Bounds => boundsOf(moveData.moves.filter((m) => m.answerable));

/** A planned answer as the answer file the page fetches: its moves spelled out, the first one's still, and the view. */
export function toAnswer(entry: Planned, moveData: MoveData, view: Bounds = viewOf(moveData)): Answer {
  const moves = entry.moves.map((id) => {
    const m = moveData.moves.find((x) => x.id === id);
    if (!m) throw new Error(`answer #${entry.number}: the move data has no move ${id}`);
    return m;
  });
  return {
    number: entry.number,
    moves: moves.map(({ character, moon, input, alts, image }) => ({ character, moon, input, alts, image })),
    boxes: moves[0].boxes,
    view,
  };
}

/** What a build leaves in the data folder: the new record, and the files to write (name → text). */
export interface Build {
  record: QueueRecord;
  write: Map<string, string>;
  /** How many answers were kept as recorded, their files untouched. */
  kept: number;
}

/**
 * The data folder brought up to date on `day`, for launch day `launch`. `read` gives a file of
 * the folder as text, or null when it isn't there.
 *
 * The answers already played and the next LEAD_DAYS' are kept as recorded, and their files must
 * still be exactly what was recorded: a missing or changed one stops the build, because a played
 * answer is never rebuilt (rebuilt from newer move data it could differ from what players got).
 * A record built for another launch day stops the build too, unless none of its answers was
 * fixed yet: then the queue starts again from nothing. Everything else is written afresh.
 */
export function buildFolder(recorded: QueueRecord | null, moveData: MoveData, launch: string, day: string, read: (name: string) => string | null): Build {
  const today = puzzleNumber(day, launch);
  let kept: QueueEntry[] = [];
  if (recorded && recorded.launch === launch) kept = recorded.answers.filter((e) => e.number <= today + LEAD_DAYS);
  else if (recorded && puzzleNumber(day, recorded.launch) + LEAD_DAYS >= 1)
    throw new Error(`the record was built for launch day ${recorded.launch}, but the code's launch day is ${launch}: changing it now would renumber days already played. Put LAUNCH back, or, if this folder was never uploaded, delete it and build again; nothing was written`);
  for (const e of kept) {
    const text = read(answerName(e.number));
    if (text === null) throw new Error(`answer #${e.number} (${dayOfPuzzle(e.number, launch)}) is in the record but ${answerName(e.number)} is missing: restore it from a copy; nothing was written`);
    if (sha256(text) !== e.sha256) throw new Error(`${answerName(e.number)} (${dayOfPuzzle(e.number, launch)}) is not the file the record says was built: restore it from a copy; nothing was written`);
  }

  const write = new Map<string, string>();
  const view = viewOf(moveData);
  const answers = extendQueue({ answers: kept }, moveData, today).answers.map((planned, i): QueueEntry => {
    if (i < kept.length) return kept[i];
    const text = JSON.stringify(toAnswer(planned, moveData, view));
    write.set(answerName(planned.number), text);
    return { ...planned, sha256: sha256(text) };
  });
  const guesses = JSON.stringify(moveData.moveNames);
  write.set(GUESSES_NAME, guesses);
  return { record: { launch, guesses: sha256(guesses), answers }, write, kept: kept.length };
}

/** The record as queue.json's text: one answer per line, so a change shows as changed lines. */
export function queueRecordText(record: QueueRecord): string {
  const { answers, ...head } = record;
  return `${JSON.stringify(head).slice(0, -1)},"answers":[\n${answers.map((e) => JSON.stringify(e)).join(',\n')}\n]}\n`;
}

/**
 * Everything wrong with a copy of the data folder, checked against the record on `day`; empty
 * when it is intact. `read` gives a file of the copy as text (a local folder, or the site over
 * HTTP), or null when it isn't there. Checked: the launch day is the code's; every answer in the
 * record has its file, byte for byte the one that was built, and it reads as that puzzle's
 * answer; the valid guesses likewise; and the queue has at least LOW_DAYS days left.
 */
export async function checkFolder(record: QueueRecord, launch: string, day: string, read: (name: string) => Promise<string | null>): Promise<string[]> {
  const problems: string[] = [];
  if (record.launch !== launch) problems.push(`the record's launch day is ${record.launch}, the code's is ${launch}`);

  const checkAnswer = async (e: QueueEntry): Promise<string | null> => {
    const name = answerName(e.number);
    const text = await read(name);
    if (text === null) return `${name} is missing`;
    if (sha256(text) !== e.sha256) return `${name} is not the file that was built`;
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      // not JSON: reported below
    }
    return isAnswer(parsed) && parsed.number === e.number ? null : `${name} doesn't read as answer #${e.number}`;
  };
  // A few at a time: over HTTP this is one request per answer.
  for (let i = 0; i < record.answers.length; i += 16) {
    const found = await Promise.all(record.answers.slice(i, i + 16).map(checkAnswer));
    for (const problem of found) if (problem) problems.push(problem);
  }

  const guesses = await read(GUESSES_NAME);
  if (guesses === null) problems.push(`${GUESSES_NAME} is missing`);
  else if (sha256(guesses) !== record.guesses) problems.push(`${GUESSES_NAME} is not the file that was built`);
  else if (!isMoveNames(JSON.parse(guesses))) problems.push(`${GUESSES_NAME} doesn't read as the valid guesses`);

  const left = record.answers.length - puzzleNumber(day, record.launch);
  if (left < LOW_DAYS) problems.push(`the queue ends on ${dayOfPuzzle(record.answers.length, record.launch)}, ${Math.max(left, 0)} days from now: run npm run answers`);
  return problems;
}
