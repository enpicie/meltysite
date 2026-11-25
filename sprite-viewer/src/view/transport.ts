// Transport bar and keyboard map (phase-2-poc.md §UI Transport, §Keyboard shortcuts; R8, R9,
// D22). 2026-11-21 (design note §Space, §Removed): Space plays and pauses everywhere except in a
// text field; the loop, speed and zoom controls and their keys are gone. 2026-11-22 (dispatch, Tab
// cycles palettes): Tab and Shift+Tab stepped the palette. 2026-11-22 (dispatch, zoom and export):
// + (=, numpad +) and - (numpad -) zoom, under the same rule as Space. 2026-11-24 (dispatch,
// palette keys): Tab and Shift+Tab are the browser's again; Shift+Right / Shift+Left step the
// palette, and Space on a focused button or checkbox presses it instead of playing.
import { el, keepFocus } from './dom';

export type Action =
  | 'prevFrame'
  | 'nextFrame'
  | 'firstFrame'
  | 'lastFrame'
  | 'prevPattern'
  | 'nextPattern'
  | 'playPause'
  | 'nextPalette'
  | 'prevPalette'
  | 'zoomIn'
  | 'zoomOut'
  | 'moon0'
  | 'moon1'
  | 'moon2'
  | 'boxes'
  | 'readout'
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
  // Shift+ArrowRight / Shift+ArrowLeft: nextPalette / prevPalette (actionFor). Tab is not mapped.
  '+': 'zoomIn', // Shift+= on most keyboards, and numpad +
  '=': 'zoomIn', // the unshifted + key
  '-': 'zoomOut', // also numpad -
  '1': 'moon0',
  '2': 'moon1',
  '3': 'moon2',
  b: 'boxes',
  B: 'boxes',
  r: 'readout',
  R: 'readout',
  '/': 'search',
  Escape: 'escape',
};

/** INPUT types you type text into. Others (range, checkbox, file, …) aren't text fields. */
const TEXT_INPUT_TYPES = new Set(['', 'text', 'search', 'email', 'url', 'tel', 'password', 'number']);

/** The focused element as far as the keyboard map cares. */
export interface KeyTarget {
  tagName?: string;
  /** An INPUT's type attribute. */
  type?: string;
  isContentEditable?: boolean;
}

/** Is `t` a field you type text into? */
export function isTextField(t: KeyTarget | null | undefined): boolean {
  if (!t) return false;
  const tag = (t.tagName ?? '').toUpperCase();
  if (tag === 'TEXTAREA' || t.isContentEditable) return true;
  return tag === 'INPUT' && TEXT_INPUT_TYPES.has((t.type ?? '').toLowerCase());
}

/** A control Space presses itself: a button, or a checkbox or radio input. */
export function isPressable(t: KeyTarget | null | undefined): boolean {
  if (!t) return false;
  const tag = (t.tagName ?? '').toUpperCase();
  return tag === 'BUTTON' || (tag === 'INPUT' && /^(checkbox|radio)$/i.test(t.type ?? ''));
}

/**
 * The action for a key press, or null. Ctrl/Alt/Meta combinations and Tab are left to the
 * browser. Esc works everywhere. Shift+Right / Shift+Left step the palette and + / - zoom
 * everywhere except in a text field (a focused button, checkbox or slider included; on the
 * slider that keeps it from moving too). Space plays and pauses except in a text field and on a
 * button or checkbox, which Space presses instead, so no key press does two things.
 * Other keys are ignored in an INPUT, SELECT or TEXTAREA (phase 1 ruling 50).
 */
export function actionFor(e: { key: string; shiftKey?: boolean; ctrlKey?: boolean; altKey?: boolean; metaKey?: boolean }, target: KeyTarget | null | undefined): Action | null {
  if (e.ctrlKey || e.altKey || e.metaKey) return null;
  if (e.shiftKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
    return isTextField(target) ? null : e.key === 'ArrowRight' ? 'nextPalette' : 'prevPalette';
  }
  const action = KEYMAP[e.key];
  if (!action) return null;
  if (action === 'escape') return action;
  if (action === 'playPause') return isTextField(target) || isPressable(target) ? null : action;
  if (action === 'zoomIn' || action === 'zoomOut') return isTextField(target) ? null : action;
  const tag = (target?.tagName ?? '').toUpperCase();
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(tag) || target?.isContentEditable) return null;
  return action;
}

/**
 * Is `t` in the site's own chrome around the viewer: the shared sidebar (`.side`, its links and
 * Menu button) or the skip link? There the page's shortcuts stand aside and the browser's keys
 * apply, so Space or Enter presses what is focused and the arrows do nothing to the viewer
 * (dispatch 2026-11-24, sprite viewer into the shell).
 */
export function isSiteChrome(t: { closest?(selector: string): unknown } | null | undefined): boolean {
  return Boolean(t?.closest?.('.side, .skip-link'));
}

export interface TransportHandlers {
  first(): void;
  prev(): void;
  playPause(): void;
  next(): void;
  last(): void;
  seek(frame: number): void;
}

export class Transport {
  private readonly first = el<HTMLButtonElement>('t-first');
  private readonly prev = el<HTMLButtonElement>('t-prev');
  private readonly play = el<HTMLButtonElement>('t-play');
  private readonly next = el<HTMLButtonElement>('t-next');
  private readonly last = el<HTMLButtonElement>('t-last');
  private readonly scrub = el<HTMLInputElement>('t-scrub');
  private readonly pos = el<HTMLElement>('t-pos');

  constructor(h: TransportHandlers) {
    const buttons: [HTMLButtonElement, () => void][] = [
      [this.first, h.first],
      [this.prev, h.prev],
      [this.play, h.playPause],
      [this.next, h.next],
      [this.last, h.last],
    ];
    for (const [b, f] of buttons) {
      keepFocus(b);
      b.addEventListener('click', () => f());
    }
    this.scrub.addEventListener('input', () => h.seek(Number(this.scrub.value)));
    // After a mouse drag, give the keyboard back to the shortcuts.
    this.scrub.addEventListener('pointerup', () => this.scrub.blur());
  }

  /** Position, duration text and enabled state for the current pattern. */
  update(s: { frame: number; count: number; durationText: string; playing: boolean }): void {
    const none = s.count === 0;
    for (const b of [this.first, this.prev, this.play, this.next, this.last]) b.disabled = none;
    this.scrub.disabled = none;
    this.scrub.max = String(Math.max(s.count - 1, 0));
    this.scrub.value = String(none ? 0 : s.frame);
    this.pos.textContent = none ? '' : `${s.frame} / ${s.count} · ${s.durationText}`;
    this.play.textContent = s.playing ? '❚❚' : '▶︎'; // U+FE0E: text style, not emoji (as in index.html)
    this.play.setAttribute('aria-label', s.playing ? 'Pause' : 'Play');
  }
}
