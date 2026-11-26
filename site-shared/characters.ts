/**
 * The site's characters, and the name each is shown under. Both tools read this one list: the
 * sprite viewer and the frame data page. A character's name is written here and nowhere else.
 *
 * - `base` is the game's file base: the part before `_<moon>.txt` in the data's moon files
 *   (`akiha` for `akiha_0.txt`). It is matched without regard to case. This list is the sprite
 *   viewer's roster: its Character field offers exactly these, by `name`, and nothing else in
 *   the game data. `?char=<base>` in the sprite viewer's URL opens that character.
 * - `name` is what both pages show for it. In the sprite viewer: the field, and the footer's
 *   status line. In frame data: the field, the heading over the moves, and the page title.
 * - `frameData` says which frame data character the line is: its `character_name` exactly as the
 *   frame data table stores it (`Akiha_Vermilion`, `Archetype:_Earth`, `Koha_%26_Mech`). Frame
 *   data then shows that character under this line's `name`. A frame data character no line
 *   names keeps the wiki's name. A rename leaves frame data's addresses alone: `?char=` takes
 *   the short names in frame-data/web/src/characters.ts (`?char=vaki`), and the field still
 *   finds a renamed character by those and by the wiki's name. The sprite viewer ignores this
 *   field.
 * - The sprite viewer offers a character's Crescent, Full and Half (variants 0, 1 and 2) that
 *   its data has, and no other variant.
 * - `drawnOnly: true` lists only the patterns in which at least one frame draws a sprite (a
 *   pattern that shows only boxes, or nothing, is left out of the pattern list). Leave it out to
 *   list every pattern. Sprite viewer only.
 *
 * To rename a character, change its `name`: both pages follow. To remove one from the sprite
 * viewer, delete its line (frame data then shows it under the wiki's name). To add one, add a
 * line with a base the data has (a base the data doesn't have is skipped, with a note in the
 * browser console). No other file needs to change. Both fields sort by name; order here only
 * decides which character the sprite viewer opens first when akiha isn't listed (the first
 * line's).
 *
 * Names first matched 2026-11-26 from the frame data bot's names (melty-frame-data-bot,
 * CHAR_MAPPINGS), then edited by hand. Lines with no `frameData`: Hermes (frame data has none),
 * neco_p, and the commented-out partner lines.
 */
export interface ListedCharacter {
  base: string;
  name: string;
  frameData?: string;
  drawnOnly?: boolean;
}

export const CHARACTERS: readonly ListedCharacter[] = [
  { base: 'akaakiha', name: 'V. Akiha', frameData: 'Akiha_Vermilion' },
  { base: 'akiha', name: 'Akiha Tohno', frameData: 'Akiha_Tohno' },
  { base: 'aoko', name: 'Aoko', frameData: 'Aoko_Aozaki' },
  { base: 'arc', name: 'Arcueid', frameData: 'Arcueid_Brunestud' },
  { base: 'ciel', name: 'Ciel', frameData: 'Ciel' },
  { base: 'hisui', name: 'Hisui', frameData: 'Hisui' },
  { base: 'kishima', name: 'Kouma', frameData: 'Kouma_Kishima' },
  { base: 'kohaku', name: 'Kohaku', frameData: 'Kohaku' },
  { base: 'len', name: 'Len', frameData: 'Len' },
  { base: 'm_hisui', name: 'Mech', frameData: 'Mech-Hisui' },
  { base: 'miyako', name: 'Miyako', frameData: 'Miyako_Arima' },
  { base: 'nanaya', name: 'Nanaya', frameData: 'Shiki_Nanaya' },
  { base: 'nechaos', name: 'NAC', frameData: 'Neco-Arc_Chaos' },
  { base: 'neco', name: 'Neco', frameData: 'Neco-Arc' },
  { base: 'nero', name: 'Nero', frameData: 'Nero_Chaos' },
  { base: 'p_arc', name: 'Hime', frameData: 'Archetype:_Earth' },
  { base: 'p_ciel', name: 'Powered Ciel', frameData: 'Powered_Ciel' },
  { base: 'ries', name: 'Riesbyfe', frameData: 'Riesbyfe_Stridberg' },
  { base: 'roa', name: 'Roa', frameData: 'Roa' },
  { base: 'ryougi', name: 'Ryougi', frameData: 'Shiki_Ryougi' },
  { base: 's_akiha', name: 'Seifuku', frameData: 'Akiha_Tohno_(Seifuku)' },
  { base: 'satsuki', name: 'Satsuki', frameData: 'Satsuki_Yumizuka' },
  { base: 'shiki', name: 'Tohno', frameData: 'Shiki_Tohno' },
  { base: 'sion', name: 'Sion', frameData: 'Sion_Eltnam_Atlasia' },
  { base: 'v_sion', name: 'V. Sion', frameData: 'Sion_TATARI' },
  { base: 'warakia', name: 'Warachia', frameData: 'Warachia' },
  { base: 'warc', name: 'Red Arcueid', frameData: 'Red_Arcueid' },
  { base: 'wlen', name: 'White Len', frameData: 'White_Len' },
  { base: 'hermes', name: 'Dust of Osiris', drawnOnly: true },
  // { base: 'kohaku_m', name: 'Koha-Mech' }, // name follows FrameDisplay's label; Noah's to reword
  // { base: 'm_hisui_m', name: 'Mech-Hisui M' }, // name follows FrameDisplay's label; Noah's to reword
  // { base: 'm_hisui_p', name: 'Mech-Hisui P' }, // name follows FrameDisplay's label; Noah's to reword
  { base: 'neco_p', name: 'Neco (Necomech)' },
];
