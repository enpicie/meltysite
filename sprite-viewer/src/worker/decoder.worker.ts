// Decoder worker (phase-1.md §Worker; phase-2-poc.md §Worker protocol): on `open` it parses the
// moon's HA6 layers and composes them (D1), and parses the .cg and palettes unless told to keep
// the loaded ones (D16) or that there are none (D17); with `drawnOnly` it lists only the patterns
// that draw a sprite (2026-11-26). It decodes one image per `decode` request.
import { parseCg, type CgFile, type CgWarnings } from '../formats/cg';
import { composeLayers, patternsThatDraw } from '../formats/compose';
import { parseHa6 } from '../formats/ha6';
import { paletteCycle, parsePal } from '../formats/pal';
import type { FromWorker, OpenGraphics, SpriteMeta, ToWorker } from './protocol';

interface WorkerScope {
  onmessage: ((e: MessageEvent<ToWorker>) => void) | null;
  postMessage(message: FromWorker, transfer?: Transferable[]): void;
}
const scope = self as unknown as WorkerScope;

let cg: CgFile | null = null;
let palettes: Uint32Array[] = [];
/** The slots the palette keys cycle through (dispatch 2026-11-22; Shift+Right / Shift+Left since 2026-11-24). */
let cycle: number[] = [];
/** The open character has no .cg (graphics 'none'): decode answers empty 'no-cg'. */
let noCg = false;

const NO_WARNINGS: CgWarnings = { clipped: 0, typeMismatch: 0, skippedAligns: 0 };

function post(msg: FromWorker, transfer: Transferable[] = []): void {
  scope.postMessage(msg, transfer);
}

function open(token: number, layers: { name: string; buffer: ArrayBuffer }[], graphics: OpenGraphics, drawnOnly: boolean): void {
  try {
    if (graphics === 'keep' && !cg) throw new Error("graphics 'keep' but no .cg is loaded");
    let t = performance.now();
    const parsed = layers.map((l) => {
      try {
        return { name: l.name, data: parseHa6(l.buffer) };
      } catch (e) {
        throw new Error(`${l.name}: ${(e as Error).message}`);
      }
    });
    const ha6Ms = performance.now() - t;
    t = performance.now();
    const character = composeLayers(parsed);
    const composeMs = performance.now() - t;
    let palMs = 0;
    let cgIndexMs = 0;
    let warnings = NO_WARNINGS;
    if (graphics === 'none') {
      cg = null;
      palettes = [];
      cycle = [];
      noCg = true;
    } else if (graphics !== 'keep') {
      t = performance.now();
      const pals = parsePal(graphics.pal);
      const slots = paletteCycle(pals);
      palMs = performance.now() - t;
      t = performance.now();
      const file = parseCg(graphics.cg);
      cgIndexMs = performance.now() - t;
      cg = file;
      palettes = pals;
      cycle = slots;
      noCg = false;
      warnings = file.buildWarnings;
    }
    // drawnOnly: with no .cg nothing draws, so no pattern is listed.
    const loaded = cg;
    const shown = drawnOnly ? patternsThatDraw(character.patterns, (i) => loaded !== null && loaded.emptyReason(i) === null) : character.patterns;
    post({
      kind: 'opened',
      token,
      character: { ...character, patterns: shown },
      withoutSprite: character.patterns.length - shown.length,
      imageCount: cg?.imageCount ?? 0,
      paletteCount: palettes.length,
      paletteCycle: cycle,
      timings: { ha6Ms, composeMs, palMs, cgIndexMs },
      warnings,
    });
  } catch (e) {
    if (graphics !== 'keep') {
      cg = null;
      palettes = [];
      cycle = [];
      noCg = false;
    }
    post({ kind: 'error', message: (e as Error).message, token });
  }
}

async function decode(image: number, palette: number): Promise<void> {
  try {
    if (noCg) {
      post({ kind: 'empty', image, palette, reason: 'no-cg' });
      return;
    }
    if (!cg) throw new Error('no character open');
    const pal = palettes[palette];
    if (!pal) throw new Error(`palette ${palette} out of range (count ${palettes.length})`);
    const info = cg.info(image);
    const meta: SpriteMeta = info ? { name: info.name, type: info.type, bpp: info.bpp } : {};
    const r = cg.decode(image, pal);
    if ('empty' in r) {
      post({ kind: 'empty', image, palette, reason: r.empty, ...meta });
      return;
    }
    const bitmap = await createImageBitmap(new ImageData(r.rgba, r.width, r.height));
    post(
      {
        kind: 'decoded',
        image,
        palette,
        bitmap,
        x1: r.x1,
        y1: r.y1,
        width: r.width,
        height: r.height,
        warnings: r.warnings,
        ...meta,
      },
      [bitmap],
    );
  } catch (e) {
    post({ kind: 'error', message: (e as Error).message, image, palette });
  }
}

scope.onmessage = (e) => {
  const m = e.data;
  if (m.kind === 'open') open(m.token, m.layers, m.graphics, m.drawnOnly);
  else void decode(m.image, m.palette);
};
