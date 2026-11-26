// Moon layer composition (docs/design/phase-2-poc.md §Composition; R5, D1, D2, D9, D10).
// Pure TypeScript, no DOM. Measured rule (`hasFrames`, §Evidence c): walk the layers in
// [DataFile] order; for each pattern id, a layer's pattern replaces the current winner if it has
// at least one frame, or if no winner exists yet. Zero-frame named stubs (common in _r/_N/_N_r
// layers) therefore never blank an earlier layer's pattern.
import type { CharacterData, Pattern } from './ha6';

export interface ComposedPattern extends Pattern {
  /** Index into `layers` of the winning pattern. */
  layer: number;
  /** Set when the winner has no name and the name was borrowed from an earlier layer (D10). */
  nameLayer?: number;
}

export interface ComposedCharacter {
  /** Layer file names in manifest order. */
  layers: string[];
  /** Ascending id, at least one frame each (D9). */
  patterns: ComposedPattern[];
  /** Ids whose every layer has 0 frames (hidden from the list, D9). */
  hiddenEmpty: number;
}

export function composeLayers(layers: { name: string; data: CharacterData }[]): ComposedCharacter {
  const winners = new Map<number, { pattern: Pattern; layer: number }>();
  /** Per id, every layer that defined it with a non-empty name, in layer order. */
  const names = new Map<number, { name: string; layer: number }[]>();
  layers.forEach(({ data }, layer) => {
    for (const p of data.patterns) {
      if (p.name) {
        const list = names.get(p.id) ?? [];
        list.push({ name: p.name, layer });
        names.set(p.id, list);
      }
      if (p.frames.length > 0 || !winners.has(p.id)) winners.set(p.id, { pattern: p, layer });
    }
  });

  const patterns: ComposedPattern[] = [];
  let hiddenEmpty = 0;
  for (const [id, { pattern, layer }] of winners) {
    if (pattern.frames.length === 0) {
      hiddenEmpty++;
      continue;
    }
    const out: ComposedPattern = { id, name: pattern.name, frames: pattern.frames, layer };
    if (!pattern.name) {
      // D10: the nearest earlier layer that names this id.
      const earlier = (names.get(id) ?? []).filter((n) => n.layer < layer);
      const borrowed = earlier[earlier.length - 1];
      if (borrowed) {
        out.name = borrowed.name;
        out.nameLayer = borrowed.layer;
      }
    }
    patterns.push(out);
  }
  patterns.sort((a, b) => a.id - b.id);
  return { layers: layers.map((l) => l.name), patterns, hiddenEmpty };
}

/**
 * The patterns in which at least one frame draws a sprite (2026-11-26, a list line's
 * `drawnOnly`): a frame that takes its sprite from the .cg (not the .pat), names an image, and
 * whose image `draws` — the .cg has a usable record for it, so the viewer would not show a
 * missing-sprite line for it. Order is kept.
 */
export function patternsThatDraw<P extends Pattern>(patterns: P[], draws: (image: number) => boolean): P[] {
  return patterns.filter((p) => p.frames.some((f) => f.usePat === 0 && f.spriteId >= 0 && draws(f.spriteId)));
}

/**
 * The selection after a moon switch (§Moons): keep the pattern id and frame if the new list has
 * that id; clamp the frame to its last frame if it has fewer; otherwise the first pattern at
 * frame 0. Returns index −1 for an empty list.
 */
export function carrySelection(patterns: Pattern[], id: number | null, frame: number): { index: number; frame: number } {
  if (patterns.length === 0) return { index: -1, frame: 0 };
  const index = id === null ? -1 : patterns.findIndex((p) => p.id === id);
  if (index < 0) return { index: 0, frame: 0 };
  const n = patterns[index].frames.length;
  return { index, frame: Math.min(Math.max(frame, 0), Math.max(n - 1, 0)) };
}
