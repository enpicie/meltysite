// Phase 2 page (docs/design/phase-2-poc.md §Page flow, §UI): data source → roster → character
// and moon → manifest → worker (parse + compose) → pattern list, stage, transport, readout.
// Phase 1's rules carry over where the phase 2 doc doesn't change them (phase-1.md rulings 1,
// 18–23, 27, 44, 45, 47, 49, 50, 52).
import './style.css';
import type { DataSource } from './data/DataSource';
import { directorySource } from './data/directorySource';
import { httpSource } from './data/httpSource';
import { buildRoster, defaultMoon, findEntry, moonLabel, resolveFiles, type Roster, type RosterEntry } from './data/roster';
import { carrySelection, type ComposedCharacter, type ComposedPattern } from './formats/compose';
import type { Frame } from './formats/ha6';
import { parseManifest } from './formats/manifest';
import type { FromWorker, OpenGraphics, SpriteMeta, ToWorker } from './worker/protocol';
import { folderInput, Legend, Readout, Status, durationText } from './view/controls';
import { PatternList, queryAfter } from './view/patternList';
import { FILE_PREFIX, Picker } from './view/picker';
import { PlaybackClock } from './view/playback';
import { MAX_ZOOM, MIN_ZOOM, Stage } from './view/stage';
import { actionFor, stepSpeed, Transport, type Action } from './view/transport';
import { el } from './view/dom';

const NAME_RE = /^[A-Za-z0-9_.\-]+$/;
const PALETTE = 0; // palette 0 only (R10); the index is part of the API (phase 1 §Worker)
const LRU_SIZE = 256;
const NO_CG_TEXT = 'no .cg for this character (.pat graphics not supported)';
/** Footer line while no data source is loaded (phase 1 wording, kept). */
const PICK_FOLDER_TEXT = 'Pick the extracted data folder (📁 Data folder) to load files.';
/**
 * Stage overlay while no data source is loaded (acceptance review A1): what to do, in plain
 * words. The .env.local route exists only on the dev server, so the built page omits it.
 */
const SETUP_TEXT = import.meta.env.DEV
  ? 'No game data loaded.\nClick 📁 Data folder (top right) and choose the extracted data folder,\nor put MBAACC_DATA=<that folder> in .env.local and restart npm run dev.'
  : 'No game data loaded.\nClick 📁 Data folder (top right) and choose the extracted data folder.';

// ---------------------------------------------------------------------------
// LRU of decoded bitmaps keyed by (image, palette) (phase 1 §Worker; ruling 27)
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
  /** Present, without refreshing recency. */
  has(key: string): boolean {
    return this.map.has(key);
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
const charParam = params.get('char');
const charValid = charParam === null || NAME_RE.test(charParam);

/** What is selected: a roster character at one moon, or a phase 1 style single file (D18). */
interface Selection {
  kind: 'roster' | 'file';
  /** Roster key, or the file base. */
  key: string;
  display: string;
  moon: number | null;
  manifest: string | null;
}

const stage = new Stage(el<HTMLCanvasElement>('stage'));
const stageMsg = el<HTMLElement>('stage-msg');
const status = new Status();
const readout = new Readout();
const legend = new Legend(() => render());
const picker = new Picker(
  (value) => void selectCharacter(value),
  (index) => void switchMoon(index),
);
const list = new PatternList((id) => selectPattern(id, 0));
const transport = new Transport({
  first: () => setFrame(0),
  prev: () => stepFrame(-1),
  playPause: () => togglePlay(),
  next: () => stepFrame(1),
  last: () => setFrame(Number.MAX_SAFE_INTEGER),
  seek: (f) => setFrame(f),
  loop: () => {
    loop = !loop;
    render();
  },
  speed: (v) => {
    speed = v;
    render();
  },
  zoom: (v) => {
    zoom = v;
    render();
  },
});
const cache = new BitmapLru(LRU_SIZE);
const clock = new PlaybackClock();

let source: DataSource | null = null;
/** True once startup has found no dev data and is waiting for the folder picker (A1). */
let awaitingSource = false;
let names: string[] = [];
let roster: Roster = { main: [], special: [] };
let sel: Selection | null = null;

let worker: Worker | null = null;
/** What the worker holds: .cg and .pal names, 'none', or null (nothing / unknown). */
let workerGraphics: { cg: string; pal: string } | 'none' | null = null;
let openToken = 0;
let character: ComposedCharacter | null = null;
let imageCount = 0;
let patternIndex = -1;
let frame = 0;
/** Decode requests in flight, by LRU key. */
const inFlight = new Set<string>();
/**
 * Non-bitmap replies (empty / error) for the current pattern's sprites, by LRU key. Not in the
 * LRU (ruling 21); cleared when the pattern changes. Lets playback move past a sprite that can't
 * be drawn instead of holding on it.
 */
const misses = new Map<string, { text: string; meta: SpriteMeta }>();

let zoom: 'fit' | number = 'fit';
let loop = true;
let speed = 1;
let rafId = 0;

function currentPattern(): ComposedPattern | null {
  return character?.patterns[patternIndex] ?? null;
}

function effectiveZoom(): number {
  return zoom === 'fit' ? stage.fitZoom() : zoom;
}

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
    case 'no-cg':
      return NO_CG_TEXT;
    default:
      return `image ${image}: ${reason}`;
  }
}

