// What must hold for the real move data (CODLE_MOVE_DATA, written by `npm run match`) and for the
// queue built from it: `npm run test:data`. Not part of `npm run check`: the file is derived from
// the game's files and the wiki's images, so CI doesn't have it. A character and a moon are read
// from a move, never out of its id.
import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '../../src/bot.ts';
import { isAnswer, isMoveNames } from '../../src/data.ts';
import { isAttack, isHurt } from '../../src/stage.ts';
import { lastButton } from '../../src/steps.ts';
import { readMoveData } from '../../scripts/folder.ts';
import { OMITTED_BY_RULING } from '../../scripts/omitted-by-ruling.ts';
import { extendQueue, groupsOf, toAnswer, viewOf } from '../../scripts/queue.ts';

const moveData = readMoveData();
const groups = groupsOf(moveData);
const answers = moveData.moves.filter((m) => m.answerable);
const byId = new Map(moveData.moves.map((m) => [m.id, m]));

describe('the real move data', () => {
  it('has move names for every character a guess can name, and no other', () => {
    expect(isMoveNames(moveData.moveNames)).toBe(true);
    expect(CHARACTERS.map((c) => c.path).sort()).toEqual(Object.keys(moveData.moveNames).sort());
  });

  // The counts `npm run match` printed on 2026-12-05. A new run that changes them is a change to
  // what the game plays: update them on purpose, never to make this pass.
  it('has 3,550 moves, 1,378 of them answers, in 662 groups', () => {
    expect(moveData.moves).toHaveLength(3550);
    expect(answers).toHaveLength(1378);
    expect(groups).toHaveLength(662);
  });

  it("shows a hurt box and an attack box on every answer's still", () => {
    for (const m of answers) {
      expect(m.boxes.some(([slot]) => isHurt(slot)), m.id).toBe(true);
      expect(m.boxes.some(([slot]) => isAttack(slot)), m.id).toBe(true);
    }
  });

  it('has no move omitted by ruling among the answers; each is in the data, matched, its boxes kept', () => {
    expect(OMITTED_BY_RULING).toHaveLength(28);
    for (const { id } of OMITTED_BY_RULING) {
      const m = byId.get(id);
      expect(m, id).toBeDefined();
      expect(m!.answerable, id).toBe(false);
      expect(m!.boxes.length, id).toBeGreaterThan(0);
    }
  });

  // Any answer can be the move shown in some pass (scripts/queue.ts passOrder). These are the ones
  // whose last button doesn't read (src/steps.ts lastButton): never yellow by their last button.
  it("reads the last button of every answer's input but these five", () => {
    expect(answers.filter((m) => lastButton(m.input) === null).map((m) => m.id)).toEqual([
      'arc:crescent:j.B1',
      'kohaku:crescent:63214Grab',
      'kishima:full:5[C]~2',
      'hisui:crescent:Kj.214(Hisui)#2',
      'hisui:crescent:Kj.214(Hisui)#3',
    ]);
  });

  it('has an answer for every one of the 31 characters a guess can name', () => {
    expect(CHARACTERS).toHaveLength(31);
    for (const c of CHARACTERS) expect(answers.some((m) => m.character === c.path), c.name).toBe(true);
  });
});

describe('the queue built from the real move data', () => {
  const queue = extendQueue({ answers: [] }, moveData, 1);
  const view = viewOf(moveData);

  it('plays every group once in its first pass, and every answer at most once', () => {
    const first = queue.answers.filter((e) => e.pass === 1);
    expect(first).toHaveLength(groups.length);
    expect(first.map((e) => [...e.moves].sort().join(' ')).sort()).toEqual(groups.map((g) => [...g].sort().join(' ')).sort());
    const played = first.flatMap((e) => e.moves);
    expect(new Set(played).size).toBe(played.length);
    expect(answers.every((m) => played.includes(m.id))).toBe(true);
  });

  it("gives each day of two passes an answer file the page can read, showing an answer's still, never an omitted look-alike's", () => {
    const days = queue.answers.filter((e) => e.pass <= 2);
    expect(days).toHaveLength(2 * groups.length);
    for (const entry of days) {
      const shown = byId.get(entry.moves[0])!;
      expect(shown.answerable, `#${entry.number}`).toBe(true);
      const answer = toAnswer(entry, moveData, view);
      expect(isAnswer(answer), `#${entry.number}`).toBe(true);
      expect(answer.boxes, `#${entry.number}`).toEqual(shown.boxes);
    }
  });
});
