/**
 * The characters the sprite viewer shows, and the name each is shown under. This list is the
 * roster: the Character field offers exactly these, by `name`, and nothing else in the game data.
 *
 * - `base` is the game's file base: the part before `_<moon>.txt` in the data's moon files
 *   (`akiha` for `akiha_0.txt`). It is matched without regard to case. `?char=<base>` in the URL
 *   opens that character.
 * - `name` is what the page shows for it: the field, and the footer's status line.
 * - The viewer offers a character's Crescent, Full and Half (variants 0, 1 and 2) that its data
 *   has, and no other variant.
 * - `drawnOnly: true` lists only the patterns in which at least one frame draws a sprite (a
 *   pattern that shows only boxes, or nothing, is left out of the pattern list). Leave it out for
 *   every pattern.
 *
 * To rename a character, change its `name`. To remove one, delete its line. To add one, add a
 * line with a base the data has (a base the data doesn't have is skipped, with a note in the
 * browser console). No other file needs to change. The field sorts by name; order here only
 * decides which character opens first when akiha isn't listed (the first line's).
 *
 * Names first matched 2026-11-26 from the frame data bot's names (melty-frame-data-bot,
 * CHAR_MAPPINGS). The characters are FrameDisplay's 32 plus Hermes; the four partner lines at the
 * end take their names from FrameDisplay's labels.
 */
export interface ListedCharacter {
  base: string;
  name: string;
  drawnOnly?: boolean;
}

export const CHARACTERS: readonly ListedCharacter[] = [
  { base: 'akaakiha', name: 'Akiha Vermilion' },
  { base: 'akiha', name: 'Akiha Tohno' },
  { base: 'aoko', name: 'Aoko Aozaki' },
  { base: 'arc', name: 'Arcueid Brunestud' },
  { base: 'ciel', name: 'Ciel' },
  { base: 'hisui', name: 'Hisui' },
  { base: 'kishima', name: 'Kouma Kishima' },
  { base: 'kohaku', name: 'Kohaku' },
  { base: 'len', name: 'Len' },
  { base: 'm_hisui', name: 'Mech-Hisui' },
  { base: 'miyako', name: 'Miyako Arima' },
  { base: 'nanaya', name: 'Shiki Nanaya' },
  { base: 'nechaos', name: 'Neco-Arc Chaos' },
  { base: 'neco', name: 'Neco-Arc' },
  { base: 'nero', name: 'Nero Chaos' },
  { base: 'p_arc', name: 'Archetype: Earth' },
  { base: 'p_ciel', name: 'Powered Ciel' },
  { base: 'ries', name: 'Riesbyfe Stridberg' },
  { base: 'roa', name: 'Roa' },
  { base: 'ryougi', name: 'Shiki Ryougi' },
  { base: 's_akiha', name: 'Akiha Tohno (Seifuku)' },
  { base: 'satsuki', name: 'Satsuki Yumizuka' },
  { base: 'shiki', name: 'Shiki Tohno' },
  { base: 'sion', name: 'Sion Eltnam Atlasia' },
  { base: 'v_sion', name: 'Sion TATARI' },
  { base: 'warakia', name: 'Warachia' },
  { base: 'warc', name: 'Red Arcueid' },
  { base: 'wlen', name: 'White Len' },
  { base: 'hermes', name: 'Dust of Osiris', drawnOnly: true },
  { base: 'kohaku_m', name: 'Kohaku M' }, // name follows FrameDisplay's label; Noah's to reword
  { base: 'm_hisui_m', name: 'Mech-Hisui M' }, // name follows FrameDisplay's label; Noah's to reword
  { base: 'm_hisui_p', name: 'Mech-Hisui P' }, // name follows FrameDisplay's label; Noah's to reword
  { base: 'neco_p', name: 'Neco-Arc P' }, // name follows FrameDisplay's label; Noah's to reword
];
