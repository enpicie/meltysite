// The rules that decide what becomes of a move in `npm run match` (scripts/match.ts): what an image's
// reading comes to (its kind), the boxes its still shows, whether a guess can name it, whether the
// move can be an answer, the one reason an omitted move is given, the check that keeps the moves
// omitted by ruling honest, and each move's id and its own frame data entry. Pure functions, so the
// tests can hold them (test/unit/match.test.ts); scripts/match.ts reads the files, runs these and
// writes the results.
import { movesNamed, CHARACTERS as BOT_CHARACTERS } from '../src/bot.ts';
import type { Moon, MoveNames, SlotBox } from '../src/data.ts';
import { isAttack, isHurt } from '../src/stage.ts';
import { certainty, DOUBT_MISFIT, drawnOnePixelIn, fits, misfit, NEAR_OTHER, pickOf, pieces, scoredColours, shapeKey, STRAY_LIMIT, TOLERANCE, type Drawing, type Fit, type GameBox, type SchemeRead, type SlotRule } from './frame-match.ts';
import { readBoxes, type ImageBorders } from './image-boxes.ts';
import { lookKey, type FrameDataMove } from './moves.ts';

/** An image no frame matches is explained by up to this many frames drawn together, for the report only. */
export const PIECES = 6;

/** Why a move's image can't be read: it has none, its address isn't a wiki PNG this reads, it wasn't downloaded, or it doesn't decode. */
export type NoImage = 'no image' | 'not a wiki PNG' | 'not downloaded' | 'unreadable';

/**
 * What became of a move. Matched: `one` frame, or a tie of frames with the same boxes (`held` in
 * one pattern, or across `patterns`). Not matched:
 * - the image can't be read (NoImage), or the character has no game file (`not placed`);
 * - `read in part`: the image draws hurt or attack border in a second colour scheme, which the
 *   scheme it is read in doesn't see (more than STRAY_LIMIT pixels of it);
 * - `no border read`: no border of a scored colour on it; `no whole box read`: border, but no box;
 * - `in doubt`: a match near the line, or with a frame of other boxes close behind (for a match
 *   drawn one pixel in, any frame drawn on the lines counts as one);
 * - `different boxes fit`: frames with different boxes fit equally;
 * - `several frames`: several frames drawn together account for the image both ways;
 * - `more frames than pieced`: the frames pieced together (up to PIECES) all agree with the image
 *   (what they draw that it lacks is within the line), and what they leave still holds a whole box;
 * - `unexplained`: no frame matched, and none of the above was shown.
 */
export type Kind = 'one' | 'held' | 'patterns' | NoImage | 'not placed' | 'read in part' | 'no border read' | 'no whole box read' | 'in doubt' | 'different boxes fit' | 'several frames' | 'more frames than pieced' | 'unexplained';
export const MATCHED: readonly Kind[] = ['one', 'held', 'patterns'];
export const isMatchedKind = (kind: Kind): boolean => MATCHED.includes(kind);

/** An image as read: its size, and its borders in its colour scheme (readInScheme). */
export interface Read extends SchemeRead {
  width: number;
  height: number;
}

export interface ImageResult<F extends Fit = Fit> {
  kind: Kind;
  width: number;
  height: number;
  scheme: number;
  /**
   * The drawing the image was judged in (frame-match.ts Drawing): its match's, or its match in
   * doubt's; with no match, its closest fit's (`best`), whichever drawing is closer. Pieces are
   * tried on the lines only.
   */
  drawing: Drawing;
  /** Hurt and attack border another colour scheme reads beyond this one (readInScheme). */
  stray: number;
  matching: F[];
  pick: F | null;
  /** The closest fit, in `drawing`. */
  best: F | null;
  /** The best fit whose boxes differ from the pick's: how close another frame came (drawn one pixel in, also any frame drawn on the lines). */
  runnerUp: F | null;
  parts: F[];
  /** For pieces: their score together against the whole image, both ways. */
  together: { missing: number; extra: number; misfit: number } | null;
  borders: ImageBorders;
}

