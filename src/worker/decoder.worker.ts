// Decoder worker (doc §Worker): parses the three files on `open`, keeps the .cg and the
// palettes, builds the cell table once, and decodes one image per `decode` request.
import { parseCg, type CgFile } from '../formats/cg';
import { parseHa6 } from '../formats/ha6';
import { parsePal } from '../formats/pal';
import type { FromWorker, SpriteMeta, ToWorker } from './protocol';

interface WorkerScope {
  onmessage: ((e: MessageEvent<ToWorker>) => void) | null;
  postMessage(message: FromWorker, transfer?: Transferable[]): void;
}
const scope = self as unknown as WorkerScope;

let cg: CgFile | null = null;
let palettes: Uint32Array[] = [];

function post(msg: FromWorker, transfer: Transferable[] = []): void {
  scope.postMessage(msg, transfer);
}

function open(ha6: ArrayBuffer, cgBuf: ArrayBuffer, pal: ArrayBuffer): void {
  try {
    let t = performance.now();
    const character = parseHa6(ha6);
    const ha6Ms = performance.now() - t;
    t = performance.now();
    const pals = parsePal(pal);
    const palMs = performance.now() - t;
    t = performance.now();
    const file = parseCg(cgBuf);
    const cgIndexMs = performance.now() - t;
    cg = file;
    palettes = pals;
    post({
      kind: 'opened',
      character,
      imageCount: file.imageCount,
      paletteCount: pals.length,
      timings: { ha6Ms, palMs, cgIndexMs },
      warnings: file.buildWarnings,
    });
  } catch (e) {
    cg = null;
    palettes = [];
    post({ kind: 'error', message: (e as Error).message });
  }
}

async function decode(image: number, palette: number): Promise<void> {
  try {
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
  if (m.kind === 'open') open(m.ha6, m.cg, m.pal);
  else void decode(m.image, m.palette);
};
