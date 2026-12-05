// The answer queue (scripts/queue.ts): what is an answer, the order answers are played in, and
// what a rebuild may and may not change.
import { describe, expect, it } from 'vitest';
import { dayOfPuzzle } from '../../src/daily.ts';
import { GUESSES_NAME, RECORD_NAME, answerName, isAnswer } from '../../src/data.ts';
import { isMoveData, type MoveData, type SourceMove } from '../../scripts/moves.ts';
import { AHEAD_DAYS, LEAD_DAYS, LOW_DAYS, boundsOf, buildFolder, checkFolder, extendQueue, fnv1a, groupsOf, isQueueRecord, queueRecordText, sha256, toAnswer, viewOf, type Plan } from '../../scripts/queue.ts';
import { moveData } from '../helpers/fixture.ts';

const EMPTY: Plan = { answers: [] };
/** A group's name whatever move it shows first. */
const key = (moves: readonly string[]): string => [...moves].sort()[0];
const passOf = (queue: Plan, pass: number) => queue.answers.filter((e) => e.pass === pass);

/** A new move, half moon, an answer of its own unless `lookAlikeOf` puts it in that move's group. */
function withMove(from: MoveData, id: string, input: string, lookAlikeOf?: string): MoveData {
  const move: SourceMove = { ...from.moves[0], id, moon: 'half', input, boxes: [[25, 0, -10, 300 + from.moves.length, 0]] };
  const lookAlikes = lookAlikeOf === undefined ? from.lookAlikes : from.lookAlikes.map((set) => (set.includes(lookAlikeOf) ? [...set, id] : set));
  return { ...from, moves: [...from.moves, move], lookAlikes };
}

describe('the answer groups', () => {
  it('are every move that can be an answer, each with the moves that look the same', () => {
    expect(groupsOf(moveData)).toEqual([
      ['akiha:crescent:5A'],
      ['akiha:crescent:5C', 'akiha:full:5C', 'akiha:half:5C'],
      ['akiha:crescent:236A'],
      ['akiha:crescent:214A', 'akiha:crescent:214B', 'akiha:half:214A'],
      ['akiha:crescent:22C', 'akiha:crescent:j.22C'],
      ['akiha:crescent:j.236C', 'akiha:full:j.236C', 'akiha:half:236C'],
      ['akiha:full:236A'],
      ['akiha:full:22X'],
    ]);
  });

  it('put each move in one group, and leave out a move that cannot be an answer', () => {
    const ids = groupsOf(moveData).flat();
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).not.toContain('akiha:full:214C');
    expect(ids).not.toContain('ryougi:crescent:236A/B~236X');
    expect(ids.sort()).toEqual(moveData.moves.filter((m) => m.answerable).map((m) => m.id).sort());
  });
});

