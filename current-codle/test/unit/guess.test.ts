import { describe, expect, it } from 'vitest';
import { CHARACTERS, characterName, formatMoveInput, movesNamed } from '../../src/bot.ts';
import type { MoveNames } from '../../src/data.ts';
import { openDay, storageKey } from '../../src/game.ts';
import { grade, guessOf, isGuess, matched, moveMark, type Guess, type MoveMark } from '../../src/guess.ts';
import { buttonsFit, lastButton, stepsOf } from '../../src/steps.ts';
import { answerFor, names } from '../helpers/fixture.ts';

const akiha = (moon: Guess['moon'], typed: string): Guess => ({ moon, character: 'Akiha_Tohno', move: typed });
const GREEN = ['green', 'green', 'green'];
/** A graded guess's marks, one per field. */
const gradeMarks = (...args: Parameters<typeof grade>) => grade(...args).marks;

describe('a move read as the frame data bot reads it', () => {
  it('is formatted as format_move_input formats it (checked against the bot: 236a, j236c, J.236c, jc)', () => {
    expect(formatMoveInput('236a')).toBe('236A');
    expect(formatMoveInput('j236c')).toBe('j.236C');
    expect(formatMoveInput('J.236c')).toBe('j.236C');
    expect(formatMoveInput('jc')).toBe('j.C');
    expect(formatMoveInput('  5b ')).toBe('5B');
    expect(formatMoveInput('')).toBe('');
  });

  it('names a move by its input or one of its alts, ignoring case, as /framedata matches', () => {
    const crescent = names.Akiha_Tohno.crescent!;
    expect(movesNamed('2bb', crescent)).toEqual(['2B~2B']);
    expect(movesNamed('2B~2B', crescent)).toEqual(['2B~2B']);
    expect(movesNamed('j236c', crescent)).toEqual(['j.236C']);
    expect(movesNamed('5Z', crescent)).toEqual([]);
    // Several moves can share a name, as in the bot.
    expect(movesNamed('x', [['22A', 'X'], ['22B', 'x'], ['5A']])).toEqual(['22A', '22B']);
  });

  it("lists the bot's 31 characters, once each, with no Dust of Osiris", () => {
    expect(CHARACTERS).toHaveLength(31);
    expect(new Set(CHARACTERS.map((c) => c.path)).size).toBe(31);
    expect(new Set(CHARACTERS.map((c) => c.name)).size).toBe(31);
    expect(CHARACTERS.some((c) => /osiris/i.test(c.name + c.path))).toBe(false);
    expect(characterName('Akiha_Tohno')).toBe('Akiha');
    // A character the list doesn't have is shown by its frame data name.
    expect(characterName('Nobody')).toBe('Nobody');
  });
});

describe('a guess as the form takes it', () => {
  it('is formatted and taken when the frame data has the move for that moon and character', () => {
    expect(guessOf('crescent', 'Akiha_Tohno', 'j236c', names)).toEqual(akiha('crescent', 'j.236C'));
    // An alt: Full 22X is also 22A.
    expect(guessOf('full', 'Akiha_Tohno', '22a', names)).toEqual(akiha('full', '22A'));
  });

  it('is refused otherwise', () => {
    expect(guessOf('crescent', 'Akiha_Tohno', '', names)).toBeNull();
    expect(guessOf('crescent', 'Akiha_Tohno', '5Z', names)).toBeNull();
    // Full Akiha has no 63214C; Crescent does.
    expect(guessOf('full', 'Akiha_Tohno', '63214C', names)).toBeNull();
    expect(guessOf('crescent', 'Akiha_Tohno', '63214C', names)).not.toBeNull();
    expect(guessOf('crescent', 'Nobody', '5A', names)).toBeNull();
    // A character the frame data has, in a moon the data doesn't have for it.
    expect(guessOf('half', 'Aoko_Aozaki', '5A', names)).toBeNull();
  });
});

