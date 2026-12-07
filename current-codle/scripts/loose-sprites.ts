// A game frame for the moves whose image matched no frame, for the situation tool (`sprite` in the
// move data). The tool needs a sprite of the move at the game's scale, not the exact frame the
// wiki drew, so these rules are looser than the match. Current Codle never reads them: a move with
// a `sprite` from these rules has no `boxes` and is never an answer. Pure functions, so the tests
// can hold them (test/unit/loose-sprites.test.ts); scripts/match.ts reads the files and applies
// them.
//
// Each rule was measured against the exact matches; the measurements are in the comments below.
// "Agrees" means the pattern is the exact match's for the same input.
import { isAttack, isHurt } from '../src/stage.ts';
import type { GameBox } from './frame-match.ts';
import type { MoveSprite } from './moves.ts';

/** Which rule gave a move its frame, in the order they are tried. */
export const LOOSE_RULES = ['normal', 'command file', 'held back', 'nearest', 'other moon', 'pieces'] as const;
export type LooseRule = (typeof LOOSE_RULES)[number];

export interface LoosePick {
  sprite: MoveSprite;
  rule: LooseRule;
  /** The misfit of the frame against the move's image, where an image rule chose it. */
  misfit: number | null;
}

// ---------------------------------------------------------------------------
// The game's command files
// ---------------------------------------------------------------------------

/**
 * A line of a game command file (`<base>_<moon index>_c.txt`): the command typed, the pattern it
 * starts, whether it is done in the air, and the meter it takes. The file's header names its
 * columns `command cancel ani guage tobi check`; after a line number, a line reads: command, two
 * flag fields, the pattern, the meter, and more. Read from the data: of the first flag field, the
 * last three digits are 101 on the ground lines and 010 on the air lines (of the lines for an
 * exactly matched input, an air input's pattern is that of 109 of 190 lines ending 010 and 7 of
 * 222 ending 101; a ground input's, 301 of 530 ending 101 and 9 of 146 ending 010); the meter is 0 on a
 * plain line and more on a metered one (10000 on a C special's metered line, beside a plain line).
 */
export interface CommandLine {
  command: string;
  pattern: number;
  air: boolean;
  ground: boolean;
  meter: number;
}

/** The lines of a command file's text; a `//` starts a comment, and a line too short to hold a pattern is skipped. */
export function parseCommands(text: string): CommandLine[] {
  const out: CommandLine[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const f = raw.replace(/\/\/.*$/, '').trim().split(/\s+/);
    if (f.length < 6) continue;
    const [, command, flags, , pattern, meter] = f;
    if (!/^\d+$/.test(pattern) || !/^\d+$/.test(meter)) continue;
    const tail = flags.slice(-3);
    out.push({ command, pattern: Number(pattern), air: tail === '010', ground: tail === '101', meter: Number(meter) });
  }
  return out;
}

/** A command as the frame data types it: `0202A` is 22A (0 is no direction), `6+C` is 6C; null for any other kind of command. */
export function commandInput(command: string): string | null {
  const m = /^([0-9+]*)([ABC])$/.exec(command);
  return m ? `${m[1].replace(/[0+]/g, '')}${m[2]}` : null;
}

/**
 * The pattern a command file starts for a frame data input, or null. Only an input of directions
 * and one button, on the ground or `j.` in the air, with at least one direction: a plain button in
 * the air (j.A) has command lines that never agree with the exact match (0 of 23), and a plain
 * normal is not in the files. Of several lines for the input, the metered one (the frame data's
 * C special is the metered version), else the first.
 *
 * Measured on the 452 exact matches it names a pattern for (a pattern whose frames hold the exact
 * match's boxes counts as the same): agrees for 139 of 149 with one direction (6C, 3C, j.2B) and
 * 233 of 303 with a motion (236A, 22C); of the other 80, 18 name a pattern within two of it.
 */
export function commandPattern(lines: readonly CommandLine[], input: string): number | null {
  const m = /^(j\.)?([1-9]+[ABC])$/.exec(input);
  if (!m) return null;
  const air = !!m[1];
  const fit = lines.filter((l) => commandInput(l.command) === m[2] && (air ? l.air : l.ground));
  return (fit.find((l) => l.meter > 0) ?? fit[0])?.pattern ?? null;
}

// ---------------------------------------------------------------------------
// Normals
// ---------------------------------------------------------------------------