describe('a queue built from nothing', () => {
  const queue = extendQueue(EMPTY, moveData, 1);
  const groups = groupsOf(moveData).map(key).sort();

  it('numbers its answers 1, 2, 3… and reaches five years past today in whole passes', () => {
    expect(queue.answers.map((e) => e.number)).toEqual(queue.answers.map((_, i) => i + 1));
    expect(AHEAD_DAYS).toBe(1825);
    expect(queue.answers.length).toBeGreaterThanOrEqual(1 + AHEAD_DAYS);
    expect(queue.answers.length % groups.length).toBe(0);
  });

  it('plays every group once in each pass, so no move comes up twice in a pass, alone or with its group', () => {
    const passes = queue.answers.at(-1)!.pass;
    expect(passes).toBe(queue.answers.length / groups.length);
    for (let pass = 1; pass <= passes; pass++) {
      const entries = passOf(queue, pass);
      expect(entries.map((e) => key(e.moves)).sort()).toEqual(groups);
      const moves = entries.flatMap((e) => e.moves);
      expect(new Set(moves).size).toBe(moves.length);
    }
  });

  it("keeps each group whole, and shows first a move that can be shown, in a group holding one that can't", () => {
    // akiha:half:5C made a move that can't be an answer, in a look-alike group with two that can.
    const data: MoveData = { ...moveData, moves: moveData.moves.map((m) => (m.id === 'akiha:half:5C' ? { ...m, answerable: false } : m)) };
    const whole = groupsOf(data).map((g) => [...g].sort());
    expect(whole).toContainEqual(['akiha:crescent:5C', 'akiha:full:5C', 'akiha:half:5C']);
    const answerable = new Set(data.moves.filter((m) => m.answerable).map((m) => m.id));
    for (const e of extendQueue(EMPTY, data, 1).answers) {
      expect(whole).toContainEqual([...e.moves].sort());
      expect(answerable.has(e.moves[0])).toBe(true);
    }
  });

  it('orders each pass differently, and never opens a pass with the group the last one closed with', () => {
    const order = (pass: number) => passOf(queue, pass).map((e) => key(e.moves)).join(' ');
    expect(order(1)).not.toBe(order(2));
    expect(order(1)).not.toBe(groups.join(' '));
    for (let i = 1; i < queue.answers.length; i++) expect(key(queue.answers[i].moves)).not.toBe(key(queue.answers[i - 1].moves));
  });

  it('shows a group by different moves in different passes', () => {
    const shown = new Set(queue.answers.filter((e) => key(e.moves) === 'akiha:crescent:5C').map((e) => e.moves[0]));
    expect(shown.size).toBeGreaterThan(1);
  });

  it('is the same every time it is built from the same things', () => {
    expect(extendQueue(EMPTY, moveData, 1)).toEqual(queue);
    expect(extendQueue(EMPTY, structuredClone(moveData), 1)).toEqual(queue);
    // The order of the move data doesn't decide the order of play.
    const reversed = { ...moveData, moves: [...moveData.moves].reverse() };
    expect(extendQueue(EMPTY, reversed, 1).answers.map((e) => key(e.moves))).toEqual(queue.answers.map((e) => key(e.moves)));
  });
});

describe('a queue rebuilt later', () => {
  const first = extendQueue(EMPTY, moveData, 1);

  it('changes nothing already in it when the move data is the same, and reaches further', () => {
    for (const today of [1, 2, 9, 40, 200]) {
      const again = extendQueue(first, moveData, today);
      expect(again.answers.slice(0, first.answers.length)).toEqual(first.answers);
      expect(again.answers.length).toBeGreaterThanOrEqual(today + AHEAD_DAYS);
    }
  });

  it('keeps the played answers and the next week exactly as recorded, whatever they are', () => {
    // A record this build would never produce: the same group three times.
    const odd: Plan = { answers: [1, 2, 3].map((number) => ({ number, pass: 1, moves: ['akiha:crescent:5A'] })) };
    const rebuilt = extendQueue(odd, moveData, 3);
    expect(rebuilt.answers.slice(0, 3)).toEqual(odd.answers);
    expect(rebuilt.answers[3].number).toBe(4);
  });

  it('rebuilds what is more than a week ahead', () => {
    const junk: Plan = { answers: Array.from({ length: 30 }, (_, i) => ({ number: i + 1, pass: 1, moves: ['akiha:crescent:5A'] })) };
    const today = 10;
    const rebuilt = extendQueue(junk, moveData, today);
    expect(rebuilt.answers.slice(0, today + LEAD_DAYS)).toEqual(junk.answers.slice(0, today + LEAD_DAYS));
    // 5A was played in this pass, so what follows is the other seven groups, then a new pass.
    const rest = rebuilt.answers.slice(today + LEAD_DAYS, today + LEAD_DAYS + 7);
    expect(rest.every((e) => e.pass === 1 && !e.moves.includes('akiha:crescent:5A'))).toBe(true);
    expect(rebuilt.answers[today + LEAD_DAYS + 7].pass).toBe(2);
  });

  it('keeps nothing before launch while launch is more than a week away', () => {
    const junk: Plan = { answers: [{ number: 1, pass: 1, moves: ['akiha:crescent:5A'] }] };
    expect(extendQueue(junk, moveData, -30)).toEqual(extendQueue(EMPTY, moveData, -30));
    expect(extendQueue(EMPTY, moveData, -30).answers.length).toBeGreaterThanOrEqual(AHEAD_DAYS);
    // Inside the last week before launch, the first answers are already fixed.
    expect(extendQueue(junk, moveData, -3).answers[0]).toEqual(junk.answers[0]);
  });
});

