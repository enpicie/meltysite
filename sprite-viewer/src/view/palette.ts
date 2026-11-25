// Which palette is on (dispatch 2026-11-22, Tab cycles palettes; the keys are Shift+Right /
// Shift+Left since 2026-11-24). Pure state, no DOM: main.ts
// shows `text` and asks for `palette` when it requests and looks up sprites.

/**
 * A position in the character's palette cycle (the slots from pal.ts paletteCycle). The position,
 * not the slot, is what carries over: it survives pattern, frame and moon changes, and on a new
 * cycle (a character change) it is kept when in range, else reset to 0 (requirement 4).
 */
export class PaletteCycle {
  private slots: number[] = [];
  private pos = 0;

  /** A new character's or moon's cycle. */
  setSlots(slots: number[]): void {
    this.slots = [...slots];
    if (this.pos >= this.slots.length) this.pos = 0;
  }

  /** Shift+Right (+1) and Shift+Left (−1), wrapping at both ends. False when there is nothing to cycle. */
  step(d: number): boolean {
    const n = this.slots.length;
    if (n === 0) return false;
    this.pos = (((this.pos + d) % n) + n) % n;
    return true;
  }

  /** The palette index for decode requests and the bitmap cache: palette 0 with no cycle. */
  get palette(): number {
    return this.slots[this.pos] ?? 0;
  }

  /** The number shown on screen (from 1); null with no cycle. */
  get shown(): number | null {
    return this.slots.length === 0 ? null : this.pos + 1;
  }

  /** "Palette 3 / 36", numbered from 1; '' with no cycle. */
  get text(): string {
    return this.shown === null ? '' : `Palette ${this.shown} / ${this.slots.length}`;
  }
}
