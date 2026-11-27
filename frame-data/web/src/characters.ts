/**
 * Short character names, copied from CHAR_MAPPINGS in
 * mizuumi-frame-data-scraper/src/data/mizuumi.py (order kept: the first alias
 * for a wiki name is its short name). Used for URLs (?char=akiha, and any alias
 * here opens its character) and by the character field, which also finds a
 * character by any of these names. When that file changes, copy the pairs again
 * in the same order. A character missing here still shows; its URL uses the full
 * name.
 */
export const CHAR_MAPPINGS: ReadonlyArray<readonly [alias: string, wikiName: string]> = [
  ["akiha", "Akiha_Tohno"],
  ["aoko", "Aoko_Aozaki"],
  ["arc", "Arcueid_Brunestud"],
  ["arcueid", "Arcueid_Brunestud"],
  ["ciel", "Ciel"],
  ["hime", "Archetype:_Earth"],
  ["hisui", "Hisui"],
  ["koha-mech", "Koha_%26_Mech"],
  ["koha mech", "Koha_%26_Mech"],
  ["kohamech", "Koha_%26_Mech"],
  ["kohaku", "Kohaku"],
  ["kouma", "Kouma_Kishima"],
  ["len", "Len"],
  ["maids", "Hisui_%26_Kohaku"],
  ["mech", "Mech-Hisui"],
  ["miyako", "Miyako_Arima"],
  ["nac", "Neco-Arc_Chaos"],
  ["nanaya", "Shiki_Nanaya"],
  ["neco", "Neco-Arc"],
  ["neco-mech", "Neco_%26_Mech"],
  ["neco mech", "Neco_%26_Mech"],
  ["necomech", "Neco_%26_Mech"],
  ["neko-mech", "Neco_%26_Mech"],
  ["neko mech", "Neco_%26_Mech"],
  ["nekomech", "Neco_%26_Mech"],
  ["nero", "Nero_Chaos"],
  ["nrvnqsr", "Nero_Chaos"],
  ["pciel", "Powered_Ciel"],
  ["p-ciel", "Powered_Ciel"],
  ["warc", "Red_Arcueid"],
  ["red arc ", "Red_Arcueid"],
  ["ries", "Riesbyfe_Stridberg"],
  ["roa", "Roa"],
  ["ryougi", "Shiki_Ryougi"],
  ["sats", "Satsuki_Yumizuka"],
  ["satsuki", "Satsuki_Yumizuka"],
  ["sei", "Akiha_Tohno_(Seifuku)"],
  ["seifuku", "Akiha_Tohno_(Seifuku)"],
  ["sion", "Sion_Eltnam_Atlasia"],
  ["tohno", "Shiki_Tohno"],
  ["tony", "Shiki_Tohno"],
  ["vaki", "Akiha_Vermilion"],
  ["vakiha", "Akiha_Vermilion"],
  ["vsion", "Sion_TATARI"],
  ["wara", "Warachia"],
  ["warachia", "Warachia"],
  ["wlen", "White_Len"],
  ["w-len", "White_Len"],
];

/** Every alias for a wiki name, in CHAR_MAPPINGS order (the first is the short name). */
export function aliasesFor(characterName: string): string[] {
  return CHAR_MAPPINGS.filter(([, wikiName]) => wikiName === characterName).map(([alias]) => alias);
}

/** The first alias for a wiki name, or null when it has none. */
export function shortName(characterName: string): string | null {
  for (const [alias, wikiName] of CHAR_MAPPINGS) if (wikiName === characterName) return alias;
  return null;
}
