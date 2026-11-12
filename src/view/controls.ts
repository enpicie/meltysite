// Readout, status line and box legend (phase-1.md §Controls and readout, rulings 46–51;
// phase-2-poc.md §UI Readout, Status line, Boxes; R7, R9, D21). Pattern, frame and zoom
// controls moved to patternList.ts and transport.ts in phase 2.
import type { Frame, Pattern } from '../formats/ha6';
import { el, keepFocus } from './dom';
import { gameFrames } from './playback';
import { CATEGORIES, slotCategory } from './stage';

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
  pattern: Pattern;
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
  private readonly app = el<HTMLElement>('app');
  private readonly pre = el<HTMLPreElement>('readout');
  private readonly toggleBtn = el<HTMLButtonElement>('readout-toggle');

  constructor() {
    keepFocus(this.toggleBtn);
    this.toggleBtn.addEventListener('click', () => this.toggle());
  }

  toggle(): void {
    const hidden = this.app.classList.toggle('readout-hidden');
    this.toggleBtn.setAttribute('aria-expanded', String(!hidden));
  }

  clear(): void {
    this.pre.textContent = '';
  }

  /** Monospace block, one field per line; boxes in ascending slot order (ruling 51). */
  set(info: ReadoutInfo): void {
    const { pattern, frameIndex, frame } = info;
    const lines = [`pattern  ${patternLabel(pattern)}${info.nameFrom ? `  (name from ${info.nameFrom})` : ''}`];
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
  private readonly source = el<HTMLElement>('source');

  set(text: string, error = false): void {
    this.elStatus.textContent = text;
    this.elStatus.title = text;
    this.elStatus.classList.toggle('error', error);
  }

  setSource(label: string): void {
    this.source.textContent = label;
  }
}

/** Seven toggle chips in ha6.md category colors, all on by default (R7, D21). */
export class Legend {
  private readonly root = el<HTMLElement>('legend');
  readonly visible: boolean[] = CATEGORIES.map(() => true);
  private readonly buttons: HTMLButtonElement[];

  constructor(onChange: () => void) {
    this.buttons = CATEGORIES.map((c, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-pressed', 'true');
      b.title = `Slots ${c.slots}: show / hide (B toggles all)`;
      const sw = document.createElement('span');
      sw.className = 'swatch';
      sw.style.background = `rgb(${c.rgb.join(', ')})`;
      const label = document.createElement('span');
      label.textContent = `${c.label} ${c.slots}`;
      b.append(sw, label);
      keepFocus(b);
      b.addEventListener('click', () => {
        this.visible[i] = !this.visible[i];
        this.sync();
        onChange();
      });
      return b;
    });
    this.root.replaceChildren(...this.buttons);
  }

  /** B: all off if any is on, otherwise all on. */
  toggleAll(): void {
    const to = !this.visible.some((v) => v);
    this.visible.fill(to);
    this.sync();
  }

  private sync(): void {
    this.buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(this.visible[i])));
  }
}

/** The data folder input (phase 1 ruling 10). */
export function folderInput(): HTMLInputElement {
  return el<HTMLInputElement>('folder');
}
