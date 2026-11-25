// 2026-11-25 (dispatch, bar on one row; readout overlay; tool bars compact). The bar: the palette
// slot holds its longest text and keeps its width, empty or not; the character field gives way
// before the empty space does not; the title is the page's h1, visually hidden. The readout: an
// eye button and the text over the stage's upper right.
// Rewritten for the sixth review (F2): the CSS is read through test/helpers/css.ts, so a restyle
// that keeps the behaviour (another unit, a variable, a merged selector, an unrelated value)
// passes, and a change that breaks it fails. The real widths are measured in the browser.
import * as fs from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { PaletteCycle } from '../../src/view/palette';
import { Sheet, trackCount } from '../helpers/css';

const read = (rel: string) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
const html = read('../../index.html');
const css = new Sheet(read('../../src/style.css')).withRoot(new Sheet(read('../../../site-shared/site.css')));

/** The opening tag of the element with this id. */
const tag = (id: string) => new RegExp(`<\\w+[^>]*\\bid="${id}"[^>]*>`).exec(html)?.[0] ?? '';
const attrs = (t: string) => new Set([...t.matchAll(/\s([\w-]+)(?==|\s|>|$)/g)].map((m) => m[1]));

describe('the bar', () => {
  const bar = html.match(/<header id="bar">([\s\S]*?)<\/header>/)![1];

  it('holds the character field, moons, palette, Export PNG and Include boxes, and no Readout button', () => {
    for (const id of ['char-host', 'moons', 'palette', 'export', 'export-boxes']) expect(bar, id).toContain(`id="${id}"`);
    expect(bar).toMatch(/class="spacer"/);
    expect(bar).not.toMatch(/readout/i);
  });

  it("keeps the page's one h1 in it, visually hidden (the sidebar marks the page)", () => {
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    const h1 = bar.match(/<h1\b[^>]*>([^<]*)<\/h1>/)!;
    expect(h1[1].trim()).not.toBe('');
    expect(h1[0]).toMatch(/class="[^"]*\bsr-only\b/);
  });

  it('gives the palette slot a width that holds its longest text, and never grows, shrinks or hides it', () => {
    const p = new PaletteCycle();
    p.setSlots([...Array(36).keys()]); // 36: the most any character has (test/data/palettes.test.ts)
    p.step(-1); // wraps to the last: "Palette 36 / 36"
    const longest = p.text;
    expect(longest).toMatch(/36 \/ 36$/);
    const font = css.px(css.get('#palette', 'font-size') ?? '14px');
    const width = css.px(css.get('#palette', 'width')!, font);
    // The mono face draws every character 0.6em wide; the slot fits the longest text.
    expect(width).toBeGreaterThanOrEqual(longest.length * 0.6 * font - 0.5);
    const flex = css.flex('#palette');
    expect([flex.grow, flex.shrink]).toEqual([0, 0]);
    expect(css.get('#palette', 'white-space')).toBe('nowrap');
    expect(css.get('#palette', 'font-variant-numeric')).toMatch(/tabular-nums/);
    expect(tag('palette')).toMatch(/class="[^"]*\bmono\b/);
    // Empty while a character loads: the slot stays (review F4).
    for (const r of css.rules) if (r.selectors.some((s) => /#palette:empty/.test(s))) expect(r.decls.get('display')).not.toBe('none');
  });

  it('lets the empty space go first, then the field down to its minimum, before anything wraps', () => {
    const field = css.flex('.char-select');
    const spacer = css.flex('.spacer');
    expect(field.grow).toBeGreaterThan(spacer.grow * 100); // free room goes to the field first
    expect(field.shrink).toBeGreaterThan(0);
    const max = css.get('.char-select', 'max-width');
    expect(max).toBeDefined();
    expect(css.px(field.basis)).toBeLessThan(css.px(max!)); // it starts from its minimum
  });
});

describe('compact controls: one token for both tools (2026-11-25, tool bars compact)', () => {
  const site = new Sheet(read('../../../site-shared/site.css'));
  const frameData = new Sheet(read('../../../frame-data/web/src/styles.css'));
  const combo = new Sheet(read('../../../site-shared/combobox/combobox.css'));
  const token = 'var(--tool-control-h)';

  it('is one site token, between 28 and 32px, above the 24px target, and the phone height on a phone', () => {
    const value = site.px(site.get(':root', '--tool-control-h')!);
    expect(value).toBeGreaterThanOrEqual(28);
    expect(value).toBeLessThanOrEqual(32);
    const phone = (p: string[]) => p.some((a) => /max-width/.test(a));
    // Both must be read before they are compared: two missing readings would compare equal
    // (seventh review F2).
    const phoneTool = site.get(':root', '--tool-control-h', phone);
    const phoneSite = site.get(':root', '--control-h', phone);
    expect(phoneTool, '--tool-control-h on a phone').toBeDefined();
    expect(phoneSite, '--control-h on a phone').toBeDefined();
    expect(phoneTool).toBe(phoneSite);
  });

  it("sizes every control in both bars and the viewer's other controls by it", () => {
    for (const sel of ['#bar:has(> .tool-title) > button', '#bar:has(> .tool-title) #moons button', '#search', '#transport button', '#overlays button']) {
      expect(css.get(sel, 'min-height'), sel).toBe(token);
    }
    expect(combo.get('.combo-input', 'min-height')).toBe(token);
    expect(frameData.get('.search input', 'min-height')).toBe(token);
    expect(frameData.get('.moon-face', 'min-height')).toBe(token);
  });

  it('leaves the eye as it is: its own fixed size, not the token', () => {
    const eyeWidth = css.get('#readout-toggle', 'width');
    expect(eyeWidth, 'the eye has its own width').toBeDefined();
    expect(eyeWidth).not.toBe(token);
    expect(css.get('#readout-toggle', 'min-height')).toBeUndefined();
  });
});

