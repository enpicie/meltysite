// Phase 2 acceptance 1 (docs/design/phase-2-poc.md §Test plan 1, §Duration and playback; R8,
// D11–D14): the playback clock with an injected time source.
import { describe, expect, it } from 'vitest';
import { frameMs, gameFrames, GAME_FRAME_MS, PlaybackClock, type ClockInput } from '../../src/view/playback';

/** Drives a clock over `durations`, returning the frame shown at each requested time. */
function run(
  durations: (number | undefined)[],
  times: number[],
  opts: { loop?: boolean; speed?: number; ready?: (i: number, t: number) => boolean } = {},
): { frames: number[]; clock: PlaybackClock } {
  const clock = new PlaybackClock();
  clock.start(0);
  let frame = 0;
  const frames: number[] = [];
  for (const t of times) {
    const input: ClockInput = {
      frame,
      count: durations.length,
      duration: (i) => durations[i],
      ready: (i) => (opts.ready ? opts.ready(i, t) : true),
      loop: opts.loop ?? true,
      speed: opts.speed ?? 1,
    };
    frame = clock.tick(t, input);
    frames.push(frame);
  }
  return { frames, clock };
}

const EPS = 0.01;

describe('frame timing (60 game frames per second)', () => {
  it('a 3f frame lasts 50 ms', () => {
    expect(frameMs(3, 1)).toBeCloseTo(50, 6);
    const { frames } = run([3, 3], [50 - EPS, 50 + EPS]);
    expect(frames).toEqual([0, 1]);
  });

  it('speed divides the time: 0.5× doubles it, 2× halves it', () => {
    expect(frameMs(3, 0.5)).toBeCloseTo(100, 6);
    expect(frameMs(3, 2)).toBeCloseTo(25, 6);
    expect(run([3, 3], [100 - EPS, 100 + EPS], { speed: 0.5 }).frames).toEqual([0, 1]);
    expect(run([3, 3], [25 - EPS, 25 + EPS], { speed: 2 }).frames).toEqual([0, 1]);
  });

  it('a missing duration plays as 1 game frame (D11)', () => {
    expect(gameFrames(undefined)).toBe(1);
    expect(run([undefined, 5], [GAME_FRAME_MS - EPS, GAME_FRAME_MS + EPS]).frames).toEqual([0, 1]);
  });

  it('duration 0 plays as 1 game frame (D11)', () => {
    expect(gameFrames(0)).toBe(1);
    expect(run([0, 5], [GAME_FRAME_MS - EPS, GAME_FRAME_MS + EPS]).frames).toEqual([0, 1]);
  });
});

describe('end of pattern', () => {
  it('loop on: wraps from the last frame to 0', () => {
    // frames of 1f each: 0 → 1 → 2 → 0
    const t = (n: number) => n * GAME_FRAME_MS + EPS;
    expect(run([1, 1, 1], [t(1), t(2), t(3), t(4)]).frames).toEqual([1, 2, 0, 1]);
  });

  it('loop off: stops on the last frame and pauses', () => {
    const t = (n: number) => n * GAME_FRAME_MS + EPS;
    const { frames, clock } = run([1, 1, 1], [t(1), t(2), t(3), t(10)], { loop: false });
    expect(frames).toEqual([1, 2, 2, 2]);
    expect(clock.playing).toBe(false);
  });
});

describe('catch-up and hold', () => {
  it('a long gap advances as many frames as the time covers (skips, no drift)', () => {
    // 2f + 2f + 2f = 100 ms per cycle; at 250 ms: 2 full cycles (200) + 50 ms → frame 1 (frames 0..33, 33..66 → frame 1 starts at 33.3)
    const { frames } = run([2, 2, 2], [250]);
    expect(frames).toEqual([1]);
  });

  it('time is kept across ticks: four 12.5 ms ticks reach a 3f (50 ms) boundary', () => {
    const { frames } = run([3, 3], [12.5, 25, 37.5, 50 + EPS]);
    expect(frames).toEqual([0, 0, 0, 1]);
  });

  it('holds while the current sprite is pending and does not bank the waiting time (D13)', () => {
    // frame 0 not ready until t = 500; then it still lasts its full 50 ms. Three frames, so a
    // wrap can't land back on 0 by coincidence.
    const ready = (i: number, t: number) => i !== 0 || t >= 500;
    const { frames } = run([3, 3, 3], [100, 400, 500, 549, 551], { ready });
    expect(frames).toEqual([0, 0, 0, 0, 1]);
  });

  it('stops catching up at a frame whose sprite is pending, and gives it a full duration once ready', () => {
    // 1f frames; frame 1 pending until t = 1000. A 500 ms gap would otherwise run far ahead.
    const ready = (i: number, t: number) => i !== 1 || t >= 1000;
    const { frames } = run([1, 1, 1, 1], [500, 1000, 1000 + GAME_FRAME_MS - EPS, 1000 + GAME_FRAME_MS + EPS], { ready });
    expect(frames).toEqual([1, 1, 1, 2]);
  });

  it('a stopped clock never advances', () => {
    const clock = new PlaybackClock();
    const input: ClockInput = { frame: 0, count: 3, duration: () => 1, ready: () => true, loop: true, speed: 1 };
    expect(clock.tick(1000, input)).toBe(0);
    clock.start(0);
    clock.stop();
    expect(clock.tick(1000, input)).toBe(0);
  });

  it('an empty pattern never advances', () => {
    const clock = new PlaybackClock();
    clock.start(0);
    const input: ClockInput = { frame: 0, count: 0, duration: () => 1, ready: () => true, loop: true, speed: 1 };
    expect(clock.tick(1000, input)).toBe(0);
  });
});
