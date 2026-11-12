// Transport bar and keyboard map (phase-2-poc.md §UI Transport, §Keyboard shortcuts; R8, R9,
// D14, D22).
import { SPEEDS } from './playback';
import { el, keepFocus } from './dom';

export type Action =
  | 'prevFrame'
  | 'nextFrame'
  | 'firstFrame'
  | 'lastFrame'
  | 'prevPattern'
  | 'nextPattern'
  | 'playPause'
  | 'loop'
  | 'slower'
  | 'faster'
  | 'moon0'
  | 'moon1'
  | 'moon2'
  | 'boxes'
  | 'readout'
  | 'zoomFit'
  | 'zoomIn'
  | 'zoomOut'
  | 'search'
  | 'escape';

/** The keyboard map (D22). Keys are KeyboardEvent.key values. */
export const KEYMAP: Record<string, Action> = {
  ArrowLeft: 'prevFrame',
  ArrowRight: 'nextFrame',
  Home: 'firstFrame',
  End: 'lastFrame',
  ArrowUp: 'prevPattern',
  ArrowDown: 'nextPattern',
  ' ': 'playPause',
  l: 'loop',
  L: 'loop',
  '[': 'slower',
  ']': 'faster',
  '1': 'moon0',
  '2': 'moon1',
  '3': 'moon2',
  b: 'boxes',
  B: 'boxes',
  r: 'readout',
  R: 'readout',
  f: 'zoomFit',
  F: 'zoomFit',
  '+': 'zoomIn',
  '=': 'zoomIn',
  '-': 'zoomOut',
  '_': 'zoomOut',
  '/': 'search',
  Escape: 'escape',
};

/**
 * The action for a key press, or null. Ignored in a text INPUT, SELECT or TEXTAREA except Esc
 * (phase 1 ruling 50). On a focused BUTTON, Space and Enter keep their native meaning (press
 * it). Ctrl/Alt/Meta combinations are left to the browser.
 */
export function actionFor(e: { key: string; ctrlKey?: boolean; altKey?: boolean; metaKey?: boolean }, targetTag: string | undefined): Action | null {
  if (e.ctrlKey || e.altKey || e.metaKey) return null;
  const action = KEYMAP[e.key];
  if (!action) return null;
  const tag = (targetTag ?? '').toUpperCase();
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(tag) && action !== 'escape') return null;
  if (tag === 'BUTTON' && (e.key === ' ' || e.key === 'Enter')) return null;
  return action;
}

/** The next speed in SPEEDS, clamped at the ends. */
export function stepSpeed(speed: number, d: number): number {
  const i = SPEEDS.indexOf(speed as (typeof SPEEDS)[number]);
  const at = i < 0 ? SPEEDS.indexOf(1) : i;
  return SPEEDS[Math.min(SPEEDS.length - 1, Math.max(0, at + d))];
}

export interface TransportHandlers {
  first(): void;
  prev(): void;
  playPause(): void;
  next(): void;
  last(): void;
  seek(frame: number): void;
  loop(): void;
  speed(v: number): void;
  zoom(v: 'fit' | number): void;
}

export class Transport {
  private readonly first = el<HTMLButtonElement>('t-first');
  private readonly prev = el<HTMLButtonElement>('t-prev');
  private readonly play = el<HTMLButtonElement>('t-play');
  private readonly next = el<HTMLButtonElement>('t-next');
  private readonly last = el<HTMLButtonElement>('t-last');
  private readonly scrub = el<HTMLInputElement>('t-scrub');
  private readonly pos = el<HTMLElement>('t-pos');
  private readonly loopBtn = el<HTMLButtonElement>('t-loop');
  private readonly speedSel = el<HTMLSelectElement>('t-speed');
  private readonly zoomSel = el<HTMLSelectElement>('t-zoom');

  constructor(h: TransportHandlers) {
    const buttons: [HTMLButtonElement, () => void][] = [
      [this.first, h.first],
      [this.prev, h.prev],
      [this.play, h.playPause],
      [this.next, h.next],
      [this.last, h.last],
      [this.loopBtn, h.loop],
    ];
    for (const [b, f] of buttons) {
      keepFocus(b);
      b.addEventListener('click', () => f());
    }
    this.scrub.addEventListener('input', () => h.seek(Number(this.scrub.value)));
    // After a mouse drag, give the keyboard back to the shortcuts.
    this.scrub.addEventListener('pointerup', () => this.scrub.blur());
    this.speedSel.addEventListener('change', () => {
      h.speed(Number(this.speedSel.value));
      this.speedSel.blur();
    });
    this.zoomSel.addEventListener('change', () => {
      const v = this.zoomSel.value;
      h.zoom(v === 'fit' ? 'fit' : Number(v));
      this.zoomSel.blur();
    });
  }

  /** Position, duration text and enabled state for the current pattern. */
  update(s: { frame: number; count: number; durationText: string; playing: boolean; loop: boolean; speed: number; zoom: 'fit' | number }): void {
    const none = s.count === 0;
    for (const b of [this.first, this.prev, this.play, this.next, this.last]) b.disabled = none;
    this.scrub.disabled = none;
    this.scrub.max = String(Math.max(s.count - 1, 0));
    this.scrub.value = String(none ? 0 : s.frame);
    this.pos.textContent = none ? '' : `${s.frame} / ${s.count} · ${s.durationText}`;
    this.play.textContent = s.playing ? '❚❚' : '▶︎'; // U+FE0E: text style, not emoji (as in index.html)
    this.play.setAttribute('aria-label', s.playing ? 'Pause' : 'Play');
    this.loopBtn.setAttribute('aria-pressed', String(s.loop));
    this.speedSel.value = String(s.speed);
    this.zoomSel.value = String(s.zoom);
  }
}