/**
 * The pattern every character's file holds each plain normal in. Measured on the exact matches:
 * 5A 77 of 77, 5B 60 of 60, 5C 51 of 51, 2A 79 of 79, 2B 52 of 55, 2C 58 of 59, j.A 77 of 77,
 * j.B 59 of 59, j.C 56 of 56 (Neco-Arc's 2B is 20 in all three moons, Crescent Sion TATARI's 2C
 * 441). No other input sits at one pattern across characters.
 */
export const NORMALS: Readonly<Record<string, number>> = { '5A': 1, '5B': 2, '5C': 3, '2A': 4, '2B': 5, '2C': 6, 'j.A': 7, 'j.B': 8, 'j.C': 9 };

/** A normal's pattern, unless an exact match of the character's same input, in any moon, sits elsewhere (`exact`: those matches' patterns). */
export function normalPattern(input: string, exact: readonly number[]): number | null {
  const p = NORMALS[input];
  return p === undefined || exact.some((e) => e !== p) ? null : p;
}

// ---------------------------------------------------------------------------
// Which frame of a pattern
// ---------------------------------------------------------------------------

/**
 * The frame shown for a pattern a rule names: of the frames a player sees it play (`path`), the
 * first with an attack box and a sprite that draws; with none, the first with a sprite that draws;
 * null when no frame on the path draws.
 */
export function patternFrame(path: readonly number[], boxesOf: (frame: number) => Iterable<[number, GameBox]>, draws: (frame: number) => boolean): number | null {
  const drawn = path.filter(draws);
  return drawn.find((f) => [...boxesOf(f)].some(([s]) => isAttack(s))) ?? drawn[0] ?? null;
}

// ---------------------------------------------------------------------------
// What the image matching held
// ---------------------------------------------------------------------------

/** A frame the matcher scored against the image: which, whether a player sees it, its boxes, its misfit. */
export interface ScoredFrame extends MoveSprite {
  seen: boolean;
  boxes: readonly (readonly [number, GameBox])[];
  misfit: number;
}

/** What the matcher found for an image that matched no frame (scripts/match-rules.ts ImageResult). */
export interface HeldImage {
  kind: string;
  pick: ScoredFrame | null;
  matching: readonly ScoredFrame[];
  best: ScoredFrame | null;
  parts: readonly ScoredFrame[];
}

/**
 * The nearest frame is taken when its misfit is under this. Measured on the exact matches: the
 * best frame of another pattern with other boxes scores under 13% on 5% of them (the least 4.2%),
 * so a wrong frame rarely gets this close. Under it, the nearest frames of unmatched images agree
 * 36 of 42 times with an exact match of the same input in another moon; from 13% to 30%, 12 of 18;
 * over 30%, 18 of 48.
 */
export const NEAREST_LINE = 0.13;

/** A piece is taken only when it fit what it was pieced from within the match's own line (frame-match.ts TOLERANCE). */
export const PIECE_LINE = 0.02;

const hurtArea = (f: ScoredFrame): number => f.boxes.filter(([s]) => isHurt(s)).reduce((a, [, [x1, y1, x2, y2]]) => a + Math.abs((x2 - x1) * (y2 - y1)), 0);

/**
 * A frame is never taken from pattern 0, the standing stance: one of the 1,531 exact matches is
 * there. Its hurt boxes alone fit many images whose move's own boxes were not read.
 */
const usable = (f: ScoredFrame | null | undefined, draws: (f: MoveSprite) => boolean): f is ScoredFrame => !!f && f.pattern !== 0 && draws(f);

/**
 * The matcher's pick where it held back: in doubt, its pick (agrees 5 of 7); frames with different
 * boxes fitting equally, the best fit a player sees, else the best fit, as a match's tie is broken
 * (2 of these 11 have a reference, and neither agrees: too few to say). An image read only in part
 * is not used: the frames that fit its part agree with its command file once in 6.
 */
export function heldBack(img: HeldImage, draws: (f: MoveSprite) => boolean): ScoredFrame | null {
  if (img.kind === 'in doubt') return usable(img.pick, draws) ? img.pick : null;
  if (img.kind === 'different boxes fit') return [...img.matching.filter((f) => f.seen), ...img.matching.filter((f) => !f.seen)].find((f) => usable(f, draws)) ?? null;
  return null;
}

/** The image's nearest frame, for an image no frame matched and nothing else explained, when under NEAREST_LINE. */
export function nearest(img: HeldImage, draws: (f: MoveSprite) => boolean): ScoredFrame | null {
  return img.kind === 'unexplained' && usable(img.best, draws) && img.best.misfit < NEAREST_LINE ? img.best : null;
}

