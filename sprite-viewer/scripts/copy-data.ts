// The one-time sprite data step (dispatch 2026-11-24 §C): copy what the built viewer reads from
// MBAACC_DATA into an upload folder and write the index.json its HTTP source expects. Run once:
//
//   npm run data:copy -- <output folder outside the repo>
//
// then upload the folder with the README's `aws s3 sync` command. Read-only on the game data:
// the only write and copy calls below target the output folder. Needs Node 22.18 or later (it
// runs this TypeScript file directly).
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';
import { MANIFEST_RE } from '../src/data/manifestName.ts';
import { listing } from '../vite.config.ts';

/**
 * What the viewer reads (src/data/roster.ts): the moon manifests (`<base>_<N>.txt`, MANIFEST_RE;
 * they name the .HA6 files), the .HA6 files, the .cg sprite sheets and the .pal palettes.
 * Extensions match ignoring case. Other .txt files (`*_SeList.txt`, `*_0_c.txt`, ...) stay out.
 */
const BINARY_EXTS = new Set(['.ha6', '.cg', '.pal']);

/** The upload list: the dev index (vite.config.ts listing) narrowed to what the viewer reads. */
export async function uploadNames(dataDir: string): Promise<string[]> {
  return (await listing(dataDir)).filter((n) => MANIFEST_RE.test(n) || BINARY_EXTS.has(path.extname(n).toLowerCase()));
}

function within(parent: string, child: string): boolean {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/**
 * Copies the upload list from `dataDir` to `outDir` (created; it must not exist yet or be empty)
 * and writes `outDir/index.json`: the list as a JSON array, the same format as the dev server's.
 * Returns the names and the total bytes written, index.json included.
 */
export async function copyData(dataDir: string, outDir: string): Promise<{ names: string[]; bytes: number }> {
  const src = fs.realpathSync(dataDir);
  const out = path.resolve(outDir);
  if (within(src, out) || within(out, src)) {
    throw new Error(`The output folder must be outside the data folder (and not contain it): ${out}`);
  }
  if (fs.existsSync(out) && fs.readdirSync(out).length > 0) {
    throw new Error(`The output folder is not empty: ${out}`);
  }
  const names = await uploadNames(src);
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