describe('the readout over the stage', () => {
  const stage = html.match(/<div id="stage-wrap">([\s\S]*?)<\/div>\s*<div id="transport">/)![1];

  it('is an eye button and the text, both in the stage, the text hidden at start', () => {
    const button = stage.match(/<button\b[^>]*\bid="readout-toggle"[^>]*>([\s\S]*?)<\/button>/)!;
    const b = attrs(tag('readout-toggle'));
    for (const a of ['type', 'aria-pressed', 'aria-label', 'title']) expect(b.has(a), a).toBe(true);
    expect(tag('readout-toggle')).toMatch(/aria-pressed="false"/);
    expect(tag('readout-toggle')).toMatch(/title="[^"]*\(R\)"/);
    // The eye is drawn in the page, in the text colour: no image, no icon font, no emoji.
    expect(button[1]).toMatch(/<svg [^>]*aria-hidden="true"/);
    expect(button[1]).toContain('currentColor');
    expect(button[1]).not.toMatch(/<img|\p{Extended_Pictographic}/u);
    expect(stage).toContain('id="readout"');
    expect(attrs(tag('readout')).has('hidden')).toBe(true);
    expect(stage.indexOf('id="readout-toggle"')).toBeLessThan(stage.indexOf('id="readout"'));
  });

  it('leaves no side column, no readout-hidden layout class and a two-track grid', () => {
    expect(html).not.toContain('id="side"');
    expect(html).not.toContain('readout-hidden');
    expect(css.rules.some((r) => r.selectors.some((s) => /#side\b|readout-hidden/.test(s)))).toBe(false);
    expect(trackCount(css.get('#app', 'grid-template-columns')!)).toBe(2);
  });

  it('puts the text on the stage with no panel, takes no pointer events, and stays under the stage message', () => {
    expect(css.get('#readout', 'position')).toBe('absolute');
    expect(css.get('#readout', 'pointer-events')).toBe('none');
    for (const p of ['background', 'background-color']) {
      const v = css.get('#readout', p);
      if (v !== undefined) expect(css.resolve(v), p).toMatch(/^(none|transparent)$/);
    }
    const border = css.get('#readout', 'border');
    if (border !== undefined) expect(css.resolve(border)).toMatch(/^(0|none)/);
    const z = (sel: string) => Number(css.resolve(css.get(sel, 'z-index') ?? '0'));
    expect(z('#stage-msg')).toBeGreaterThan(z('#readout'));
    expect(z('#readout-toggle')).toBeGreaterThan(z('#readout'));
    const eyeW = css.px(css.get('#readout-toggle', 'width')!);
    expect(eyeW).toBeGreaterThanOrEqual(24);
    expect(css.px(css.get('#readout-toggle', 'height')!)).toBeGreaterThanOrEqual(24);
    // The centred message keeps clear of the eye's corner, so the eye stays clickable:
    // max-width is 100% less the clearance on both sides.
    const eyeRight = css.px(css.get('#readout-toggle', 'right')!);
    const maxW = css.resolve(css.get('#stage-msg', 'max-width')!);
    const clearance = -css.px(maxW.replace(/100%/, '0px')) / 2;
    expect(clearance).toBeGreaterThan(eyeRight + eyeW);
  });

  it('stops a tall readout at the stage: a height limit with the overflow hidden (it keeps the text off the transport)', () => {
    const maxH = css.get('#readout', 'max-height');
    expect(maxH, 'max-height').toBeDefined();
    expect(css.resolve(maxH!)).not.toMatch(/^(none|auto)$/);
    expect(css.get('#readout', 'overflow') ?? css.get('#readout', 'overflow-y')).toMatch(/hidden|clip/);
  });
});

describe('Readout.toggle', () => {
  const realDocument = (globalThis as { document?: unknown }).document;
  afterEach(() => {
    (globalThis as { document?: unknown }).document = realDocument;
  });

  it('shows and hides the text and sets aria-pressed, and touches nothing else', async () => {
    const attrsSet: Record<string, string> = { 'aria-pressed': 'false' };
    const pre = { hidden: true, textContent: '' };
    const button = { setAttribute: (k: string, v: string) => void (attrsSet[k] = v), addEventListener: () => {} };
    const asked: string[] = [];
    (globalThis as { document?: unknown }).document = {
      getElementById: (id: string) => (asked.push(id), id === 'readout' ? pre : id === 'readout-toggle' ? button : null),
    };
    const { Readout } = await import('../../src/view/controls');
    const r = new Readout();
    expect(asked.sort()).toEqual(['readout', 'readout-toggle']);
    r.toggle();
    expect([pre.hidden, attrsSet['aria-pressed']]).toEqual([false, 'true']);
    r.toggle();
    expect([pre.hidden, attrsSet['aria-pressed']]).toEqual([true, 'false']);
  });
});
