// Readout, status line and overlay toggles (phase-1.md §Controls and readout, rulings 46–51;
// phase-2-poc.md §UI Readout, Status line, Boxes; R7, R9, D21; design note 2026-11-21 §Overlay
// toggles: Boxes, Origin, Ground and All beside the category chips; the readout starts hidden).
// 2026-11-25 (dispatch, readout overlay): the readout is text over the stage's upper right,
// shown and hidden by the eye button there; it was a column on the right with a bar button.
import type { Frame, Pattern } from '../formats/ha6';
import { el, keepFocus } from './dom';
import { gameFrames } from './playback';
import { CATEGORIES, slotCategory, type OverlayFlags } from './stage';

/** `id — name`, or the id alone when the pattern has no name (ruling 30). */
export function patternLabel(p: Pattern): string {
  return p.name ? `${p.id} — ${p.name}` : `${p.id}`;
}

/** "3f", or "none (1 assumed)" for an untagged frame (D11); 0 notes that it plays as 1. */
export function durationText(frame: Frame | null): string {
  if (!frame) return '';
  if (frame.duration === undefined) return 'none (1 assumed)';
  if (frame.duration < 1) return `${frame.duration}f (plays as ${gameFrames(frame.duration)})`;
  return `${frame.duration}f`;
}

export interface ReadoutInfo {
  /** `name` is what the viewer shows; `gameName` the game's own (src/names/names.ts withNames). */
  pattern: Pattern & { gameName?: string; note?: string };
  /** e.g. "Full (akiha_1.txt)"; null for a single-file character. */
  moon: string | null;
  /** The HA6 file the pattern came from. */
  layer: string;
  /** Set when the name was borrowed from an earlier layer (D10). */
  nameFrom: string | null;
  frameIndex: number;
  frame: Frame | null;
  /** e.g. "36 · aki00_036.bmp", "36 · decoding…", or a missing-sprite reason (ruling 45). */
  sprite: string;
  /** e.g. "0 / 8 bpp"; null when unknown. */
  spriteType: string | null;
}

export class Readout {
  private readonly pre = el<HTMLPreElement>('readout');
  private readonly toggleBtn = el<HTMLButtonElement>('readout-toggle');

  constructor() {
    keepFocus(this.toggleBtn);
    this.toggleBtn.addEventListener('click', () => this.toggle());
  }

  /**
   * Shows or hides the readout over the stage (hidden at start: index.html). Only the text
   * changes: the stage keeps its size, so nothing is redrawn.
   */
  toggle(): void {
    this.pre.hidden = !this.pre.hidden;
    this.toggleBtn.setAttribute('aria-pressed', String(!this.pre.hidden));
  }

  clear(): void {
    this.pre.textContent = '';
  }

  /** Monospace block, one field per line; boxes in ascending slot order (ruling 51). */
  set(info: ReadoutInfo): void {
    const { pattern, frameIndex, frame } = info;
    const lines = [`pattern  ${patternLabel(pattern)}${info.nameFrom ? `  (name from ${info.nameFrom})` : ''}`];
    if (pattern.gameName !== undefined && pattern.gameName !== pattern.name) lines.push(`game     ${pattern.gameName || '(no name)'}`);
    if (pattern.note) lines.push(`note     ${pattern.note}`);
    if (info.moon) lines.push(`moon     ${info.moon}`);
    lines.push(`layer    ${info.layer}`);
    if (!frame) {
      lines.push('frame    no frames');
    } else {
      lines.push(`frame    ${frameIndex} / ${pattern.frames.length}`);
      lines.push(`duration ${durationText(frame)}`);
      lines.push(`sprite   ${info.sprite}`);
      lines.push(`type     ${info.spriteType ?? '—'}`);
      lines.push(`offset   (${frame.offsetX}, ${frame.offsetY})`);
      const boxes = [...frame.boxes].sort((a, b) => a[0] - b[0]);
      for (const [slot, [x1, y1, x2, y2]] of boxes) {
        lines.push(`slot ${String(slot).padStart(2, '0')} ${slotCategory(slot).name} [${x1}, ${y1}, ${x2}, ${y2}]`);
      }
    }
    this.pre.textContent = lines.join('\n');
  }
}