/**
 * For an image of several frames at once, the piece that is the character: of the pieces with a
 * hurt box (what a thrown object's frame lacks) that fit within PIECE_LINE, the one whose hurt
 * boxes cover the most. Measured: such a piece agrees with an exact match of the same input in
 * another moon 29 of 50 times, and with the command file's pattern 110 of 218 (138 within two
 * patterns); pieces that fit worse agree 6 of 42 and 106 of 328, so they are not taken.
 */
export function piece(img: HeldImage, draws: (f: MoveSprite) => boolean): ScoredFrame | null {
  if (img.kind !== 'several frames' && img.kind !== 'more frames than pieced') return null;
  return [...img.parts].filter((p) => p.misfit <= PIECE_LINE && p.boxes.some(([s]) => isHurt(s)) && usable(p, draws)).sort((a, b) => hurtArea(b) - hurtArea(a))[0] ?? null;
}

// ---------------------------------------------------------------------------
// Putting them together
// ---------------------------------------------------------------------------

/** What the rules read for one move, bound to its base and moon by the caller. */
export interface LooseMove {
  /** The base that names the move's character (its id's). */
  base: string;
  input: string;
  /** What the matcher held for its image; null when the image couldn't be read. */
  image: HeldImage | null;
  /** The patterns of exact matches of the character's same input, every moon. */
  exactPatterns: readonly number[];
  /** The command file's lines for the base in this moon; empty when it has none. */
  commands: readonly CommandLine[];
  /** The frame patternFrame gives for a pattern of a base in this moon. */
  frameOf(base: string, pattern: number): number | null;
  /** Whether a frame exists in this moon and its sprite draws. */
  draws(at: MoveSprite): boolean;
  /** Exact matches of the same input in the character's other moons: their frames. */
  otherMoons: readonly MoveSprite[];
}

/**
 * A frame for a move that matched none, by the first rule that gives one:
 * 1. normal: a plain normal at its fixed pattern (NORMALS);
 * 2. command file: the pattern the game's command file starts for the input;
 *    for both, the image's own frame when an image rule below picks one in that pattern, else
 *    patternFrame. Where an image rule picks another pattern, the pattern named here stands;
 * 3. held back: the matcher's own pick where it held back (heldBack);
 * 4. nearest: the nearest frame under NEAREST_LINE (nearest);
 * 5. other moon: the same pattern as an exact match of the input in another moon, its frame when
 *    that draws here, else patternFrame. Measured on the exact matches in two moons: the pattern
 *    agrees 930 of 1,037 times (631 of 643 where the two moons share an image, 299 of 394 where
 *    they don't), the frame 737 times;
 * 6. pieces: the character's piece of an image of several frames (piece).
 * Null when none gives a frame that draws.
 */
export function looseSprite(m: LooseMove): LoosePick | null {
  const draws = m.draws;
  const fromImage: [LooseRule, ScoredFrame | null][] = m.image ? [['held back', heldBack(m.image, draws)], ['nearest', nearest(m.image, draws)], ['pieces', piece(m.image, draws)]] : [];
  const named: [LooseRule, number | null][] = [['normal', normalPattern(m.input, m.exactPatterns)], ['command file', commandPattern(m.commands, m.input)]];
  for (const [rule, pattern] of named) {
    if (pattern === null) continue;
    const same = fromImage.find(([, f]) => f && f.base === m.base && f.pattern === pattern)?.[1];
    if (same) return { sprite: at(same), rule, misfit: same.misfit };
    const frame = m.frameOf(m.base, pattern);
    if (frame !== null) return { sprite: { base: m.base, pattern, frame }, rule, misfit: null };
  }
  for (const [rule, f] of fromImage.slice(0, 2)) if (f) return { sprite: at(f), rule, misfit: f.misfit };
  for (const o of m.otherMoons) {
    const frame = m.draws(o) ? o.frame : m.frameOf(o.base, o.pattern);
    if (frame !== null) return { sprite: { base: o.base, pattern: o.pattern, frame }, rule: 'other moon', misfit: null };
  }
  const [, p] = fromImage[2] ?? [];
  return p ? { sprite: at(p), rule: 'pieces', misfit: p.misfit } : null;
}

const at = (f: MoveSprite): MoveSprite => ({ base: f.base, pattern: f.pattern, frame: f.frame });
