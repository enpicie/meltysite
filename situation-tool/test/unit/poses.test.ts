// The poses listed ahead of a character's moves (scripts/poses.ts). Made-up files; no game data.
import { describe, expect, it } from 'vitest';
import { parseCommands } from '../../../current-codle/scripts/loose-sprites.ts';
import { listedPoses, poseFrame, POSES, type PoseFiles } from '../../scripts/poses.ts';

/** A base whose patterns 0, 13, 35, 36 and 37 have the frames given, every frame drawing unless `blank` names it, whose air 66 starts pattern 68 and air 44 pattern 69, and whose 3 starts pattern 59. */
const files = (blank: readonly string[] = [], counts: Record<number, number> = { 0: 12, 13: 1, 35: 28, 36: 28, 37: 24, 59: 10, 68: 16, 69: 21 }): PoseFiles => ({
  commands: parseCommands(['85 0606 00011101 00000100 43 0 0 0 1', '86 0606 00000010 00000100 68 0 0 0 1', '87 0404 00011101 00000100 45 0 0 0 1', '88 0404 00001010 00000100 69 0 0 0 1', '192 3 00001101 00000100 59 0 0 0 0'].join('\n')),
  frameCount: (pattern) => counts[pattern] ?? 0,
  draws: (pattern, frame) => !blank.includes(`${pattern}/${frame}`),
  // Every jump keeps the stance's hurt box for five frames, steps up with a foot still on the floor for three, leaves it, tucks up at frame 11, and opens out again at 14.
  hurtBoxes: (pattern, frame) =>
    pattern < 35 || pattern > 37 || frame < 5 ? [[-14, -94, 16, 0]] : frame < 8 ? [[-16, -106, 23, 0]] : frame < 11 || frame >= 14 ? [[-14, -106, 31, -21]] : [[-33, -110, 33, -59]],
});
const pose = (label: string) => POSES.find((p) => p.label === label)!;

