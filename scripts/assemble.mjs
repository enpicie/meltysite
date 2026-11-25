// Puts the built pages together into one dist/ at the repo root, laid out as the site
// is served: the site package at /, the frame data page at /frame-data/.
// Run by `npm run build` after each package has built.
import { cp, mkdir, rm, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "dist");

/** [built folder, where it goes under dist/] */
const PARTS = [
  ["site/dist", ""],
  ["frame-data/web/dist", "frame-data"],
  // Built for base /sprite-viewer/. Its game data is never here: the preview serves it from
  // MBAACC_DATA; where the deployed site keeps it is undecided (sprite-viewer/README.md).
  ["sprite-viewer/dist", "sprite-viewer"],
];

await rm(out, { recursive: true, force: true });
await mkdir(out);
for (const [from, to] of PARTS) {
  const source = join(root, from);
  const built = await stat(join(source, "index.html")).catch(() => null);
  if (!built) throw new Error(`${from}/index.html is missing: build that package first`);
  const target = join(out, to);
  // A part must not land on top of another part's files.
  if (to && (await stat(target).catch(() => null))) throw new Error(`dist/${to} already exists: two parts claim the same path`);
  await cp(source, target, { recursive: true });
  console.log(`dist/${to}${to ? "/" : ""} <- ${from}/`);
}
