// The page: the site's sidebar and CSS, then one game screen of a stage with two players on it.
// Each player has a character, a moon and a move, and is dragged (or moved with the arrow keys)
// to where it stands. Nothing is saved.
import './site.ts';
import './style.css';
import { Combobox } from 'meltysite-site-shared/combobox';
import { moonPick } from 'meltysite-site-shared/moons/moon-pick.ts';
import { camera, carryPositions, clampX, deviceScale, dragTo, plainBounds, startPositions, stepY, type Bounds, type Place, type View } from './board.ts';
import { hitTest, paintScreen, pictureRect, type Figure, type Picture, type StagePictures } from './draw.ts';
import { frameSprite, gameSource } from './game.ts';
import {
  INDEX_NAME,
  STAGES_FOLDER,
  dataUrl,
  isCharacterList,
  isMoveList,
  loadJson,
  movesName,
  pictureKind,
  type ListedCharacter,
  type ListedMove,
  type Moon,
} from './moves.ts';
import { DEFAULT_STAGE, SCREEN, SPRITE_SCALE, STAGES, floorOf, isStageImage, stageKey } from './stages.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('screen');
const ctx = canvas.getContext('2d')!;
const app = $<HTMLElement>('app');
const board = $<HTMLDivElement>('board');
const stageSide = $<HTMLDivElement>('stage-side');
const stageSelect = $<HTMLSelectElement>('stage');
const boxesBox = $<HTMLInputElement>('boxes');
const stageNote = $<HTMLParagraphElement>('stage-note');
const status = $<HTMLParagraphElement>('status');

const DATA = dataUrl(import.meta.env);
const source = gameSource();
const MOON_NAME: Record<Moon, string> = { crescent: 'Crescent', full: 'Full', half: 'Half' };
/** The originals of the frame data's pictures are drawn 2 picture pixels to a sprite pixel. */
const WIKI_SCALE = 2;

// ---------------------------------------------------------------------------
// The stage
// ---------------------------------------------------------------------------

interface Stage {
  bg: number;
  floor: number;
  bounds: Bounds;
  /** null: its pictures didn't load. */
  pictures: StagePictures | null;
}

let stage: Stage = { bg: DEFAULT_STAGE, floor: floorOf(DEFAULT_STAGE), bounds: plainBounds(floorOf(DEFAULT_STAGE), SCREEN), pictures: null };
let stageToken = 0;

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`${url} didn't load`));
    img.src = url;
  });
}

async function stagePictures(bg: number): Promise<{ pictures: StagePictures; bounds: Bounds }> {
  const meta = await loadJson(`${DATA}/${STAGES_FOLDER}/${stageKey(bg)}.json`, isStageImage, "the stage's sizes");
  const at = (name: string) => `${DATA}/${STAGES_FOLDER}/${name}`;
  const [back, front, light] = await Promise.all([loadImage(at(meta.back)), meta.front ? loadImage(at(meta.front)) : null, meta.light ? loadImage(at(meta.light)) : null]);
  const bounds = { left: -meta.originX, right: meta.width - meta.originX, top: -meta.originY, bottom: meta.height - meta.originY };
  return { pictures: { originX: meta.originX, originY: meta.originY, back, front, light }, bounds };
}

/** Opens stage `bg`; one whose pictures don't load is a plain dark screen, with a note. */
async function openStage(bg: number, first = false): Promise<void> {
  const token = ++stageToken;
  const floor = floorOf(bg);
  let next: Stage;
  try {
    next = { bg, floor, ...(await stagePictures(bg)) };
    stageNote.hidden = true;
  } catch (e) {
    if (token !== stageToken) return;
    console.warn(`${stageKey(bg)}: ${(e as Error).message}`);
    next = { bg, floor, bounds: plainBounds(floor, SCREEN), pictures: null };
    stageNote.textContent = `This stage's pictures didn't load: a plain screen stands in for it.${import.meta.env.DEV ? ' Run npm run stages in situation-tool.' : ''}`;
    stageNote.hidden = false;
  }
  if (token !== stageToken) return;
  const [a, b] = first ? startPositions(next.bounds, SCREEN) : carryPositions(players[0].x, players[1].x, stage.bounds, next.bounds, SCREEN);
  players[0].x = a;
  players[1].x = b;
  stage = next;
  render();
}

