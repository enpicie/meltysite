// The move data: its shape and its check, and the rules `npm run match` (scripts/match.ts) builds it
// with that are not about matching: which frames of a pattern a player sees, how look-alikes are
// grouped, the frame data's move names and image addresses. Pure functions of their inputs.
import type { Frame } from '../../sprite-viewer/src/formats/ha6.ts';
import { MOONS, isMoveNames, isObject, isStrings, type Moon, type MoveNames, type SlotBox } from '../src/data.ts';
import { category, isAttack } from '../src/stage.ts';
import type { FrameExtra } from './walk.ts';

/** A move in the move data: who and which, its names, whether it can be an answer, its still. */
export interface SourceMove {
  /** `<game file base>:<moon>:<input>`, e.g. `akiha:crescent:236A`; an opaque name, never read apart. */
  id: string;
  character: string;
  moon: Moon;
  input: string;
  alts: string[];
  /** It can be shown as a day's answer (scripts/match-rules.ts canBeAnswer, and not omitted by ruling). */
  answerable: boolean;
  image: string | null;
  boxes: SlotBox[];
  /**
   * The game frame the situation tool draws for the move: the frame its image matched, else one the
   * loose rules gave (scripts/loose-sprites.ts); absent when neither gave one. Current Codle reads
   * `boxes` and `answerable`, never this.
   */
  sprite?: MoveSprite;
  /**
   * The measure of the move's image (scripts/loose-sprites.ts picturePlace): its scale, where the
   * character stands in it and the part of it to draw. The situation tool draws the image by it.
   * Absent when the image's scale isn't known, and for a move with no image.
   */
  picture?: MovePicture;
}

/**
 * An image's measure: it draws `scale` image pixels to a game pixel, and the character's origin is
 * at its pixel (`x`, `y`). `crop`, for an image of several moments side by side: the part of it,
 * in its pixels, that holds the first moment alone.
 */
export interface MovePicture {
  scale: number;
  x: number;
  y: number;
  crop?: PictureCrop;
}

/** A part of an image, in its pixels: from (`x1`, `y1`) up to (`x2`, `y2`). */
export interface PictureCrop {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** A frame of the game's data: the file base, the pattern and the frame within it. */
export interface MoveSprite {
  base: string;
  pattern: number;
  frame: number;
}

/** A move with its game frame and its image's measure, each if it has one, as its last fields. */
export function withSprite(move: Omit<SourceMove, 'sprite' | 'picture'>, pick: MoveSprite | undefined, picture?: MovePicture): SourceMove {
  return { ...move, ...(pick ? { sprite: { base: pick.base, pattern: pick.pattern, frame: pick.frame } } : {}), ...(picture ? { picture: { scale: picture.scale, x: picture.x, y: picture.y, ...(picture.crop ? { crop: { ...picture.crop } } : {}) } } : {}) };
}

const isSprite = (x: unknown): x is MoveSprite =>
  isObject(x) && typeof x.base === 'string' && Number.isInteger(x.pattern) && Number.isInteger(x.frame);

const isCrop = (x: unknown): x is PictureCrop =>
  isObject(x) && [x.x1, x.y1, x.x2, x.y2].every((v) => Number.isFinite(v)) && (x.x1 as number) < (x.x2 as number) && (x.y1 as number) < (x.y2 as number);

const isPicture = (x: unknown): x is MovePicture =>
  isObject(x) && typeof x.scale === 'number' && x.scale > 0 && Number.isFinite(x.x) && Number.isFinite(x.y) && (x.crop === undefined || isCrop(x.crop));

/** The move data: the file `npm run match` writes (CODLE_MOVE_DATA), which `npm run answers` reads. */
export interface MoveData {
  moves: SourceMove[];
  /** Groups of move ids whose stills have identical attack boxes; a move alone is in none. */
  lookAlikes: string[][];
  moveNames: MoveNames;
}

/** Whether `x` is move data the queue can be built from. */
export function isMoveData(x: unknown): x is MoveData {
  return (
    isObject(x) &&
    Array.isArray(x.lookAlikes) &&
    x.lookAlikes.every(isStrings) &&
    isMoveNames(x.moveNames) &&
    Array.isArray(x.moves) &&
    x.moves.every(
      (m) =>
        isObject(m) &&
        typeof m.id === 'string' &&
        typeof m.character === 'string' &&
        MOONS.includes(m.moon as Moon) &&
        typeof m.input === 'string' &&
        isStrings(m.alts) &&
        typeof m.answerable === 'boolean' &&
        (m.image === null || typeof m.image === 'string') &&
        Array.isArray(m.boxes) &&
        (m.sprite === undefined || isSprite(m.sprite)) &&
        (m.picture === undefined || isPicture(m.picture)),
    )
  );
}

/** What the match reads of a frame (sprite-viewer/src/formats/ha6.ts): how long it shows, and its boxes by slot. */
export type FrameBoxes = Pick<Frame, 'duration' | 'boxes'>;

/** A move in the scraper's frame data: what the match reads of it. */
export interface FrameDataMove {
  input: string;
  alts?: string[];
  image?: string;
}

/** One of the scraper's frame data files: one character in one moon. */
export interface FrameDataFile {
  character_name: string;
  moon: string;
  moves: FrameDataMove[];
}

/** One game file base's patterns in one moon, loaded (scripts/game-files.ts). */
export interface MoonFiles {
  /** Every pattern's frames, by pattern id. */
  frames: Map<number, FrameBoxes[]>;
  /** Every pattern's frames' end-of-frame jumps (scripts/walk.ts), by pattern id. */
  extras: Map<number, FrameExtra[]>;
}

/** A frame with neither AFF1 nor AFF2 ends its pattern. */
const isEnd = (e: FrameExtra): boolean => !('AFF1' in e.af) && !('AFF2' in e.af);

/** A pattern's frames in file order from frame 0, through the first frame with no AFF1/AFF2: the frames a player sees it play. */
export function pathOf(m: MoonFiles, id: number): number[] {
  const frames = m.frames.get(id)!;
  const ex = m.extras.get(id)!;
  const path: number[] = [];
  for (let i = 0; i < frames.length; i++) {
    path.push(i);
    if (isEnd(ex[i])) break;
  }
  return path;
}

// ---------------------------------------------------------------------------
// Look-alikes
// ---------------------------------------------------------------------------

/** Boxes as a player compares them: by category (colour, src/stage.ts) and position, not by slot number. */
export const lookKey = (b: readonly SlotBox[]): string =>
  JSON.stringify(b.map(([s, ...r]) => [category(s), ...r]).sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2] || p[3] - q[3] || p[4] - q[4]));

