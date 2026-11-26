// docs/dispatch/2026-11-22-zoom-export-no-folder.md: zoom (requirement 1; on top of the default
// scale and with its range chosen again since docs/dispatch/2026-11-23-default-view.md), the
// PNG export's bounds, painting, filename and disabled state (requirement 2), the picker's removal
// from the page (requirement 3) and the moon buttons' icons and letters (requirement 5).
import * as fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Box } from '../../src/formats/ha6';
import { exportBounds, exportFileName, opaqueBounds, paintExport } from '../../src/view/exportPng';
import { PaletteCycle } from '../../src/view/palette';
import { MOON_INDICES } from '../../src/data/roster';
import { moonButton } from '../../src/view/picker';
import { paintScene, spriteRect, viewTransform, type PaintContext, type Scene } from '../../src/view/stage';
import { actionFor, KEYMAP } from '../../src/view/transport';
import { MAX_ZOOM_STEPS, MIN_ZOOM_STEPS, Zoom, ZOOM_STEP } from '../../src/view/zoom';

const html = fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf8');

// ---------------------------------------------------------------------------
// 1. Zoom
// ---------------------------------------------------------------------------

describe('Zoom: ×1.25 per press on top of the default scale, clamped, Reset to 1', () => {
  it('starts at the default (1) and steps by 1.25', () => {
    const z = new Zoom();
    expect(ZOOM_STEP).toBe(1.25);
    expect(z.factor).toBe(1);
    expect(z.in()).toBe(true);
    expect(z.factor).toBe(1.25);
    expect(z.in()).toBe(true);
    expect(z.factor).toBe(1.5625);
    z.out();
    z.out();
    z.out();
    expect(z.factor).toBe(0.8);
  });

  it(`clamps at 1.25^${MAX_ZOOM_STEPS} and 1.25^${MIN_ZOOM_STEPS}, and says so`, () => {
    const z = new Zoom();
    for (let i = 0; i < MAX_ZOOM_STEPS; i++) expect(z.in()).toBe(true);
    expect(z.in()).toBe(false);
    expect(z.factor).toBe(1.25 ** MAX_ZOOM_STEPS);
    expect(z.factor).toBeCloseTo(9.31, 2);
    for (let i = 0; i < MAX_ZOOM_STEPS - MIN_ZOOM_STEPS; i++) expect(z.out()).toBe(true);
    expect(z.out()).toBe(false);
    expect(z.factor).toBe(1.25 ** MIN_ZOOM_STEPS);
    expect(z.factor).toBeCloseTo(0.26, 2); // the range chosen again for the default view (dispatch 2026-11-23)
  });

  it('Reset returns to exactly 1 from either side, and is a no-op at 1', () => {
    const z = new Zoom();
    expect(z.reset()).toBe(false);
    z.in();
    z.in();
    z.in();
    expect(z.reset()).toBe(true);
    expect(z.factor).toBe(1);
    z.out();
    z.reset();
    expect(z.factor).toBe(1);
  });

  it('in then out lands exactly where it started (whole steps, no float drift)', () => {
    const z = new Zoom();
    for (let i = 0; i < 7; i++) z.in();
    for (let i = 0; i < 7; i++) z.out();
    expect(z.factor).toBe(1);
  });
});