// ---------------------------------------------------------------------------
// The players
// ---------------------------------------------------------------------------

interface Player {
  n: 0 | 1;
  facing: 1 | -1;
  x: number;
  y: number;
  character: ListedCharacter | null;
  moon: Moon;
  moves: ListedMove[];
  move: number;
  picture: Picture;
  /** Drops a load that a newer pick has overtaken. */
  token: number;
  characterField: Combobox;
  moveField: Combobox;
  showMoon: (moon: Moon) => void;
  note: HTMLParagraphElement;
  handle: HTMLButtonElement;
}

let characters: ListedCharacter[] = [];
const moveLists = new Map<string, Promise<ListedMove[]>>();

function moveList(c: ListedCharacter, moon: Moon): Promise<ListedMove[]> {
  const name = movesName(c.key, moon);
  let loading = moveLists.get(name);
  if (!loading) {
    loading = loadJson(`${DATA}/${name}`, isMoveList, `${c.label}'s ${MOON_NAME[moon]} moves`);
    moveLists.set(name, loading);
    loading.catch(() => moveLists.delete(name));
  }
  return loading;
}

function makePlayer(n: 0 | 1): Player {
  const fieldset = $<HTMLFieldSetElement>(`p${n + 1}`);
  fieldset.append($<HTMLTemplateElement>('player-fields').content.cloneNode(true));
  const list = fieldset.querySelector<HTMLElement>('.moon-list')!;
  list.id = `p${n + 1}-moons`;
  fieldset.querySelector('.moon-button')!.setAttribute('aria-controls', list.id);
  const handle = document.createElement('button');
  handle.type = 'button';
  handle.className = 'handle';
  handle.setAttribute('aria-describedby', 'move-hint');
  $<HTMLDivElement>('handles').append(handle);
  const p: Player = {
    n,
    facing: n === 0 ? 1 : -1,
    x: 0,
    y: 0,
    character: null,
    moon: 'crescent',
    moves: [],
    move: 0,
    picture: { kind: 'none' },
    token: 0,
    characterField: new Combobox(fieldset.querySelector<HTMLElement>('.character-host')!, { label: `Player ${n + 1} character`, onPick: (key) => void pickCharacter(p, key) }),
    moveField: new Combobox(fieldset.querySelector<HTMLElement>('.move-host')!, { label: `Player ${n + 1} move`, onPick: (i) => void pickMove(p, Number(i)), inOrder: true, noMatchText: 'No such move' }),
    showMoon: moonPick(fieldset.querySelector<HTMLElement>('.moon-pick')!),
    note: fieldset.querySelector<HTMLParagraphElement>('.player-note')!,
    handle,
  };
  fieldset.querySelector<HTMLInputElement>('.moon-pick input[type="hidden"]')!.addEventListener('change', (e) => void pickMoon(p, (e.target as HTMLInputElement).value as Moon));
  handle.addEventListener('keydown', (e) => moveByKey(p, e));
  return p;
}

const players: [Player, Player] = [makePlayer(0), makePlayer(1)];
/** The player drawn on top: the last one moved. */
let top: 0 | 1 = 1;

function say(p: Player, text: string): void {
  p.note.textContent = text;
}

/** Opens character `key` for `p`, in its moon if it has it, else its first, on the first of its list: the character standing. */
async function pickCharacter(p: Player, key: string): Promise<void> {
  const c = characters.find((x) => x.key === key);
  if (!c) return;
  p.character = c;
  await openMoves(p, c.moons.includes(p.moon) ? p.moon : c.moons[0], null);
}

/** Opens moon `moon` for `p`'s character, on the move with the same input if it has one. */
async function pickMoon(p: Player, moon: Moon): Promise<void> {
  if (!p.character) return;
  await openMoves(p, p.character.moons.includes(moon) ? moon : p.character.moons[0], p.moves[p.move]?.input ?? null);
}

async function openMoves(p: Player, moon: Moon, keep: string | null): Promise<void> {
  const c = p.character!;
  const token = ++p.token;
  p.moon = moon;
  p.showMoon(moon);
  p.characterField.setValue(c.key);
  let moves: ListedMove[];
  try {
    moves = await moveList(c, moon);
  } catch (e) {
    if (token !== p.token) return;
    p.moves = [];
    p.moveField.setGroups([]);
    p.moveField.setValue(null);
    p.picture = { kind: 'none' };
    say(p, `The moves didn't load: ${(e as Error).message}`);
    render();
    return;
  }
  if (token !== p.token) return;
  p.moves = moves;
  p.moveField.setGroups([{ label: null, options: moves.map((m, i) => ({ value: String(i), label: m.input })) }]);
  const same = keep === null ? -1 : moves.findIndex((m) => m.input === keep);
  await pickMove(p, same >= 0 ? same : 0);
}