describe('a queue rebuilt after the move data grew', () => {
  const today = 2;
  const first = extendQueue(EMPTY, moveData, 1);
  const grown = withMove(withMove(moveData, 'akiha:half:623A', '623A'), 'akiha:half:623B', '623B');
  const added = ['akiha:half:623A', 'akiha:half:623B'];

  it('puts a new group in what is left of the first pass', () => {
    // Three days before launch: answers #1 to #4 are fixed, #5 to #8 of the first pass are not.
    const frozen = -3 + LEAD_DAYS;
    const rebuilt = extendQueue(extendQueue(EMPTY, moveData, -3), grown, -3);
    expect(rebuilt.answers.slice(0, frozen)).toEqual(first.answers.slice(0, frozen));
    const pass1 = passOf(rebuilt, 1).map((e) => key(e.moves));
    // Every group is in the pass once, the two new ones among them, after the fixed answers.
    expect(pass1).toHaveLength(10);
    expect(new Set(pass1).size).toBe(10);
    expect(pass1.slice(frozen)).toEqual(expect.arrayContaining(added));
    // The groups that were upcoming keep their order among themselves.
    const were = passOf(first, 1).slice(frozen).map((e) => key(e.moves));
    expect(pass1.slice(frozen).filter((k) => were.includes(k))).toEqual(were);
  });

  it('plays a new group before any more repeats once every other group has been played', () => {
    // Day 2 of 8 groups: the whole first pass and one answer of the second (#9) are fixed.
    const frozen = today + LEAD_DAYS;
    const rebuilt = extendQueue(first, grown, today);
    expect(rebuilt.answers.slice(0, frozen)).toEqual(first.answers.slice(0, frozen));
    expect(rebuilt.answers.slice(frozen, frozen + 2).map((e) => key(e.moves)).sort()).toEqual(added);
    // The second pass then plays the rest, each group once, the new ones included.
    const pass2 = passOf(rebuilt, 2).map((e) => key(e.moves));
    expect(pass2).toHaveLength(10);
    expect(new Set(pass2).size).toBe(10);
    // Rebuilding again changes nothing.
    expect(extendQueue(rebuilt, grown, today)).toEqual(rebuilt);
    expect(extendQueue(rebuilt, grown, today + 30).answers.slice(0, rebuilt.answers.length)).toEqual(rebuilt.answers);
  });

  it('does not play a new move again in the pass that already played its group', () => {
    // Three days before launch, #1 to #4 are fixed; the new move looks the same as #1's.
    const played = first.answers[0].moves[0];
    const lookAlike = withMove(moveData, 'akiha:half:99Z', '99Z', played);
    const rebuilt = extendQueue(extendQueue(EMPTY, moveData, -3), lookAlike, -3);
    const pass1 = passOf(rebuilt, 1);
    expect(pass1).toHaveLength(8);
    expect(pass1.flatMap((e) => e.moves)).not.toContain('akiha:half:99Z');
    // It is part of that group from the next pass on.
    expect(passOf(rebuilt, 2).find((e) => e.moves.includes(played))!.moves).toContain('akiha:half:99Z');
  });
});

describe('a queue that cannot be built', () => {
  it('says so when no move can be an answer', () => {
    const none = { ...moveData, moves: moveData.moves.map((m) => ({ ...m, answerable: false })) };
    expect(() => extendQueue(EMPTY, none, 1)).toThrow('no move that can be an answer');
  });
});

