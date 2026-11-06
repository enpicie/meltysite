// Phase 1 page: data source → worker → stage/controls (doc §Data source, §Worker, §Rendering,
// §Controls and readout; rulings 1, 18–23, 27, 44, 45, 47, 52).
import './style.css';
import type { DataSource } from './data/DataSource';
import { directorySource } from './data/directorySource';
import { httpSource } from './data/httpSource';
import type { Frame } from './formats/ha6';
import type { FromWorker, SpriteMeta, ToWorker } from './worker/protocol';
import { Controls } from './view/controls';
import { Stage } from './view/stage';

const NAME_RE = /^[A-Za-z0-9_.\-]+$/;
const PALETTE = 0; // phase 1 always uses palette 0; the index is part of the API (doc §Worker)
const LRU_SIZE = 256;

// ---------------------------------------------------------------------------
// LRU of decoded bitmaps keyed by (image, palette) (doc §Worker; ruling 27)
// ---------------------------------------------------------------------------

interface Decoded extends SpriteMeta {
  bitmap: ImageBitmap;
  x1: number;
  y1: number;
  width: number;
  height: number;
}

class BitmapLru {
  private readonly map = new Map<string, Decoded>();
  private readonly limit: number;
  constructor(limit: number) {
    this.limit = limit;
  }
  static key(image: number, palette: number): string {
    return `${image}:${palette}`;
  }
  get(key: string): Decoded | undefined {
    const v = this.map.get(key);
    if (v) {
      this.map.delete(key); // refresh recency
      this.map.set(key, v);
    }
    return v;
  }
  set(key: string, v: Decoded): void {
    const old = this.map.get(key);
    if (old && old.bitmap !== v.bitmap) old.bitmap.close();
    this.map.delete(key);
    this.map.set(key, v);
    while (this.map.size > this.limit) {
      const [k, oldest] = this.map.entries().next().value as [string, Decoded];
      oldest.bitmap.close();
      this.map.delete(k);
    }
  }
  clear(): void {
    for (const v of this.map.values()) v.bitmap.close();
    this.map.clear();
  }
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const params = new URLSearchParams(location.search);
const charBase = params.get('char') ?? 'akiha';
const charValid = NAME_RE.test(charBase);

const stage = new Stage(document.getElementById('stage') as HTMLCanvasElement);
const controls = new Controls(render);
const cache = new BitmapLru(LRU_SIZE);

let worker: Worker | null = null;
let imageCount = 0;
let openToken = 0;
let opened = false;
/** Decode requests in flight, by LRU key. */
const inFlight = new Set<string>();
/** The latest non-bitmap reply for the current sprite (not cached, ruling 21). */
let lastMiss: { key: string; text: string; meta: SpriteMeta } | null = null;

function spriteTypeText(meta: SpriteMeta): string | null {
  return meta.type === undefined ? null : `${meta.type} / ${meta.bpp} bpp`;
}

/** Missing-sprite wording (ruling 45). */
function emptyText(image: number, reason: string): string {
  switch (reason) {
    case 'type-1':
      return `image ${image}: type −1 (not drawn)`;
    case 'out-of-range':
      return `image ${image} out of range (count ${imageCount})`;
    case 'no-record':
      return `image ${image}: no record`;
    case 'bad-aligns':
      return `image ${image}: bad align range`;
    case 'zero-size':
      return `image ${image}: zero size`;
    default:
      return `image ${image}: ${reason}`;
  }
}

// ---------------------------------------------------------------------------
// Rendering (ruling 44: draw boxes at once, sprite when its bitmap arrives)
// ---------------------------------------------------------------------------

function render(): void {
  const cur = opened ? controls.current : null;
  if (!cur) {
    stage.draw(null, controls.zoom);
    return;
  }
  const { pattern, frameIndex, frame } = cur;
  if (!frame) {
    stage.draw({ offsetX: 0, offsetY: 0, sprite: null, boxes: [] }, controls.zoom);
    controls.setReadout({ pattern, frameIndex, frame: null, sprite: '', spriteType: null });
    return;
  }
  const boxes = [...frame.boxes].sort((a, b) => a[0] - b[0]);
  const { text, type, sprite } = spriteFor(frame);
  stage.draw({ offsetX: frame.offsetX, offsetY: frame.offsetY, sprite, boxes }, controls.zoom);
  controls.setReadout({ pattern, frameIndex, frame, sprite: text, spriteType: type });
}

function spriteFor(frame: Frame): { text: string; type: string | null; sprite: { bitmap: ImageBitmap; x1: number; y1: number } | null } {
  if (frame.usePat !== 0) return { text: 'sprite from .pat (not supported)', type: null, sprite: null };
  if (frame.spriteId < 0) return { text: 'no sprite (no AFGP)', type: null, sprite: null };
  const id = frame.spriteId;
  const key = BitmapLru.key(id, PALETTE);
  const hit = cache.get(key);
  if (hit) {
    return {
      text: `${id} · ${hit.name ?? ''}`,
      type: spriteTypeText(hit),
      sprite: { bitmap: hit.bitmap, x1: hit.x1, y1: hit.y1 },
    };
  }
  if (lastMiss && lastMiss.key === key) return { text: lastMiss.text, type: spriteTypeText(lastMiss.meta), sprite: null };
  request(id, PALETTE);
  return { text: `${id} · decoding…`, type: null, sprite: null };
}

function request(image: number, palette: number): void {
  const key = BitmapLru.key(image, palette);
  if (!worker || inFlight.has(key)) return;
  inFlight.add(key);
  const msg: ToWorker = { kind: 'decode', image, palette };
  worker.postMessage(msg);
}

/** Does (image, palette) match the current frame's sprite? (ruling 21) */
function isCurrent(image: number, palette: number): boolean {
  const f = opened ? controls.current?.frame : null;
  return !!f && f.usePat === 0 && f.spriteId === image && palette === PALETTE;
}

function onDecodeReply(m: Extract<FromWorker, { kind: 'decoded' | 'empty' | 'error' }>): void {
  if (m.image === undefined || m.palette === undefined) return;
  const key = BitmapLru.key(m.image, m.palette);
  inFlight.delete(key);
  if (m.kind === 'decoded') {
    const { warnings } = m;
    if (warnings.clipped || warnings.typeMismatch || warnings.skippedAligns) {
      console.warn(`image ${m.image}: clipped ${warnings.clipped}, type mismatches ${warnings.typeMismatch}, skipped ${warnings.skippedAligns}`);
    }
    cache.set(key, { bitmap: m.bitmap, x1: m.x1, y1: m.y1, width: m.width, height: m.height, name: m.name, type: m.type, bpp: m.bpp });
    if (lastMiss?.key === key) lastMiss = null;
  } else if (m.kind === 'empty') {
    lastMiss = { key, text: emptyText(m.image, m.reason), meta: m };
  } else {
    console.error(`decode image ${m.image}: ${m.message}`);
    lastMiss = { key, text: `image ${m.image}: decode error (${m.message})`, meta: {} };
  }
  if (isCurrent(m.image, m.palette)) render();
}

// ---------------------------------------------------------------------------
// Opening a character from a source (rulings 1, 19, 20)
// ---------------------------------------------------------------------------

function resetWorker(): Worker {
  worker?.terminate();
  cache.clear();
  inFlight.clear();
  lastMiss = null;
  opened = false;
  imageCount = 0;
  const w = new Worker(new URL('./worker/decoder.worker.ts', import.meta.url), { type: 'module' });
  worker = w;
  return w;
}

async function openCharacter(source: DataSource): Promise<void> {
  const token = ++openToken;
  if (!charValid) {
    controls.setStatus(`Invalid ?char "${charBase}": must match ${NAME_RE}`, true);
    return;
  }
  const w = resetWorker();
  controls.clear();
  render();
  controls.setStatus(`${source.label} · loading ${charBase}…`);

  const names = [`${charBase}.HA6`, `${charBase}.cg`, `${charBase}.pal`];
  const t0 = performance.now();
  const results = await Promise.allSettled(names.map((n) => source.read(n)));
  const readMs = performance.now() - t0;
  if (token !== openToken) return;
  const missing = results.flatMap((r, i) => (r.status === 'rejected' ? [names[i]] : []));
  if (missing.length) {
    for (const r of results) if (r.status === 'rejected') console.error(r.reason);
    controls.setStatus(`${source.label} · missing: ${missing.join(', ')}`, true);
    return;
  }
  const [ha6, cg, pal] = results.map((r) => (r as PromiseFulfilledResult<ArrayBuffer>).value);

  w.onmessage = (e: MessageEvent<FromWorker>) => {
    if (token !== openToken) return;
    const m = e.data;
    if (m.kind === 'opened') {
      opened = true;
      imageCount = m.imageCount;
      const parseMs = m.timings.ha6Ms + m.timings.palMs + m.timings.cgIndexMs;
      controls.setStatus(`${source.label} · read ${Math.round(readMs)}ms · parse ${Math.round(parseMs)}ms`);
      const bw = m.warnings; // S4-G1: cell-table build warnings, logged once per open when non-zero
      if (bw.clipped || bw.typeMismatch || bw.skippedAligns) {
        console.warn(`${charBase}.cg cell table: clipped ${bw.clipped}, type mismatches ${bw.typeMismatch}, skipped ${bw.skippedAligns}`);
      }
      controls.setPatterns(m.character.patterns); // selects the default pattern, frame 0, renders
      if (m.character.patterns.length === 0) render();
    } else if (m.kind === 'error' && m.image === undefined) {
      controls.setStatus(`${source.label} · ${m.message}`, true);
    } else if (m.kind === 'decoded' || m.kind === 'empty' || m.kind === 'error') {
      onDecodeReply(m);
    }
  };
  w.onerror = (e) => {
    if (token === openToken) controls.setStatus(`${source.label} · worker error: ${e.message}`, true);
  };
  const msg: ToWorker = { kind: 'open', ha6, cg, pal };
  w.postMessage(msg, [ha6, cg, pal]); // transfer the buffers
}

// ---------------------------------------------------------------------------
// Startup (doc §Data source; ruling 18)
// ---------------------------------------------------------------------------

controls.folder.addEventListener('change', () => {
  const files = controls.folder.files;
  if (files && files.length) void openCharacter(directorySource(files));
});

async function start(): Promise<void> {
  render();
  if (!charValid) {
    controls.setStatus(`Invalid ?char "${charBase}": must match ${NAME_RE}`, true);
    return;
  }
  if (import.meta.env.DEV) {
    const dev = httpSource('/__data');
    try {
      await dev.list(); // ok + JSON content type + array of strings
      await openCharacter(dev);
      return;
    } catch {
      // no dev middleware: fall back to the folder picker without an error
    }
  }
  controls.setStatus('Pick the extracted data folder to load files.');
}

void start();