/** Shows move `i` of `p`'s list: its game sprite, else the frame data's picture, else nothing. */
async function pickMove(p: Player, i: number): Promise<void> {
  const move = p.moves[i];
  if (!move) return;
  const token = ++p.token;
  p.move = i;
  p.moveField.setValue(String(i));
  let sprite = null;
  if (move.sprite) {
    try {
      sprite = await frameSprite(source, move.sprite, p.moon, p.n === 1);
    } catch (e) {
      console.warn(`${move.sprite.base} pattern ${move.sprite.pattern}, frame ${move.sprite.frame}: ${(e as Error).message}`);
    }
  }
  if (token !== p.token) return;
  const kind = pictureKind(move, sprite !== null);
  if (kind === 'sprite') {
    p.picture = { kind: 'sprite', ...sprite! };
    say(p, '');
  } else if (kind === 'wiki') {
    const picture: Picture = { kind: 'wiki', image: null, width: 0, height: 0 };
    p.picture = picture;
    say(p, 'Move image sourced from the wiki.');
    loadImage(move.image!).then(
      (img) => {
        if (p.picture !== picture) return;
        Object.assign(picture, { image: img, width: img.naturalWidth / WIKI_SCALE, height: img.naturalHeight / WIKI_SCALE });
        render();
      },
      () => {
        if (p.picture !== picture) return;
        say(p, "This move's picture didn't load.");
        render();
      },
    );
  } else {
    p.picture = { kind: 'none' };
    say(p, 'No picture for this move.');
  }
  render();
}

// ---------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------

/** Device pixels per stage pixel when one screen shows. */
let scale = 1;

function view(): View {
  return camera(players[0], players[1], stage.floor, stage.bounds, SCREEN);
}

/** A player's origin, from the corner of the view, in stage pixels. */
function inView(p: Player, v: View): Place {
  return { x: p.x - v.x, y: stage.floor + p.y - v.y };
}

function figure(p: Player): Figure {
  return { x: p.x, y: p.y, facing: p.facing, picture: p.picture };
}

/** Back to front: the player moved last is drawn last. */
const drawOrder = (): Player[] => (top === 1 ? [players[0], players[1]] : [players[1], players[0]]);

/**
 * The screen's size: the largest that leaves room for the settings beside it (when they are beside
 * it) and fits the window's height, in whole steps where it can.
 */
function fit(): void {
  const dpr = window.devicePixelRatio || 1;
  const style = getComputedStyle(app);
  const pad = (side: string) => parseFloat(style.getPropertyValue(`padding-${side}`)) || 0;
  // What the board holds beside the screen: the settings' column and the board's border.
  const beside = board.offsetWidth - stageSide.offsetWidth;
  const width = app.clientWidth - pad('left') - pad('right') - beside;
  const appTop = app.getBoundingClientRect().top + window.scrollY;
  const height = Math.max(160, window.innerHeight - appTop - pad('top') - pad('bottom'));
  scale = deviceScale(width, height, dpr, SCREEN);
  canvas.width = Math.round(SCREEN.screenW * scale);
  canvas.height = Math.round(SCREEN.screenH * scale);
  canvas.style.width = `${canvas.width / dpr}px`;
  canvas.style.height = `${canvas.height / dpr}px`;
  render();
}