describe('viewTransform with zoom: the default scale times the multiplier, about the origin (§3)', () => {
  it('zoom 1 (the default) is the plain default view', () => {
    expect(viewTransform(800, 450, 1, 1)).toEqual(viewTransform(800, 450, 1));
  });

  it('multiplies the scale and keeps the origin (the ground point) fixed on screen', () => {
    const base = viewTransform(800, 450, 1);
    for (const zoom of [1.25 ** MIN_ZOOM_STEPS, 0.8, 1.25, 2, 1.25 ** MAX_ZOOM_STEPS]) {
      const t = viewTransform(800, 450, 1, zoom);
      expect(t.scale).toBeCloseTo(base.scale * zoom, 9);
      expect([t.ox, t.oy]).toEqual([400, 378]); // centred across, 84% down, whatever the zoom
    }
  });

  it("the ground line's screen row doesn't change across every zoom step, out to both limits", () => {
    for (const [w, h, dpr] of [
      [800, 450, 1],
      [1123, 1069, 1],
      [777, 431, 1.25],
    ]) {
      const z = new Zoom();
      const ground = viewTransform(w, h, dpr, z.factor).oy;
      expect(ground).toBe(Math.round(0.84 * h * dpr));
      const rows = new Set<number>();
      while (z.in()) rows.add(viewTransform(w, h, dpr, z.factor).oy);
      while (z.out()) rows.add(viewTransform(w, h, dpr, z.factor).oy);
      z.reset();
      rows.add(viewTransform(w, h, dpr, z.factor).oy);
      expect([...rows], `${w}×${h} @${dpr}`).toEqual([ground]);
    }
  });

  it("a standing character's feet stay on the ground line when zoomed in: the hurt box bottom (y 0) is the ground row", () => {
    const z = new Zoom();
    for (let i = 0; i < 3; i++) z.in();
    const t = viewTransform(800, 450, 1, z.factor);
    expect(t.oy + 0 * t.scale).toBe(viewTransform(800, 450, 1).oy);
    // and the box top (y −94) is higher by 94 × scale: the character grows upward from the ground
    expect(t.oy + -94 * t.scale).toBeCloseTo(378 - 94 * (450 / 320) * 1.25 ** 3, 9);
  });

  it('applies on top of a resize: a resized stage gets its new default, then the multiplier', () => {
    const small = viewTransform(400, 300, 1, 2);
    expect(small.scale).toBeCloseTo(2 * viewTransform(400, 300, 1).scale, 9);
  });
});

describe('zoom keys: + = and numpad + zoom in, - and numpad - zoom out, inert while typing', () => {
  // KeyboardEvent.key is '+' for both Shift+= and numpad + (code NumpadAdd), and '-' for both the
  // main - key and numpad - (code NumpadSubtract), so the key map covers the numpad by key value.
  it('maps + and = to zoom in, - to zoom out; _ stays unmapped', () => {
    expect(KEYMAP['+']).toBe('zoomIn');
    expect(KEYMAP['=']).toBe('zoomIn');
    expect(KEYMAP['-']).toBe('zoomOut');
    expect(KEYMAP['_']).toBeUndefined();
  });

  it('works on the body, a focused button, a select, a slider and the Include boxes checkbox', () => {
    for (const t of [null, { tagName: 'BODY' }, { tagName: 'BUTTON' }, { tagName: 'SELECT' }, { tagName: 'INPUT', type: 'range' }, { tagName: 'INPUT', type: 'checkbox' }]) {
      expect(actionFor({ key: '+', shiftKey: true }, t), JSON.stringify(t)).toBe('zoomIn');
      expect(actionFor({ key: '=' }, t), JSON.stringify(t)).toBe('zoomIn');
      expect(actionFor({ key: '-' }, t), JSON.stringify(t)).toBe('zoomOut');
    }
  });

  it('is inert in a text field (the pattern search included)', () => {
    for (const t of [{ tagName: 'INPUT', type: 'search' }, { tagName: 'INPUT' }, { tagName: 'TEXTAREA' }, { tagName: 'DIV', isContentEditable: true }]) {
      for (const key of ['+', '=', '-']) expect(actionFor({ key }, t), `${key} ${JSON.stringify(t)}`).toBeNull();
    }
  });

  it('leaves Ctrl/Meta + and - (browser zoom) to the browser', () => {
    expect(actionFor({ key: '+', ctrlKey: true }, { tagName: 'BODY' })).toBeNull();
    expect(actionFor({ key: '-', ctrlKey: true }, { tagName: 'BODY' })).toBeNull();
    expect(actionFor({ key: '=', metaKey: true }, { tagName: 'BODY' })).toBeNull();
  });

  it('the −, + and Reset buttons sit in the transport bar; there is no Reset key', () => {
    const transport = html.match(/<div id="transport">([\s\S]*?)<\/div>/)![1];
    const ids = [...transport.matchAll(/<button id="(z-[a-z]+)"[^>]*>([^<]*)<\/button>/g)].map(([, id, text]) => [id, text]);
    expect(ids).toEqual([
      ['z-out', '−'],
      ['z-in', '+'],
      ['z-reset', 'Reset'],
    ]);
    expect(Object.values(KEYMAP)).not.toContain('zoomReset');
  });
});

