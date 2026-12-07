// The poses listed ahead of each character's moves: standing, crouching, a crawl for the two
// characters that have one, the three jumps and the two air dashes. They aren't frame data moves, so the move data has none of them; each is a pattern of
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
}

/** A pose: the name the move field shows, the pattern it is, and which of the pattern's frames stands for it. */
export interface Pose {
  label: string;
  /** The one base that has it; every base when there is none. */
  base?: string;
  pattern(commands: readonly CommandLine[]): number | null;
  frame(count: number): number;
}

const at = (pattern: number) => (): number => pattern;
const first = (): number => 0;
/** A quarter of the way through a jump: off the ground and rising. */
const quarter = (count: number): number => Math.floor(count / 4);
/** The pattern the command file starts for `command` in the air. */
const inAir = (command: string) => (commands: readonly CommandLine[]): number | null => commands.find((line) => line.command === command && line.air)?.pattern ?? null;
/** The second frame of an air dash or a crawl: the movement itself, past its first step. */
const second = (): number => 1;
/** The pattern the command file starts for holding down-forward: walking while crouched. */
const crawl = (commands: readonly CommandLine[]): number | null => commands.find((line) => line.command === '3')?.pattern ?? null;

/**
 * The poses, in the order they are listed. Standing, crouching and the jumps are at the same
 * pattern in every character's files, under the same names (立ち, しゃがみ, 垂直ジャンプ, 後ろジャンプ,
 * 前ジャンプ). The air dashes are not: each is the pattern the character's command file starts for 66
 * (forward) or 44 (back) in the air. A crawl is the pattern the command file starts for 3: Len's
 * has the line in every moon, Kohaku's in Crescent only, so the other moons list none.
 */
export const POSES: readonly Pose[] = [
  { label: 'Stand', pattern: at(0), frame: first },
  { label: 'Crouch', pattern: at(13), frame: first },
  { label: 'Catwalk ([3])', base: 'len', pattern: crawl, frame: second },
  { label: 'Crawl ([3])', base: 'kohaku', pattern: crawl, frame: second },
  { label: 'Jump (j8)', pattern: at(36), frame: quarter },
  { label: 'Jump Back (j7)', pattern: at(37), frame: quarter },
  { label: 'Jump Forward (j9)', pattern: at(35), frame: quarter },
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
  const want = Math.min(pose.frame(count), count - 1);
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