/** How many pixels a mask has. */
const pixels = (m: Uint8Array | undefined): number => (m ? m.reduce((a, v) => a + v, 0) : 0);

/**
 * What one image comes to against `candidates`, under `rule`. The frames are drawn on their lines
 * first; `tryOnePixelIn`: when no frame matches so, they are drawn again with their attack boxes
 * one pixel in (frame-match.ts Drawing), and a match there is judged by the same lines, with the
 * best fit drawn on the lines counted as a frame close behind. `withPieces` tries pieces, on the
 * lines, for an image no single frame matches either way.
 */
export function matchImage<F extends Fit>(read: Read, candidates: readonly F['candidate'][], rule: SlotRule, withPieces: boolean, tryOnePixelIn = false): ImageResult<F> {
  const scored = scoredColours(rule);
  const boxesOn = (b: ImageBorders) => [...scored].flatMap((c) => readBoxes(b, c));
  const base = { width: read.width, height: read.height, scheme: read.scheme, drawing: 'on the lines' as Drawing, stray: read.stray, borders: read.borders, parts: [], together: null, runnerUp: null, matching: [], pick: null, best: null };
  if (read.stray > STRAY_LIMIT) return { ...base, kind: 'read in part' };
  const read0 = boxesOn(read.borders);
  if (!read0.length) return { ...base, kind: [...scored].some((c) => pixels(read.borders.own.get(c)) > 0) ? 'no whole box read' : 'no border read' };
  const all = fits(read.borders, read0, candidates, scored) as F[];
  const matching = all.filter((f) => f.misfit <= TOLERANCE);
  const sure = certainty(matching);
  if (sure !== 'none' && sure !== 'different') {
    const pick = pickOf(matching) as F;
    const shape = shapeKey(pick.candidate.boxes);
    const runnerUp = all.find((f) => shapeKey(f.candidate.boxes) !== shape) ?? null;
    return { ...base, kind: isInDoubt(pick.misfit, runnerUp?.misfit ?? null) ? 'in doubt' : sure, matching, pick, best: all[0], runnerUp };
  }
  if (sure === 'different') return { ...base, kind: 'different boxes fit', matching, best: all[0] };
  // With no match, the closest fit in whichever drawing comes closer.
  let closest = { drawing: 'on the lines' as Drawing, best: all[0] ?? null };
  if (tryOnePixelIn) {
    const fitsIn = fits(read.borders, read0, candidates.map(drawnOnePixelIn), scored) as F[];
    const matchingIn = fitsIn.filter((f) => f.misfit <= TOLERANCE);
    const sureIn = certainty(matchingIn);
    const drawn = { ...base, drawing: 'one pixel in' as Drawing, matching: matchingIn, best: fitsIn[0] };
    if (sureIn === 'different') return { ...drawn, kind: 'different boxes fit' };
    if (sureIn !== 'none') {
      const pick = pickOf(matchingIn) as F;
      const shape = shapeKey(pick.candidate.boxes);
      // The closest of: a frame with other boxes in this drawing, and any frame drawn on the lines.
      const runnerUp = [fitsIn.find((f) => shapeKey(f.candidate.boxes) !== shape), all[0]].filter((f): f is F => !!f).sort((a, b) => a.misfit - b.misfit)[0] ?? null;
      return { ...drawn, kind: isInDoubt(pick.misfit, runnerUp?.misfit ?? null) ? 'in doubt' : sureIn, pick, runnerUp };
    }
    if (fitsIn[0] && (!closest.best || fitsIn[0].misfit < closest.best.misfit)) closest = { drawing: 'one pixel in', best: fitsIn[0] };
  }
  if (!withPieces) return { ...base, ...closest, kind: 'unexplained', matching };
  const p = pieces(read.borders, boxesOn, candidates, PIECES, scored);
  const agreeing = p.parts.length > 0 && p.together.missing / Math.max(1, p.together.agree + p.together.missing) <= TOLERANCE;
  return {
    ...base,
    ...closest,
    kind: p.explained ? 'several frames' : agreeing && boxesOn(p.left).length > 0 ? 'more frames than pieced' : 'unexplained',
    matching,
    parts: p.parts as F[],
    together: { missing: p.together.missing, extra: p.together.extra, misfit: misfit(p.together) },
  };
}

