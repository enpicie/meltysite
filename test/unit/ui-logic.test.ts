// Phase 2 (docs/design/phase-2-poc.md §UI Pattern panel, Transport, §Keyboard shortcuts; R6, R8,
// D14, D22): the pure parts of the UI — search matching, the keyboard map, speed stepping.
import { describe, expect, it } from 'vitest';
import { matches } from '../../src/view/patternList';
import { actionFor, KEYMAP, stepSpeed } from '../../src/view/transport';

describe('pattern search: id prefix or case-insensitive name substring', () => {
  const p = { id: 122, name: 'EX髪呼び出し' };
  it('matches an id prefix, not an id infix', () => {
    expect(matches(p, '12')).toBe(true);
    expect(matches(p, '122')).toBe(true);
    expect(matches(p, '22')).toBe(false);
  });
  it('matches a name substring case-insensitively', () => {
    expect(matches(p, 'ex')).toBe(true);
    expect(matches(p, '呼び')).toBe(true);
    expect(matches(p, 'zz')).toBe(false);
  });
  it('an empty or blank query matches everything', () => {
    expect(matches(p, '')).toBe(true);
    expect(matches(p, '   ')).toBe(true);
  });
});

describe('keyboard map (D22)', () => {
  it('has every key the doc names', () => {
    const want: Record<string, string> = {
      ArrowLeft: 'prevFrame',
      ArrowRight: 'nextFrame',
      Home: 'firstFrame',
      End: 'lastFrame',
      ArrowUp: 'prevPattern',
      ArrowDown: 'nextPattern',
      ' ': 'playPause',
      l: 'loop',
      '[': 'slower',
      ']': 'faster',
      '1': 'moon0',
      '2': 'moon1',
      '3': 'moon2',
      b: 'boxes',
      r: 'readout',
      f: 'zoomFit',
      '+': 'zoomIn',
      '-': 'zoomOut',
      '/': 'search',
      Escape: 'escape',
    };
    for (const [k, a] of Object.entries(want)) expect(KEYMAP[k], k).toBe(a);
  });

  it('is ignored in INPUT, SELECT and TEXTAREA except Esc (phase 1 ruling 50)', () => {
    for (const tag of ['INPUT', 'SELECT', 'TEXTAREA']) {
      expect(actionFor({ key: 'ArrowLeft' }, tag)).toBeNull();
      expect(actionFor({ key: ' ' }, tag)).toBeNull();
      expect(actionFor({ key: '/' }, tag)).toBeNull();
      expect(actionFor({ key: 'Escape' }, tag)).toBe('escape');
    }
  });

  it('works on the page body and lets a focused button keep Space/Enter', () => {
    expect(actionFor({ key: ' ' }, 'BODY')).toBe('playPause');
    expect(actionFor({ key: ' ' }, 'BUTTON')).toBeNull();
    expect(actionFor({ key: 'ArrowRight' }, 'BUTTON')).toBe('nextFrame');
    expect(actionFor({ key: 'ArrowRight' }, undefined)).toBe('nextFrame');
  });

  it('leaves Ctrl/Alt/Meta combinations to the browser, and unknown keys alone', () => {
    expect(actionFor({ key: 'r', ctrlKey: true }, 'BODY')).toBeNull();
    expect(actionFor({ key: 'f', metaKey: true }, 'BODY')).toBeNull();
    expect(actionFor({ key: 'q' }, 'BODY')).toBeNull();
  });
});

describe('speed steps (D14: 0.25, 0.5, 1, 2)', () => {
  it('[ and ] move one step and clamp at the ends', () => {
    expect(stepSpeed(1, 1)).toBe(2);
    expect(stepSpeed(2, 1)).toBe(2);
    expect(stepSpeed(1, -1)).toBe(0.5);
    expect(stepSpeed(0.5, -1)).toBe(0.25);
    expect(stepSpeed(0.25, -1)).toBe(0.25);
  });
});
