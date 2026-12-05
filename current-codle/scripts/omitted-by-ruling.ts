// The moves Noah ruled out as answers, and why: a record of a ruling, not a matching rule. No rule
// that matches an image to a frame reads it; `npm run match` (scripts/match.ts) reads it only
// after matching, to omit these moves from the answers (applied in scripts/match.ts, `ruled`;
// checked by scripts/match-rules.ts rulingProblems).
//
// Each is a move that matched, can be named and shows a hurt box and an attack box, but whose
// still (a frame) is drawn exactly by a frame of another character's files, where that character
// has an omitted move tied to the same frame: a player who names that move on the day would be
// marked wrong. Noah, asked "Omit the 22 and keep the look-alike grading as it is?", answered
// "Yes, both" (quoted in the dispatch below). The 22, the tie and its kind are the audit's point 8
// (docs/build-records/2026-12-04-current-codle-hime-and-green-red-audit.md), in its words; the
// two look-alikes and the four not settled were added by the dispatch that applied the ruling
// (docs/dispatch/2026-12-05-current-codle-switch-and-tidy.md, A1).
//
// A listed move stays matched (its boxes are kept), stays a valid guess and stays in its look-alike
// group, where a guess naming it is still marked right. The run stops if a listed id is not in the
// data or did not match, or if an answer left shows the same still as a listed move.

/** A move omitted by ruling: its id, the other character's omitted move it is tied to, and how. */
export interface RuledOut {
  id: string;
  tiedTo: string;
  tie: string;
}

const PATTERN_SAME_INPUT = 'tied by pattern and the same input';
const PATTERN_OTHER_INPUT = 'tied by pattern, other input';
const PATTERN_WEAKER = 'tied by pattern, weaker (the link runs through a pieces fit, or another input)';
const SAME_INPUT = 'same input, in a character who plays the same moves';
const LOOK_ALIKE = "neco:half:5A's look-alike: the same still (hurt and attack boxes), so the same tie";
const NOT_SETTLED = "not settled: omitted on Noah's standing rule that a doubtful move is omitted and recorded (strike it to restore)";

export const OMITTED_BY_RULING: readonly RuledOut[] = [
  // Neco against Neco-Arc Chaos.
  { id: 'neco:crescent:2B', tiedTo: "Neco-Arc Chaos's omitted Half 2B", tie: PATTERN_SAME_INPUT },
  { id: 'neco:full:2B', tiedTo: "Neco-Arc Chaos's omitted Half 2B", tie: PATTERN_SAME_INPUT },
  { id: 'neco:half:2B', tiedTo: "Neco-Arc Chaos's omitted Half 2B", tie: PATTERN_SAME_INPUT },
  { id: 'neco:crescent:2C', tiedTo: "Neco-Arc Chaos's omitted Half 2C", tie: PATTERN_SAME_INPUT },
  { id: 'neco:half:2C', tiedTo: "Neco-Arc Chaos's omitted Half 2C", tie: PATTERN_SAME_INPUT },
  { id: 'neco:crescent:j.B', tiedTo: "Neco-Arc Chaos's omitted Half j.B", tie: PATTERN_SAME_INPUT },
  { id: 'neco:half:j.B', tiedTo: "Neco-Arc Chaos's omitted Half j.B", tie: PATTERN_SAME_INPUT },
  // V. Akiha against Akiha.
  { id: 'akaakiha:full:2C', tiedTo: "Akiha's omitted Full 2C", tie: PATTERN_SAME_INPUT },
  { id: 'akaakiha:half:5A~6A~6A', tiedTo: "Akiha's omitted Half 5A~6A~6A", tie: PATTERN_SAME_INPUT },
  // Neco against Neco & Mech; Nanaya against Shiki Tohno.
  { id: 'neco:crescent:j.A', tiedTo: "Neco & Mech's Half 22A (several frames)", tie: PATTERN_OTHER_INPUT },
  { id: 'neco:half:j.A', tiedTo: "Neco & Mech's Half 22A (several frames)", tie: PATTERN_OTHER_INPUT },
  { id: 'nanaya:crescent:2C', tiedTo: "Shiki Tohno's omitted 214B and 214C", tie: PATTERN_OTHER_INPUT },
  { id: 'nanaya:half:2C', tiedTo: "Shiki Tohno's omitted 214B and 214C", tie: PATTERN_OTHER_INPUT },
  // Weaker ties.
  { id: 'kohaku_m:crescent:5A', tiedTo: "Kohaku's omitted Half 5A (same input); the Maids' K5A~6A", tie: PATTERN_WEAKER },
  { id: 'hisui:full:H236A', tiedTo: "Koha & Mech's 214B and j.214B", tie: PATTERN_WEAKER },
  { id: 'hisui:full:H236B', tiedTo: "Kohaku's Crescent j.C", tie: PATTERN_WEAKER },
  { id: 'm_hisui_m:half:5A~6A', tiedTo: "the Maids' K214", tie: PATTERN_WEAKER },
  // Same input, in a character who plays the same moves.
  { id: 'm_hisui:half:623B', tiedTo: "Neco & Mech's omitted Half 623B, which Mech's frames draw", tie: SAME_INPUT },
  { id: 'm_hisui:half:623C', tiedTo: "Neco & Mech's omitted Half 623C, which Mech's frames draw", tie: SAME_INPUT },
  { id: 'neco:half:5A', tiedTo: "Neco-Arc Chaos's Crescent 5A", tie: SAME_INPUT },
  { id: 'neco:crescent:j.2C', tiedTo: "Neco-Arc Chaos's Half j.2C", tie: SAME_INPUT },
  { id: 'neco:half:j.2C', tiedTo: "Neco-Arc Chaos's Half j.2C", tie: SAME_INPUT },
  // Added by the dispatch: neco:half:5A's look-alikes.
  { id: 'neco:half:5A~6A', tiedTo: "Neco-Arc Chaos's Crescent 5A", tie: LOOK_ALIKE },
  { id: 'neco:half:5A~6A~6A', tiedTo: "Neco-Arc Chaos's Crescent 5A", tie: LOOK_ALIKE },
  // Added by the dispatch: the audit could not settle these. Whether Neco & Mech's 5C is Neco's
  // swing or Mech's is not established.
  { id: 'neco:crescent:5C', tiedTo: "Neco & Mech's omitted 5C (same input)", tie: NOT_SETTLED },
  { id: 'neco:crescent:5[C]', tiedTo: "Neco & Mech's omitted 5[C] (same input)", tie: NOT_SETTLED },
  { id: 'neco:half:5C', tiedTo: "Neco & Mech's omitted 5C (same input)", tie: NOT_SETTLED },
  { id: 'neco:half:5[C]', tiedTo: "Neco & Mech's omitted 5[C] (same input)", tie: NOT_SETTLED },
];
