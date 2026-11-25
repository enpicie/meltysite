// Narrow screens (dispatch 2026-11-25, narrow-screen notice): at 720px and under the notice
// shows and the viewer doesn't start; above, the viewer as before. The decision is
// src/view/narrow.ts; the notice is CSS (src/style.css) and markup (index.html), read as text.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { NARROW_QUERY, NOT_STARTED, viewerGate, type ViewerGate } from '../../src/view/narrow';

const read = (rel: string) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');

/**
 * What a browser answers for NARROW_QUERY at a viewport `width` px wide: a max-width media
 * feature matches when the width is less than or equal to it (Media Queries 4, "max-" prefix).
 * The node test runner has no media queries; the browser proof checks the real ones.
 */
function narrowAt(width: number): boolean {
  const m = /^\(max-width: (\d+)px\)$/.exec(NARROW_QUERY);
  if (!m) throw new Error(`NARROW_QUERY is not a single max-width: ${NARROW_QUERY}`);
  return width <= Number(m[1]);
}

/** The gate after loading at `widths[0]` and then resizing through the rest. */
function through(...widths: number[]): ViewerGate[] {
  const out: ViewerGate[] = [];
  let g = NOT_STARTED;
  for (const w of widths) out.push((g = viewerGate(g, narrowAt(w))));
  return out;
}

describe('the cut-off is the site’s: 720px and under is narrow', () => {
  it('720 is narrow, 721 is not', () => {
    expect(narrowAt(720)).toBe(true);
    expect(narrowAt(721)).toBe(false);
    expect(narrowAt(320)).toBe(true);
    expect(narrowAt(1280)).toBe(false);
  });

  it('is the same query as the sidebar fold in site.css and the notice in style.css', () => {
    expect(NARROW_QUERY).toBe('(max-width: 720px)');
    // Another package's file: only that it folds at the same query, not how its rules are laid out.
    expect(read('../../../site-shared/site.css')).toContain(`@media ${NARROW_QUERY}`);
    const css = read('../../src/style.css');
    const at = css.indexOf(`@media ${NARROW_QUERY} {`);
    expect(at).toBeGreaterThan(-1);
    expect(css.slice(at)).toMatch(/\.narrow-note \{\s*display: block;/);
  });
});

describe('does the viewer start, and are its keys live', () => {
  it('loaded at 720: not started, keys off', () => {
    expect(through(720)).toEqual([{ started: false, live: false }]);
  });

  it('loaded at 721: started, keys on', () => {
    expect(through(721)).toEqual([{ started: true, live: true }]);
  });

  it('loaded narrow, then widened past 720: it starts then, live', () => {
    const [load, wide] = through(375, 1280);
    expect(load).toEqual({ started: false, live: false });
    expect(wide).toEqual({ started: true, live: true });
  });

  it('loaded wide, then narrowed: still started (kept as it was left), keys off; widened again: live', () => {
    expect(through(1280, 375, 1280)).toEqual([
      { started: true, live: true },
      { started: true, live: false },
      { started: true, live: true },
    ]);
  });

  it('at the edge: 721 → 720 → 721', () => {
    expect(through(721, 720, 721).map((g) => g.live)).toEqual([true, false, true]);
  });

  it('narrow resizes that never pass 720 never start it', () => {
    expect(through(320, 375, 720, 500).every((g) => !g.started && !g.live)).toBe(true);
  });

  it('starts once: only the first wide measurement turns started on', () => {
    const gates = [NOT_STARTED, ...through(375, 900, 375, 1280, 600, 721)];
    const starts = gates.filter((g, i) => i > 0 && g.started && !gates[i - 1].started);
    expect(starts).toHaveLength(1);
  });
});

describe('the notice on the page (index.html)', () => {
  const html = read('../../index.html');
  // The wording is a placeholder Noah will replace (fifth review F1): read it from the markup,
  // never as a literal, so the tests hold for whatever line is there.
  const NOTE_RE = /<p id="narrow-note"[^>]*>([\s\S]*?)<\/p>/;
  const noteText = (s: string) => NOTE_RE.exec(s)?.[1].trim() ?? null;

  it('is in the markup, inside the viewer’s <main> (where the skip link lands), and not empty', () => {
    const main = html.match(/<main id="app"[^>]*>([\s\S]*?)<\/main>/)![1];
    expect(noteText(main)).toBeTruthy();
    expect(html).toMatch(/<a class="skip-link" href="#app">/);
  });

  it('the wording is in one place: once in index.html, in no file under src/', () => {
    const text = noteText(html)!;
    expect(text).toBeTruthy();
    expect(html.split(text).length - 1).toBe(1);
    const srcDir = new URL('../../src/', import.meta.url);
    const files = fs.readdirSync(srcDir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile());
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const p = path.join(f.parentPath, f.name);
      expect(fs.readFileSync(p, 'utf8').includes(text), p).toBe(false);
    }
  });

  it('the page has one h1, and the entry is page.ts (main.ts is loaded by it)', () => {
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).toContain('<script type="module" src="/src/page.ts"></script>');
    expect(html).not.toContain('src="/src/main.ts"');
    expect(read('../../src/page.ts')).toContain("import('./main')");
  });
});