describe('the record and the move data, checked before a build', () => {
  it('takes a record with a launch day, checksums, and answers numbered 1, 2, 3…', () => {
    const sha = sha256('x');
    const entry = { number: 1, pass: 1, moves: ['akiha:crescent:5A'], sha256: sha };
    const record = { launch: '2026-12-10', guesses: sha, answers: [entry] };
    expect(isQueueRecord(record)).toBe(true);
    expect(isQueueRecord({ ...record, answers: [] })).toBe(true);
    for (const bad of [
      null,
      [],
      {},
      { answers: [entry] },
      { ...record, launch: '2026-02-30' },
      { ...record, guesses: 'abc' },
      { ...record, answers: [{ ...entry, number: 2 }] },
      { ...record, answers: [entry, { ...entry, number: 3 }] },
      { ...record, answers: [{ ...entry, pass: 0 }] },
      { ...record, answers: [{ ...entry, moves: [] }] },
      { ...record, answers: [{ ...entry, moves: [1] }] },
      { ...record, answers: [{ ...entry, sha256: undefined }] },
      { ...record, answers: [{ ...entry, sha256: sha.toUpperCase() }] },
    ])
      expect(isQueueRecord(bad), JSON.stringify(bad)).toBe(false);
  });

  it('takes move data with moves, look-alike groups and move names', () => {
    expect(isMoveData(moveData)).toBe(true);
    for (const bad of [null, {}, { ...moveData, lookAlikes: undefined }, { ...moveData, lookAlikes: [[1]] }, { ...moveData, moveNames: null }, { ...moveData, moveNames: { Akiha_Tohno: { crescent: [[]] } } }, { ...moveData, moves: [{ id: 'x' }] }, { ...moveData, moves: [{ ...moveData.moves[0], moon: 'new' }] }])
      expect(isMoveData(bad)).toBe(false);
  });
});

describe('an answer file', () => {
  const entry = { number: 17, pass: 1, moves: ['akiha:half:214A', 'akiha:crescent:214A', 'akiha:crescent:214B'] };
  const answer = toAnswer(entry, moveData);

  it("holds the number, the group's moves spelled out, the first one's still and the view", () => {
    expect(isAnswer(answer)).toBe(true);
    expect(answer.number).toBe(17);
    expect(answer.moves).toEqual([
      { character: 'Akiha_Tohno', moon: 'half', input: '214A', alts: [], image: null },
      { character: 'Akiha_Tohno', moon: 'crescent', input: '214A', alts: [], image: null },
      { character: 'Akiha_Tohno', moon: 'crescent', input: '214B', alts: [], image: null },
    ]);
    expect(answer.boxes).toEqual(moveData.moves.find((m) => m.id === 'akiha:half:214A')!.boxes);
    expect(answer.view).toEqual(viewOf(moveData));
  });

  it('holds nothing else: no ids, and no other answer', () => {
    expect(Object.keys(answer).sort()).toEqual(['boxes', 'moves', 'number', 'view']);
    expect(JSON.stringify(answer)).not.toContain('akiha:');
  });

  it('cannot be written for a move the move data does not have', () => {
    expect(() => toAnswer({ number: 4, pass: 1, moves: ['akiha:half:nope'] }, moveData)).toThrow('answer #4: the move data has no move akiha:half:nope');
  });
});

describe('the view', () => {
  it('is the union of every box of every move that can be an answer, and the origin', () => {
    expect(boundsOf([])).toEqual({ x1: 0, y1: 0, x2: 0, y2: 0 });
    expect(boundsOf(moveData.moves)).toEqual({ x1: -10, y1: -95, x2: 200, y2: 0 });
    // The move that is never an answer reaches to 200; the answers reach to 180 (Full 22X).
    expect(viewOf(moveData)).toEqual({ x1: -10, y1: -95, x2: 180, y2: 0 });
    // Corners in either order.
    expect(boundsOf([{ boxes: [[25, 30, 10, -40, -5]] }])).toEqual({ x1: -40, y1: -5, x2: 30, y2: 10 });
  });
});

describe('the hash the order comes from', () => {
  it('is FNV-1a, 32 bits', () => {
    expect(fnv1a('')).toBe(0x811c9dc5);
    expect(fnv1a('a')).toBe(0xe40c292c);
    expect(fnv1a('foobar')).toBe(0xbf9cf968);
  });
});

