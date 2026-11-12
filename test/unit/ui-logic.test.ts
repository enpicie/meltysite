// Phase 2 (docs/design/phase-2-poc.md §UI Pattern panel, Transport, §Keyboard shortcuts; R6, R8,
// D14, D22): the pure parts of the UI — search matching, the keyboard map, speed stepping.
import * as fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { matches } from '../../src/view/patternList';
import { queryAfter } from '../../src/view/patternList';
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

describe('search text across a view change (acceptance review A9, caller ruling)', () => {
  it('a character change clears the search', () => {
    expect(queryAfter('character', '12')).toBe('');
    expect(queryAfter('character', 'ジャンプ')).toBe('');
    expect(queryAfter('character', '')).toBe('');
  });
  it('a moon change keeps the search exactly as typed', () => {
    expect(queryAfter('moon', '12')).toBe('12');
    expect(queryAfter('moon', ' ジャンプ ')).toBe(' ジャンプ ');
    expect(queryAfter('moon', '')).toBe('');
  });
});

describe('transport buttons (acceptance review A2)', () => {
  // The markup is the source of truth for the order, glyphs and labels; read it as text.
  const html = fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  const buttons = [...html.matchAll(/<button id="(t-(?:first|prev|play|next|last))"[^>]*aria-label="([^"]+)"[^>]*>([^<]*)<\/button>/g)].map(
    ([, id, label, text]) => ({ id, label, glyph: text.replace(/&#xFE0E;/g, '') }),
  );

  it('reads first, previous, play, next, last, each with a plain label', () => {
    expect(buttons.map((b) => [b.id, b.label])).toEqual([
      ['t-first', 'First frame'],
      ['t-prev', 'Previous frame'],
      ['t-play', 'Play'],
      ['t-next', 'Next frame'],
      ['t-last', 'Last frame'],
    ]);
  });

  it('uses mirrored glyphs around play: the step buttons are each other reversed', () => {
    const g = Object.fromEntries(buttons.map((b) => [b.id, b.glyph]));
    expect(g['t-play']).toBe('▶');
    expect([g['t-first'], g['t-prev'], g['t-next'], g['t-last']]).toEqual(['⏮', '|◀', '▶|', '⏭']);
    const mirror = (s: string) => [...s].reverse().map((c) => ({ '◀': '▶', '▶': '◀', '⏮': '⏭', '⏭': '⏮' })[c] ?? c).join('');
    expect(mirror(g['t-prev'])).toBe(g['t-next']);
    expect(mirror(g['t-first'])).toBe(g['t-last']);
    // No step button shows the play glyph alone, so play can't be mistaken for a step.
    expect([g['t-prev'], g['t-next']]).not.toContain(g['t-play']);
  });
});
