// .HA6 parser: (ArrayBuffer) → CharacterData (docs/formats/ha6.md; doc §Worker; S1 rulings 28–37).
// Phase A stub: interface only.

export type Box = [x1: number, y1: number, x2: number, y2: number];

export interface Frame {
  spriteId: number;
  usePat: number;
  offsetX: number;
  offsetY: number;
  boxes: Map<number, Box>;
}

export interface Pattern {
  id: number;
  name: string;
  frames: Frame[];
}

export interface CharacterData {
  /** Every non-empty pattern, ascending id (ruling 28). */
  patterns: Pattern[];
}

/** Optional out-parameter filled by parseHa6 (ruling 37). */
export class Ha6Stats {
  /** Occurrences per 4-byte tag. */
  tagCounts: Record<string, number> = {};
  /** HRNM + HRAT. */
  inlineBoxes = 0;
  /** HRNS + HRAS. */
  boxReferences = 0;
  /** Ruling 29 measurement: slots terminated by PEND. */
  slotsEndedByPend = 0;
  /** Ruling 29 measurement: slots ended implicitly by the next PSTR or _END. */
  slotsEndedImplicitly = 0;
  /** Ruling 30 measurement: non-empty patterns with no PTT2. */
  nonEmptyWithoutPtt2 = 0;
}

export function parseHa6(_buffer: ArrayBuffer, _stats?: Ha6Stats): CharacterData {
  throw new Error('not implemented: parseHa6');
}