/** A data folder in memory: name → text. */
class Folder {
  files = new Map<string, string>();
  read = (name: string): string | null => this.files.get(name) ?? null;
  readAsync = async (name: string): Promise<string | null> => this.read(name);
  /** Runs a build on `day` and writes what it says to write, as the script does. */
  build(moveData: MoveData, launch: string, day: string) {
    const recordText = this.read(RECORD_NAME);
    const built = buildFolder(recordText === null ? null : JSON.parse(recordText), moveData, launch, day, this.read);
    for (const [name, text] of built.write) this.files.set(name, text);
    this.files.set(RECORD_NAME, queueRecordText(built.record));
    return built;
  }
}

const LAUNCH = '2026-12-10';

describe('building the data folder', () => {
  it('writes an answer file for every answer, the valid guesses, and a record with their checksums', () => {
    const folder = new Folder();
    const { record, write, kept } = folder.build(moveData, LAUNCH, LAUNCH);
    expect(kept).toBe(0);
    expect(isQueueRecord(record)).toBe(true);
    expect(record.launch).toBe(LAUNCH);
    expect(write.size).toBe(record.answers.length + 1);
    for (const e of record.answers) {
      const text = folder.read(answerName(e.number))!;
      expect(sha256(text)).toBe(e.sha256);
      expect(JSON.parse(text)).toEqual(toAnswer(e, moveData));
    }
    expect(JSON.parse(folder.read(GUESSES_NAME)!)).toEqual(moveData.moveNames);
    expect(sha256(folder.read(GUESSES_NAME)!)).toBe(record.guesses);
  });

  it('records the queue one answer per line, and reads its own record back', () => {
    const folder = new Folder();
    const { record } = folder.build(moveData, LAUNCH, LAUNCH);
    const text = folder.read(RECORD_NAME)!;
    expect(JSON.parse(text)).toEqual(record);
    expect(text.split('\n')).toHaveLength(record.answers.length + 3);
  });

  it('keeps the played answers and the next week as recorded when run again, and writes nothing over them', () => {
    const folder = new Folder();
    const first = folder.build(moveData, LAUNCH, LAUNCH);
    const again = folder.build(moveData, LAUNCH, '2026-12-12'); // puzzle #3
    expect(again.kept).toBe(3 + LEAD_DAYS);
    expect(again.record.answers.slice(0, first.record.answers.length)).toEqual(first.record.answers);
    for (let n = 1; n <= again.kept; n++) expect(again.write.has(answerName(n))).toBe(false);
  });

  it("never rewrites the answer a player a day ahead of UTC plays: the build counts today in UTC, and the lead covers tomorrow", () => {
    expect(LEAD_DAYS).toBeGreaterThanOrEqual(1);
    const folder = new Folder();
    folder.build(moveData, LAUNCH, LAUNCH);
    // At UTC+14 it is already 2026-12-13 (#4) while the build's UTC day is 2026-12-12 (#3).
    const ahead = folder.read(answerName(4));
    const grown = withMove(moveData, 'akiha:half:623A', '623A');
    const again = folder.build(grown, LAUNCH, '2026-12-12');
    expect(again.write.has(answerName(4))).toBe(false);
    expect(folder.read(answerName(4))).toBe(ahead);
  });

  it('keeps a played answer exactly as it was when the move data has grown since', () => {
    const folder = new Folder();
    folder.build(moveData, LAUNCH, LAUNCH);
    const before = folder.read(answerName(1));
    // A new move with a bigger box changes the view every newly written answer gets.
    const grown = withMove(moveData, 'akiha:half:623A', '623A');
    const again = folder.build(grown, LAUNCH, '2026-12-12');
    expect(folder.read(answerName(1))).toBe(before);
    expect(JSON.parse(folder.read(answerName(again.kept + 1))!).view).not.toEqual(JSON.parse(before!).view);
  });

  it('stops, writing nothing, when a played answer\'s file has changed or is missing', () => {
    const folder = new Folder();
    folder.build(moveData, LAUNCH, LAUNCH);
    const snapshot = new Map(folder.files);

    folder.files.set(answerName(2), folder.read(answerName(2))!.replace('"number":2', '"number": 2'));
    expect(() => folder.build(moveData, LAUNCH, '2026-12-12')).toThrow('answers/2.json (2026-12-11) is not the file the record says was built');

    folder.files = new Map(snapshot);
    folder.files.delete(answerName(3));
    expect(() => folder.build(moveData, LAUNCH, '2026-12-12')).toThrow('answer #3 (2026-12-12) is in the record but answers/3.json is missing');
    expect(folder.read(RECORD_NAME)).toBe(snapshot.get(RECORD_NAME));
  });

  it('rebuilds an upcoming answer that was changed or lost, since nobody has played it', () => {
    const folder = new Folder();
    const first = folder.build(moveData, LAUNCH, LAUNCH);
    const far = answerName(1 + LEAD_DAYS + 5);
    const was = folder.read(far);
    folder.files.delete(far);
    expect(folder.build(moveData, LAUNCH, LAUNCH).record).toEqual(first.record);
    expect(folder.read(far)).toBe(was);
  });

  it("refuses a launch day that isn't the record's once answers are fixed, and starts again when none is", () => {
    const folder = new Folder();
    folder.build(moveData, LAUNCH, '2026-12-01'); // nine days before launch: nothing fixed
    expect(folder.build(moveData, '2026-12-20', '2026-12-01').record.launch).toBe('2026-12-20');

    const live = new Folder();
    live.build(moveData, LAUNCH, '2026-12-12');
    expect(() => live.build(moveData, '2026-12-11', '2026-12-12')).toThrow("the record was built for launch day 2026-12-10, but the code's launch day is 2026-12-11");
    // Inside the last week before launch the first answers are fixed too.
    const soon = new Folder();
    soon.build(moveData, LAUNCH, '2026-12-08');
    expect(() => soon.build(moveData, '2026-12-25', '2026-12-08')).toThrow('renumber');
  });
});

