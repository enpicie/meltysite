// Every game frame the move data names for the situation tool (`sprite`), against the game's own
// files: part of `npm run test:data`. Needs CODLE_MOVE_DATA and MBAACC_DATA.
import { describe, expect, it } from 'vitest';
import { basesOf } from '../../scripts/game-bases.ts';
import { gameFolder, type MoonSprites } from '../../scripts/game-files.ts';
import { needPath, readMoveData } from '../../scripts/folder.ts';

const moveData = readMoveData();
const folder = gameFolder(needPath('MBAACC_DATA'));

describe("the move data's frames for the situation tool", () => {
  it("each names one of the character's bases, a frame there in the move's moon, and a sprite the sprite viewer's decoder draws", () => {
    // Reads the files of every base and moon a frame is in, more than the default 5 seconds allow;
    // one base and moon's files held at a time, as the .cg files are large.
    const keyOf = (m: (typeof moveData.moves)[number]) => `${m.sprite!.base}:${m.moon}`;
    const withSprite = moveData.moves.filter((m) => m.sprite).sort((a, b) => keyOf(a).localeCompare(keyOf(b)));
    let held: { key: string; sprites: MoonSprites | null } = { key: '', sprites: null };
    const bad: string[] = [];
    for (const m of withSprite) {
      const { base, pattern, frame } = m.sprite!;
      if (!basesOf(m.character).includes(base)) {
        bad.push(`${m.id}: ${base} is not one of ${m.character}'s bases`);
        continue;
      }
      if (held.key !== keyOf(m)) held = { key: keyOf(m), sprites: folder.loadSprites(base, m.moon) };
      if (!held.sprites?.draws(pattern, frame)) bad.push(`${m.id}: ${base} ${pattern}/${frame} doesn't draw`);
    }
    const checked = withSprite.length;
    expect(bad).toEqual([]);
    expect(checked).toBeGreaterThan(1531);
  }, 120_000);

  it('gives a frame and no boxes to a move that matched none, so it is never an answer', () => {
    for (const m of moveData.moves) if (!m.boxes.length) expect(m.answerable, m.id).toBe(false);
  });
});