describe('grading', () => {
  const answer = answerFor('akiha:crescent:236A');

  it('marks moon, character and move green or red', () => {
    expect(gradeMarks(akiha('crescent', '236A'), answer, names)).toEqual(GREEN);
    expect(gradeMarks(akiha('full', '236B'), answer, names)).toEqual(['red', 'green', 'red']);
    expect(gradeMarks(akiha('full', '214B'), answer, names)).toEqual(['red', 'green', 'red']);
  });

  it("greens the move when it names the answer's move, whoever was guessed", () => {
    expect(gradeMarks({ ...akiha('crescent', '236A'), character: 'Aoko_Aozaki' }, answer, names)).toEqual(['green', 'red', 'green']);
  });

  it("counts a guess by one of the answer's alts as the answer", () => {
    expect(gradeMarks(akiha('full', '22B'), answerFor('akiha:full:22X'), names)).toEqual(GREEN);
  });

  it('counts any move of the group as the answer: the same input in another moon', () => {
    const fiveC = answerFor('akiha:crescent:5C');
    expect(gradeMarks(akiha('crescent', '5C'), fiveC, names)).toEqual(GREEN);
    expect(gradeMarks(akiha('full', '5C'), fiveC, names)).toEqual(GREEN);
    expect(gradeMarks(akiha('half', '5C'), fiveC, names)).toEqual(GREEN);
  });

  it('counts any move of the group as the answer: a different input', () => {
    // A different button, in the same moon and across moons.
    expect(gradeMarks(akiha('crescent', '214B'), answerFor('akiha:crescent:214A'), names)).toEqual(GREEN);
    expect(gradeMarks(akiha('half', '214A'), answerFor('akiha:crescent:214B'), names)).toEqual(GREEN);
    // Ground and air.
    expect(gradeMarks(akiha('crescent', 'j.22C'), answerFor('akiha:crescent:22C'), names)).toEqual(GREEN);
    // A different input in a different moon.
    expect(gradeMarks(akiha('crescent', 'j.236C'), answerFor('akiha:half:236C'), names)).toEqual(GREEN);
  });

  it('does not count a move outside the group, whatever it shares with the answer', () => {
    // The same input in another moon, a different still.
    expect(answer.moves).toHaveLength(1);
    expect(gradeMarks(akiha('full', '236A'), answer, names)).toEqual(['red', 'green', 'green']);
    // Half has a 214B in the frame data, but only Half 214A is in the group: 214B is right for Crescent.
    expect(gradeMarks(akiha('half', '214B'), answerFor('akiha:crescent:214A'), names)).toEqual(['red', 'green', 'green']);
  });

  it('marks the moon right when a move of the group is in it, whichever move is shown', () => {
    // The same group, shown as Half 214A or as Crescent 214A.
    expect(gradeMarks(akiha('half', '236C'), answerFor('akiha:half:214A'), names)).toEqual(['green', 'green', 'red']);
    expect(gradeMarks(akiha('half', '236C'), answerFor('akiha:crescent:214A'), names)).toEqual(['green', 'green', 'red']);
    // No move of the group is Full.
    expect(gradeMarks(akiha('full', '236B'), answerFor('akiha:crescent:214A'), names)).toEqual(['red', 'green', 'yellow']);
  });
});

describe('stored guesses', () => {
  it('read back only when every field is there', () => {
    expect(isGuess(akiha('half', 'j.236C'))).toBe(true);
    const old = { character: 'akiha', moon: 'crescent', jump: false, direction: '5', button: 'A' };
    for (const bad of [null, 'x', {}, old, { ...akiha('half', '5A'), moon: 'new' }, akiha('half', ''), { ...akiha('half', '5A'), character: '' }])
      expect(isGuess(bad)).toBe(false);
  });
});

/** A move mark as moveMark returns it. */
const yellow = (firstStep: string, lastButton: string): MoveMark => ({ mark: 'yellow', firstStep, lastButton });
const RED: MoveMark = { mark: 'red', firstStep: '', lastButton: '' };
const GREEN_MOVE: MoveMark = { mark: 'green', firstStep: '', lastButton: '' };
const ryougiGuess = (typed: string): Guess => ({ moon: 'crescent', character: 'Shiki_Ryougi', move: typed });

