// The poses listed ahead of each character's moves: standing, crouching, a crawl for the two
// characters that have one, the two dashes, the three jumps and the two air dashes. They aren't frame data moves, so the move data has none of them; each is a pattern of
// the game's own files. Pure: `npm run moves` (scripts/moves.ts) reads the files and calls these.
import type { CommandLine } from '../../current-codle/scripts/loose-sprites.ts';
import type { ListedMove } from '../src/moves.ts';

/** One base's game files in one moon, as far as a pose needs them. */
export interface PoseFiles {
  /** The base's command file, parsed. */
  commands: readonly CommandLine[];
  /** How many frames a pattern has; 0 when the base has no such pattern. */
  frameCount(pattern: number): number;
  /** Whether a frame has a sprite the page can draw. */
  draws(pattern: number, frame: number): boolean;
  /** A frame's hurt boxes, each [x1, y1, x2, y2] from the origin, y growing downwards. */
  hurtBoxes(pattern: number, frame: number): readonly (readonly number[])[];
}

/** A pose: the name the move field shows, the pattern it is, and which of the pattern's frames stands for it. */
export interface Pose {
  label: string;
  /** The one base that has it; every base when there is none. */
  base?: string;
  pattern(commands: readonly CommandLine[]): number | null;
  frame(pattern: number, files: PoseFiles): number;
}

const at = (pattern: number) => (): number => pattern;
const first = (): number => 0;
/** How tall a frame's hurt boxes stand together: from the top of the highest to the foot of the lowest. */
const height = (boxes: readonly (readonly number[])[]): number => Math.max(...boxes.map(([, , , y2]) => y2)) - Math.min(...boxes.map(([, y1]) => y1));

/** The frames of a pattern that have a hurt box, and of those the ones whose hurt boxes have all left the floor. */
function hurtFrames(pattern: number, files: PoseFiles): { all: { frame: number; boxes: readonly (readonly number[])[] }[]; off: { frame: number; boxes: readonly (readonly number[])[] }[] } {
  const all = Array.from({ length: files.frameCount(pattern) }, (_, frame) => ({ frame, boxes: files.hurtBoxes(pattern, frame) })).filter((f) => f.boxes.length > 0);
  return { all, off: all.filter((f) => f.boxes.every(([, , , y2]) => y2 < 0)) };
}

/**
 * A jump's frame: the first whose hurt boxes have all left the floor, the jump's own hurt box in
 * place of the stance's. A jump whose hurt boxes never leave it: the first whose hurt boxes are
 * not its first frame's. One that never changes them: a quarter of the way through.
 */
function airborne(pattern: number, files: PoseFiles): number {
  const { all, off } = hurtFrames(pattern, files);
  const start = JSON.stringify(all[0]?.boxes);
  return (off[0] ?? all.find((f) => JSON.stringify(f.boxes) !== start))?.frame ?? Math.floor(files.frameCount(pattern) / 4);
}

/**
 * The back jump's frame: where its hurt boxes are furthest from the stance's, which is where they
 * stand the least tall (several characters tuck up small in it). Of the frames whose hurt boxes
 * have all left the floor, the first where they do; a jump whose hurt boxes never leave the
 * floor, of all its frames. One with no hurt box at all: a quarter of the way through.
 */
function tucked(pattern: number, files: PoseFiles): number {
  const { all, off } = hurtFrames(pattern, files);
  const from = off.length ? off : all;
  return from.length ? from.reduce((least, f) => (height(f.boxes) < height(least.boxes) ? f : least)).frame : Math.floor(files.frameCount(pattern) / 4);
}

/**
 * A dash's frame: where its hurt boxes shrink, the first frame where they stand the least tall.
 * A dash whose hurt boxes never stand less tall than on the first frame that has one (most back
 * steps keep theirs whole): the middle one of its frames that have a hurt box, the movement at its
 * fullest and not a frame where the character is gone (a dash that vanishes has no hurt box while
 * it does). One with no hurt box at all: its middle frame.
 */
