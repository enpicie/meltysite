// Phase 2 page (docs/design/phase-2-poc.md §Page flow, §UI): data source → roster → character
// and moon → manifest → worker (parse + compose) → pattern list, stage, transport, readout.
// Phase 1's rules carry over where the phase 2 doc doesn't change them (phase-1.md rulings 1,
// 18–23, 27, 44, 45, 47, 49, 50, 52). 2026-11-21 (docs/design/2026-11-21-viewer-fixes-and-
// editor.md): the stage fits the whole move, overlay toggles, Space everywhere but text fields,
// no zoom/speed/loop controls, and display names from names/*.json. 2026-11-22 (dispatch, Tab
// cycles palettes): a key steps through the character's palettes (Shift+Right / Shift+Left since
// 2026-11-24; it was Tab / Shift+Tab). 2026-11-22 (dispatch,
// zoom, export, no data folder): zoom (−, +, Reset and the keys), Export PNG of the current frame,
// and the 📁 Data folder picker removed: data comes from the dev server only. 2026-11-23 (dispatch,
// default view): one default scale for every move, ground line low in the stage, in place of the fit.
// 2026-11-24 (dispatch, sprite viewer into the shell): the page is a page of the site, with the
// shared sidebar (./site) and the site's tokens; the shortcuts leave the sidebar's own keys alone.
// 2026-11-25 (dispatch, narrow-screen notice): ./page is the entry now (sidebar, CSS) and imports
// this module only when the screen is wider than 900px (./view/narrow); setLive turns the viewer off and on as
// the screen crosses that width. 2026-11-26 (dispatch, character list): the characters, and the
// name each is shown under, come from the hand-edited list site-shared/characters.ts.
import { CHARACTERS } from 'meltysite-site-shared/characters';
import type { DataSource } from './data/DataSource';
import { httpSource, siteDataUrl } from './data/httpSource';
import { defaultMoon, findEntry, moonLabel, offeredCharacters, resolveFiles, type Character, type MoonIndex } from './data/roster';
import { carrySelection, type ComposedCharacter } from './formats/compose';
import type { Frame } from './formats/ha6';
import { parseManifest } from './formats/manifest';
import { loadNames } from './names/load';
import { withNames } from './names/names';
import { openRequest, type FromWorker, type OpenGraphics, type SpriteMeta, type ToWorker } from './worker/protocol';
import { BitmapLru } from './view/bitmapLru';
import { Overlays, Readout, Status, durationText } from './view/controls';
import { downloadPng, exportBounds, exportCanvas, exportFileName, ExportControls } from './view/exportPng';
import { PaletteCycle } from './view/palette';
import { PatternList, queryAfter, type ListedPattern } from './view/patternList';
import { FILE_PREFIX, Picker } from './view/picker';
import { PlaybackClock } from './view/playback';
import { spriteRect, Stage, type Rect, type Scene } from './view/stage';
import { actionFor, isSiteChrome, Transport, type Action, type KeyTarget } from './view/transport';
import { el, keepFocus } from './view/dom';
import { Zoom } from './view/zoom';

const NAME_RE = /^[A-Za-z0-9_.\-]+$/;
const LRU_SIZE = 256;
const NO_CG_TEXT = 'no .cg for this character (.pat graphics not supported)';
/**
 * Stage overlay and footer while no data source is loaded (acceptance review A1; dispatch
 * 2026-11-22: the folder picker is gone, so the dev server's MBAACC_DATA is the only route).
 */
const SETUP_TEXT = 'No game data loaded.\nPut MBAACC_DATA=<the extracted data folder> in .env.local and restart npm run dev.';

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const params = new URLSearchParams(location.search);
const charParam = params.get('char');
const charValid = charParam === null || NAME_RE.test(charParam);

/** What is selected: a listed character at one moon, or a phase 1 style single file (D18). */
interface Selection {
  kind: 'roster' | 'file';
  /** Roster key, or the file base. */
  key: string;
  moon: MoonIndex | null;
  manifest: string | null;
}

