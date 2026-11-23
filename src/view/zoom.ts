// Zoom on top of the default scale (dispatch 2026-11-22, requirement 1; dispatch 2026-11-23: the
// default scale replaced the per-move fit, and the range was chosen again). Pure state, no DOM:
// main.ts wires the −, + and Reset buttons and the keys, and passes `factor` to the stage.

/** Each press multiplies (or divides) the scale by this. */
export const ZOOM_STEP = 1.25;
/** Steps below the default: 1.25^−6 ≈ ×0.26 (about 1220 game px of height on the stage). */
export const MIN_ZOOM_STEPS = -6;
/** Steps above the default: 1.25^10 ≈ ×9.31 (about 34 game px of height on the stage). */
export const MAX_ZOOM_STEPS = 10;

/**
 * The zoom multiplier, held as a whole number of steps so Reset and in/out round trips are
 * exact. It is never reset by anything but `reset()`: frames, patterns, moons, characters and
 * palettes all keep it.
 */
export class Zoom {
  private steps = 0;

  /** + (and =, numpad +). False when already at the limit. */
  in(): boolean {
    return this.set(this.steps + 1);
  }

  /** − (and numpad −). False when already at the limit. */
  out(): boolean {
    return this.set(this.steps - 1);
  }

  /** Back to the default scale (multiplier 1). False when already there. */
  reset(): boolean {
    return this.set(0);
  }

  /** The multiplier on the default scale: ZOOM_STEP ** steps. */
  get factor(): number {
    return ZOOM_STEP ** this.steps;
  }

  private set(steps: number): boolean {
    const s = Math.min(MAX_ZOOM_STEPS, Math.max(MIN_ZOOM_STEPS, steps));
    if (s === this.steps) return false;
    this.steps = s;
    return true;
  }
}