describe('the poses', () => {
  it('are listed in this order, under these names', () => {
    expect(POSES.map((p) => p.label)).toEqual(['Stand', 'Crouch', 'Catwalk ([3])', 'Crawl ([3])', 'Dash', 'Back Dash', 'Jump (j8)', 'Jump Back (j7)', 'Jump Forward (j9)', 'Air Dash', 'Air Dash Back']);
  });

  it('stand and crouch on the first frame of patterns 0 and 13', () => {
    expect(poseFrame(pose('Stand'), files())).toEqual({ pattern: 0, frame: 0 });
    expect(poseFrame(pose('Crouch'), files())).toEqual({ pattern: 13, frame: 0 });
  });

  it('jump up (36) and forward (35) on the first frame whose hurt boxes have all left the floor', () => {
    expect(poseFrame(pose('Jump (j8)'), files())).toEqual({ pattern: 36, frame: 8 });
    expect(poseFrame(pose('Jump Forward (j9)'), files())).toEqual({ pattern: 35, frame: 8 });
  });

  it('jump back (37) where the hurt boxes off the floor stand the least tall: the first such frame', () => {
    expect(poseFrame(pose('Jump Back (j7)'), files())).toEqual({ pattern: 37, frame: 11 });
  });

  it("jump, when no hurt box ever leaves the floor: up, on the first frame whose hurt boxes aren't the first frame's; back, where they stand the least tall; with no hurt box at all, a quarter of the way through", () => {
    const grounded: PoseFiles = { ...files(), hurtBoxes: (_, frame) => (frame < 3 ? [[-18, -47, 17, 0]] : frame < 6 ? [[-9, -45, 18, 0]] : [[-9, -41, 18, 0]]) };
    expect(poseFrame(pose('Jump (j8)'), grounded)).toEqual({ pattern: 36, frame: 3 });
    expect(poseFrame(pose('Jump Back (j7)'), grounded)).toEqual({ pattern: 37, frame: 6 });
    const none: PoseFiles = { ...files(), hurtBoxes: () => [] };
    expect(poseFrame(pose('Jump (j8)'), none)).toEqual({ pattern: 36, frame: 7 });
    expect(poseFrame(pose('Jump Back (j7)'), none)).toEqual({ pattern: 37, frame: 6 });
  });

  /** The base, with frames for its ground 66 (pattern 43) and 44 (pattern 45), whose hurt boxes stand `heights` tall frame by frame (0: no hurt box). */
  const dashing = (heights: readonly number[]): PoseFiles => ({
    ...files([], { 0: 12, 13: 1, 35: 28, 36: 28, 37: 24, 43: heights.length, 45: heights.length, 68: 16, 69: 21 }),
    hurtBoxes: (_, frame) => (heights[frame] ? [[-14, -heights[frame], 16, 0]] : []),
  });

  it('dash and back dash on the first frame where the hurt boxes stand the least tall, in the pattern the command file starts for 66 or 44 on the ground', () => {
    const leaning = dashing([94, 94, 70, 50, 50, 70, 94]);
    expect(poseFrame(pose('Dash'), leaning)).toEqual({ pattern: 43, frame: 3 });
    expect(poseFrame(pose('Back Dash'), leaning)).toEqual({ pattern: 45, frame: 3 });
    expect(listedPoses('akiha', leaning).map((m) => m.input)).toEqual(['Stand', 'Crouch', 'Dash', 'Back Dash', 'Jump (j8)', 'Jump Back (j7)', 'Jump Forward (j9)', 'Air Dash', 'Air Dash Back']);
  });

  it('dash, when the hurt boxes never shrink: on the middle one of the frames that have a hurt box; with none at all, on the middle frame', () => {
    expect(poseFrame(pose('Back Dash'), dashing([90, 90, 90, 90, 90, 90, 90, 90]))).toEqual({ pattern: 45, frame: 4 });
    // Gone for six frames, back for four: a frame where the character is there.
    expect(poseFrame(pose('Dash'), dashing([0, 0, 0, 0, 0, 0, 121, 121, 121, 121]))).toEqual({ pattern: 43, frame: 8 });
    // Taller at the end than at the start: no shrink.
    expect(poseFrame(pose('Dash'), dashing([80, 80, 80, 96]))).toEqual({ pattern: 43, frame: 2 });
    expect(poseFrame(pose('Dash'), dashing([0, 0, 0, 0, 0, 0]))).toEqual({ pattern: 43, frame: 3 });
  });

  it("dash by the command's plain line, not another version's (a dash cancelled out of a move, a second back step)", () => {
    const lines = ['490 0606 00100101 00000100 595 0 0 0 0', '90 0606 00011101 00000100 60 0 0 0 1', '91 0404 00001101 00000100 55 0 0 0 0', '92 0404 00101101 00000100 54 0 0 0 0'];
    const team: PoseFiles = { ...files([], { 54: 4, 55: 4, 60: 4, 595: 4 }), commands: parseCommands(lines.join('\n')) };
    expect(poseFrame(pose('Dash'), team)?.pattern).toBe(60);
    expect(poseFrame(pose('Back Dash'), team)?.pattern).toBe(55);
    expect(poseFrame(pose('Dash'), { ...team, commands: parseCommands(lines[0]) })).toBeNull();
  });

  it("air dash on the second frame of the pattern the command file starts for 66 or 44 in the air, not the ground dash's", () => {
    expect(poseFrame(pose('Air Dash'), files())).toEqual({ pattern: 68, frame: 1 });
    expect(poseFrame(pose('Air Dash Back'), files())).toEqual({ pattern: 69, frame: 1 });
  });

  it('take the nearest frame after the chosen one that draws, else the nearest before', () => {
    expect(poseFrame(pose('Jump (j8)'), files(['36/8', '36/9']))).toEqual({ pattern: 36, frame: 10 });
    expect(poseFrame(pose('Crouch'), files([], { 13: 3 }))).toEqual({ pattern: 13, frame: 0 });
    expect(poseFrame(pose('Air Dash'), files(['68/1'], { 68: 2 }))).toEqual({ pattern: 68, frame: 0 });
  });

  it('are left out when the base has no such pattern, no air 66, or no frame that draws', () => {
    expect(poseFrame(pose('Jump (j8)'), files([], { 0: 12 }))).toBeNull();
    expect(poseFrame(pose('Air Dash'), { ...files(), commands: parseCommands('85 0606 00011101 00000100 43 0 0 0 1') })).toBeNull();
    expect(poseFrame(pose('Crouch'), files(['13/0']))).toBeNull();
    expect(listedPoses('akiha', files(['13/0'])).map((m) => m.input)).toEqual(['Stand', 'Jump (j8)', 'Jump Back (j7)', 'Jump Forward (j9)', 'Air Dash', 'Air Dash Back']);
  });

  it('list a crawl for Len and Kohaku only, where the command file has a line for 3: its second frame', () => {
    const every = ['Stand', 'Crouch', 'Jump (j8)', 'Jump Back (j7)', 'Jump Forward (j9)', 'Air Dash', 'Air Dash Back'];
    expect(listedPoses('akiha', files()).map((m) => m.input)).toEqual(every);
    expect(listedPoses('len', files()).map((m) => m.input)).toEqual(['Stand', 'Crouch', 'Catwalk ([3])', ...every.slice(2)]);
    expect(listedPoses('len', files())[2].sprite).toEqual({ base: 'len', pattern: 59, frame: 1 });
    expect(listedPoses('kohaku', files()).map((m) => m.input)).toEqual(['Stand', 'Crouch', 'Crawl ([3])', ...every.slice(2)]);
    // A moon whose command file has no line for 3 (Kohaku's Full and Half) lists none.
    const none = { ...files(), commands: parseCommands('86 0606 00000010 00000100 68 0 0 0 1\n88 0404 00001010 00000100 69 0 0 0 1') };
    expect(listedPoses('kohaku', none).map((m) => m.input)).toEqual(every);
  });

  it('are listed like moves: the name, no wiki picture, and the frame in the base', () => {
    expect(listedPoses('akiha', files())[0]).toEqual({ input: 'Stand', image: null, sprite: { base: 'akiha', pattern: 0, frame: 0 } });
  });
});