// ---------------------------------------------------------------------------
// 2. Export PNG
// ---------------------------------------------------------------------------

const ALL = [true, true, true, true, true, true, true];
/** A placed sprite 60×184 whose bottom edge sits on the ground. */
const SPRITE = spriteRect(0, 0, { x1: 100, y1: 40, width: 60, height: 184 }); // (−28, −184)–(32, 0)
const HURT: [number, Box] = [1, [-40, -150, 20, 0]];
const ATTACK: [number, Box] = [25, [10, -120, 90, -80]];

describe('exportBounds: the area painted for the export', () => {
  it('unchecked: the sprite rectangle only, whatever boxes the frame has', () => {
    expect(exportBounds(SPRITE, [HURT, ATTACK], null)).toEqual(SPRITE);
  });

  it('checked: grows to hold every shown box', () => {
    expect(exportBounds(SPRITE, [HURT, ATTACK], ALL)).toEqual({ x1: -40, y1: -184, x2: 90, y2: 0 });
  });

  it('checked: a category hidden in Toggle Views neither draws nor grows the image', () => {
    const noAttack = [true, true, true, true, true, true, false];
    expect(exportBounds(SPRITE, [HURT, ATTACK], noAttack)).toEqual({ x1: -40, y1: -184, x2: 32, y2: 0 });
  });

  it('takes boxes in either corner order, and ignores a box that covers no pixel', () => {
    const flipped: [number, Box] = [25, [90, -80, 10, -120]];
    const flat: [number, Box] = [12, [500, -10, 500, 40]];
    expect(exportBounds(null, [flipped, flat], ALL)).toEqual({ x1: 10, y1: -120, x2: 90, y2: -80 });
  });

  it('no sprite: the boxes alone when checked', () => {
    expect(exportBounds(null, [HURT], ALL)).toEqual({ x1: -40, y1: -150, x2: 20, y2: 0 });
  });
});

describe('Export PNG is disabled when there is nothing to export', () => {
  it('no sprite and the box unchecked', () => {
    expect(exportBounds(null, [HURT, ATTACK], null)).toBeNull();
  });
  it('no sprite and a frame with no boxes', () => {
    expect(exportBounds(null, [], ALL)).toBeNull();
  });
  it('no sprite and every box of the frame hidden in Toggle Views', () => {
    expect(exportBounds(null, [HURT, ATTACK], ALL.map(() => false))).toBeNull();
  });
  it('enabled with a sprite, checked or not, boxes or not', () => {
    expect(exportBounds(SPRITE, [], null)).not.toBeNull();
    expect(exportBounds(SPRITE, [], ALL)).not.toBeNull();
  });
  it('the page starts with the button disabled and Include boxes unchecked', () => {
    expect(html).toMatch(/<button id="export"[^>]*\bdisabled\b[^>]*>Export PNG<\/button>/);
    const box = html.match(/<label[^>]*id="export-boxes-label"[^>]*>([\s\S]*?)<\/label>/)![1];
    expect(box).toMatch(/<input id="export-boxes" type="checkbox" \/>/);
    expect(box).not.toMatch(/checked/);
    expect(box.replace(/<[^>]+>/g, '').trim()).toBe('Include boxes');
  });
});

/** A 2D context that records what is drawn. */
function recorder() {
  const calls: { op: string; args: number[]; style?: string; transform: number[] }[] = [];
  let transform = [1, 0, 0, 1, 0, 0];
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    imageSmoothingEnabled: true,
    setTransform: (...m: number[]) => {
      transform = m;
    },
    fillRect: (...a: number[]) => calls.push({ op: 'fillRect', args: a, style: ctx.fillStyle, transform }),
    strokeRect: (...a: number[]) => calls.push({ op: 'strokeRect', args: a, style: ctx.strokeStyle, transform }),
    drawImage: (_b: unknown, ...a: number[]) => calls.push({ op: 'drawImage', args: a, transform }),
  };
  return { ctx: ctx as unknown as PaintContext & { imageSmoothingEnabled: boolean }, calls };
}

