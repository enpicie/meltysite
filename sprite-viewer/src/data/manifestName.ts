// The manifest file-name rule. scripts/copy-data.ts loads it through roster.ts under plain
// `node`, which needs explicit file extensions on imports, so roster.ts names its imports' `.ts`
// files. Keep this file free of imports.

/** A moon project file: `<base>_<N>.txt`, case-insensitive. */
export const MANIFEST_RE = /^(.+)_(\d+)\.txt$/i;