function shrunk(pattern: number, files: PoseFiles): number {
  const { all } = hurtFrames(pattern, files);
  if (!all.length) return Math.floor(files.frameCount(pattern) / 2);
  const least = all.reduce((low, f) => (height(f.boxes) < height(low.boxes) ? f : low));
  return height(least.boxes) < height(all[0].boxes) ? least.frame : all[Math.floor(all.length / 2)].frame;
}

/** The pattern the command file starts for `command` on the ground: its plain line, not another version's. */
const onGround = (command: string) => (commands: readonly CommandLine[]): number | null => commands.find((line) => line.command === command && line.ground && !line.variant)?.pattern ?? null;
/** The pattern the command file starts for `command` in the air. */
const inAir = (command: string) => (commands: readonly CommandLine[]): number | null => commands.find((line) => line.command === command && line.air)?.pattern ?? null;
/** The second frame of an air dash or a crawl: the movement itself, past its first step. */
const second = (): number => 1;
/** The pattern the command file starts for holding down-forward: walking while crouched. */
const crawl = (commands: readonly CommandLine[]): number | null => commands.find((line) => line.command === '3')?.pattern ?? null;

/**
 * The poses, in the order they are listed. Standing, crouching and the jumps are at the same
 * pattern in every character's files, under the same names (立ち, しゃがみ, 垂直ジャンプ, 後ろジャンプ,
 * 前ジャンプ). The dashes are not: each is the pattern the character's command file starts for 66
 * (forward) or 44 (back), on the ground or in the air. A crawl is the pattern the command file starts for 3: Len's
 * has the line in every moon, Kohaku's in Crescent only, so the other moons list none.
 */
export const POSES: readonly Pose[] = [
  { label: 'Stand', pattern: at(0), frame: first },
  { label: 'Crouch', pattern: at(13), frame: first },
  { label: 'Catwalk ([3])', base: 'len', pattern: crawl, frame: second },
  { label: 'Crawl ([3])', base: 'kohaku', pattern: crawl, frame: second },
  { label: 'Dash', pattern: onGround('0606'), frame: shrunk },
  { label: 'Back Dash', pattern: onGround('0404'), frame: shrunk },
  { label: 'Jump (j8)', pattern: at(36), frame: airborne },
  { label: 'Jump Back (j7)', pattern: at(37), frame: tucked },
  { label: 'Jump Forward (j9)', pattern: at(35), frame: airborne },
  { label: 'Air Dash', pattern: inAir('0606'), frame: second },
  { label: 'Air Dash Back', pattern: inAir('0404'), frame: second },
];

/**
 * The frame that stands for `pose` in `files`: the pose's own choice when it draws, else the
 * nearest frame after it that does, else the nearest before; null when the base has no such
 * pattern or none of its frames draws.
 */
export function poseFrame(pose: Pose, files: PoseFiles): { pattern: number; frame: number } | null {
  const pattern = pose.pattern(files.commands);
  if (pattern === null) return null;
  const count = files.frameCount(pattern);
  if (count === 0) return null;
  const want = Math.min(pose.frame(pattern, files), count - 1);
  for (let frame = want; frame < count; frame++) if (files.draws(pattern, frame)) return { pattern, frame };
  for (let frame = want - 1; frame >= 0; frame--) if (files.draws(pattern, frame)) return { pattern, frame };
  return null;
}

/** The poses of `base` as the page lists them, in POSES' order; another base's pose, and one the base can't draw, are left out. */
export function listedPoses(base: string, files: PoseFiles): ListedMove[] {
  return POSES.filter((pose) => pose.base === undefined || pose.base === base).flatMap((pose) => {
    const at = poseFrame(pose, files);
    return at ? [{ input: pose.label, image: null, sprite: { base, ...at } }] : [];
  });
}