export class Status {
  private readonly elStatus = el<HTMLElement>('status');

  set(text: string, error = false): void {
    this.elStatus.textContent = text;
    this.elStatus.title = text;
    this.elStatus.classList.toggle('error', error);
  }
}

// ---------------------------------------------------------------------------
// Overlay toggles (pure state changes, then the DOM)
// ---------------------------------------------------------------------------

/** Everything on: every box category, the origin and the ground line. */
export function allShown(f: OverlayFlags): boolean {
  return f.origin && f.ground && f.categories.every((v) => v);
}

/** Boxes (B): all categories off if any is on, otherwise all on. */
export function toggleBoxes(f: OverlayFlags): OverlayFlags {
  const to = !f.categories.some((v) => v);
  return { ...f, categories: f.categories.map(() => to) };
}

/** All: everything off if anything is shown, otherwise everything on. */
export function toggleAll(f: OverlayFlags): OverlayFlags {
  const to = !(f.origin || f.ground || f.categories.some((v) => v));
  return { categories: f.categories.map(() => to), origin: to, ground: to };
}

/**
 * The Overlays section: All, Boxes, Origin and Ground buttons, then seven category chips in
 * ha6.md colors (R7, D21) that double as the box legend. Everything starts on.
 */
export class Overlays {
  flags: OverlayFlags = { categories: CATEGORIES.map(() => true), origin: true, ground: true };
  private readonly all = el<HTMLButtonElement>('ov-all');
  private readonly boxes = el<HTMLButtonElement>('ov-boxes');
  private readonly origin = el<HTMLButtonElement>('ov-origin');
  private readonly ground = el<HTMLButtonElement>('ov-ground');
  private readonly chips: HTMLButtonElement[];
  private readonly onChange: () => void;

  constructor(onChange: () => void) {
    this.onChange = onChange;
    const on = (b: HTMLButtonElement, change: (f: OverlayFlags) => OverlayFlags) => {
      keepFocus(b);
      b.addEventListener('click', () => this.apply(change(this.flags)));
    };
    on(this.all, toggleAll);
    on(this.boxes, toggleBoxes);
    on(this.origin, (f) => ({ ...f, origin: !f.origin }));
    on(this.ground, (f) => ({ ...f, ground: !f.ground }));
    this.chips = CATEGORIES.map((c, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.title = `Slots ${c.slots}: show / hide`;
      const sw = document.createElement('span');
      sw.className = 'swatch';
      sw.style.background = `rgb(${c.rgb.join(', ')})`;
      const label = document.createElement('span');
      label.textContent = `${c.label} ${c.slots}`;
      b.append(sw, label);
      on(b, (f) => ({ ...f, categories: f.categories.map((v, j) => (j === i ? !v : v)) }));
      return b;
    });
    el<HTMLElement>('legend').replaceChildren(...this.chips);
    this.sync();
  }

  /** B key. */
  toggleBoxes(): void {
    this.apply(toggleBoxes(this.flags));
  }

  private apply(f: OverlayFlags): void {
    this.flags = f;
    this.sync();
    this.onChange();
  }

  private sync(): void {
    const f = this.flags;
    this.all.setAttribute('aria-pressed', String(allShown(f)));
    this.boxes.setAttribute('aria-pressed', String(f.categories.some((v) => v)));
    this.origin.setAttribute('aria-pressed', String(f.origin));
    this.ground.setAttribute('aria-pressed', String(f.ground));
    this.chips.forEach((b, i) => b.setAttribute('aria-pressed', String(f.categories[i])));
  }
}