/** A match is in doubt, and never used, when its misfit is over DOUBT_MISFIT or a frame with other boxes is within NEAR_OTHER. */
export const isInDoubt = (pickMisfit: number, runnerUpMisfit: number | null): boolean => pickMisfit > DOUBT_MISFIT || (runnerUpMisfit !== null && runnerUpMisfit <= NEAR_OTHER);

/** The boxes of a matched frame (`raw`: slot and box) that its image shows: those of the slots the image's rule draws. */
export const shownBoxes = (raw: readonly (readonly [number, GameBox])[], rule: SlotRule): SlotBox[] => raw.filter(([s]) => rule.colours.has(s)).map(([s, b]) => [s, ...b] as SlotBox);

/** How many hurt boxes (green, slots 1–8) and attack boxes (red, slots 25–32) a still shows (src/stage.ts isHurt, isAttack: as the still colours them). */
export interface StillKinds {
  hurt: number;
  attack: number;
}
export const kindsOf = (boxes: readonly SlotBox[]): StillKinds => ({ hurt: boxes.filter(([s]) => isHurt(s)).length, attack: boxes.filter(([s]) => isAttack(s)).length });

/**
 * Whether a guess can name the move: some name of it (`names`: its input, then its alts), typed, is
 * read by the bot's rule (src/bot.ts movesNamed) as this move, among the names `moveNames` holds for
 * its character and moon, for a character a guess can name. NAC's `jC` can't be: the bot reads a
 * leading j as `j.`, so `jC` is looked for as `j.C`.
 */
export const nameable = (moveNames: MoveNames, character: string, moon: Moon, names: readonly string[]): boolean =>
  BOT_CHARACTERS.some((c) => c.path === character) && names.some((n) => movesNamed(n, moveNames[character]?.[moon] ?? []).includes(names[0]));

/**
 * A move can be an answer when it matched, its still shows at least one hurt box and at least one
 * attack box (green and red: one colour alone is too ambiguous, Noah 2026-12-04), and a guess can
 * name it.
 */
export const canBeAnswer = (kind: Kind, still: StillKinds, canName: boolean): boolean => isMatchedKind(kind) && still.attack > 0 && still.hurt > 0 && canName;

/** Why a move is not an answer: one of a short fixed list, in plain words (Noah, 2026-12-04: "we should have a record of what's omitted so i know"). */
export const REASONS = [
  'no red box on the image',
  'no green box on the image',
  'no guess can name it (the bot reads its name as another)',
  'omitted by ruling: another character has an omitted move that may show the same still',
  'not one frame: several frames on one image',
  'not one frame: more frames than could be pieced together',
  'not one frame: frames with different boxes fit it equally',
  "no frame of the game's data matched this image, and why is not established",
  'match in doubt: near the line, or another frame close behind',
  'the image was read only in part',
  'the image could not be read',
  'no image',
  'character or moon not placed',
] as const;
export type Reason = (typeof REASONS)[number];

/** For an image that couldn't be read, why. */
const READ_WHY: Partial<Record<Kind, string>> = {
  'not a wiki PNG': 'not a wiki PNG (the address is not a PNG in the wiki image folders)',
  'not downloaded': 'not downloaded',
  unreadable: "the file doesn't decode as a PNG",
  'no border read': 'no box border could be read off it',
  'no whole box read': 'box border was read off it, but no whole box',
};

