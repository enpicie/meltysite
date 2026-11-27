// The manifest file-name rule. On its own since 2026-11-24, when scripts/copy-data.ts imported it
// directly under plain `node` (which needs explicit file extensions on imports); since 2026-11-27
// that script loads it through roster.ts, which names its imports' `.ts` files for the same
// reason. Keep this file free of imports.

/** A moon project file: `<base>_<N>.txt`, case-insensitive (§Evidence a). */
export const MANIFEST_RE = /^(.+)_(\d+)\.txt$/i;