describe('paintExport: native size, transparent, no origin or ground', () => {
  const bitmap = { width: 60, height: 184 } as ImageBitmap;
  const scene: Scene = { offsetX: 0, offsetY: 0, sprite: { bitmap, x1: 100, y1: 40 }, boxes: [HURT, ATTACK] };

  it('unchecked: the sprite at (0, 0) of its own rectangle, 1:1, nothing else drawn', () => {
    const { ctx, calls } = recorder();
    paintExport(ctx, scene, exportBounds(SPRITE, scene.boxes, null)!, null);
    expect(calls).toHaveLength(1); // no background fill, no boxes, no ground line, no crosshair
    expect(calls[0].op).toBe('drawImage');
    // scale 1, origin moved so the sprite's top-left lands on (0, 0)
    expect(calls[0].transform).toEqual([1, 0, 0, 1, 28, 184]);
    expect(calls[0].args).toEqual([-28, -184]);
    expect(ctx.imageSmoothingEnabled).toBe(false);
  });

  it('checked: the boxes draw as on the stage, in image pixels, still with no origin or ground', () => {
    const { ctx, calls } = recorder();
    const bounds = exportBounds(SPRITE, scene.boxes, ALL)!;
    expect([bounds.x2 - bounds.x1, bounds.y2 - bounds.y1]).toEqual([130, 184]); // the painted canvas
    paintExport(ctx, scene, bounds, ALL);
    expect(calls.map((c) => c.op)).toEqual(['drawImage', 'fillRect', 'strokeRect', 'fillRect', 'strokeRect']);
    // every fill is a box fill: no ground (#fff 0.25) or crosshair (#ff00ff) fill
    for (const c of calls.filter((c) => c.op === 'fillRect')) expect(c.style).toMatch(/^rgba\(\d+, \d+, \d+, 0\.3\)$/);
    // the hurt box's 1 px outline sits just inside its edges
    expect(calls[2].transform).toEqual([1, 0, 0, 1, 0, 0]);
    expect(calls[2].args).toEqual([0.5, 34.5, 59, 149]);
  });

  it('Toggle Views hides a category in the export too', () => {
    const { ctx, calls } = recorder();
    const noAttack = [true, true, true, true, true, true, false];
    paintExport(ctx, scene, exportBounds(SPRITE, scene.boxes, noAttack)!, noAttack);
    expect(calls.map((c) => c.op)).toEqual(['drawImage', 'fillRect', 'strokeRect']);
  });

  it('the stage itself still draws the ground and the origin (paintScene with them on)', () => {
    const { ctx, calls } = recorder();
    paintScene(ctx, { ...scene, boxes: [] }, { scale: 2, ox: 100, oy: 300 }, { categories: ALL, origin: true, ground: true }, 400, 1);
    expect(calls.map((c) => c.op)).toEqual(['fillRect', 'drawImage', 'fillRect', 'fillRect']);
  });
});

describe('opaqueBounds: the painted image is trimmed to its non-transparent pixels', () => {
  /** A w×h RGBA buffer with alpha `a` at each [x, y] given, 0 elsewhere. */
  const image = (w: number, h: number, px: [number, number, number][]) => {
    const d = new Uint8ClampedArray(w * h * 4);
    for (const [x, y, a] of px) d[(y * w + x) * 4 + 3] = a;
    return d;
  };

  it('trims transparent margins on every side (a decoded .cg rectangle can carry them)', () => {
    expect(opaqueBounds(image(8, 6, [[2, 1, 255], [5, 4, 255]]), 8, 6)).toEqual({ x1: 2, y1: 1, x2: 6, y2: 5 });
  });

  it('keeps an image with content on every edge whole', () => {
    expect(opaqueBounds(image(3, 2, [[0, 0, 255], [2, 1, 255]]), 3, 2)).toEqual({ x1: 0, y1: 0, x2: 3, y2: 2 });
  });

  it('counts a partly transparent pixel (a box fill) as content', () => {
    expect(opaqueBounds(image(4, 4, [[1, 2, 77]]), 4, 4)).toEqual({ x1: 1, y1: 2, x2: 2, y2: 3 });
  });

  it('null when every pixel is fully transparent', () => {
    expect(opaqueBounds(image(4, 4, []), 4, 4)).toBeNull();
  });
});