// ---------------------------------------------------------------------------
// Sprites: lookup, requests, prefetch (ruling 44: boxes at once, sprite when it arrives)
// ---------------------------------------------------------------------------

/** Does this frame need a decoded .cg image? */
function needsSprite(f: Frame): boolean {
  return f.usePat === 0 && f.spriteId >= 0 && workerGraphics !== 'none';
}

function spriteFor(f: Frame): { text: string; type: string | null; sprite: { bitmap: ImageBitmap; x1: number; y1: number } | null } {
  if (f.usePat !== 0) return { text: 'sprite from .pat (not supported)', type: null, sprite: null };
  if (f.spriteId < 0) return { text: 'no sprite (no AFGP)', type: null, sprite: null };
  if (workerGraphics === 'none') return { text: NO_CG_TEXT, type: null, sprite: null };
  const id = f.spriteId;
  const key = BitmapLru.key(id, PALETTE);
  const hit = cache.get(key);
  if (hit) {
    return { text: `${id} · ${hit.name ?? ''}`, type: spriteTypeText(hit), sprite: { bitmap: hit.bitmap, x1: hit.x1, y1: hit.y1 } };
  }
  const miss = misses.get(key);
  if (miss) return { text: miss.text, type: spriteTypeText(miss.meta), sprite: null };
  request(id, PALETTE);
  return { text: `${id} · decoding…`, type: null, sprite: null };
}

/** Ready to show: no sprite needed, or its bitmap or its miss reply is here (D13). */
function isReady(f: Frame | undefined): boolean {
  if (!f || !needsSprite(f)) return true;
  const key = BitmapLru.key(f.spriteId, PALETTE);
  return cache.has(key) || misses.has(key);
}

function request(image: number, palette: number): void {
  const key = BitmapLru.key(image, palette);
  if (!worker || inFlight.has(key)) return;
  inFlight.add(key);
  const msg: ToWorker = { kind: 'decode', image, palette };
  worker.postMessage(msg);
}

/**
 * R8, D15: queue the pattern's distinct .cg sprites, from the current frame and wrapping;
 * cached, in-flight and known-missing ones are skipped. At most 82 measured (< LRU 256).
 */
function prefetch(p: ComposedPattern, from: number): void {
  const n = p.frames.length;
  const seen = new Set<number>();
  for (let k = 0; k < n; k++) {
    const f = p.frames[(from + k) % n];
    if (!needsSprite(f) || seen.has(f.spriteId)) continue;
    seen.add(f.spriteId);
    const key = BitmapLru.key(f.spriteId, PALETTE);
    if (!cache.has(key) && !misses.has(key)) request(f.spriteId, PALETTE);
  }
}