function render(): void {
  const v = view();
  paintScreen(ctx, { stage: stage.pictures, view: v, floor: stage.floor, figures: drawOrder().map(figure), boxes: boxesBox.checked }, (scale * SCREEN.screenW) / v.w);
  // Each player's keyboard handle sits over its picture, in CSS pixels.
  const css = canvas.clientWidth / v.w;
  const k = css * SPRITE_SCALE;
  for (const p of players) {
    const r = pictureRect(p.picture) ?? { x1: -10, y1: -20, x2: 10, y2: 10 };
    const [x1, x2] = p.facing === 1 ? [r.x1, r.x2] : [-r.x2, -r.x1];
    const { x: ox, y: oy } = inView(p, v);
    Object.assign(p.handle.style, { left: `${ox * css + x1 * k}px`, top: `${oy * css + r.y1 * k}px`, width: `${(x2 - x1) * k}px`, height: `${(r.y2 - r.y1) * k}px` });
    const move = p.moves[p.move];
    p.handle.setAttribute('aria-label', `Player ${p.n + 1}: ${p.character ? `${p.character.label}, ${MOON_NAME[p.moon]}, ${move?.input ?? 'no move'}` : 'no character'}`);
  }
}

// ---------------------------------------------------------------------------
// Moving the players: dragging, and the arrow keys
// ---------------------------------------------------------------------------

/** Where the pointer is on the screen, as shares of its width and height. */
function pointerShare(e: PointerEvent): { fx: number; fy: number } {
  const r = canvas.getBoundingClientRect();
  return { fx: (e.clientX - r.left) / r.width, fy: (e.clientY - r.top) / r.height };
}

/** The stage point under the pointer. */
function stagePoint(e: PointerEvent): { x: number; y: number } {
  const v = view();
  const { fx, fy } = pointerShare(e);
  return { x: v.x + fx * v.w, y: v.y + fy * v.h };
}

/** The player under the pointer, the one on top first. */
function playerAt(e: PointerEvent): Player | null {
  const pt = stagePoint(e);
  return drawOrder().reverse().find((p) => hitTest(figure(p), stage.floor, pt.x, pt.y)) ?? null;
}

/** The player being dragged, and the point of it the pointer holds: an offset from its origin in stage pixels. */
let drag: { p: Player; grab: Place; pointer: number } | null = null;

canvas.addEventListener('pointerdown', (e) => {
  const p = playerAt(e);
  if (!p) return;
  e.preventDefault();
  const pt = stagePoint(e);
  drag = { p, grab: { x: pt.x - p.x, y: pt.y - (stage.floor + p.y) }, pointer: e.pointerId };
  top = p.n;
  canvas.setPointerCapture(e.pointerId);
  canvas.style.cursor = 'grabbing';
  render();
});

canvas.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.pointer) {
    canvas.style.cursor = playerAt(e) ? 'grab' : '';
    return;
  }
  const { fx, fy } = pointerShare(e);
  const p = drag.p;
  const to = dragTo(fx, fy, drag.grab, p, players[1 - p.n], stage.floor, stage.bounds, SCREEN);
  p.x = to.x;
  p.y = to.y;
  render();
});

function endDrag(e: PointerEvent): void {
  if (!drag || e.pointerId !== drag.pointer) return;
  drag = null;
  canvas.style.cursor = playerAt(e) ? 'grab' : '';
}
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

const STEPS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

function moveByKey(p: Player, e: KeyboardEvent): void {
  const step = STEPS[e.key];
  if (!step) return;
  e.preventDefault();
  const n = e.shiftKey ? 10 : 1;
  if (step[0]) p.x = Math.round(clampX(p.x + step[0] * n, players[1 - p.n].x, stage.bounds, SCREEN));
  if (step[1]) p.y = stepY(p.y, step[1] * n, stage.floor, stage.bounds, SCREEN);
  top = p.n;
  render();
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

stageSelect.replaceChildren(...STAGES.map((s) => new Option(s.name, String(s.bg))));
stageSelect.value = String(DEFAULT_STAGE);
stageSelect.addEventListener('change', () => void openStage(Number(stageSelect.value)));
boxesBox.addEventListener('change', () => render());
new ResizeObserver(fit).observe(app);
window.addEventListener('resize', fit);

async function start(): Promise<void> {
  fit();
  await openStage(DEFAULT_STAGE, true);
  try {
    characters = await loadJson(`${DATA}/${INDEX_NAME}`, isCharacterList, 'the character list');
  } catch (e) {
    status.textContent = `Couldn't load the characters: ${(e as Error).message}.${import.meta.env.DEV ? ' Run npm run moves in situation-tool.' : ''}`;
    return;
  }
  const options = characters.map((c) => ({ value: c.key, label: c.label, terms: c.terms }));
  for (const p of players) {
    p.characterField.setGroups([{ label: null, options }]);
    void pickCharacter(p, characters[0].key);
  }
}

void start();
