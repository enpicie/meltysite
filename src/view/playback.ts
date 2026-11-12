// Playback clock (docs/design/phase-2-poc.md §Duration and playback; R8, D11–D14). Pure: the
// caller passes the time (requestAnimationFrame's timestamp in the page, plain numbers in tests).

/** One game frame at 60 game frames per second, in ms. */
export const GAME_FRAME_MS = 1000 / 60;
/** Speeds offered by the transport (D14). */
export const SPEEDS = [0.25, 0.5, 1, 2] as const;
/** Safety bound on frames advanced in one tick (a tab resumed after a long sleep). */
const MAX_STEPS_PER_TICK = 10_000;

/** Game frames a frame lasts: its duration tag, or 1 when untagged or 0 (D11). */
export function gameFrames(duration: number | undefined): number {
  return Math.max(1, duration ?? 1);
}

/** Wall-clock ms a frame lasts at `speed` (speed divides the time). */
export function frameMs(duration: number | undefined, speed: number): number {
  return (gameFrames(duration) * GAME_FRAME_MS) / speed;
}

export interface ClockInput {
  /** Current frame index. */
  frame: number;
  /** Frames in the pattern. */
  count: number;
  duration(index: number): number | undefined;
  /** False while the frame's sprite is still decoding: the clock holds (D13). */
  ready(index: number): boolean;
  loop: boolean;
  speed: number;
}

/**
 * Accumulator clock. Each tick adds the elapsed time and advances as many frames as it covers,
 * so a slow tab skips frames instead of drifting. At the last frame it wraps to 0 when looping,
 * otherwise it stops on the last frame and `playing` turns false. Frames are played linearly;
 * jump and loop tags aren't followed (D12).
 */
export class PlaybackClock {
  playing = false;
  private acc = 0;
  private last: number | null = null;
  /** The previous tick ended on a frame whose sprite was pending. */
  private holding = false;

  start(now: number): void {
    this.playing = true;
    this.acc = 0;
    this.last = now;
    this.holding = false;
  }

  stop(): void {
    this.playing = false;
    this.acc = 0;
    this.last = null;
    this.holding = false;
  }

  /** Returns the frame to show at `now`. */
  tick(now: number, input: ClockInput): number {
    let frame = input.frame;
    if (!this.playing || input.count <= 0) return frame;
    let elapsed = this.last === null ? 0 : Math.max(0, now - this.last);
    this.last = now;
    if (!input.ready(frame)) {
      this.holding = true; // hold: time spent waiting for a sprite is dropped (D13)
      return frame;
    }
    if (this.holding) {
      this.holding = false;
      elapsed = 0; // the gap since the last pending tick was waiting time too
    }
    this.acc += elapsed;
    for (let steps = 0; steps < MAX_STEPS_PER_TICK; steps++) {
      const need = frameMs(input.duration(frame), input.speed);
      if (this.acc < need) break;
      this.acc -= need;
      if (frame + 1 < input.count) {
        frame++;
      } else if (input.loop) {
        frame = 0;
      } else {
        this.stop();
        return frame;
      }
      if (!input.ready(frame)) {
        this.acc = 0; // the new frame gets its full duration once its sprite arrives
        this.holding = true;
        break;
      }
    }
    return frame;
  }
}
