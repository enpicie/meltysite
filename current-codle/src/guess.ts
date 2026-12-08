// A guess, and how it is graded against the day's answer.
import { formatMoveInput, movesNamed } from './bot.ts';
import { MOONS, type Answer, type AnswerMove, type Moon, type MoveNames } from './data.ts';
import { allStepsFit, buttonsFit, lastButton, stepFits, stepText, stepsOf } from './steps.ts';

export interface Guess {
  moon: Moon;
  /** The frame data's name for the character (`path` in bot.ts). */
  character: string;
  /** The move as typed, formatted the frame data bot's way (`j236c` → `j.236C`). */
  move: string;
}

/** The guessed fields, in the order a row shows them. */
export const FIELDS = ['moon', 'character', 'move'] as const;

/** The frame data's moves `g` names, as the frame data bot would answer it: their inputs. */
const namedInputs = (g: Guess, names: MoveNames): string[] => movesNamed(g.move, names[g.character]?.[g.moon] ?? []);

/** A guess as the form builds it: the move formatted, or null unless it names a move the frame data has. */
export function guessOf(moon: Moon, character: string, typed: string, names: MoveNames): Guess | null {
  const g: Guess = { moon, character, move: formatMoveInput(typed) };
  return g.move !== '' && namedInputs(g, names).length > 0 ? g : null;
}

/** A stored guess read back: every field present and of the right kind. */
export function isGuess(x: unknown): x is Guess {
  const g = x as Partial<Guess> | null;
  return (
    typeof g === 'object' &&
    g !== null &&
    MOONS.includes(g.moon as Moon) &&
    typeof g.character === 'string' &&
    g.character !== '' &&
    typeof g.move === 'string' &&
    g.move !== ''
  );
}

/** How one part of a guess is marked: right, partly right (the move only), wrong. */
export type Mark = 'green' | 'yellow' | 'red';

/**
 * The move part's mark, and for a yellow one what matched, for its cell to show where the check
 * or cross would be: the first step as the guess typed it, the last button, or both.
 */
export interface MoveMark {
  mark: Mark;
  /** The guess's first step as typed (`236A`) when it fits the answer's first step; else ''. */
  firstStep: string;
  /** The guess's last button (`B`, `A/B`) when it fits the answer's last button; else ''. */
  lastButton: string;
}

/** What a yellow cell shows: the first step, the last button, or both (`236A, A`); '' for green and red. */
export const matched = (m: MoveMark): string => [m.firstStep, m.lastButton].filter((part) => part !== '').join(', ');

/**
 * A guess's last button, when it fits the answer's; '' when it doesn't or can't be read. It is read
 * from the move as typed (`22A`: A, though it names Full 22X), and only when that has no last
 * button that reads (a name such as `2BB`) from the inputs the guess names: then every one of them
 * must read, and all the same (never a hint that could be wrong).
 */
function lastButtonFit(typed: string, inputs: readonly string[], answerInput: string): string {
  const wanted = lastButton(answerInput);
  const own = lastButton(typed)?.join('/');
  const read = own ? [own] : inputs.map((input) => lastButton(input)?.join('/') ?? null);
  const [first] = read;
  if (!wanted || !first || read.some((b) => b !== first)) return '';
  return buttonsFit(first.split('/'), wanted) ? first : '';
}

/**
 * The move part, whoever and whichever moon was guessed, against `answer` (one move of the group):
 * - green when the typed move is one of the answer's names (its input or an alt), or fits it step
 *   for step (steps.ts: `236A~236C` fits `236A/B~236X`);
 * - yellow when its first step fits the answer's first step (`236A~214A` against
 *   `236A/B~236X`), or its last button fits the answer's last button, whatever the directions
 *   (`5B` against `2B`, `5C` against `5[C]`);
 * - red otherwise (`2A` against `2B`).
 * `names` gives the moves the guess names (as the frame data bot reads it), whose inputs the last
 * button is read from when the typed move has none that reads (lastButtonFit).
 */
export function moveMark(g: Guess, answer: Pick<AnswerMove, 'input' | 'alts'>, names: MoveNames): MoveMark {
  const none = { firstStep: '', lastButton: '' };
  if (movesNamed(g.move, [[answer.input, ...answer.alts]]).length > 0) return { mark: 'green', ...none };
  const guessed = stepsOf(formatMoveInput(g.move));
  const wanted = stepsOf(answer.input);
  if (guessed && wanted && allStepsFit(guessed, wanted)) return { mark: 'green', ...none };
  const firstStep = guessed && wanted && stepFits(guessed[0], wanted[0]) ? stepText(guessed[0]) : '';
  const button = lastButtonFit(formatMoveInput(g.move), namedInputs(g, names), answer.input);
  return { mark: firstStep || button ? 'yellow' : 'red', firstStep, lastButton: button };
}

/** A graded guess: one mark per field, in FIELDS order, and the move's mark with what matched (its cell shows that when yellow). */
export interface Row {
  marks: Mark[];
  move: MoveMark;
}

/** What a mark adds to how close a row is: a yellow is half a green. */
const WORTH: Record<Mark, number> = { green: 2, yellow: 1, red: 0 };
const closeness = (row: Row): number => row.marks.reduce((sum, mark) => sum + WORTH[mark], 0);

/**
 * A guess graded. A guess naming any move of the answer's group (in that move's own moon and
 * character) is all green. Otherwise it is marked against the move of the group it is closest to:
 * moon and character green or red against that move, and the move marked against it by moveMark
 * (its mark is the row's last). So every part a row shows as right is right for one move that
 * would be accepted: `j.A` is green when the group holds a `j.A`, though the move shown is
 * `Kj.A`. Of moves as close as each other, the earliest in the group stands (the one shown first).
 */
export function grade(g: Guess, answer: Answer, names: MoveNames): Row {
  const inputs = namedInputs(g, names);
  if (answer.moves.some((m) => m.character === g.character && m.moon === g.moon && inputs.includes(m.input)))
    return { marks: FIELDS.map(() => 'green'), move: { mark: 'green', firstStep: '', lastButton: '' } };
  const is = (right: boolean): Mark => (right ? 'green' : 'red');
  const rows = answer.moves.map((m): Row => {
    const move = moveMark(g, m, names);
    return { marks: [is(g.moon === m.moon), is(g.character === m.character), move.mark], move };
  });
  return rows.reduce((best, row) => (closeness(row) > closeness(best) ? row : best));
}
