// The stages on offer, the numbers the game files don't state, and the files `npm run stages`
// writes for each stage. Units: stage pixels, which are the game screen's pixels; stage y grows
// downwards, as in the stage files and in a sprite's origin space. The game draws a sprite pixel
// as SPRITE_SCALE stage pixels. The numbers marked measured were read off a picture of the running
// game; every other is a default set by eye.

/** Stage pixels to a sprite pixel, for a sprite and its boxes: measured. */
export const SPRITE_SCALE = 2;

/** What every stage shares. */
export interface Screen {
  /** The game screen, in stage pixels: what the camera shows while the players are near each other. Measured. */
  screenW: number;
  screenH: number;
  /** The screen row, from the top, the floor sits on; the floor keeps that share of the height when the camera widens. Measured. */
  floorY: number;
  /** How far the camera widens: its widest view is the screen times this. */
  wide: number;
  /** The room the camera keeps outside each player before it widens; the furthest apart two players may be is the widest view less this at each side. */
  margin: number;
  /** The room the camera keeps above the higher player's origin before it widens: about a standing character and a little more. */
  headroom: number;
  /** How near the stage's edge a player may stand. */
  edge: number;
  /** How far apart the two players start, centred on the stage. */
  startGap: number;
}

export const SCREEN: Screen = { screenW: 640, screenH: 480, floorY: 440, wide: 1.5, margin: 120, headroom: 240, edge: 24, startGap: 180 };

/**
 * Every stage BgList.ini marks selectable, by its number (bgNN.dat), with the name the stage
 * field shows: the English name on the game's stage select, spelled as the game draws it. Some
 * stages share a name there.
 */
export const STAGES: readonly { bg: number; name: string }[] = [
  { bg: 1, name: 'Artificial Eden' },
  { bg: 2, name: 'Classic home.Evening party' },
  { bg: 3, name: 'Classic home.Invade' },
  { bg: 4, name: 'Shade Town Mad Parade' },
  { bg: 5, name: "Tohno's mansion.Main gate" },
  { bg: 6, name: 'Night of Walpurgis' },
  { bg: 7, name: 'sabbath' },
  { bg: 8, name: 'Midnight Park' },
  { bg: 9, name: 'Magical Kohaku Prison' },
  { bg: 10, name: 'Back alley' },
  { bg: 12, name: 'School rush!' },
  { bg: 13, name: 'Iron Maiden' },
  { bg: 16, name: 'Hologram Summer' },
  { bg: 17, name: 'Starlight crossing' },
  { bg: 18, name: 'Witch on the Holy night' },
  { bg: 19, name: 'Through the Looking-Glass' },
  { bg: 20, name: 'Classic' },
  { bg: 21, name: 'Temple the Seventh Heaven' },
  { bg: 22, name: 'Doctor Kohaku Garage' },
  { bg: 23, name: 'Great Cats Village' },
  { bg: 24, name: "Tohno's mansion.Central garden" },
  { bg: 25, name: 'Huge library' },
  { bg: 26, name: 'Forest of king Cruel' },
  { bg: 27, name: 'Battle field' },
  { bg: 28, name: 'narvous stray vanguard' },
  { bg: 29, name: 'red moon scherzo' },
  { bg: 30, name: "lost world's Biography" },
  { bg: 31, name: 'NECO no you may.' },
  { bg: 32, name: 'Loser Cats Company' },
  { bg: 34, name: 'phantom of the opera' },
  { bg: 35, name: 'carry back,old village' },
  { bg: 36, name: 'Temple the Seventh Heaven' },
  { bg: 37, name: 'stranger' },
  { bg: 38, name: 'in the park' },
  { bg: 39, name: 'on the park' },
  { bg: 40, name: 'spiral uroboros' },
  { bg: 41, name: 'cherry blossom' },
  { bg: 42, name: 'desert town' },
  { bg: 43, name: 'Coating earth,Black Land Texture' },
  { bg: 44, name: 'Emerald Table,Melty Blood Texture' },
  { bg: 45, name: 'Sleeping Forest' },
  { bg: 46, name: 'Farewell town' },
  { bg: 47, name: 'fateful show down' },
  { bg: 48, name: 'the crossing crossing' },
  { bg: 49, name: 'Magical Kohaku Prison' },
  { bg: 50, name: 'No Control Red' },
  { bg: 51, name: 'NECO Burst Camp' },
  { bg: 52, name: 'stranger' },
  { bg: 53, name: "Arima's Chinese kempo home" },
  { bg: 54, name: 'sayonara Dear Friend' },
  { bg: 55, name: '...and nothing heart' },
  { bg: 56, name: 'ONE LIFE,ONE DEATE' },
  { bg: 57, name: 'G TABLE' },
  { bg: 58, name: 'G TABLE' },
  { bg: 59, name: 'good morning,anima mundi' },
];

/** The stage the page opens on. */
export const DEFAULT_STAGE = 52;

/** The stage y of the line the players stand on, for the stages where it was measured. */
const FLOORS: Readonly<Record<number, number>> = { 52: 228 };
/** Every other stage's floor: the measured one, until its own is. */
export const DEFAULT_FLOOR = 228;

/** A stage's floor. */
export const floorOf = (bg: number): number => FLOORS[bg] ?? DEFAULT_FLOOR;

/** A stage's file stem: `bg52`. */
export const stageKey = (bg: number): string => `bg${String(bg).padStart(2, '0')}`;

/**
 * A stage's `.json`: the pictures' size, where stage (0, 0) falls in them, and the files. `back`
 * holds what is drawn behind the players (opaque); `front` what is drawn over them (transparent
 * elsewhere), `light` what is added over them (over black, drawn additively); either is absent
 * when the stage has none.
 */
export interface StageImage {
  width: number;
  height: number;
  originX: number;
  originY: number;
  back: string;
  front?: string;
  light?: string;
}

/** Whether `x` is a stage's `.json` the page can draw from. */
export function isStageImage(x: unknown): x is StageImage {
  if (typeof x !== 'object' || x === null) return false;
  const s = x as Record<string, unknown>;
  const whole = (n: unknown) => Number.isInteger(n);
  const file = (f: unknown) => typeof f === 'string' && /^bg\d{2}(-front|-light)?\.(png|webp)$/.test(f);
  return (
    whole(s.width) && (s.width as number) > 0 && whole(s.height) && (s.height as number) > 0 && whole(s.originX) && whole(s.originY) &&
    file(s.back) && (s.front === undefined || file(s.front)) && (s.light === undefined || file(s.light))
  );
}
