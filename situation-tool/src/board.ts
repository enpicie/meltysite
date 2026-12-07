// Where the players may stand and what the screen shows: the camera, the walls, the maximum
// spacing and dragging. Pure: no DOM. Every number comes from src/stages.ts SCREEN.
import type { Screen } from './stages.ts';

/** The rendered stage's extent, in stage pixels. */
export interface Bounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** A player's origin: x the stage x, y the height off the floor (0 on the floor, negative in the air, as a sprite's origin space has it). */
export interface Place {
  x: number;
  y: number;
}

/** The part of the stage the screen shows, in stage pixels: one screen at the closest, up to the widest view at the furthest out. */
export interface View {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A drag that ends within this many pixels above the floor puts the player back on it. */
export const FLOOR_SNAP = 6;

/** `v` within [lo, hi]; the middle of the two when the range is empty. */
function clamp(v: number, lo: number, hi: number): number {
  if (hi < lo) return (lo + hi) / 2;
  return Math.min(Math.max(v, lo), hi);
}

/** The widest view's width: the screen times `wide`, or as much of that as the stage's picture holds. */
function widest(b: Bounds, s: Screen): number {
  return Math.min(s.screenW * s.wide, b.right - b.left, ((b.bottom - b.top) * s.screenW) / s.screenH);
}

/**
 * The camera. It shows one screen while the players are near each other and near the floor, and
 * widens, up to the widest view, to keep `margin` outside each player and `headroom` above the
 * higher one. It is centred on the two players' midpoint, and the floor sits the same share of the
 * way down at every width (row `floorY` of the screen); both are held so the view stays inside the
 * stage.
 */
export function camera(a: Place, b: Place, floor: number, bounds: Bounds, s: Screen): View {
  const floorShare = s.floorY / s.screenH;
  const across = Math.abs(a.x - b.x) + 2 * s.margin;
  const up = ((Math.max(-a.y, -b.y, 0) + s.headroom) / floorShare) * (s.screenW / s.screenH);
  const most = widest(bounds, s);
  const w = clamp(Math.max(across, up), Math.min(s.screenW, most), most);
  const h = (w * s.screenH) / s.screenW;
  return { x: clamp((a.x + b.x) / 2 - w / 2, bounds.left, bounds.right - w), y: clamp(floor - h * floorShare, bounds.top, bounds.bottom - h), w, h };
}

/** Where a player may stand: the stage's edges, where the screen stops, less `edge`. */
export function walls(b: Bounds, s: Screen): { min: number; max: number } {
  return { min: b.left + s.edge, max: b.right - s.edge };
}

/** The furthest apart the two players may be: both in the widest view, with `margin` outside each. */
export function maxGap(s: Screen): number {
  return s.screenW * s.wide - 2 * s.margin;
}

/** `x` for the player that moves, the other at `other`: within the maximum spacing, then the walls. */
export function clampX(x: number, other: number, b: Bounds, s: Screen): number {
  const w = walls(b, s);
  const gap = maxGap(s);
  return clamp(clamp(x, other - gap, other + gap), w.min, w.max);
}

/** The highest a player may be lifted: the top of the widest view, as a height off the floor. */
export function ceiling(floor: number, b: Bounds, s: Screen): number {
  const h = (widest(b, s) * s.screenH) / s.screenW;
  return Math.min(clamp(floor - (h * s.floorY) / s.screenH, b.top, b.bottom - h) - floor, 0);
}

/** The value in [lo, hi] where the rising function `f` reaches `target`; an end of the range when it doesn't. */
function reach(f: (v: number) => number, target: number, lo: number, hi: number): number {
  if (f(lo) >= target) return lo;
  if (f(hi) <= target) return hi;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) < target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * Where the dragged player goes so that the point of it the pointer holds (`grab`, an offset from
 * its origin in stage pixels) lies under the pointer, which is at shares (`fx`, `fy`) of the
 * screen's width and height. The camera follows and widens as the player moves, so the place is
 * searched for: the held point's share of the screen rises with the player's x and with its y, and
 * each is closed on in turn from `from`. Held by the walls, the maximum spacing, the floor (with
 * its snap) and the ceiling. Whole pixels.
 */
export function dragTo(fx: number, fy: number, grab: Place, from: Place, other: Place, floor: number, b: Bounds, s: Screen): Place {
  const w = walls(b, s);
  const xLo = Math.max(w.min, other.x - maxGap(s));
  const xHi = Math.min(w.max, other.x + maxGap(s));
  const yLo = ceiling(floor, b, s);
  const shareX = (at: Place): number => {
    const v = camera(at, other, floor, b, s);
    return (at.x + grab.x - v.x) / v.w;
  };
  const shareY = (at: Place): number => {
    const v = camera(at, other, floor, b, s);
    return (floor + at.y + grab.y - v.y) / v.h;
  };
  let at = { x: clamp(from.x, xLo, xHi), y: clamp(from.y, yLo, 0) };
  for (let turn = 0; turn < 3; turn++) {
    at = { x: reach((x) => shareX({ x, y: at.y }), fx, xLo, xHi), y: at.y };
    at = { x: at.x, y: reach((y) => shareY({ x: at.x, y }), fy, yLo, 0) };
  }
  const y = Math.round(at.y);
  return { x: Math.round(at.x), y: y > -FLOOR_SNAP ? 0 : y };
}

/** The height off the floor `dy` pixels from `y` (a key press): never below the floor, never above the ceiling. */
export function stepY(y: number, dy: number, floor: number, b: Bounds, s: Screen): number {
  return Math.round(Math.min(Math.max(y + dy, ceiling(floor, b, s)), 0));
}

/** The first positions: `startGap` apart, centred on the stage, inside the walls. */
export function startPositions(b: Bounds, s: Screen): [number, number] {
  const c = (b.left + b.right) / 2;
  const a = Math.round(clampX(c - s.startGap / 2, c, b, s));
  return [a, Math.round(clampX(c + s.startGap / 2, a, b, s))];
}

/** The positions on a new stage: kept relative to the stage's centre, then held inside its walls and the maximum spacing. */
export function carryPositions(xa: number, xb: number, from: Bounds, to: Bounds, s: Screen): [number, number] {
  const shift = (to.left + to.right) / 2 - (from.left + from.right) / 2;
  const w = walls(to, s);
  const a = Math.round(clamp(xa + shift, w.min, w.max));
  return [a, Math.round(clampX(xb + shift, a, to, s))];
}

/** The stage a failed stage is drawn as: one screen, centred on stage x 0, the floor on its floor row. */
export function plainBounds(floor: number, s: Screen): Bounds {
  const top = floor - s.floorY;
  return { left: -s.screenW / 2, right: s.screenW / 2, top, bottom: top + s.screenH };
}

/**
 * How many device pixels a stage pixel takes on a screen that may be `width` × `height` CSS
 * pixels at `dpr` device pixels per CSS pixel: a whole number when one or more fits, so pixels
 * stay crisp, else the fraction that fits. Never more than `most`.
 */
export function deviceScale(width: number, height: number, dpr: number, s: Screen, most = 4): number {
  const fit = Math.min((width * dpr) / s.screenW, (height * dpr) / s.screenH, most * dpr);
  return fit >= 1 ? Math.floor(fit) : Math.max(fit, 0.1);
}
