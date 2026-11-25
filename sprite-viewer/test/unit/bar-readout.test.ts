// 2026-11-25 (dispatch, bar on one row; readout overlay). The bar: the palette text has a fixed
// width for its longest value, and above a 720px view the character field gives way before the
// bar wraps. The readout: an eye button and the text over the stage's upper right, replacing
// the bar's Readout button and the side column. The markup and the CSS are read as text; the
// Readout class runs against a stand-in DOM. The real widths are measured in the browser.
import * as fs from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { PaletteCycle } from '../../src/view/palette';

const read = (rel: string) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
const html = read('../../index.html');
const css = read('../../src/style.css');

/** The declarations of the first rule whose selector is exactly `selector` (after `from`). */
function rule(selector: string, from = 0): string {
  const at = css.indexOf(`\n${selector} {`, from);
  if (at < 0) throw new Error(`no rule ${selector}`);
  return css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at));
}

describe('the bar', () => {
  const bar = html.match(/<header id="bar">([\s\S]*?)<\/header>/)![1];

  it('holds the title, character field, moons, palette, spacer, Export PNG and Include boxes, and no Readout button', () => {
    const ids = [...bar.matchAll(/ id="([^"]+)"|class="(spacer)"/g)].map((m) => m[1] ?? m[2]);
    expect(ids).toEqual(['tool-title', 'char-host', 'moons', 'palette', 'spacer', 'export', 'export-boxes-label', 'export-boxes']);
    expect(bar).not.toContain('readout');
  });

  it('gives the palette text a fixed width that holds its longest value, in one-width digits', () => {
    const p = new PaletteCycle();
    p.setSlots([...Array(36).keys()]); // 36: the most any character has (test/data/palettes.test.ts)
    p.step(-1); // wraps to the last: "Palette 36 / 36"
    const longest = p.text;
    expect(longest).toMatch(/36 \/ 36$/);
    const r = rule('#palette');
    const width = Number(/(?:^|\s)width: (\d+)ch;/.exec(r)?.[1]);
    expect(width).toBeGreaterThanOrEqual(longest.length);
    expect(r).toMatch(/flex: none;/);
    expect(r).toMatch(/white-space: nowrap;/);
    expect(r).toMatch(/font-variant-numeric: tabular-nums;/);
    expect(bar).toMatch(/<span id="palette" class="mono[ "]/); // the mono face: every glyph one width
  });

  it('above a 720px view, lets the empty space go first, then the field down to its minimum, before wrapping', () => {
    const at = css.indexOf('@container viewer (min-width: 721px) {');
    expect(at).toBeGreaterThan(-1);
    const field = rule('  .char-select', at);
    const [, grow, shrink, basis] = /flex: (\d+) (\d+) (\d+)px;/.exec(field)!;
    const max = Number(/max-width: (\d+)px;/.exec(field)![1]);
    const spacerGrow = Number(/flex: (\d+)/.exec(rule('.spacer'))![1]);
    expect(Number(grow)).toBeGreaterThan(spacerGrow * 100); // free room goes to the field first
    expect(Number(shrink)).toBeGreaterThan(0);
    expect(Number(basis)).toBeLessThan(max); // it starts from its minimum, so it gives way before a wrap
  });
});

describe('the readout over the stage', () => {
  const stage = html.match(/<div id="stage-wrap">([\s\S]*?)<\/div>\s*<div id="transport">/)![1];

  it('is an eye button and the text, both in the stage, the text hidden at start', () => {
    const button = stage.match(/<button id="readout-toggle"([^>]*)>([\s\S]*?)<\/button>/)!;
    expect(button[1]).toMatch(/type="button"/);
    expect(button[1]).toMatch(/aria-pressed="false"/);
    expect(button[1]).toMatch(/aria-label="[^"]+"/);
    expect(button[1]).toMatch(/title="[^"]*\(R\)"/);
    // The eye is drawn in the page, in the text colour: no image, no icon font, no emoji.
    expect(button[2]).toMatch(/<svg [^>]*aria-hidden="true"/);
    expect(button[2]).toContain('currentColor');
    expect(button[2]).not.toMatch(/<img|\p{Extended_Pictographic}/u);
    expect(stage).toMatch(/<pre id="readout"[^>]* hidden><\/pre>/);
    expect(stage.indexOf('id="readout-toggle"')).toBeLessThan(stage.indexOf('id="readout"'));
  });

  it('leaves no side column, no readout-hidden layout class and a two-track grid', () => {
    expect(html).not.toContain('id="side"');
    expect(html).not.toContain('readout-hidden');
    expect(css).not.toMatch(/#side\b/);
    expect(css).not.toContain('readout-hidden');
    expect(rule('#app')).toMatch(/grid-template-columns: 16rem minmax\(0, 1fr\);/);
  });

  it('puts the text on the stage with no panel, takes no pointer events, and stays under the stage message', () => {
    const r = rule('#readout');
    expect(r).toMatch(/position: absolute;/);
    expect(r).toMatch(/pointer-events: none;/);
    expect(r).toMatch(/overflow: hidden;/);
    expect(r).not.toMatch(/background|border/);
    const z = (sel: string) => Number(/z-index: (\d+);/.exec(rule(sel))![1]);
    expect(z('#stage-msg')).toBeGreaterThan(z('#readout'));
    expect(z('#readout-toggle')).toBeGreaterThan(z('#readout'));
    const eye = rule('#readout-toggle');
    const eyeW = Number(/width: (\d+)px;/.exec(eye)![1]);
    expect(eyeW).toBeGreaterThanOrEqual(24);
    expect(Number(/height: (\d+)px;/.exec(eye)![1])).toBeGreaterThanOrEqual(24);
    // The centred message keeps clear of the eye's corner, so the eye stays clickable.
    const eyeRight = Number(/right: (\d+)px;/.exec(eye)![1]);
    const clear = Number(/max-width: calc\(100% - (\d+)px\);/.exec(rule('#stage-msg'))![1]) / 2;
    expect(clear).toBeGreaterThan(eyeRight + eyeW);
  });
});

describe('Readout.toggle', () => {
  const realDocument = (globalThis as { document?: unknown }).document;
  afterEach(() => {
    (globalThis as { document?: unknown }).document = realDocument;
  });

  it('shows and hides the text and sets aria-pressed, and touches nothing else', async () => {
    const attrs: Record<string, string> = { 'aria-pressed': 'false' };
    const pre = { hidden: true, textContent: '' };
    const button = { setAttribute: (k: string, v: string) => void (attrs[k] = v), addEventListener: () => {} };
    const asked: string[] = [];
    (globalThis as { document?: unknown }).document = {
      getElementById: (id: string) => (asked.push(id), id === 'readout' ? pre : id === 'readout-toggle' ? button : null),
    };
    const { Readout } = await import('../../src/view/controls');
    const r = new Readout();
    expect(asked.sort()).toEqual(['readout', 'readout-toggle']);
    r.toggle();
    expect([pre.hidden, attrs['aria-pressed']]).toEqual([false, 'true']);
    r.toggle();
    expect([pre.hidden, attrs['aria-pressed']]).toEqual([true, 'false']);
  });
});
