// The decoder worker's `open` (decoder.worker.ts), as a function a test can call (2026-11-26,
// audit F1): it parses the moon's HA6 layers and composes them (D1), parses the .cg and palettes
// unless told to keep the loaded ones (D16) or that there are none (D17), and lists the patterns:
// every one, or with the request's `drawnOnly` only those that draw a sprite. No worker, no DOM.
import { parseCg, type CgFile, type CgWarnings } from '../formats/cg';
import { composeLayers, patternsThatDraw } from '../formats/compose';
import { parseHa6 } from '../formats/ha6';
import { paletteCycle, parsePal } from '../formats/pal';
import type { FromWorker, ToWorker } from './protocol';

/** What the worker holds between messages: the loaded graphics. */
export interface Held {
  cg: CgFile | null;
  palettes: Uint32Array[];
  /** The slots the palette keys cycle through (dispatch 2026-11-22; Shift+Right / Shift+Left since 2026-11-24). */
  cycle: number[];
  /** The open character has no .cg (graphics 'none'): decode answers empty 'no-cg'. */
  noCg: boolean;
}

/** Nothing loaded. */
export const NOTHING_HELD: Held = { cg: null, palettes: [], cycle: [], noCg: false };

const NO_WARNINGS: CgWarnings = { clipped: 0, typeMismatch: 0, skippedAligns: 0 };

/**
 * Answers an `open` request: the reply to post, and what the worker holds after it. On failure the
 * reply is an error with the request's token; graphics loaded by an earlier open are dropped
 * unless the request asked to keep them.
 */
export function openCharacter(req: Extract<ToWorker, { kind: 'open' }>, held: Held): { reply: FromWorker; held: Held } {
  const { token, layers, graphics } = req;
  try {
    if (graphics === 'keep' && !held.cg) throw new Error("graphics 'keep' but no .cg is loaded");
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
    let next = held;
    if (graphics === 'none') {
      next = { cg: null, palettes: [], cycle: [], noCg: true };
    } else if (graphics !== 'keep') {
      t = performance.now();
      const pals = parsePal(graphics.pal);
      const slots = paletteCycle(pals);
      palMs = performance.now() - t;
      t = performance.now();
      const file = parseCg(graphics.cg);
      cgIndexMs = performance.now() - t;
      next = { cg: file, palettes: pals, cycle: slots, noCg: false };
      warnings = file.buildWarnings;
    }
    // drawnOnly: with no .cg nothing draws, so no pattern is listed.
    const cg = next.cg;
    const shown = req.drawnOnly ? patternsThatDraw(character.patterns, (i) => cg !== null && cg.emptyReason(i) === null) : character.patterns;
    const reply: FromWorker = {
      kind: 'opened',
      token,
      character: { ...character, patterns: shown },
      withoutSprite: character.patterns.length - shown.length,
      imageCount: cg?.imageCount ?? 0,
      paletteCount: next.palettes.length,
      paletteCycle: next.cycle,
      timings: { ha6Ms, composeMs, palMs, cgIndexMs },
      warnings,
    };
    return { reply, held: next };
  } catch (e) {
    return { reply: { kind: 'error', message: (e as Error).message, token }, held: graphics === 'keep' ? held : NOTHING_HELD };
  }
}