describe('exportFileName: <character>_<moon>_<pattern id>_f<frame>_p<palette>.png', () => {
  const base = { character: 'akiha', moon: 'Crescent', patternId: 0, frame: 0, palette: 1, boxes: false };

  it('the dispatch example', () => {
    expect(exportFileName(base)).toBe('akiha_crescent_0_f0_p1.png');
  });

  it('_boxes before .png when the boxes are included', () => {
    expect(exportFileName({ ...base, boxes: true })).toBe('akiha_crescent_0_f0_p1_boxes.png');
  });

  it('frame and palette as shown on screen; the moon in full', () => {
    expect(exportFileName({ ...base, moon: 'Half', patternId: 122, frame: 7, palette: 36 })).toBe('akiha_half_122_f7_p36.png');
  });

  it('leaves out a part that does not exist: no moon (single file), no palette cycle', () => {
    expect(exportFileName({ ...base, character: 'akiha', moon: null })).toBe('akiha_0_f0_p1.png');
    expect(exportFileName({ ...base, palette: null })).toBe('akiha_crescent_0_f0.png');
  });

  it('PaletteCycle.shown is the on-screen number: from 1, null with no cycle', () => {
    const c = new PaletteCycle();
    expect(c.shown).toBeNull();
    c.setSlots([0, 1, 2]);
    expect(c.shown).toBe(1);
    c.step(-1);
    expect(c.shown).toBe(3);
    expect(c.text).toBe('Palette 3 / 3');
  });
});

// ---------------------------------------------------------------------------
// 3. The data folder picker is gone
// ---------------------------------------------------------------------------

describe('no data folder picker (requirement 3)', () => {
  it('the page has no folder button or input', () => {
    expect(html).not.toMatch(/id="folder|webkitdirectory|Data folder/);
  });
  it('the folder source module is gone; the DataSource interface and dev source stay', () => {
    expect(fs.existsSync(new URL('../../src/data/directorySource.ts', import.meta.url))).toBe(false);
    expect(fs.existsSync(new URL('../../src/data/DataSource.ts', import.meta.url))).toBe(true);
    expect(fs.existsSync(new URL('../../src/data/httpSource.ts', import.meta.url))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 5. Moon icons and C / F / H
// ---------------------------------------------------------------------------

// 2026-11-24 (dispatch, tool bar): the buttons lose the 1 / 2 / 3 key hint, so `key` leaves the
// shape. Oracle corrected, not weakened: the tooltip still names the key, and the keys themselves
// are still asserted by the keyboard map tests (ui-logic.test.ts).
describe('moon buttons: icon + C / F / H, full name as accessible name and tooltip (requirement 5)', () => {
  it('Crescent, Full, Half', () => {
    expect(([0, 1, 2] as const).map((i) => moonButton(i, '/'))).toEqual([
      { icon: '/moons/crescent.png', text: 'C', label: 'Crescent', title: 'Crescent moon (1)' },
      { icon: '/moons/full.png', text: 'F', label: 'Full', title: 'Full moon (2)' },
      { icon: '/moons/half.png', text: 'H', label: 'Half', title: 'Half moon (3)' },
    ]);
  });

  // 2026-11-26 (audit F3): a moon added to MOONS without its icon in public/moons/ fails here.
  it('every moon offered (MOONS) has a button whose icon is in public/moons/', () => {
    for (const i of MOON_INDICES) {
      const icon = moonButton(i, '/').icon;
      expect(fs.existsSync(new URL(`../../public${icon}`, import.meta.url)), `moon ${i}: ${icon}`).toBe(true);
    }
  });

  it('the icons are in the repo as 130×130 PNGs', () => {
    for (const f of ['crescent', 'full', 'half']) {
      const b = fs.readFileSync(new URL(`../../public/moons/${f}.png`, import.meta.url));
      expect(b.subarray(1, 4).toString('latin1'), f).toBe('PNG');
      expect([b.readUInt32BE(16), b.readUInt32BE(20)], f).toEqual([130, 130]);
      expect(b[25], `${f} colour type 6 = RGBA`).toBe(6);
    }
  });
});
