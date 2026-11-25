// The manifest file-name rule, on its own so that scripts/copy-data.ts can load it under plain
// `node` (which needs explicit file extensions on imports). Keep this file free of imports.

/** A moon project file: `<base>_<N>.txt`, case-insensitive (§Evidence a). */
export const MANIFEST_RE = /^(.+)_(\d+)\.txt$/i;