/**
 * The reason an omitted move is given, from what became of it: for a matched move, what its still
 * shows (no attack box first, then no hurt box), then whether a guess can name it (`canName`), and
 * last whether it is omitted by ruling (`ruled`, scripts/omitted-by-ruling.ts); for an image that
 * couldn't be read, why. A reason says only what was computed: where no cause was shown, it says
 * so. A matched move with none of these is an answer, and has no reason.
 */
export function reasonOf(kind: Kind, still: StillKinds, canName = false, ruled = false): { reason: Reason; detail?: string } {
  if (isMatchedKind(kind)) {
    if (!still.attack) return { reason: 'no red box on the image' };
    if (!still.hurt) return { reason: 'no green box on the image' };
    if (!canName) return { reason: 'no guess can name it (the bot reads its name as another)' };
    if (ruled) return { reason: 'omitted by ruling: another character has an omitted move that may show the same still' };
    throw new Error('a matched move that can be an answer has no reason to be omitted');
  }
  switch (kind) {
    case 'several frames':
      return { reason: 'not one frame: several frames on one image' };
    case 'more frames than pieced':
      return { reason: 'not one frame: more frames than could be pieced together' };
    case 'different boxes fit':
      return { reason: 'not one frame: frames with different boxes fit it equally' };
    case 'unexplained':
      return { reason: "no frame of the game's data matched this image, and why is not established" };
    case 'in doubt':
      return { reason: 'match in doubt: near the line, or another frame close behind' };
    case 'read in part':
      return { reason: 'the image was read only in part' };
    case 'no image':
      return { reason: 'no image' };
    case 'not placed':
      return { reason: 'character or moon not placed' };
    default:
      return { reason: 'the image could not be read', detail: READ_WHY[kind] };
  }
}

/** A still as the ruling compares it: its hurt and attack boxes, by colour, size and place (scripts/moves.ts lookKey). */
export const stillKey = (boxes: readonly SlotBox[]): string => lookKey(boxes.filter(([s]) => isHurt(s) || isAttack(s)));

/**
 * What keeps the moves omitted by ruling (`ruled`, their ids) honest, once the ruling is applied to
 * `moves` (`answer`: the move is an answer, the ruling applied): each listed id must be a move of
 * the data that matched, and no answer may show the same still (stillKey) as a listed move, or the
 * ruling would leave that still an answer. Each problem is a line naming the ids; none, empty.
 */
export function rulingProblems(moves: readonly { id: string; matched: boolean; answer: boolean; boxes: readonly SlotBox[] }[], ruled: readonly string[]): string[] {
  const byId = new Map(moves.map((m) => [m.id, m]));
  const problems: string[] = [];
  const stills = new Map<string, string[]>();
  for (const id of ruled) {
    const m = byId.get(id);
    if (!m) problems.push(`${id} is omitted by ruling, but no move has that id`);
    else if (!m.matched) problems.push(`${id} is omitted by ruling, but it did not match a frame`);
    else stills.set(stillKey(m.boxes), [...(stills.get(stillKey(m.boxes)) ?? []), id]);
  }
  for (const m of moves) if (m.answer) for (const id of stills.get(stillKey(m.boxes)) ?? []) problems.push(`${m.id} is an answer and shows the same still as ${id}, which is omitted by ruling`);
  return problems;
}

/**
 * Each frame data entry with its id: `<prefix>:<input>`, where the prefix is `<base>:<moon>`. A frame
 * data file can list one input twice (Maids' H22A/B, for one); the second is `…#2`, the third `…#3`,
 * so every move has its own id (no frame data input has a `#`). `used` carries the count across
 * files, so two files with one prefix never give one id twice. Each id keeps its own entry, and with
 * it its own image and names.
 */
export function entriesOf<E extends FrameDataMove>(prefix: string, moves: readonly E[], used: Map<string, number>): { id: string; entry: E }[] {
  return moves.map((entry) => {
    const id = `${prefix}:${entry.input}`;
    const n = (used.get(id) ?? 0) + 1;
    used.set(id, n);
    return { id: n === 1 ? id : `${id}#${n}`, entry };
  });
}
