// Drawing the screen: the stage's back picture (or a plain dark screen), the ground line, the two
// players, the stage's front and light pictures, then the boxes; and the hit test. The boxes are
// drawn by the sprite viewer's own paintBox, in its colours, mirrored with their player.
import { paintBox, type Rect } from '../../sprite-viewer/src/view/stage';
import type { View } from './board.ts';
import type { Sprite } from './game.ts';
import { SPRITE_SCALE } from './stages.ts';

/** What a player shows: a game sprite, the frame data's picture, or nothing (a small mark at its origin). */
export type Picture =
  | ({ kind: 'sprite' } & Sprite)
  /** The part of it drawn, in its own pixels (moves.ts drawnPart), and where that covers from the origin facing right, in sprite pixels (measuredRect); `image` null until it has loaded, or when it fails. */
  | { kind: 'wiki'; image: HTMLImageElement | null; part: Rect; rect: Rect }
  | { kind: 'none' };

/** A player as drawn: its origin (stage x, height off the floor), the way it faces, and its picture. */
export interface Figure {
  x: number;
  y: number;
  facing: 1 | -1;
  picture: Picture;
}

/** The stage's pictures as loaded, and where stage (0, 0) falls in them. */
export interface StagePictures {
  originX: number;
  originY: number;
  back: CanvasImageSource;
  front: CanvasImageSource | null;
  light: CanvasImageSource | null;
}

export interface Scene {
  /** null: the stage's pictures didn't load; a plain dark screen. */
  stage: StagePictures | null;
  view: View;
  floor: number;
  /** In draw order: the last is on top. */
  figures: Figure[];
}

const PLAIN = '#14121a';
const GROUND = 'rgba(255, 255, 255, 0.2)';
const MARK = 'rgba(255, 255, 255, 0.7)';
/** How far from its origin, in stage pixels, a player with no picture under the pointer can still be picked up. */
const GRAB = 10;

/** Where a player's picture covers, relative to its origin, facing right, in sprite pixels; null for no picture. */
export function pictureRect(p: Picture): Rect | null {
  if (p.kind === 'sprite') return p.rect;
  if (p.kind === 'wiki' && p.image) return p.rect;
  return null;
}

/**
 * Is stage point (px, py) on figure `f`, standing over floor `floor`? On an opaque pixel of its
 * game sprite, inside its frame data picture's rectangle (whose pixels can't be read back), or
 * within GRAB of its origin.
 */
export function hitTest(f: Figure, floor: number, px: number, py: number): boolean {
  const dx = (px - f.x) * f.facing;
  const dy = py - (floor + f.y);
  if (Math.abs(dx) <= GRAB && dy >= -2 * GRAB && dy <= GRAB) return true;
  const lx = dx / SPRITE_SCALE;
  const ly = dy / SPRITE_SCALE;
  const p = f.picture;
  const r = pictureRect(p);
  if (!r || lx < r.x1 || lx >= r.x2 || ly < r.y1 || ly >= r.y2) return false;
  if (p.kind !== 'sprite') return true;
  const ix = Math.floor(lx - r.x1);
  const iy = Math.floor(ly - r.y1);
  return p.rgba[(iy * p.image.width + ix) * 4 + 3] > 0;
}

/** Paints the part of the stage `scene.view` shows on a canvas, `s` device pixels per stage pixel. Players and their boxes are drawn SPRITE_SCALE stage pixels to a sprite pixel. */
export function paintScreen(ctx: CanvasRenderingContext2D, scene: Scene, s: number): void {
  const { stage, view, floor } = scene;
  const w = view.w * s;
  const h = view.h * s;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = PLAIN;
  ctx.fillRect(0, 0, w, h);
  const crop = (img: CanvasImageSource) => ctx.drawImage(img, view.x + stage!.originX, view.y + stage!.originY, view.w, view.h, 0, 0, w, h);
  if (stage) crop(stage.back);
  ctx.fillStyle = GROUND;
  ctx.fillRect(0, Math.round((floor - view.y) * s), w, Math.max(1, Math.round(s / 2)));

  const k = s * SPRITE_SCALE;
  for (const f of scene.figures) {
    const ox = (f.x - view.x) * s;
    const oy = (floor + f.y - view.y) * s;
    const p = f.picture;
    if (p.kind === 'sprite') {
      ctx.imageSmoothingEnabled = false;
      ctx.setTransform(k * f.facing, 0, 0, k, ox, oy);
      ctx.drawImage(p.image, p.rect.x1, p.rect.y1);
    } else if (p.kind === 'wiki' && p.image) {
      ctx.imageSmoothingEnabled = true;
      ctx.setTransform(k * f.facing, 0, 0, k, ox, oy);
      ctx.drawImage(p.image, p.part.x1, p.part.y1, p.part.x2 - p.part.x1, p.part.y2 - p.part.y1, p.rect.x1, p.rect.y1, p.rect.x2 - p.rect.x1, p.rect.y2 - p.rect.y1);
    } else {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = MARK;
      const arm = Math.max(4, Math.round(6 * s));
      ctx.fillRect(Math.round(ox) - arm, Math.round(oy) - 1, 2 * arm + 1, 2);
      ctx.fillRect(Math.round(ox) - 1, Math.round(oy) - arm, 2, 2 * arm + 1);
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  if (stage?.front) crop(stage.front);
  if (stage?.light) {
    ctx.globalCompositeOperation = 'lighter';
    crop(stage.light);
    ctx.globalCompositeOperation = 'source-over';
  }
  for (const f of scene.figures) {
    if (f.picture.kind !== 'sprite') continue;
    const t = { scale: k, ox: (f.x - view.x) * s, oy: (floor + f.y - view.y) * s };
    for (const [slot, [x1, y1, x2, y2]] of [...f.picture.boxes].sort((a, b) => a[0] - b[0])) {
      paintBox(ctx, slot, f.facing === 1 ? [x1, y1, x2, y2] : [-x2, y1, -x1, y2], t);
    }
  }
}
