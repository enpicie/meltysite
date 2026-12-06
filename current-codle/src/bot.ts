// What the game takes from the frame data bot (the melty-frame-data-bot repo), so a
// guess that works with the bot's /framedata works here: its characters and how it reads a move.

/**
 * The characters a guess can name: one line per character the bot knows (src/data/mizuumi.py
 * CHAR_MAPPINGS). `name` is one of the bot's own names for it, as the character field shows it; `path` is
 * the bot's value for it, the frame data's name for the character (`character_name` in the
 * scraper's files), which the game data uses too.
 */
export const CHARACTERS: readonly { name: string; path: string }[] = [
  { name: 'Akiha', path: 'Akiha_Tohno' },
  { name: 'Aoko', path: 'Aoko_Aozaki' },
  { name: 'Arcueid', path: 'Arcueid_Brunestud' },
  { name: 'Ciel', path: 'Ciel' },
  { name: 'Hime', path: 'Archetype:_Earth' },
  { name: 'Hisui', path: 'Hisui' },
  { name: 'Koha-Mech', path: 'Koha_%26_Mech' },
  { name: 'Kohaku', path: 'Kohaku' },
  { name: 'Kouma', path: 'Kouma_Kishima' },
  { name: 'Len', path: 'Len' },
  { name: 'Maids', path: 'Hisui_%26_Kohaku' },
  { name: 'Mech', path: 'Mech-Hisui' },
  { name: 'Miyako', path: 'Miyako_Arima' },
  { name: 'NAC', path: 'Neco-Arc_Chaos' },
  { name: 'Nanaya', path: 'Shiki_Nanaya' },
  { name: 'Neco', path: 'Neco-Arc' },
  { name: 'Neco-Mech', path: 'Neco_%26_Mech' },
  { name: 'Nero', path: 'Nero_Chaos' },
  { name: 'P-Ciel', path: 'Powered_Ciel' },
  { name: 'Red Arc', path: 'Red_Arcueid' },
  { name: 'Riesbyfe', path: 'Riesbyfe_Stridberg' },
  { name: 'Roa', path: 'Roa' },
  { name: 'Ryougi', path: 'Shiki_Ryougi' },
  { name: 'Satsuki', path: 'Satsuki_Yumizuka' },
  { name: 'Seifuku', path: 'Akiha_Tohno_(Seifuku)' },
  { name: 'Sion', path: 'Sion_Eltnam_Atlasia' },
  { name: 'Tohno', path: 'Shiki_Tohno' },
  { name: 'VAkiha', path: 'Akiha_Vermilion' },
  { name: 'VSion', path: 'Sion_TATARI' },
  { name: 'Warachia', path: 'Warachia' },
  { name: 'White Len', path: 'White_Len' },
];

/** A character's name as the game shows it, by frame data name. */
export const characterName = (path: string): string => CHARACTERS.find((c) => c.path === path)?.name ?? path;

/**
 * A typed move as the bot reads it (src/data/inputreader.py format_move_input): a leading j becomes
 * `j.`, everything after it upper case. Surrounding spaces are dropped first.
 */
export function formatMoveInput(text: string): string {
  const s = text.trim();
  if (s === '') return '';
  if (s[0].toLowerCase() !== 'j') return s.toUpperCase();
  return `j${s[1] === '.' ? '' : '.'}${s.slice(1).toUpperCase()}`;
}

/**
 * The moves `text` names, as the bot's /framedata matches them (src/commands/framedata.py): the
 * formatted text equal to a move's input or one of its alts, ignoring case. `moves` is one
 * character's moves in one moon, each `[input, ...alts]`; returns the inputs matched (several can
 * match, as in the bot).
 */
export function movesNamed(text: string, moves: readonly (readonly string[])[]): string[] {
  const typed = formatMoveInput(text).toLowerCase();
  if (typed === '') return [];
  return moves.filter((names) => names.some((n) => n.toLowerCase() === typed)).map(([input]) => input);
}