function inCurrentPattern(image: number): boolean {
  return !!currentPattern()?.frames.some((f) => f.usePat === 0 && f.spriteId === image);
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
    misses.delete(key);
  } else if (inCurrentPattern(m.image)) {
    if (m.kind === 'empty') misses.set(key, { text: emptyText(m.image, m.reason), meta: m });
    else {
      console.error(`decode image ${m.image}: ${m.message}`);
      misses.set(key, { text: `image ${m.image}: decode error (${m.message})`, meta: {} });
    }
  }
  const f = currentPattern()?.frames[frame];
  if (f && f.usePat === 0 && f.spriteId === m.image && m.palette === PALETTE) render();
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function render(): void {
  const z = effectiveZoom();
  const p = currentPattern();
  const msg = awaitingSource ? SETUP_TEXT : character && workerGraphics === 'none' ? NO_CG_TEXT : null;
  stageMsg.hidden = msg === null;
  stageMsg.textContent = msg ?? '';
  if (!p || !character) {
    stage.draw(null, z);
    readout.clear();
    transport.update({ frame: 0, count: 0, durationText: '', playing: false, loop, speed, zoom });
    return;
  }
  const f = p.frames[frame] ?? null;
  const moon = sel?.moon !== null && sel?.moon !== undefined ? `${moonLabel(sel.moon)} (${sel.manifest})` : null;
  const base = { pattern: p, moon, layer: character.layers[p.layer], nameFrom: p.nameLayer !== undefined ? character.layers[p.nameLayer] : null, frameIndex: frame };
  if (!f) {
    stage.draw({ offsetX: 0, offsetY: 0, sprite: null, boxes: [] }, z, legend.visible);
    readout.set({ ...base, frame: null, sprite: '', spriteType: null });
  } else {
    const boxes = [...f.boxes].sort((a, b) => a[0] - b[0]);
    const { text, type, sprite } = spriteFor(f);
    stage.draw({ offsetX: f.offsetX, offsetY: f.offsetY, sprite, boxes }, z, legend.visible);
    readout.set({ ...base, frame: f, sprite: text, spriteType: type });
  }
  transport.update({ frame, count: p.frames.length, durationText: durationText(f), playing: clock.playing, loop, speed, zoom });
}

new ResizeObserver(() => render()).observe(el('stage-wrap'));

// ---------------------------------------------------------------------------
// Pattern, frame and playback
// ---------------------------------------------------------------------------

function selectPatternIndex(index: number, frameIndex: number): void {
  patternIndex = index;
  const p = currentPattern();
  frame = p ? Math.min(Math.max(frameIndex, 0), Math.max(p.frames.length - 1, 0)) : 0;
  misses.clear();
  list.showSelected(p?.id ?? null);
  if (p) prefetch(p, frame);
  if (clock.playing) clock.start(performance.now()); // the new pattern starts its timing afresh
  render();
}

function selectPattern(id: number, frameIndex: number): void {
  const i = character?.patterns.findIndex((p) => p.id === id) ?? -1;
  if (i >= 0) selectPatternIndex(i, frameIndex);
}

/** Stepping, scrubbing and selecting a frame pause playback and draw at once (R8). */
function setFrame(i: number): void {
  const p = currentPattern();
  if (!p || p.frames.length === 0) return;
  pause();
  frame = Math.min(Math.max(i, 0), p.frames.length - 1);
  render();
}

/** Frame stepping wraps (phase 1 ruling 49). */
function stepFrame(d: number): void {
  const p = currentPattern();
  if (!p || p.frames.length === 0) return;
  const n = p.frames.length;
  setFrame((((frame + d) % n) + n) % n);
}

function play(): void {
  const p = currentPattern();
  if (!p || p.frames.length === 0 || clock.playing) return;
  if (!loop && frame === p.frames.length - 1) frame = 0; // replay from the start
  clock.start(performance.now());
  if (!rafId) rafId = requestAnimationFrame(tick);
  render();
}

function pause(): void {
  if (!clock.playing) return;
  clock.stop();
  render();
}

function togglePlay(): void {
  if (clock.playing) pause();
  else play();
}

function tick(now: number): void {
  rafId = 0;
  if (!clock.playing) return;
  const p = currentPattern();
  if (!p) {
    pause();
    return;
  }
  const next = clock.tick(now, {
    frame,
    count: p.frames.length,
    duration: (i) => p.frames[i]?.duration,
    ready: (i) => isReady(p.frames[i]),
    loop,
    speed,
  });
  if (next !== frame || !clock.playing) {
    frame = next;
    render();
  }
  if (clock.playing) rafId = requestAnimationFrame(tick);
}

// ---------------------------------------------------------------------------
// Opening: worker lifecycle, character, moon, single file (§Page flow; §Worker protocol)
// ---------------------------------------------------------------------------

