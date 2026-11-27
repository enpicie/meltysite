// The one-time sprite data step (dispatch 2026-11-24 §C): copy what the built viewer reads from
// MBAACC_DATA into an upload folder and write the index.json its HTTP source expects. Run once:
//
//   npm run data:copy -- <output folder outside the repo>
//
// then upload the folder with the README's `aws s3 sync` command. Read-only on the game data:
// the only write and copy calls below target the output folder. Needs Node 22.18 or later (it
// runs this TypeScript file directly).
//
// What it copies is the served set (servedSet in vite.config.ts, 2026-11-27): the files the
// characters listed in site-shared/characters.ts read, and nothing else. For each listed
// character, at each of its Crescent, Full and Half, that is the moon's manifest
// (`<base>_<N>.txt`), the .HA6 files the manifest names, its .cg sprite sheet and the .pal
// palette the viewer picks. A file no listed character reads (a boss's, an unlisted partner's,
// a moon the viewer doesn't offer, `*_SeList.txt` and other .txt files) stays out, so after
// editing the list, run the copy again into an empty folder.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';
import type { ListedCharacter } from '../../site-shared/characters.ts';
import { servedSet } from '../vite.config.ts';

function within(parent: string, child: string): boolean {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/**
 * Copies the served set of `dataDir` for the characters in `list` (site-shared/characters.ts
 * unless given) to `outDir` (created; it must not exist yet or be empty) and writes
 * `outDir/index.json`: the set as a JSON array, the same format as the dev server's. Returns the
 * names and the total bytes written, index.json included.
 */
export async function copyData(dataDir: string, outDir: string, list?: readonly ListedCharacter[]): Promise<{ names: string[]; bytes: number }> {
  const src = fs.realpathSync(dataDir);
  const out = path.resolve(outDir);
  if (within(src, out) || within(out, src)) {
    throw new Error(`The output folder must be outside the data folder (and not contain it): ${out}`);
  }
  if (fs.existsSync(out) && fs.readdirSync(out).length > 0) {
    throw new Error(`The output folder is not empty: ${out}`);
  }
  const names = servedSet(src, list);
  fs.mkdirSync(out, { recursive: true });
  let bytes = 0;
  for (const name of names) {
    fs.copyFileSync(path.join(src, name), path.join(out, name), fs.constants.COPYFILE_EXCL);
    bytes += fs.statSync(path.join(out, name)).size;
  }
  const index = JSON.stringify(names);
  fs.writeFileSync(path.join(out, 'index.json'), index, { flag: 'wx' });
  bytes += Buffer.byteLength(index);
  return { names, bytes };
}

/** The git work tree holding `dir`, if any (a `.git` folder or, in a worktree, a `.git` file). */
function repoRoot(dir: string): string | null {
  for (let d = path.resolve(dir); ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, '.git'))) return d;
    if (path.dirname(d) === d) return null;
  }
}

async function main(): Promise<void> {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const pkg = path.resolve(here, '..');
  // MBAACC_DATA from the environment first, then .env.local, as the dev server and tests read it.
  const dataDir = (process.env.MBAACC_DATA ?? loadEnv('production', pkg, '').MBAACC_DATA ?? '').trim();
  const outArg = process.argv[2];
  if (!dataDir || !outArg) {
    console.error('Usage: npm run data:copy -- <output folder>   (MBAACC_DATA set in the environment or .env.local)');
    process.exit(1);
  }
  const repo = repoRoot(pkg);
  if (repo && within(repo, path.resolve(outArg))) {
    console.error(`The output folder is inside the repository (${repo}); game files must never be committed. Pick a folder outside it.`);
    process.exit(1);
  }
  const { names, bytes } = await copyData(dataDir, outArg);
  console.log(`Copied ${names.length} files + index.json to ${path.resolve(outArg)}: ${bytes} bytes (${(bytes / 1024 / 1024).toFixed(1)} MiB).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e: unknown) => {
    console.error((e as Error).message);
    process.exit(1);
  });
}