describe('checking a copy of the data folder', () => {
  const built = () => {
    const folder = new Folder();
    const { record } = folder.build(moveData, LAUNCH, LAUNCH);
    return { folder, record };
  };

  it('passes an untouched folder', async () => {
    const { folder, record } = built();
    expect(await checkFolder(record, LAUNCH, LAUNCH, folder.readAsync)).toEqual([]);
  });

  it('names every file that is missing or is not the one that was built', async () => {
    const { folder, record } = built();
    folder.files.delete(answerName(4));
    folder.files.set(answerName(9), folder.read(answerName(8))!);
    folder.files.set(answerName(40), '<!doctype html><title>Home</title>');
    folder.files.set(GUESSES_NAME, '{}');
    expect(await checkFolder(record, LAUNCH, LAUNCH, folder.readAsync)).toEqual([
      'answers/4.json is missing',
      'answers/9.json is not the file that was built',
      'answers/40.json is not the file that was built',
      'guesses.json is not the file that was built',
    ]);
    folder.files.delete(GUESSES_NAME);
    expect(await checkFolder(record, LAUNCH, LAUNCH, folder.readAsync)).toContain('guesses.json is missing');
  });

  it("says so when the code's launch day is not the record's", async () => {
    const { folder, record } = built();
    expect(await checkFolder(record, '2026-12-11', LAUNCH, folder.readAsync)).toEqual(["the record's launch day is 2026-12-10, the code's is 2026-12-11"]);
  });

  it('says so when the queue is about to run out', async () => {
    const { folder, record } = built();
    const last = record.answers.length;
    const day = (number: number) => dayOfPuzzle(number, LAUNCH);
    expect(await checkFolder(record, LAUNCH, day(last - LOW_DAYS), folder.readAsync)).toEqual([]);
    expect(await checkFolder(record, LAUNCH, day(last - LOW_DAYS + 1), folder.readAsync)).toEqual([`the queue ends on ${day(last)}, ${LOW_DAYS - 1} days from now: run npm run answers`]);
    expect((await checkFolder(record, LAUNCH, day(last + 5), folder.readAsync))[0]).toContain('0 days from now');
  });
});
