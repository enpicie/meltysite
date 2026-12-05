// The game's two limits, in a file of their own with no imports, so the stats endpoint
// (frame-data/api, through tally.ts) builds them in without the rest of the game. game.ts uses and
// re-exports them; this is the one place they are set.

/** Give up is offered once five guesses are in (Noah, 2026-12-03). */
export const GIVE_UP_AFTER = 5;

/** The most guesses a day takes: after the 10th the day ends and the answer is shown (Noah, 2026-12-05; 15 before). */
export const MAX_GUESSES = 10;