/** Move names from names/*.json (bundled; empty when there are none). */
const names = loadNames();
for (const s of names.skipped) console.warn(`names: skipped ${s}`);

const stage = new Stage(el<HTMLCanvasElement>('stage'));
const stageMsg = el<HTMLElement>('stage-msg');
const status = new Status();
const readout = new Readout();
const overlays = new Overlays(() => render());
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
});
const cache = new BitmapLru(LRU_SIZE);
/** Which palette is on; its position carries across patterns, frames, moons (and characters, in range). */
const palettes = new PaletteCycle();
const paletteEl = el<HTMLElement>('palette');
/** The zoom multiplier on the default scale; only Reset clears it. */
const zoom = new Zoom();
const exporter = new ExportControls(() => void exportFrame(), () => render());
const clock = new PlaybackClock();

let source: DataSource | null = null;
/** True once startup has found no data source (A1). */
let noSource = false;
let fileNames: string[] = [];
/** The listed characters the data has (site-shared/characters.ts). */
let roster: Character[] = [];
let sel: Selection | null = null;

let worker: Worker | null = null;
/** What the worker holds: .cg and .pal names, 'none', or null (nothing / unknown). */
let workerGraphics: { cg: string; pal: string } | 'none' | null = null;
let openToken = 0;
let character: ComposedCharacter | null = null;
/** The character's patterns with display names applied (what the list, readout and stage use). */
let patterns: ListedPattern[] = [];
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

let rafId = 0;
/** False while the screen is 900px or under and the notice shows in place of the viewer (setLive). */
let live = true;

function currentPattern(): ListedPattern | null {
  return patterns[patternIndex] ?? null;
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
  const key = BitmapLru.key(id, palettes.palette);
  const hit = cache.get(key);
  if (hit) {
    return { text: `${id} · ${hit.name ?? ''}`, type: spriteTypeText(hit), sprite: { bitmap: hit.bitmap, x1: hit.x1, y1: hit.y1 } };
  }
  const miss = misses.get(key);
  if (miss) return { text: miss.text, type: spriteTypeText(miss.meta), sprite: null };
  request(id, palettes.palette);
  return { text: `${id} · decoding…`, type: null, sprite: null };
}

