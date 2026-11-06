// Pattern / frame / zoom controls, readout and status line (doc §Controls and readout;
// rulings 46–51). Binds the elements declared in index.html.
import type { Frame, Pattern } from '../formats/ha6';
import { slotCategory } from './stage';

function el<T extends HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`#${id} missing from index.html`);
  return e as T;
}

/** `id — name`, or the id alone when the pattern has no name (ruling 30). */
export function patternLabel(p: Pattern): string {
  return p.name ? `${p.id} — ${p.name}` : `${p.id}`;
}

export interface ReadoutInfo {
  pattern: Pattern;
  frameIndex: number;
  frame: Frame | null;
  /** e.g. "36 · aki00_036.bmp", "36 · decoding…", or a missing-sprite reason (ruling 45). */
  sprite: string;
  /** e.g. "0 / 8 bpp"; null when unknown. */
  spriteType: string | null;
}

export class Controls {
  readonly folder = el<HTMLInputElement>('folder');
  private readonly patternSel = el<HTMLSelectElement>('pattern');
  private readonly frameInput = el<HTMLInputElement>('frame');
  private readonly prevBtn = el<HTMLButtonElement>('prev');
  private readonly nextBtn = el<HTMLButtonElement>('next');
  private readonly zoomSel = el<HTMLSelectElement>('zoom');
  private readonly readout = el<HTMLPreElement>('readout');
  private readonly status = el<HTMLElement>('status');

  private patterns: Pattern[] = [];
  private patternIndex = -1;
  private frame = 0;
  private readonly onChange: () => void;

  constructor(onChange: () => void) {
    this.onChange = onChange;
    this.patternSel.addEventListener('change', () => {
      this.selectPattern(this.patternSel.selectedIndex);
    });
    this.frameInput.addEventListener('change', () => {
      const n = this.frameCount();
      if (n === 0) return;
      const v = Math.trunc(Number(this.frameInput.value));
      this.frame = Number.isFinite(v) ? Math.min(Math.max(v, 0), n - 1) : 0; // typed values clamp
      this.sync();
      this.onChange();
    });
    this.prevBtn.addEventListener('click', () => this.stepFrame(-1));
    this.nextBtn.addEventListener('click', () => this.stepFrame(1));
    this.zoomSel.addEventListener('change', () => this.onChange());
    // One keydown listener (ruling 50): ←/→ frames, ↑/↓ patterns; ignored inside form controls.
    window.addEventListener('keydown', (e) => {
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return;
      const step: Record<string, () => void> = {
        ArrowLeft: () => this.stepFrame(-1),
        ArrowRight: () => this.stepFrame(1),
        ArrowUp: () => this.stepPattern(-1),
        ArrowDown: () => this.stepPattern(1),
      };
      const f = step[e.key];
      if (!f) return;
      e.preventDefault();
      f();
    });
  }

  get zoom(): number {
    return Number(this.zoomSel.value) || 2;
  }

  get current(): { pattern: Pattern; frameIndex: number; frame: Frame | null } | null {
    const p = this.patterns[this.patternIndex];
    if (!p) return null;
    return { pattern: p, frameIndex: this.frame, frame: p.frames[this.frame] ?? null };
  }

  /** Load a character's patterns and select the default (ruling 47) at frame 0. */
  setPatterns(patterns: Pattern[]): void {
    this.patterns = patterns;
    this.patternSel.replaceChildren(
      ...patterns.map((p) => {
        const o = document.createElement('option');
        o.value = String(p.id);
        o.textContent = patternLabel(p);
        return o;
      }),
    );
    const zero = patterns.findIndex((p) => p.id === 0);
    this.selectPattern(patterns.length === 0 ? -1 : zero >= 0 ? zero : 0);
  }

  clear(): void {
    this.patterns = [];
    this.patternIndex = -1;
    this.frame = 0;
    this.patternSel.replaceChildren();
    this.sync();
    this.readout.textContent = '';
  }

  private frameCount(): number {
    return this.patterns[this.patternIndex]?.frames.length ?? 0;
  }

  private selectPattern(i: number): void {
    this.patternIndex = i;
    this.frame = 0; // changing pattern resets the frame (ruling 49)
    this.sync();
    this.onChange();
  }

  /** Frame stepping wraps (ruling 49). */
  stepFrame(d: number): void {
    const n = this.frameCount();
    if (n === 0) return;
    this.frame = (((this.frame + d) % n) + n) % n;
    this.sync();
    this.onChange();
  }

  /** Pattern stepping wraps (ruling 49). */
  stepPattern(d: number): void {
    const n = this.patterns.length;
    if (n === 0) return;
    this.selectPattern((((this.patternIndex + d) % n) + n) % n);
  }

  private sync(): void {
    if (this.patternIndex >= 0) this.patternSel.selectedIndex = this.patternIndex;
    const n = this.frameCount();
    const none = n === 0; // zero-frame pattern: frame controls disabled (ruling 49)
    this.frameInput.disabled = none;
    this.prevBtn.disabled = none;
    this.nextBtn.disabled = none;
    this.patternSel.disabled = this.patterns.length === 0;
    this.frameInput.min = '0';
    this.frameInput.max = String(Math.max(n - 1, 0));
    this.frameInput.value = none ? '' : String(this.frame);
  }

  /** Monospace block, one field per line; boxes in ascending slot order (ruling 51). */
  setReadout(info: ReadoutInfo): void {
    const { pattern, frameIndex, frame } = info;
    const lines = [`pattern  ${patternLabel(pattern)}`];
    if (!frame) {
      lines.push('frame    no frames');
    } else {
      lines.push(`frame    ${frameIndex} / ${pattern.frames.length}`);
      lines.push(`sprite   ${info.sprite}`);
      lines.push(`type     ${info.spriteType ?? '—'}`);
      lines.push(`offset   (${frame.offsetX}, ${frame.offsetY})`);
      const boxes = [...frame.boxes].sort((a, b) => a[0] - b[0]);
      lines.push(`boxes    ${boxes.length}`);
      for (const [slot, [x1, y1, x2, y2]] of boxes) {
        lines.push(`slot ${String(slot).padStart(2, '0')} ${slotCategory(slot).name} [${x1}, ${y1}, ${x2}, ${y2}]`);
      }
    }
    this.readout.textContent = lines.join('\n');
  }

  setStatus(text: string, error = false): void {
    this.status.textContent = text;
    this.status.classList.toggle('error', error);
  }
}
