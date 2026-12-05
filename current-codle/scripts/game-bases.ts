// Which game files are which frame data character, for `npm run match`. The site's character
// list (site-shared/characters.ts: `base`, `frameData`) answers it for every character it names;
// it is read, never edited here. What it doesn't answer is in TEAMS below, the game's own small
// table, each entry with how it was established.
import { CHARACTERS as SITE_CHARACTERS } from 'meltysite-site-shared/characters';

/**
 * The frame data's three teams, which the site's list doesn't name: a frame data character whose
 * moves are drawn from more than one game file base. Every base listed is searched for each of
 * the team's images.
 *
 * Established by the match itself (`npm run match`, 2026-12-04, all 1,849 images): every game
 * file base whose name could belong to the team was searched for all the team's images in all
 * three moons (Koha & Mech: kohaku_m, m_hisui_m, m_hisui_p, kohaku, m_hisui; Hisui & Kohaku:
 * hisui, kohaku, kohaku_m, m_hisui_p; Neco & Mech: neco_p, neco, m_hisui_m, m_hisui_p, m_hisui).
 * A base is listed here only if at least one image matched a frame in it, most images first; the
 * count after each is those images, all moons (an image can match frames in two bases that share
 * them). The first base names the team's moves in the move data (`<base>:<moon>:<input>`).
 */
export const TEAMS: Readonly<Record<string, readonly string[]>> = {
  'Koha_%26_Mech': ['kohaku_m', 'kohaku'], // 22, 17; none in m_hisui_m, m_hisui_p, m_hisui
  'Hisui_%26_Kohaku': ['hisui', 'kohaku', 'kohaku_m', 'm_hisui_p'], // 55, 41, 20, 2
  'Neco_%26_Mech': ['m_hisui_m', 'm_hisui', 'm_hisui_p', 'neco_p', 'neco'], // 25, 16, 6, 3, 1
};

/** The game file bases searched for a frame data character (its `character_name`), the first naming its moves; empty when nothing places it. */
export function basesOf(character: string): string[] {
  if (TEAMS[character]) return [...TEAMS[character]];
  const listed = SITE_CHARACTERS.find((c) => c.frameData === character);
  return listed ? [listed.base] : [];
}