/** The boxes of a still that look-alikes are compared by: its attack boxes (red, src/stage.ts isAttack); its hurt boxes are not compared. */
export const comparedBoxes = (boxes: readonly SlotBox[]): SlotBox[] => boxes.filter(([s]) => isAttack(s));

/**
 * The look-alike groups: moves whose compared boxes (comparedBoxes) are identical (lookKey), each group in the
 * moves' order, the groups in the order of their first move. A move with nothing to compare is
 * in no group; a group of one is not listed.
 */
export function lookAlikes(stills: readonly { id: string; compared: SlotBox[] }[]): string[][] {
  const byKey = new Map<string, string[]>();
  for (const s of stills) if (s.compared.length) byKey.set(lookKey(s.compared), [...(byKey.get(lookKey(s.compared)) ?? []), s.id]);
  return [...byKey.values()].filter((g) => g.length > 1);
}

// ---------------------------------------------------------------------------
// The frame data
// ---------------------------------------------------------------------------

/** A frame data image address with the wiki's old host swapped for its new one (frame-data/web/src/model.ts imageUrl). */
export function wikiUrl(image: string | undefined): string | null {
  if (typeof image !== 'string') return null;
  const address = image.trim();
  const parts = /^(https?:\/\/)([^/?#]*)(.*)$/is.exec(address);
  if (!parts) return null;
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return address;
  }
  return url.hostname === 'wiki.gbl.gg' && parts[2].toLowerCase() === 'wiki.gbl.gg' ? `${parts[1]}mizuumi.wiki${parts[3]}` : address;
}

/** The frame data's moon names, as the game names its moons. */
export const FRAME_DATA_MOONS: Record<string, Moon> = { Crescent_Moon: 'crescent', Full_Moon: 'full', Half_Moon: 'half' };

/**
 * Every move name a guess can use, from every frame data file given (in that order): the same
 * data the frame data bot answers from. Keyed by the frame data's character name
 * (`Akiha_Tohno`), then moon; each move is `[input, ...alts]`. `where` names a file in an error.
 */
export function moveNamesOf(files: readonly { where: string; fd: FrameDataFile }[]): MoveNames {
  const names: MoveNames = {};
  for (const { where, fd } of files) {
    const moon = FRAME_DATA_MOONS[fd.moon];
    if (!moon) throw new Error(`${where}: unknown moon ${fd.moon}`);
    (names[fd.character_name] ??= {})[moon] = fd.moves.map((m) => [m.input, ...(m.alts ?? [])]);
  }
  return names;
}