describe('yellow: the first step right', () => {
  // The answer: C-Ryougi 236A/B~236X, with its alts from the frame data.
  const [input, ...alts] = names.Shiki_Ryougi.crescent!.find(([first]) => first === '236A/B~236X')!;
  const ryougi = { input, alts };
  const mark = (typed: string, answer = ryougi) => moveMark(ryougiGuess(typed), answer, names);

  it('reads a move as steps, with or without ~, and refuses notation it does not cover', () => {
    expect(stepsOf('236A/B~236X')).toEqual([
      { direction: '236', buttons: ['A', 'B'] },
      { direction: '236', buttons: ['X'] },
    ]);
    expect(stepsOf('236A214A')).toEqual([
      { direction: '236', buttons: ['A'] },
      { direction: '214', buttons: ['A'] },
    ]);
    expect(stepsOf('j.22A~j.22X')).toEqual([
      { direction: 'j.22', buttons: ['A'] },
      { direction: 'j.22', buttons: ['X'] },
    ]);
    for (const other of ['5[C]', '22]X[ (Lv 1)', '5C (Laser)', '']) expect(stepsOf(other)).toBeNull();
  });

  it('marks the worked examples', () => {
    for (const right of ['236A~236A', '236B~236B', '236A~236B', '236A~236X', '236a~236c']) expect(mark(right)).toEqual(GREEN_MOVE);
    // 236A~214A (it names 236A/B~214X): its typed last button A fits the answer's X too, and A is shown.
    expect(mark('236A~214A')).toEqual(yellow('236A', 'A'));
    expect(matched(mark('236A~214A'))).toBe('236A, A');
    // A real C-Ryougi move: an alt of ~214X/D (Ender), whose last button X/D doesn't fit X (D isn't one X stands for).
    expect(mark('236B~214D')).toEqual(yellow('236B', ''));
  });

  it('greens a guess that fits step for step even when the alts do not spell it', () => {
    expect(mark('236A~236C', { input: '236A/B~236X', alts: [] }).mark).toBe('green');
  });

  it("doesn't let a typed X stand for the answer's buttons", () => {
    // Its first step's X doesn't stand for A/B; its last X fits the answer's last X.
    expect(mark('236X~236X')).toEqual(yellow('', 'X'));
    expect(mark('236X', { input: '236A', alts: [] })).toEqual(RED);
    // An X typed where the answer has an X is fine.
    expect(mark('236B~236X')).toEqual(GREEN_MOVE);
  });

  it('never has a first step right against notation that does not read as steps (only, now, a last button)', () => {
    expect(moveMark(akiha('crescent', '5C'), { input: '5[C]', alts: [] }, names)).toEqual(yellow('', 'C'));
    expect(moveMark(akiha('crescent', '5A'), { input: '5[C]', alts: [] }, names)).toEqual(RED);
  });

  it('marks the move yellow in a real guess: a longer move starting with the answer', () => {
    const g: Guess = { moon: 'crescent', character: 'Shiki_Ryougi', move: '236A~214A' };
    expect(guessOf(g.moon, g.character, '236a~214a', names)).toEqual(g);
    expect(gradeMarks(g, answerFor('akiha:crescent:236A'), names)).toEqual(['green', 'red', 'yellow']);
  });
});