function resetWorker(): Worker {
  worker?.terminate();
  cache.clear();
  inFlight.clear();
  misses.clear();
  workerGraphics = null;
  imageCount = 0;
  const w = new Worker(new URL('./worker/decoder.worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = (e: MessageEvent<FromWorker>) => {
    if (w !== worker) return;
    onWorkerMessage(e.data);
  };
  w.onerror = (e) => {
    if (w === worker) status.set(`${source?.label ?? ''} · worker error: ${e.message}`, true);
  };
  worker = w;
  return w;
}

/** Context of the open in flight, read when `opened` arrives. */
let pending: {
  token: number;
  label: string;
  readMs: number;
  carry: { id: number | null; frame: number } | null;
  resume: boolean;
} | null = null;

function onWorkerMessage(m: FromWorker): void {
  if (m.kind === 'opened') {
    if (!pending || m.token !== pending.token || m.token !== openToken) return;
    const ctx = pending;
    pending = null;
    character = m.character;
    imageCount = m.imageCount;
    const parseMs = m.timings.ha6Ms + m.timings.composeMs + m.timings.palMs + m.timings.cgIndexMs;
    const bw = m.warnings; // S4-G1: cell-table build warnings, logged once per open when non-zero
    if (bw.clipped || bw.typeMismatch || bw.skippedAligns) {
      console.warn(`${workerGraphics && workerGraphics !== 'none' ? workerGraphics.cg : '.cg'} cell table: clipped ${bw.clipped}, type mismatches ${bw.typeMismatch}, skipped ${bw.skippedAligns}`);
    }
    const parts = [ctx.label, `${character.layers.length} layer${character.layers.length === 1 ? '' : 's'}`, `read ${Math.round(ctx.readMs)}ms`, `parse ${Math.round(parseMs)}ms`];
    if (character.hiddenEmpty) parts.push(`${character.hiddenEmpty} empty hidden`);
    if (workerGraphics === 'none') parts.push('no .cg');
    if (manifestWarnings.length) parts.push(`manifest: ${manifestWarnings.join('; ')}`);
    status.set(`${source?.label ?? ''} · ${parts.join(' · ')}`);
    list.setPatterns(character.patterns, character.layers, character.hiddenEmpty);
    let index: number;
    let f = 0;
    if (ctx.carry) {
      const c = carrySelection(character.patterns, ctx.carry.id, ctx.carry.frame);
      index = c.index;
      f = c.frame;
    } else {
      const zero = character.patterns.findIndex((p) => p.id === 0); // default pattern 0 (ruling 47)
      index = character.patterns.length === 0 ? -1 : zero >= 0 ? zero : 0;
    }
    selectPatternIndex(index, f);
    if (ctx.resume) play();
  } else if (m.kind === 'error' && m.image === undefined) {
    if (m.token !== undefined && m.token !== openToken) return;
    pending = null;
    // Unknown worker state after a failed open: the next open starts a fresh worker.
    if (m.token !== undefined) workerGraphics = null;
    status.set(`${source?.label ?? ''} · ${m.message}`, true);
  } else if (m.kind === 'decoded' || m.kind === 'empty' || m.kind === 'error') {
    onDecodeReply(m);
  }
}

let manifestWarnings: string[] = [];

/** Clears the view (nothing open). */
function clearView(): void {
  pause();
  character = null;
  patternIndex = -1;
  frame = 0;
  list.setPatterns([], [], 0);
  render();
}

/** Reads `names` from the source; on any failure lists what's missing and returns null. */
async function readAll(src: DataSource, files: string[]): Promise<ArrayBuffer[] | null> {
  const results = await Promise.allSettled(files.map((n) => src.read(n)));
  const missing = results.flatMap((r, i) => (r.status === 'rejected' ? [files[i]] : []));
  if (missing.length) {
    for (const r of results) if (r.status === 'rejected') console.error(r.reason);
    status.set(`${src.label} · missing: ${missing.join(', ')}`, true);
    return null;
  }
  return results.map((r) => (r as PromiseFulfilledResult<ArrayBuffer>).value);
}

/**
 * Opens one moon of a roster character (§Page flow 2). A character change starts a new worker
 * and LRU; a moon change keeps them when the .cg and .pal are the same files (D16).
 */
async function openMoon(entry: RosterEntry, moon: number, characterChange: boolean): Promise<void> {
  if (!source) return;
  const src = source;
  const variant = entry.variants.find((v) => v.index === moon);
  if (!variant) return;
  const token = ++openToken;
  const carry = characterChange ? null : { id: currentPattern()?.id ?? null, frame };
  const resume = !characterChange && clock.playing;
  pause();
  sel = { kind: 'roster', key: entry.key, display: entry.display, moon, manifest: variant.manifest };
  list.setQuery(queryAfter(characterChange ? 'character' : 'moon', list.query));
  picker.showCharacter(entry.key);
  if (characterChange) picker.setMoons(entry.variants.map((v) => v.index), moon);
  else picker.showMoon(moon);
  const label = `${entry.display} ${moonLabel(moon)}`;
  status.set(`${src.label} · loading ${label}…`);

  const t0 = performance.now();
  let manifestBuf: ArrayBuffer;
  try {
    manifestBuf = await src.read(variant.manifest);
  } catch (e) {
    if (token !== openToken) return;
    console.error(e);
    status.set(`${src.label} · missing: ${variant.manifest}`, true);
    clearView();
    return;
  }
  if (token !== openToken) return;
  let files: ReturnType<typeof resolveFiles>;
  try {
    const manifest = parseManifest(manifestBuf);
    manifestWarnings = manifest.warnings;
    files = resolveFiles(manifest, entry.display, names);
  } catch (e) {
    status.set(`${src.label} · ${variant.manifest}: ${(e as Error).message}`, true);
    clearView();
    return;
  }
  if (files.missing.length) {
    status.set(`${src.label} · ${variant.manifest}: missing ${files.missing.join(', ')}`, true);
    clearView();
    return;
  }
  const want: { cg: string; pal: string } | 'none' = files.cg && files.pal ? { cg: files.cg, pal: files.pal } : 'none';
  const keep =
    !characterChange &&
    worker !== null &&
    workerGraphics !== null &&
    (want === 'none' ? workerGraphics === 'none' : workerGraphics !== 'none' && workerGraphics.cg === want.cg && workerGraphics.pal === want.pal);
  const toRead = [...files.layers, ...(keep || want === 'none' ? [] : [want.cg, want.pal])];
  const bufs = await readAll(src, toRead);
  if (token !== openToken) return;
  if (!bufs) {
    clearView();
    return;
  }
  const readMs = performance.now() - t0;
  const layers = files.layers.map((name, i) => ({ name, buffer: bufs[i] }));
  let graphics: OpenGraphics;
  if (keep) graphics = want === 'none' ? 'none' : 'keep';
  else graphics = want === 'none' ? 'none' : { cg: bufs[files.layers.length], pal: bufs[files.layers.length + 1] };
  if (!keep) {
    resetWorker();
    character = null;
    patternIndex = -1;
  }
  sendOpen(token, layers, graphics, want, { token, label, readMs, carry, resume });
}

/** D18: a `?char` base that isn't in the roster loads phase 1 style: one layer, no moons. */
async function openFile(base: string): Promise<void> {
  if (!source) return;
  const src = source;
  const token = ++openToken;
  pause();
  sel = { kind: 'file', key: base, display: base, moon: null, manifest: null };
  list.setQuery(queryAfter('character', list.query));
  picker.showCharacter(FILE_PREFIX + base);
  picker.setMoons([], null);
  manifestWarnings = [];
  status.set(`${src.label} · loading ${base}…`);
  const t0 = performance.now();
  const files = [`${base}.HA6`, `${base}.cg`, `${base}.pal`];
  const bufs = await readAll(src, files);
  if (token !== openToken) return;
  if (!bufs) {
    clearView();
    return;
  }
  const readMs = performance.now() - t0;
  resetWorker();
  character = null;
  patternIndex = -1;
  sendOpen(token, [{ name: files[0], buffer: bufs[0] }], { cg: bufs[1], pal: bufs[2] }, { cg: files[1], pal: files[2] }, {
    token,
    label: `${base} (single file)`,
    readMs,
    carry: null,
    resume: false,
  });
}

function sendOpen(
  token: number,
  layers: { name: string; buffer: ArrayBuffer }[],
  graphics: OpenGraphics,
  loaded: { cg: string; pal: string } | 'none',
  ctx: NonNullable<typeof pending>,
): void {
  if (!worker) return;
  pending = ctx;
  workerGraphics = loaded; // the worker handles messages in order; an error reply resets this
  const msg: ToWorker = { kind: 'open', token, layers, graphics };
  const transfer: Transferable[] = layers.map((l) => l.buffer);
  if (typeof graphics === 'object') transfer.push(graphics.cg, graphics.pal);
  worker.postMessage(msg, transfer);
}

async function selectCharacter(value: string): Promise<void> {
  if (value.startsWith(FILE_PREFIX)) return openFile(value.slice(FILE_PREFIX.length));
  const entry = findEntry(roster, value);
  if (entry) return openMoon(entry, defaultMoon(entry), true);
}

async function switchMoon(index: number): Promise<void> {
  if (sel?.kind !== 'roster' || sel.moon === index) return;
  const entry = findEntry(roster, sel.key);
  if (entry?.variants.some((v) => v.index === index)) await openMoon(entry, index, false);
}

// ---------------------------------------------------------------------------
// Keyboard (§Keyboard shortcuts; one listener, phase 1 ruling 50)
// ---------------------------------------------------------------------------

function run(a: Action): void {
  switch (a) {
    case 'prevFrame':
      return stepFrame(-1);
    case 'nextFrame':
      return stepFrame(1);
    case 'firstFrame':
      return setFrame(0);
    case 'lastFrame':
      return setFrame(Number.MAX_SAFE_INTEGER);
    case 'prevPattern':
      return list.step(-1);
    case 'nextPattern':
      return list.step(1);
    case 'playPause':
      return togglePlay();
    case 'loop':
      loop = !loop;
      return render();
    case 'slower':
    case 'faster':
      speed = stepSpeed(speed, a === 'faster' ? 1 : -1);
      return render();
    case 'moon0':
    case 'moon1':
    case 'moon2':
      void switchMoon(Number(a.slice(4)));
      return;
    case 'boxes':
      legend.toggleAll();
      return render();
    case 'readout':
      readout.toggle();
      return render();
    case 'zoomFit':
      zoom = 'fit';
      return render();
    case 'zoomIn':
    case 'zoomOut':
      zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, effectiveZoom() + (a === 'zoomIn' ? 1 : -1)));
      return render();
    case 'search':
      return list.focusSearch();
    case 'escape':
      (document.activeElement as HTMLElement | null)?.blur();
      return;
  }
}

