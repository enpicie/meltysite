// A move read as steps, and its last button, so a guess whose first step or last button is right
// can be marked partly right (yellow). Noah, 2026-12-03: "236A~214A would yield yellow because
// 236A first part matches"; X in the answer stands for a button, but "X can only match when it is
// also present in the actual move input". Noah, 2026-12-05: "if it's 2b like fpciel demo, then 5b
// should be yellow and the letter of the button can show where check/x is".

/** One step of a move: its direction (with `j.` for an air step) and the buttons it allows. */
export interface Step {
  direction: string;
  buttons: string[];
}

/** A step: optional `j.`, numpad digits, then a button or buttons (`A`, `A/B`, `X`). */
const STEP = /^(j\.)?([1-9]*)([A-DX](?:\/[A-DX])*)/;

/** The buttons an `X` in the answer allows (the frame data's alts spell X out as A, B and C). */
const X_BUTTONS = ['A', 'B', 'C'];

/**
 * A formatted move (`236A/B~236X`, `236A214A`) as steps; `~` between steps is optional. Null for
 * anything else (`5[C]`, `22]X[ (Lv 1)`, `5C (Laser)`, Maids' `H`/`K`): those never have a first
 * step right, only a last button (lastButton) or the whole move by name.
 */
export function stepsOf(move: string): Step[] | null {
  const steps: Step[] = [];
  let rest = move;
  while (rest !== '') {
    if (rest[0] === '~') {
      rest = rest.slice(1);
      continue;
    }
    const m = STEP.exec(rest);
    if (!m) return null;
    steps.push({ direction: (m[1] ?? '') + m[2], buttons: m[3].split('/') });
    rest = rest.slice(m[0].length);
  }
  return steps.length > 0 ? steps : null;
}

/**
 * Whether guessed buttons fit an answer's: every guessed button allowed by the answer's. An answer
 * `X` allows A, B, C or X; a guessed `X` fits only an answer `X`; `A/B` allows either.
 */
export function buttonsFit(guessed: readonly string[], answer: readonly string[]): boolean {
  const allowed = (b: string) => answer.includes(b) || (answer.includes('X') && X_BUTTONS.includes(b));
  return guessed.every(allowed);
}

/** Whether a guessed step fits an answer step: the same direction, and the buttons fit (buttonsFit). */
export function stepFits(guessed: Step, answer: Step): boolean {
  return guessed.direction === answer.direction && buttonsFit(guessed.buttons, answer.buttons);
}

/** Every step fits, same number of steps. */
export function allStepsFit(guessed: readonly Step[], answer: readonly Step[]): boolean {
  return guessed.length === answer.length && guessed.every((s, i) => stepFits(s, answer[i]));
}

/** A step as it is written: `236A`, `j.22A/B`. */
export const stepText = (step: Step): string => step.direction + step.buttons.join('/');

/** A button as a move's end writes it: bare (`A`), held (`[C]`, `[A/B]`) or bracketed (`{B}`). */
const BUTTON = String.raw`(?:[A-DX]|\[[A-DX](?:\/[A-DX])*\]|\{[A-DX](?:\/[A-DX])*\})`;

/**
 * A move's end: a button, or a set of them listed with slashes (`A/B`, `X/D`, `[A]/[B]`), after the
 * start or anything but a capital letter or a slash (a button after a slash belongs to the set
 * before it, never read on its own).
 */
const LAST_BUTTON = new RegExp(String.raw`(?:^|[^A-Z/])(${BUTTON}(?:\/${BUTTON})*)$`);

/** Notes after a move, in round brackets (` (Ender)`, `(Hisui)`, ` (1)`, ` (3rd Flash)(Close)`), and any space after them. */
const NOTES = /(?:\s*\([^()]*\))*\s*$/;

/**
 * The last button of a move as the frame data writes it: held or bracketed counts as its letter
 * (`5[C]` C, `2{B}` B, `236A/B~236[A/B]` A/B), a set listed with slashes as its buttons, each once
 * (`j.214A/B/[A]/[B]` A/B), and a note after the move is left out (`~236C (Ender)` C). Null when
 * the move doesn't end in a button read that way (`22]X[ (Lv 1)`, `Kj.214(Hisui)`, `j.B1`), or
 * when a capital letter comes right before it (`5BC`, `214BAB/C`: which one?).
 */
export function lastButton(move: string): string[] | null {
  const m = LAST_BUTTON.exec(move.replace(NOTES, ''));
  return m ? [...new Set(m[1].replace(/[[\]{}]/g, '').split('/'))] : null;
}
