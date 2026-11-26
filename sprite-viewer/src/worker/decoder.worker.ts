// Decoder worker (phase-1.md §Worker; phase-2-poc.md §Worker protocol): on `open` it parses the
// moon's HA6 layers and composes them (D1), and parses the .cg and palettes unless told to keep
// the loaded ones (D16) or that there are none (D17); with `drawnOnly` it lists only the patterns
// that draw a sprite (2026-11-26). That step is ./open's openCharacter, which the worker hands
// each `open` request whole (2026-11-26, audit F1). It decodes one image per `decode` request.
import { NOTHING_HELD, openCharacter, type Held } from './open';
import type { FromWorker, SpriteMeta, ToWorker } from './protocol';

interface WorkerScope {
  onmessage: ((e: MessageEvent<ToWorker>) => void) | null;
  postMessage(message: FromWorker, transfer?: Transferable[]): void;
}
const scope = self as unknown as WorkerScope;

/** The loaded .cg, palettes and palette cycle, as the last `open` left them. */
let held: Held = NOTHING_HELD;

function post(msg: FromWorker, transfer: Transferable[] = []): void {
  scope.postMessage(msg, transfer);
}

async function decode(image: number, palette: number): Promise<void> {
  try {
    const { cg, palettes, noCg } = held;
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
  if (m.kind === 'open') {
    const r = openCharacter(m, held);
    held = r.held;
    post(r.reply);
  } else void decode(m.image, m.palette);
};
