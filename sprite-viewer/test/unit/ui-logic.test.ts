// Phase 2 (docs/design/phase-2-poc.md §UI Pattern panel, Transport, §Keyboard shortcuts; R6, R8,
// D22): the pure parts of the UI — search matching, the keyboard map, overlay toggles.
// 2026-11-21 (design note §Space, §Overlay toggles, §Removed): Space everywhere but text fields;
// the speed steps (D14) went with the speed control, and the l [ ] f + - keys with their controls.
// 2026-11-22 (dispatch, zoom): + = - come back as zoom keys, under the same rule as Space.
import * as fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { allShown, toggleAll, toggleBoxes } from '../../src/view/controls';
import { countText, matches } from '../../src/view/patternList';
import { queryAfter } from '../../src/view/patternList';
import { actionFor, isPressable, isSiteChrome, isTextField, KEYMAP } from '../../src/view/transport';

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
      '1': 'moon0',
      '2': 'moon1',
      '3': 'moon2',
      b: 'boxes',
      r: 'readout',
      '/': 'search',
      Escape: 'escape',
    };
    for (const [k, a] of Object.entries(want)) expect(KEYMAP[k], k).toBe(a);
  });

  it('no longer maps the removed loop and speed keys', () => {
    // Oracle corrected, not weakened: + = - left this list because the 2026-11-22 dispatch maps
    // them to zoom again (tested below); _ stays unmapped.
    for (const k of ['l', 'L', '[', ']', 'f', 'F', '_']) expect(KEYMAP[k], k).toBeUndefined();
  });

  it('is ignored in INPUT, SELECT and TEXTAREA except Esc (phase 1 ruling 50)', () => {
    for (const tagName of ['INPUT', 'SELECT', 'TEXTAREA']) {
      expect(actionFor({ key: 'ArrowLeft' }, { tagName })).toBeNull();
      expect(actionFor({ key: '/' }, { tagName })).toBeNull();
      expect(actionFor({ key: 'Escape' }, { tagName })).toBe('escape');
    }
  });

  it('works on the page body and on a focused button', () => {
    expect(actionFor({ key: 'ArrowRight' }, { tagName: 'BUTTON' })).toBe('nextFrame');
    expect(actionFor({ key: 'ArrowRight' }, { tagName: 'BODY' })).toBe('nextFrame');
    expect(actionFor({ key: 'ArrowRight' }, undefined)).toBe('nextFrame');
  });

  it('leaves Ctrl/Alt/Meta combinations to the browser, and unknown keys alone', () => {
    expect(actionFor({ key: 'r', ctrlKey: true }, { tagName: 'BODY' })).toBeNull();
    expect(actionFor({ key: 'b', metaKey: true }, { tagName: 'BODY' })).toBeNull();
    expect(actionFor({ key: 'q' }, { tagName: 'BODY' })).toBeNull();
  });
});

describe('Space plays and pauses, except in a text field and on a control it presses (2026-11-21, 2026-11-24)', () => {
  // Oracle corrected twice, never weakened. 2026-11-21 made a focused button play/pause on Space.
  // 2026-11-24 (dispatch, palette keys, requirement 5): Tab now reaches buttons and the checkbox,
  // so Space presses them and does not also play or pause.
  it('on the body, a select, the pattern list and a range slider', () => {
    expect(actionFor({ key: ' ' }, { tagName: 'BODY' })).toBe('playPause');
    expect(actionFor({ key: ' ' }, { tagName: 'SELECT' })).toBe('playPause');
    expect(actionFor({ key: ' ' }, { tagName: 'INPUT', type: 'range' })).toBe('playPause');
    expect(actionFor({ key: ' ' }, { tagName: 'OL' })).toBe('playPause');
    expect(actionFor({ key: ' ' }, null)).toBe('playPause');
  });

  it('not on a focused button, checkbox or radio: Space presses that control instead', () => {
    for (const t of [{ tagName: 'BUTTON' }, { tagName: 'button' }, { tagName: 'INPUT', type: 'checkbox' }, { tagName: 'INPUT', type: 'radio' }]) {
      expect(actionFor({ key: ' ' }, t), JSON.stringify(t)).toBeNull();
      expect(isPressable(t), JSON.stringify(t)).toBe(true);
    }
    for (const t of [null, { tagName: 'BODY' }, { tagName: 'INPUT', type: 'range' }, { tagName: 'INPUT', type: 'text' }]) {
      expect(isPressable(t), JSON.stringify(t)).toBe(false);
    }
  });

  it('not while typing: text-like inputs, textarea, contenteditable', () => {
    for (const type of ['', 'text', 'search', 'email', 'url', 'tel', 'password', 'number', 'TEXT']) {
      expect(actionFor({ key: ' ' }, { tagName: 'INPUT', type }), type).toBeNull();
    }
    expect(actionFor({ key: ' ' }, { tagName: 'input' })).toBeNull(); // no type attribute = text
    expect(actionFor({ key: ' ' }, { tagName: 'TEXTAREA' })).toBeNull();
    expect(actionFor({ key: ' ' }, { tagName: 'DIV', isContentEditable: true })).toBeNull();
  });

  it('isTextField agrees', () => {
    expect(isTextField({ tagName: 'INPUT', type: 'search' })).toBe(true);
    expect(isTextField({ tagName: 'INPUT', type: 'range' })).toBe(false);
    expect(isTextField({ tagName: 'SELECT' })).toBe(false);
    expect(isTextField(null)).toBe(false);
  });
});