/** Ready to show: no sprite needed, or its bitmap or its miss reply is here (D13). */
function isReady(f: Frame | undefined): boolean {
  if (!f || !needsSprite(f)) return true;
  const key = BitmapLru.key(f.spriteId, palettes.palette);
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
function prefetch(p: ListedPattern, from: number): void {
  const n = p.frames.length;
  const seen = new Set<number>();
  for (let k = 0; k < n; k++) {
    const f = p.frames[(from + k) % n];
    if (!needsSprite(f) || seen.has(f.spriteId)) continue;
    seen.add(f.spriteId);
    const key = BitmapLru.key(f.spriteId, palettes.palette);
    if (!cache.has(key) && !misses.has(key)) request(f.spriteId, palettes.palette);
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
  if (f && f.usePat === 0 && f.spriteId === m.image && m.palette === palettes.palette) render();
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

/** The current frame as the stage draws it, or null with no frame; `sprite` is its placed rectangle. */
function currentScene(): { scene: Scene; sprite: Rect | null } | null {
  const f = currentPattern()?.frames[frame];
  if (!f || !character) return null;
  const boxes = [...f.boxes].sort((a, b) => a[0] - b[0]);
  const { sprite } = spriteFor(f);
  const rect = sprite ? spriteRect(f.offsetX, f.offsetY, { x1: sprite.x1, y1: sprite.y1, width: sprite.bitmap.width, height: sprite.bitmap.height }) : null;
  return { scene: { offsetX: f.offsetX, offsetY: f.offsetY, sprite, boxes }, sprite: rect };
}

/** The export for the current frame and checkbox, or null when there is nothing to export. */
function exportTarget(): { scene: Scene; bounds: Rect; categories: readonly boolean[] | null } | null {
  const cur = currentScene();
  if (!cur) return null;
  const categories = exporter.includeBoxes ? overlays.flags.categories : null;
  const bounds = exportBounds(cur.sprite, cur.scene.boxes, categories);
  return bounds ? { scene: cur.scene, bounds, categories } : null;
}

async function exportFrame(): Promise<void> {
  const t = exportTarget();
  const p = currentPattern();
  if (!t || !p || !sel) return;
  const name = exportFileName({
    character: sel.key,
    moon: sel.moon === null ? null : moonLabel(sel.moon),
    patternId: p.id,
    frame,
    palette: palettes.shown,
    boxes: t.categories !== null,
  });
  try {
    const canvas = exportCanvas(t.scene, t.bounds, t.categories);
    if (!canvas) status.set(`export ${name}: nothing visible to export`, true);
    else await downloadPng(canvas, name);
  } catch (e) {
    status.set(`export ${name}: ${(e as Error).message}`, true);
  }
}

function render(): void {
  const p = currentPattern();
  exporter.enabled = exportTarget() !== null;
  const msg = noSource ? SETUP_TEXT : character && workerGraphics === 'none' ? NO_CG_TEXT : null;
  stageMsg.hidden = msg === null;
  stageMsg.textContent = msg ?? '';
  paletteEl.textContent = character ? palettes.text : '';
  if (!p || !character) {
    stage.draw(null, overlays.flags);
    readout.clear();
    transport.update({ frame: 0, count: 0, durationText: '', playing: false });
    return;
  }
  const f = p.frames[frame] ?? null;
  const moon = sel?.moon !== null && sel?.moon !== undefined ? `${moonLabel(sel.moon)} (${sel.manifest})` : null;
  const base = { pattern: p, moon, layer: character.layers[p.layer], nameFrom: p.nameLayer !== undefined ? character.layers[p.nameLayer] : null, frameIndex: frame };
  if (!f) {
    stage.draw({ offsetX: 0, offsetY: 0, sprite: null, boxes: [] }, overlays.flags, zoom.factor);
    readout.set({ ...base, frame: null, sprite: '', spriteType: null });
  } else {
    const boxes = [...f.boxes].sort((a, b) => a[0] - b[0]);
    const { text, type, sprite } = spriteFor(f);
    stage.draw({ offsetX: f.offsetX, offsetY: f.offsetY, sprite, boxes }, overlays.flags, zoom.factor);
    readout.set({ ...base, frame: f, sprite: text, spriteType: type });
  }
  transport.update({ frame, count: p.frames.length, durationText: durationText(f), playing: clock.playing });
}

new ResizeObserver(() => render()).observe(el('stage-wrap'));

/** −, + and Reset (and the + / - keys): a change redraws; at a limit nothing happens. */
function changeZoom(change: () => boolean): void {
  if (change()) render();
}

for (const [id, change] of [
  ['z-out', () => zoom.out()],
  ['z-in', () => zoom.in()],
  ['z-reset', () => zoom.reset()],
] as const) {
  const b = el<HTMLButtonElement>(id);
  keepFocus(b);
  b.addEventListener('click', () => changeZoom(change));
}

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
  const i = patterns.findIndex((p) => p.id === id);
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

/**
 * Shift+Right / Shift+Left (dispatch 2026-11-24, palette keys; Tab until then): the next or
 * previous palette, wrapping. Frame and
 * playback stay as they are; the pattern's sprites are queued in the new palette, current frame
 * first. The scale doesn't depend on the sprites, so the stage only waits on the decode.
 */
function stepPalette(d: number): void {
  if (!palettes.step(d)) return;
  const p = currentPattern();
  if (p) prefetch(p, frame);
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
  // Not while the notice shows: a moon switch that was playing resumes only on a wide screen.
  if (!live || !p || p.frames.length === 0 || clock.playing) return;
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
    patterns = withNames(character.patterns, sel ? names.byKey.get(sel.key.toLowerCase()) : undefined, sel?.moon ?? null);
    imageCount = m.imageCount;
    palettes.setSlots(m.paletteCycle);
    const parseMs = m.timings.ha6Ms + m.timings.composeMs + m.timings.palMs + m.timings.cgIndexMs;
    const bw = m.warnings; // S4-G1: cell-table build warnings, logged once per open when non-zero
    if (bw.clipped || bw.typeMismatch || bw.skippedAligns) {
      console.warn(`${workerGraphics && workerGraphics !== 'none' ? workerGraphics.cg : '.cg'} cell table: clipped ${bw.clipped}, type mismatches ${bw.typeMismatch}, skipped ${bw.skippedAligns}`);
    }
    const parts = [ctx.label, `${character.layers.length} layer${character.layers.length === 1 ? '' : 's'}`, `read ${Math.round(ctx.readMs)}ms`, `parse ${Math.round(parseMs)}ms`];
    if (workerGraphics === 'none') parts.push('no .cg');
    if (m.withoutSprite) parts.push(`${m.withoutSprite} pattern${m.withoutSprite === 1 ? '' : 's'} without a sprite not listed`);
    if (manifestWarnings.length) parts.push(`manifest: ${manifestWarnings.join('; ')}`);
    if (names.skipped.length) parts.push(`names skipped: ${names.skipped.join('; ')}`);
    status.set(`${source?.label ?? ''} · ${parts.join(' · ')}`);
    list.setPatterns(patterns, character.layers);
    let index: number;
    let f = 0;
    if (ctx.carry) {
      const c = carrySelection(patterns, ctx.carry.id, ctx.carry.frame);
      index = c.index;
      f = c.frame;
    } else {
      const zero = patterns.findIndex((p) => p.id === 0); // default pattern 0 (ruling 47)
      index = patterns.length === 0 ? -1 : zero >= 0 ? zero : 0;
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
  patterns = [];
  patternIndex = -1;
  frame = 0;
  list.setPatterns([], []);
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
async function openMoon(entry: Character, moon: MoonIndex, characterChange: boolean): Promise<void> {
  if (!source) return;
  const src = source;
  const variant = entry.variants.find((v) => v.index === moon);
  if (!variant) return;
  const token = ++openToken;
  const carry = characterChange ? null : { id: currentPattern()?.id ?? null, frame };
  const resume = !characterChange && clock.playing;
  pause();
  sel = { kind: 'roster', key: entry.key, moon, manifest: variant.manifest };
  list.setQuery(queryAfter(characterChange ? 'character' : 'moon', list.query));
  picker.showCharacter(entry.key);
  if (characterChange) picker.setMoons(entry.variants.map((v) => v.index), moon);
  else picker.showMoon(moon);
  const label = `${entry.name} ${moonLabel(moon)}`;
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
    files = resolveFiles(manifest, entry.base, fileNames);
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
    patterns = [];
    patternIndex = -1;
  }
  sendOpen(token, layers, graphics, want, entry, { token, label, readMs, carry, resume });
}

/** D18: a `?char` base that isn't a listed character loads phase 1 style: one layer, no moons. */
async function openFile(base: string): Promise<void> {
  if (!source) return;
  const src = source;
  const token = ++openToken;
  pause();
  sel = { kind: 'file', key: base, moon: null, manifest: null };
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
  patterns = [];
  patternIndex = -1;
  sendOpen(token, [{ name: files[0], buffer: bufs[0] }], { cg: bufs[1], pal: bufs[2] }, { cg: files[1], pal: files[2] }, null, {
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
  listed: Character | null,
  ctx: NonNullable<typeof pending>,
): void {
  if (!worker) return;
  pending = ctx;
  workerGraphics = loaded; // the worker handles messages in order; an error reply resets this
  const msg = openRequest(token, layers, graphics, listed);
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
  const variant = entry?.variants.find((v) => v.index === index);
  if (entry && variant) await openMoon(entry, variant.index, false);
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
    case 'nextPalette':
      return stepPalette(1);
    case 'prevPalette':
      return stepPalette(-1);
    case 'zoomIn':
      return changeZoom(() => zoom.in());
    case 'zoomOut':
      return changeZoom(() => zoom.out());
    case 'moon0':
    case 'moon1':
    case 'moon2':
      void switchMoon(Number(a.slice(4)));
      return;
    case 'boxes':
      return overlays.toggleBoxes();
    case 'readout':
      return readout.toggle(); // text over the stage: no redraw (the stage doesn't change size)
    case 'search':
      return list.focusSearch();
    case 'escape':
      (document.activeElement as HTMLElement | null)?.blur();
      return;
  }
}

/**
 * Called by ./page as the screen crosses 900px. Off: playback stops, the shortcuts do nothing,
 * and focus leaves a viewer control the notice has hidden, so a key can't press it. On again:
 * everything is as it was left, paused.
 */
export function setLive(on: boolean): void {
  live = on;
  if (on) return;
  pause();
  const focused = document.activeElement;
  if (focused instanceof HTMLElement && focused.closest('.view')) focused.blur();
}

window.addEventListener('keydown', (e) => {
  if (!live) return;
  // In the site's sidebar or on the skip link the browser's own keys apply: Space and Enter
  // press the link or the Menu button. Tab is never handled here, anywhere on the page.
  if (isSiteChrome(e.target as Element | null)) return;
  // A mapped key does its one thing: preventDefault stops the focused element's own response
  // (Space on the slider, Shift+arrow moving the slider). Space on a button or checkbox isn't
  // mapped there (actionFor), so it presses that control instead.
  const a = actionFor(e, e.target as KeyTarget | null);
  if (!a) return;
  e.preventDefault();
  run(a);
});

// ---------------------------------------------------------------------------
// Startup (§Page flow 1; phase 1 ruling 18)
// ---------------------------------------------------------------------------

async function useSource(src: DataSource): Promise<void> {
  source = src;
  render();
  try {
    fileNames = await src.list();
  } catch (e) {
    status.set(`${src.label} · ${(e as Error).message}`, true);
    return;
  }
  const offered = offeredCharacters(fileNames, CHARACTERS);
  for (const note of offered.notes) console.warn(note);
  roster = offered.characters;
  const target = charParam ?? 'akiha';
  const entry = findEntry(roster, target);
  const first = roster[0];
  // D18: an explicit ?char that isn't a listed character, or no listed character in the data at
  // all, loads the phase 1 way (<char>.HA6/.cg/.pal).
  const fileChar = !entry && (charParam !== null || !first) ? target : null;
  picker.setRoster(roster, fileChar);
  if (entry) await openMoon(entry, defaultMoon(entry), true);
  else if (fileChar) await openFile(fileChar);
  else await openMoon(first, defaultMoon(first), true);
}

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
      // no dev middleware (MBAACC_DATA unset): say what to do, without an error
      showNoSource();
      return;
    }
    await useSource(dev);
    return;
  }
  // The built page reads the data the site serves (dispatch 2026-11-24 §B2).
  const url = siteDataUrl(import.meta.env);
  const site = httpSource(url, 'Site');
  try {
    await site.list();
  } catch (e) {
    status.set(`Couldn't load the game data from ${url}: ${(e as Error).message}`, true);
    return;
  }
  await useSource(site);
}

/** No source: say what to do on the stage and in the footer (A1). */
function showNoSource(): void {
  noSource = true;
  status.set(SETUP_TEXT.replace('\n', ' '));
  render();
}

void start();