describe('yellow: the last button right (5B against 2B)', () => {
  const two = (input: string) => ({ input, alts: [] });

  it('5B against 2B is yellow and shows B; 2A is red; 2B is green', () => {
    expect(moveMark(akiha('crescent', '5B'), two('2B'), names)).toEqual(yellow('', 'B'));
    expect(matched(moveMark(akiha('crescent', '5B'), two('2B'), names))).toBe('B');
    expect(moveMark(akiha('crescent', '2A'), two('2B'), names)).toEqual(RED);
    expect(moveMark(akiha('crescent', '2B'), two('2B'), names)).toEqual(GREEN_MOVE);
  });

  it('reads a held or bracketed button as its letter, and leaves a note after the input out', () => {
    expect(lastButton('5[C]')).toEqual(['C']);
    expect(lastButton('2{B}')).toEqual(['B']);
    expect(lastButton('236A/B~236[A/B]')).toEqual(['A', 'B']);
    expect(lastButton('~236C (Ender)')).toEqual(['C']);
    expect(lastButton('236C~236C (1)')).toEqual(['C']);
    expect(lastButton('236A/B~236A(1)')).toEqual(['A']);
    expect(lastButton('623[C] (3rd Flash)(Close)')).toEqual(['C']);
    expect(lastButton('~214X/D (Ender)')).toEqual(['X', 'D']);
    expect(lastButton('2C/[C](Hit)~2C')).toEqual(['C']);
    expect(lastButton('j.236C')).toEqual(['C']);
    expect(moveMark(akiha('crescent', '5B'), two('2{B}'), names)).toEqual(yellow('', 'B'));
    expect(moveMark(akiha('crescent', '5C'), two('~236C (Ender)'), names)).toEqual(yellow('', 'C'));
  });

  it('reads a set listed with slashes as the set: never a button after a slash on its own, held buttons each once', () => {
    // A button after a slash belongs to the set before it: B/C here comes after another capital, as 5BC's C does.
    expect(lastButton('214BAB/C')).toBeNull();
    expect(lastButton('5BC')).toBeNull();
    expect(lastButton('214B~4B/C')).toEqual(['B', 'C']);
    // Held buttons listed with slashes.
    expect(lastButton('[A]/[B]')).toEqual(['A', 'B']);
    expect(lastButton('j.214A/B/[A]/[B]')).toEqual(['A', 'B']);
    expect(lastButton('j.214A~214B/B')).toEqual(['B']);
    // As they were.
    expect(lastButton('5[C]')).toEqual(['C']);
    expect(lastButton('2{B}')).toEqual(['B']);
    expect(lastButton('236A/B~236[A/B]')).toEqual(['A', 'B']);
    expect(lastButton('~236C (Ender)')).toEqual(['C']);
    expect(lastButton('j.B1')).toBeNull();
  });

  it('cannot read some inputs, and those are never yellow by it', () => {
    for (const unread of ['Kj.214(Hisui)', '22]X[ (Lv 1)', 'j.B1', '5[C]~2', '63214Grab', '214A Brown', '5BC', 'K22X~[A])', ''])
      expect(lastButton(unread), unread).toBeNull();
    expect(moveMark(akiha('crescent', '5A'), two('Kj.214(Hisui)'), names)).toEqual(RED);
    const odd: MoveNames = { Akiha_Tohno: { crescent: [['22]X[ (Lv 1)', 'Lv1']] } };
    expect(moveMark(akiha('crescent', 'Lv1'), two('5X'), odd)).toEqual(RED);
  });

  it("fits as buttonsFit says: an answer X allows A, B, C or X; a guessed X fits only an answer X; A/B allows either", () => {
    expect(buttonsFit(['C'], ['X'])).toBe(true);
    expect(buttonsFit(['X'], ['X'])).toBe(true);
    expect(buttonsFit(['X'], ['A'])).toBe(false);
    expect(buttonsFit(['D'], ['X'])).toBe(false);
    expect(buttonsFit(['B'], ['A', 'B'])).toBe(true);
    expect(buttonsFit(['A', 'B'], ['A'])).toBe(false);
    // An answer X: Full Akiha 22X. 5C is yellow by its C.
    expect(moveMark(akiha('full', '5C'), answerFor('akiha:full:22X').moves[0], names)).toEqual(yellow('', 'C'));
    // The button typed is the one compared: 22A names Full 22X, but the player typed A.
    expect(moveMark(akiha('full', '22A'), two('5A'), names)).toEqual(yellow('', 'A'));
    expect(moveMark(akiha('full', '22A'), two('5X'), names)).toEqual(yellow('', 'A'));
    // A guessed X fits only an answer X.
    expect(moveMark(akiha('full', '22X'), two('5A'), names)).toEqual(RED);
    expect(moveMark(akiha('full', '22X'), two('5X'), names)).toEqual(yellow('', 'X'));
    // A/B in the answer allows either.
    expect(moveMark(akiha('crescent', '214B'), two('236A/B'), names)).toEqual(yellow('', 'B'));
  });

  it('applies to a several-step answer: only the last button right, only the first step, or both', () => {
    const [input, ...alts] = names.Shiki_Ryougi.crescent!.find(([first]) => first === '236A/B~236X')!;
    const ryougi = { input, alts };
    expect(moveMark(ryougiGuess('236C'), ryougi, names)).toEqual(yellow('', 'C'));
    expect(moveMark(ryougiGuess('236B~214D'), ryougi, names)).toEqual(yellow('236B', ''));
    expect(moveMark(ryougiGuess('236A'), ryougi, names)).toEqual(yellow('236A', 'A'));
    expect(matched(moveMark(ryougiGuess('236A'), ryougi, names))).toBe('236A, A');
  });

  it('reads the last button from what was typed when it reads, whatever the inputs it names', () => {
    // 5A here names two inputs that disagree; the typed A is what counts.
    const disagreeing: MoveNames = { Akiha_Tohno: { crescent: [['22A', '5A'], ['22B', '5A']] } };
    expect(moveMark(akiha('crescent', '5A'), two('2A'), disagreeing)).toEqual(yellow('', 'A'));
    expect(moveMark(akiha('crescent', '5A'), two('2B'), disagreeing)).toEqual(RED);
  });

  it('compares a guess typed by a name with no button that reads by the input it names; never yellow when its inputs disagree', () => {
    // 2BB is an alt of 2B~2B; typed, it has no last button that reads (two capitals at its end).
    expect(lastButton('2BB')).toBeNull();
    expect(moveMark(akiha('crescent', '2BB'), two('5B'), names)).toEqual(yellow('', 'B'));
    const several = (inputs: string[]): MoveNames => ({ Akiha_Tohno: { crescent: inputs.map((i) => [i, 'Both']) } });
    expect(moveMark(akiha('crescent', 'Both'), two('5A'), several(['22A', 'j.22A']))).toEqual(yellow('', 'A'));
    expect(moveMark(akiha('crescent', 'Both'), two('5A'), several(['22A', '22B']))).toEqual(RED);
    expect(moveMark(akiha('crescent', 'Both'), two('5A'), several(['22A', '22]X[ (Lv 1)']))).toEqual(RED);
  });

  it('is marked against the move of its group it is closest to', () => {
    // Crescent 214A's group also holds Crescent 214B: 5B is yellow by the B of 214B, though the
    // move shown is 214A, and 5A yellow by 214A.
    const answer = answerFor('akiha:crescent:214A');
    expect(answer.moves.map((m) => m.input)).toContain('214B');
    expect(grade(akiha('crescent', '5B'), answer, names)).toEqual({ marks: ['green', 'green', 'yellow'], move: yellow('', 'B') });
    expect(grade(akiha('crescent', '5A'), answer, names)).toEqual({ marks: ['green', 'green', 'yellow'], move: yellow('', 'A') });
    expect(gradeMarks(akiha('crescent', '5C'), answer, names)).toEqual(['green', 'green', 'red']);
  });

  it("marks right what is right for a move of the group other than the one shown: another character's name for it, another moon", () => {
    const move = (character: string, moon: Guess['moon'], input: string) => ({ character, moon, input, alts: [], image: null });
    const answer = { ...answerFor('akiha:crescent:5A'), moves: [move('Maids', 'crescent', 'Kj.A'), move('Kohaku', 'crescent', 'j.A'), move('Kohaku', 'half', 'j.A')] };
    const air = [['j.A'], ['j.B'], ['5A']];
    const cast: MoveNames = { Maids: { crescent: [['Kj.A'], ['Hj.A']] }, Kohaku: { crescent: air, half: air, full: air }, Neco: { crescent: air, half: air } };
    const guess = (character: string, moon: Guess['moon'], typed: string) => grade(guessOf(moon, character, typed, cast)!, answer, cast);
    // The move shown is the Maids' Kj.A, and j.A is Kohaku's name for it: right, for anyone.
    expect(guess('Neco', 'crescent', 'ja')).toEqual({ marks: ['green', 'red', 'green'], move: GREEN_MOVE });
    expect(guess('Neco', 'half', 'ja').marks).toEqual(['green', 'red', 'green']);
    // Kohaku is right though the Maids are shown; her Full j.A is no move of the group.
    expect(guess('Kohaku', 'full', 'ja').marks).toEqual(['red', 'green', 'green']);
    expect(guess('Kohaku', 'crescent', 'jb').marks).toEqual(['green', 'green', 'red']);
    // As close to the Maids' move as to Kohaku's: the earlier of the group stands.
    expect(guess('Maids', 'crescent', 'Hj.A')).toEqual({ marks: ['green', 'green', 'yellow'], move: yellow('', 'A') });
    expect(guess('Neco', 'crescent', '5a')).toEqual({ marks: ['green', 'red', 'yellow'], move: yellow('', 'A') });
    // Only a move of the group is all green.
    for (const [character, moon, typed] of [['Maids', 'crescent', 'kj.a'], ['Kohaku', 'crescent', 'ja'], ['Kohaku', 'half', 'ja']] as const)
      expect(guess(character, moon, typed)).toEqual({ marks: GREEN, move: GREEN_MOVE });
  });

  it('opens a game saved before this change, and marks it by the rule now', () => {
    const map = new Map<string, string>();
    const store = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
    // Exactly what the page saved before: the guesses as typed, and whether the player gave up.
    map.set(storageKey('2026-12-04'), '{"guesses":[{"moon":"half","character":"Akiha_Tohno","move":"214A"},{"moon":"crescent","character":"Akiha_Tohno","move":"236A"}],"gaveUp":false}');
    const d = openDay(names, '2026-12-04', answerFor('akiha:crescent:236A'), store);
    expect(d.guesses).toHaveLength(2);
    expect(d.rows.map((row) => row.marks)).toEqual([['red', 'green', 'yellow'], GREEN]);
    // The yellow cell shows the part that matched: 214A against 236A, the last button A.
    expect(d.rows.map((row) => matched(row.move))).toEqual(['A', '']);
  });

  it("carries the move's mark and what matched in the graded row, the same judgment moveMark makes", () => {
    const map = new Map<string, string>();
    const store = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
    // What the page saves, before today's build and since: the guesses as typed and the give-up, never the marks.
    const guesses: Guess[] = [ryougiGuess('236A'), ryougiGuess('236B~214D'), ryougiGuess('236C'), ryougiGuess('214D'), ryougiGuess('236A~236B')];
    map.set(storageKey('2026-12-05'), JSON.stringify({ guesses, gaveUp: false }));
    const answer = answerFor('ryougi:crescent:236A/B~236X');
    const d = openDay(names, '2026-12-05', answer, store);
    expect(d.rows.map((row) => row.move)).toEqual(guesses.map((g) => moveMark(g, answer.moves[0], names)));
    expect(d.rows.map((row) => [row.marks[2], matched(row.move)])).toEqual([
      ['yellow', '236A, A'],
      ['yellow', '236B'],
      ['yellow', 'C'],
      ['red', ''],
      ['green', ''],
    ]);
    // All green by the group: the move's mark is green too, with nothing to show.
    const right = grade(akiha('crescent', '236A'), answerFor('akiha:crescent:236A'), names);
    expect(right).toEqual({ marks: GREEN, move: GREEN_MOVE });
  });
});

describe('a move with a follow-up as the answer', () => {
  const answer = answerFor('ryougi:crescent:236A/B~236X');
  const ryougi = (typed: string): Guess => ({ moon: 'crescent', character: 'Shiki_Ryougi', move: typed });

  it('grades guesses against it', () => {
    expect(gradeMarks(ryougi('236A~236B'), answer, names)).toEqual(GREEN);
    expect(gradeMarks(ryougi('236B~236X'), answer, names)).toEqual(GREEN);
    expect(gradeMarks(ryougi('236A~214A'), answer, names)).toEqual(['green', 'green', 'yellow']);
    expect(gradeMarks(ryougi('236C'), answer, names)).toEqual(['green', 'green', 'yellow']);
    // D is not one of the buttons X stands for.
    expect(gradeMarks(ryougi('214D'), answer, names)).toEqual(['green', 'green', 'red']);
    // An alt of ~214X/D (Ender), so it's taken, and its first step fits.
    expect(guessOf('crescent', 'Shiki_Ryougi', '236B~214D', names)).not.toBeNull();
    expect(gradeMarks(ryougi('236B~214D'), answer, names)).toEqual(['green', 'green', 'yellow']);
  });
});