describe('overlay toggles (2026-11-21 §Overlay toggles)', () => {
  const on = { categories: [true, true, true, true, true, true, true], origin: true, ground: true };
  const off = { categories: [false, false, false, false, false, false, false], origin: false, ground: false };

  it('All: everything off when anything is shown, everything on when nothing is', () => {
    expect(toggleAll(on)).toEqual(off);
    expect(toggleAll(off)).toEqual(on);
    expect(toggleAll({ ...off, ground: true })).toEqual(off);
    expect(toggleAll({ ...off, categories: [false, false, true, false, false, false, false] })).toEqual(off);
  });

  it('All is pressed only when everything is on', () => {
    expect(allShown(on)).toBe(true);
    expect(allShown({ ...on, origin: false })).toBe(false);
    expect(allShown({ ...on, categories: [true, true, true, false, true, true, true] })).toBe(false);
    expect(allShown(off)).toBe(false);
  });

  it('Boxes (B): every category off if any is on, else all on; origin and ground untouched', () => {
    expect(toggleBoxes(on)).toEqual({ ...on, categories: off.categories });
    expect(toggleBoxes({ ...off, origin: true })).toEqual({ ...off, origin: true, categories: on.categories });
    const some = { ...on, categories: [false, true, false, false, false, false, false] };
    expect(toggleBoxes(some).categories).toEqual(off.categories);
  });

  it('does not change its input', () => {
    const f = { ...on, categories: [...on.categories] };
    toggleAll(f);
    toggleBoxes(f);
    expect(f).toEqual(on);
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

describe('pattern count (2026-11-21 follow-up)', () => {
  it('reads "<N> patterns", with no mention of the hidden empty ones', () => {
    expect(countText(270, 270, '')).toBe('270 patterns');
    expect(countText(270, 270, '   ')).toBe('270 patterns');
  });
  it('reads "<shown> of <N> patterns" while searching', () => {
    expect(countText(12, 270, 'ex')).toBe('12 of 270 patterns');
    expect(countText(0, 270, 'zz')).toBe('0 of 270 patterns');
  });
});

describe('overlay toggles header (2026-11-21 follow-up)', () => {
  const html = fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  it('a "Toggle Views" heading sits first in the overlays section, above the toggles', () => {
    const section = html.match(/<section id="overlays"[^>]*>([\s\S]*?)<\/section>/);
    expect(section).not.toBeNull();
    const body = section![1];
    expect(body.trim().startsWith('<h2 id="ov-title">Toggle Views</h2>')).toBe(true);
    expect(body.indexOf('Toggle Views')).toBeLessThan(body.indexOf('id="ov-all"'));
  });
});

describe("palette keys: Shift+Right / Shift+Left; Tab is the browser's (2026-11-24)", () => {
  // Oracle corrected: Noah moved palettes off Tab (dispatch 2026-11-24-palette-keys.md). These
  // replace the 2026-11-22 tests that had Tab / Shift+Tab step the palette.
  const notText = [null, { tagName: 'BODY' }, { tagName: 'BUTTON' }, { tagName: 'SELECT' }, { tagName: 'OL' }, { tagName: 'INPUT', type: 'range' }, { tagName: 'INPUT', type: 'checkbox' }];
  const text = [{ tagName: 'INPUT', type: 'search' }, { tagName: 'INPUT', type: 'text' }, { tagName: 'INPUT' }, { tagName: 'TEXTAREA' }, { tagName: 'DIV', isContentEditable: true }];

  it('Tab and Shift+Tab map to no action anywhere', () => {
    expect(KEYMAP.Tab).toBeUndefined();
    expect(Object.values(KEYMAP)).not.toContain('nextPalette');
    expect(Object.values(KEYMAP)).not.toContain('prevPalette');
    for (const t of [...notText, ...text]) {
      expect(actionFor({ key: 'Tab' }, t), JSON.stringify(t)).toBeNull();
      expect(actionFor({ key: 'Tab', shiftKey: true }, t), JSON.stringify(t)).toBeNull();
    }
  });

  it('Shift+Right is the next palette and Shift+Left the previous, outside a text field', () => {
    for (const t of notText) {
      expect(actionFor({ key: 'ArrowRight', shiftKey: true }, t), JSON.stringify(t)).toBe('nextPalette');
      expect(actionFor({ key: 'ArrowLeft', shiftKey: true }, t), JSON.stringify(t)).toBe('prevPalette');
    }
  });

  it('in a text field (the character field, the pattern search) they map to nothing: they select text', () => {
    for (const t of text) {
      expect(actionFor({ key: 'ArrowRight', shiftKey: true }, t), JSON.stringify(t)).toBeNull();
      expect(actionFor({ key: 'ArrowLeft', shiftKey: true }, t), JSON.stringify(t)).toBeNull();
    }
  });

  it('plain arrows still step frames, as before; not in an input (the slider moves itself)', () => {
    for (const t of [null, { tagName: 'BODY' }, { tagName: 'BUTTON' }, { tagName: 'OL' }]) {
      expect(actionFor({ key: 'ArrowRight' }, t), JSON.stringify(t)).toBe('nextFrame');
      expect(actionFor({ key: 'ArrowLeft' }, t), JSON.stringify(t)).toBe('prevFrame');
    }
    for (const t of [{ tagName: 'INPUT', type: 'range' }, { tagName: 'INPUT', type: 'checkbox' }, ...text]) {
      expect(actionFor({ key: 'ArrowRight' }, t), JSON.stringify(t)).toBeNull();
      expect(actionFor({ key: 'ArrowLeft' }, t), JSON.stringify(t)).toBeNull();
    }
  });

  it('Ctrl/Alt/Meta with the arrows are left to the browser', () => {
    expect(actionFor({ key: 'ArrowRight', shiftKey: true, ctrlKey: true }, { tagName: 'BODY' })).toBeNull();
    expect(actionFor({ key: 'ArrowLeft', shiftKey: true, altKey: true }, { tagName: 'BODY' })).toBeNull();
    expect(actionFor({ key: 'ArrowRight', metaKey: true }, { tagName: 'BODY' })).toBeNull();
  });

  it('Shift leaves the other keys as they were', () => {
    expect(actionFor({ key: ' ', shiftKey: true }, { tagName: 'BODY' })).toBe('playPause');
    expect(actionFor({ key: 'ArrowUp', shiftKey: true }, { tagName: 'BODY' })).toBe('prevPattern');
    expect(actionFor({ key: 'ArrowDown', shiftKey: true }, { tagName: 'BODY' })).toBe('nextPattern');
  });

  it("the palette indicator's tooltip names the new keys", () => {
    const html = fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
    expect(html).toContain('title="Colour palette: Shift+Right next, Shift+Left previous"');
    expect(html).not.toMatch(/Tab next|Shift\+Tab previous/);
  });

  it('the palette indicator sits in the top bar, right after the moon buttons', () => {
    const html = fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
    const bar = html.match(/<header id="bar">([\s\S]*?)<\/header>/)![1];
    expect(bar).toMatch(/<div id="moons"[^>]*><\/div>\s*<span id="palette"[^>]*><\/span>/);
  });
});

describe("the site's sidebar keeps its own keys (2026-11-24, sprite viewer into the shell)", () => {
  // A stand-in element: `closest` answers for the selectors its ancestors would match.
  const inside = (...matches: string[]) => ({
    closest: (selector: string) => (selector.split(',').some((s) => matches.includes(s.trim())) ? {} : null),
  });

  it('stands the shortcuts aside in the sidebar (links, Menu button) and on the skip link', () => {
    expect(isSiteChrome(inside('.side'))).toBe(true);
    expect(isSiteChrome(inside('.skip-link'))).toBe(true);
  });

  it('keeps them everywhere else: the viewer, the page body, nothing focused', () => {
    expect(isSiteChrome(inside('.view'))).toBe(false);
    expect(isSiteChrome(inside())).toBe(false);
    expect(isSiteChrome(null)).toBe(false);
    expect(isSiteChrome({})).toBe(false); // no closest(): the window or document
  });

  it('asks for exactly the sidebar and the skip link', () => {
    const asked: string[] = [];
    isSiteChrome({ closest: (s: string) => (asked.push(s), null) });
    expect(asked).toEqual(['.side, .skip-link']);
  });

  it('the page has both, and the sidebar host sits before the viewer', () => {
    const html = fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
    expect(html).toMatch(/<a class="skip-link" href="#app">/);
    expect(html.indexOf('id="site-nav"')).toBeGreaterThan(-1);
    expect(html.indexOf('id="site-nav"')).toBeLessThan(html.indexOf('<header id="bar">'));
  });
});
