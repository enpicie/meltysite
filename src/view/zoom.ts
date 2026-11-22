// Zoom on top of the auto-fit (dispatch 2026-11-22, requirement 1). Pure state, no DOM: main.ts
// wires the −, + and Reset buttons and the keys, and passes `factor` to the stage.

/** Each press multiplies (or divides) the scale by this. */
export const ZOOM_STEP = 1.25;
/** Steps below the fit: 1.25^−4 ≈ ×0.41. */
export const MIN_ZOOM_STEPS = -4;
/** Steps above the fit: 1.25^10 ≈ ×9.31. */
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

  /** Back to the auto-fit (multiplier 1). False when already there. */
  reset(): boolean {
    return this.set(0);
  }

  /** The multiplier on the auto-fit scale: ZOOM_STEP ** steps. */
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