window.addEventListener('keydown', (e) => {
  const a = actionFor(e, (e.target as HTMLElement | null)?.tagName);
  if (!a) return;
  e.preventDefault();
  run(a);
});

// ---------------------------------------------------------------------------
// Startup (§Page flow 1; phase 1 ruling 18)
// ---------------------------------------------------------------------------

async function useSource(src: DataSource): Promise<void> {
  source = src;
  awaitingSource = false;
  render();
  status.setSource(src.label);
  try {
    names = await src.listTopLevel();
  } catch (e) {
    status.set(`${src.label} · ${(e as Error).message}`, true);
    return;
  }
  roster = buildRoster(names);
  const target = charParam ?? 'akiha';
  const entry = findEntry(roster, target);
  const first = roster.main[0] ?? roster.special[0];
  // D18: an explicit ?char outside the roster, or a folder with no manifests at all, loads the
  // phase 1 way (<char>.HA6/.cg/.pal).
  const fileChar = !entry && (charParam !== null || !first) ? target : null;
  picker.setRoster(roster, fileChar);
  if (entry) await openMoon(entry, defaultMoon(entry), true);
  else if (fileChar) await openFile(fileChar);
  else await openMoon(first, defaultMoon(first), true);
}

folderInput().addEventListener('change', () => {
  const files = folderInput().files;
  if (files && files.length) void useSource(directorySource(files));
});

async function start(): Promise<void> {
  render();
  if (!charValid) {
    status.set(`Invalid ?char "${charParam}": must match ${NAME_RE}`, true);
    return;
  }
  if (import.meta.env.DEV) {
    const dev = httpSource('/__data');
    try {
      await dev.list(); // ok + JSON content type + array of strings
    } catch {
      // no dev middleware: fall back to the folder picker without an error
      waitForFolder();
      return;
    }
    await useSource(dev);
    return;
  }
  waitForFolder();
}

/** No source yet: say what to do in the footer (phase 1) and on the stage (A1). */
function waitForFolder(): void {
  awaitingSource = true;
  status.set(PICK_FOLDER_TEXT);
  render();
}

void start();
