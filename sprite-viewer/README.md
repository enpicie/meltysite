# Sprite viewer

A browser viewer for Melty Blood: Actress Again Current Code character sprites, frames and
boxes. Pick a character, then a moon (Crescent by default; Full and Half switchable), browse and
search its patterns, step or play through frames, and see the boxes. In development it reads the
game's extracted data files from your disk, and the data folder is only read. On the site it is
the page at `/sprite-viewer/` and reads a one-time copy of the data from `/sprite-viewer/data/`
(see [On the site](#on-the-site)).

This folder was the `framedisplay-poc` repo until 2026-11-24. It came into meltysite with its
history (`git subtree add`, no squash): `git log -- sprite-viewer` shows it. The records under
`docs/` keep that repo's paths.

**The character list is [`site-shared/characters.ts`](../site-shared/characters.ts)**: one line per
character, the game's file base and the name the viewer shows for it. It is the roster: the
Character field offers exactly the listed characters the data has, and nothing else. It also
decides which game files are served at all (2026-11-27): the dev server and the site's copy hold
only the files the listed characters read. The frame data page reads the same list for its
names (2026-11-26). Edit it by hand to rename, add or remove a character (see
[The character list](#the-character-list)).

Move names (for readability) are edited with a small local editor and kept in git as
`names/*.json`; the viewer shows them in place of the game's own names (see
[Move names](#move-names-the-editor)).

Design: [`docs/design/phase-2-poc.md`](docs/design/phase-2-poc.md) (builds on
[`phase-1.md`](docs/design/phase-1.md)), changed by
[`2026-11-21-viewer-fixes-and-editor.md`](docs/design/2026-11-21-viewer-fixes-and-editor.md).
File formats: [`docs/formats/`](docs/formats/README.md).

## Run it

You need Node.js 22.12 or later (Vite needs ^20.19 or ≥22.12, and the test runner, Vitest,
needs ^22.12, ^24 or ≥26; this was built on 24.14) and the extracted data folder (the one holding `akiha.HA6`,
`akiha.cg`, `akiha.pal`, `akiha_0.txt` and so on).

Every command below runs in this folder, `sprite-viewer/`.

1. Install the dependencies once. This folder is an npm workspace of meltysite (2026-11-24), so
   the install happens at the repo root (one `package-lock.json` there, none here); running it
   here does the same:

   ```
   npm install
   ```

2. Tell the dev server where the data is. Create a file named `.env.local` in `sprite-viewer/`
   (it is git-ignored) with this one line:

   ```
   MBAACC_DATA=C:\Users\iknow\Documents\MBAACC\_extracted\0002\out\data
   ```

3. Start the dev server:

   ```
   npm run dev
   ```

4. Open the URL Vite prints, by default <http://localhost:5173/>. akiha opens in Crescent.

Stop the server with `Ctrl+C` in its terminal.

If `MBAACC_DATA` isn't set, the page says "No game data loaded" and tells you to set it in
`.env.local` and restart `npm run dev`. In development the dev server is the only data source
(there is no folder picker). The production build reads the site's copy instead; see
[On the site](#on-the-site).

## Using it

- **Character**: the field at the top, after the title. Click it, focus it or press its arrow
  to open the whole list, the characters in [`site-shared/characters.ts`](../site-shared/characters.ts),
  alphabetical by the name shown. Type to narrow the list to names that contain what you typed (case and spaces
  ignored; names that start with it come first) and the first match is highlighted. ↓ / ↑ move
  the highlight, Enter picks it, a click or tap picks an option, Esc closes the list. The field
  only ever holds a real character: leaving it (Tab included) without picking puts the current
  name back. The code is the site's shared field, `site-shared/combobox/` at the repo root, which the frame data page uses too.
- **Moon**: the moon control next to it: C / F / H with the moon icons (Crescent, Full, Half);
  the tooltip names the 1 / 2 / 3 key. Only these three are offered: a variant with another
  number in the data (the `9` of p_arc and ries) is not shown. A character with fewer moons shows
  fewer buttons (Hermes has Crescent only). Switching moon keeps the pattern and frame when the new moon has them.
  The moons offered, their names, icons and letters are one table, `MOONS` in
  [`src/data/roster.ts`](src/data/roster.ts); to offer another, add it there, with its icon in
  `public/moons/`. Its comment says what else covers only the first three (the 1 / 2 / 3 keys).
- **Patterns**: the list on the left (`id · name · frames`). Type in the search box to filter
  by id prefix or by part of the name. Patterns with no frames are hidden; the footer counts
  them. For a character marked `drawnOnly` in the list (Hermes), only the patterns in which a
  frame draws a sprite are listed, and the status line says how many were left out. A name in *italics* was borrowed from an earlier file because the pattern that wins has
  none (hover for the file name).
- **Stage**: the sprite, its boxes, the origin `+` and the ground line. Every move is drawn at
  the same scale, so sizes compare across moves: the stage shows about 320 game pixels of
  height, with the origin centred across and the ground line low, 84% of the way down. The
  scale follows the stage height when the window changes (fractional scale, sharp pixels).
- **Zoom**: **−**, **+** and **Reset** at the right of the transport bar, or the `+` / `-`
  keys. Each step is ×1.25 on top of the default scale, from about ×0.26 to ×9.3, about the
  origin, so the ground line stays where it is; Reset goes back to the default. The zoom stays until Reset, across frames,
  patterns, moons, characters and palettes.
- **Export PNG** (top right): saves the current frame at its real pixel size (1 sprite pixel =
  1 image pixel, whatever the zoom), in the current palette, on a transparent background,
  cropped to the content. Tick **Include boxes** to add the boxes the stage shows. The origin
  and ground line are never included. The file is named
  `<character>_<moon>_<pattern>_f<frame>_p<palette>.png` (`_boxes` added with boxes).
- **Overlays**: under the pattern list. **All** turns everything on or off; **Boxes**, **+
  Origin** and **Ground** toggle each one; the colored chips show or hide one box category
  and are the color key.
- **Transport**: first, previous, play/pause, next, last, a scrubber, and the frame position
  and duration. Playback runs at 60 game frames per second using each frame's duration tag,
  and loops.
- **The bar**: the character field, the moons, the palette number, Export PNG and Include boxes,
  on one row at every width the viewer is shown at. There is no visible title (the page's
  heading is there for screen readers; the sidebar marks the page). The controls are the tools'
  compact height, 30px (`--tool-control-h` in `site-shared/site.css`), as on the frame data
  page; the pattern search, the overlay toggles, the transport and the zoom buttons share it.
  When the window narrows, the empty space before Export PNG goes first, then the character
  field, down to the width that still shows the longest name. The palette number has a fixed
  width, so stepping the palette moves nothing.
- **Readout**: hidden by default; the eye button in the stage's upper right corner, or `R`,
  shows it as light text over the stage, under the eye (pattern, game name and note when a
  display name replaces it, moon, source file, frame, duration, sprite, offset, every box).
  It is plain text with no panel behind it, and clicks, drags and the wheel go through it to
  the stage. Showing or hiding it doesn't move or redraw the stage. A readout taller or wider
  than the stage is cut off at the stage's edge.
- `?char=<base>` in the URL opens that character directly, by its file base (any case), for
  example <http://localhost:5173/?char=arc>. A `?char` that names no character the viewer offers
  (a base not in the list, an unknown one, or a listed one the data doesn't have) opens the
  default character as if there were no `?char`, with a note in the browser console naming it.
  (Until 2026-11-27 a base not in the list opened the developer's single-file way,
  `<base>.HA6`, `.cg` and `.pal`; those files are no longer served, so that route is gone.)

### Keyboard shortcuts

| Key | Action |
|---|---|
| ← / → | previous / next frame (pauses) |
| Home / End | first / last frame (pauses) |
| ↑ / ↓ | previous / next pattern in the (filtered) list |
| Space | play / pause (anywhere except while typing in a text field) |
| Shift+→ / Shift+← | next / previous colour palette, wrapping (not while typing in a text field) |
| + / - | zoom in / out (also `=` and the numpad + / −; not while typing in a text field) |
| 1 / 2 / 3 | Crescent / Full / Half |
| B | all boxes on / off |
| R | readout show / hide |
| / | jump to the pattern search |
| Esc | leave the search box (or any control) |

Tab and Shift+Tab are the browser's everywhere on the page: they move focus, through the
site's sidebar, the character field and every control. Shift+← / Shift+→ and + / - also work
with a button, the checkbox or the slider focused (on the slider, Shift+arrow changes the
palette, not the frame). Space plays and pauses unless a button or the checkbox is focused: there
Space, like Enter, presses that control. None of the shortcuts fire while you're typing in the
search box or the character field, where Shift+← / Shift+→ select text; press `Esc` to get them back (in the character field, the first `Esc` closes its list
and the next leaves it). After you pick a character the field lets go of the keyboard.

## The character list

[`site-shared/characters.ts`](../site-shared/characters.ts) lists the characters the viewer shows, one per line:
`base`, the game's file base (`akiha` for `akiha_0.txt`, matched without regard to case), and
`name`, the name shown in the field and the status line. Delete a line to remove a character,
add one (with a base the data has) to add it, change `name` to rename it; nothing else needs to
change. A listed base the data doesn't have (no Crescent, Full or Half manifest) is skipped with
a note in the browser console. `frameData` on a line
names the frame data character it is, so the frame data page shows that character under the
same `name`; the viewer ignores it. `drawnOnly: true` on a line lists only the patterns in which a
frame draws a sprite from the `.cg` (on for Hermes, whose other patterns take their sprites from
its `.pat`, which the viewer doesn't draw).

**The list decides what is served** (2026-11-27). The data server (`npm run dev`, `npm run
editor`, and the repo root's `npm run dev` and `npm run preview`) and the site's copy
(`npm run data:copy`) hold only the **served set**: for each listed character the data has, at
each of its Crescent, Full and Half, the moon's manifest (`<base>_<N>.txt`), the `.HA6` files it
names, its `.cg` and the `.pal` the viewer picks (`<base>.pal`, else the one named after the
`.cg`). A file several characters read is in it once. Every other file in the data folder
(bosses, the commented-out partner lines, moons the viewer doesn't offer such as `_9`, `.txt`
files other than the moon manifests) is answered as missing, the same 404 as a file that isn't
there, and is not in `index.json`. The set is worked out from the list when the server starts
(`servedSet` in `vite.config.ts`, from `servedNames` in `src/data/roster.ts`):
- `npm run dev` and `npm run editor` restart themselves when `site-shared/characters.ts`
  changes (Vite restarts a dev server when a file its config imports changes), so an edited
  list is served at once.
- The repo root's `npm run dev` and `npm run preview` don't: restart them after editing the
  list. Until then a newly listed character is reported missing in the browser console, and a
  removed one is still served.
- Restart any of them after changing the data folder itself.
- After editing the list, run `npm run data:copy` again into an empty folder for the site, and
  upload it under a new folder, not over the old one: browsers may keep the old `index.json`
  for a year (step 2 of [The game data on the site (once)](#the-game-data-on-the-site-once)).

One listed character reads a file outside its own base: `neco_p` (Neco (Necomech)) uses
`neco.cg`, the same sheet as `neco`; its moon manifests name it, so it is served once, for both.
The data's own `neco_p.cg` is named by no manifest and is not served.

## Move names (the editor)

`names/<character>.json` holds move names, one file per character (`<character>` is the
lower-case file base, for example `akiha`). They are plain JSON in git: the truth for what the
viewer shows. With no files, the viewer shows the game's own names. The character's own name is
in the list above, not here.

To edit them, start the editor (it needs the same `.env.local` as the viewer):

```
npm run editor
```

Open <http://127.0.0.1:5180/>. Pick a character (the same list as the viewer's) and a moon; for
any move, type a name for **all moons**, a name for **this moon only** (overrides the all-moons name
in that moon), and a **note** (shown in the viewer's readout and the pattern's tooltip). Leave a
field empty to use the game's name. **Save** writes the changed files under `names/`; nothing
else is written, and the game data is only read. Keep the terminal open while you use it; stop
it with `Ctrl+C`. Then commit `names/` with git.

The editor's server listens on 127.0.0.1 only and answers only local requests. A save is
refused, and nothing is written, if the file changed on disk since the editor loaded it (reload
and redo the edit) or if the text fails the check.

**Format.** UTF-8 JSON, 2-space indent, an LF at the end; one key, `moves`; moves by
pattern id in ascending order, each with `name`, `moons` (by moon index: 0 Crescent, 1 Full,
2 Half) and `note`, in that order, each optional; no empty strings. `npm run names:check` checks
every file (it is also part of `npm test`). The viewer picks the files up when it is built, and
the dev server reloads the page when one changes.

## Not supported yet

`.pat` effect graphics (a `.pat`-only character shows its patterns and boxes with a "no .cg"
message), blend/tint/rotation/scale, jump and loop tags during playback (frames
play in order) and `.p` archives.

## Development

| Command | What it does |
|---|---|
| `npm test` | unit tests on synthetic inputs (no game data needed) |
| `npm run test:data` | tests against the real data; set `MBAACC_DATA` (or `.env.local`), otherwise they are reported as skipped |
| `npm run build` | type-check and production build into `dist/`, for `/sprite-viewer/` on the site (the dev data server isn't included; `names/` is bundled) |
| `npm run editor` | the move-name editor on <http://127.0.0.1:5180/> (`npm run editor -- --port <n>` for another port) |
| `npm run names:check` | checks every `names/*.json` is valid and in the canonical format |
| `npm run data:copy -- <folder>` | the one-time copy of the game data for the site, the served set only (see [The game data on the site](#the-game-data-on-the-site-once)) |
| `npx vitest run test/diagnostics/phase2-measure.test.ts` | re-runs the phase 2 measurements behind the design doc (needs `MBAACC_DATA`) |
| `npx vitest run test/diagnostics/moon-names.test.ts` | re-runs the per-moon name measurement behind the `moons` override (needs `MBAACC_DATA`) |
| `npx vitest run test/diagnostics/drawn-patterns.test.ts` | counts, per listed character and moon, the patterns that draw a sprite (the `drawnOnly` rule) (needs `MBAACC_DATA`) |

Never commit game files: `.gitignore` excludes them, and the data folder stays outside the
repo.

## On the site

The site is one S3 bucket behind one CloudFront distribution (`terraform/frontend/` at the
repo root). This page is the `sprite-viewer/` folder in it, next to `frame-data/`:

| URL | What | Put there by |
|---|---|---|
| `/sprite-viewer/` | this page (`dist/`) | every release (`.github/workflows/release.yml`) |
| the static data bucket's address, folder `sprite-viewer/` | the game data and its `index.json` | you, by hand, once (below) |

- `npm run build` builds for `/sprite-viewer/` (Vite `base`). The dev server and the tests
  stay at `/`.
- The built page reads its data through the same HTTP source as the dev server: `index.json`
  (a JSON array of file names) and then each file, from `VITE_DATA_URL` when that was set at
  build time, else from `/sprite-viewer/data`. The release sets it to the static data bucket's
  address (the `sprite_viewer_data_url` output of `terraform/data`). The dev server always uses
  `/__data`.
- If the data can't be loaded, the page says so in the footer, with the URL it tried.
- The page is a page of the site (2026-11-24): the site's shared sidebar sits on its left, with
  Sprite viewer marked, and it takes the site's colours and fonts. The sidebar is the same
  `SiteNav` every other page renders, from `site-shared/`; it is React, so `src/site.ts`
  mounts it with React and nothing else on the page uses React. The colours that mean something
  (box categories, origin, ground, the legend) are the viewer's own, and exports are unchanged.
  In the sidebar and on its skip link, the keys are the browser's; everywhere else on the page
  the shortcuts below apply.
- **Narrow screens (900px wide or less**; 2026-11-25): the page shows the site's sidebar (or,
  at 720px and under, its top bar with a Menu button), the heading "Sprite viewer" and one line,
  "The sprite viewer needs a wider screen." (a placeholder, marked in `index.html`), in place of
  the viewer. 900px is where the viewer's bar fits on one row: it needs a 898px window for the
  widest bar (measured with a character with four moons; since 2026-11-26 none shows more than three). The cut-off was 720px, the site's sidebar fold,
  until the bars went compact. The viewer doesn't start there: its code isn't loaded and no game
  data is read. It goes by the window's width only, so a phone or tablet turned sideways past
  900px gets the viewer. Widen the window past 900px and the viewer starts then; narrow it again and the line comes
  back, playback stops and the shortcuts do nothing until it is wide again, where the viewer is
  as you left it, paused. The line is CSS (`src/style.css`), so it shows without script;
  `src/page.ts` is the page's entry and loads the viewer (`src/main.ts`) when the screen is wide.
- `npm run build` at the repo root puts this page at `dist/sprite-viewer/`, and
  `npm run preview` there serves it with `/sprite-viewer/data/` read from `MBAACC_DATA` in place
  (never copied), so the built page runs locally against the real data. It serves the served
  set only, as the dev server does (see [The character list](#the-character-list)).

**Releases.** Push a tag starting with `v` (or run **Release Pipeline** from the Actions tab).
CI tests this folder (`npm test`, `npm run build`); the release then builds the whole site at
the repo root and uploads it, this page included, to the site's bucket. See "Deploy" in the
root `README.md`.

## The game data on the site (once)

The game will never be updated, so the data only needs copying and uploading once, by hand.

**Where it lives (since 2026-12-05, release v0.2.0).** Its home is the static data bucket,
`meltysite-static-data`, folder `sprite-viewer/`, beside Current Codle's data
(`terraform/data`; the root README's Deploy section). No release uploads to that bucket or
deletes from it, and it keeps old versions of every file. The release builds this page with
`VITE_DATA_URL` set to that folder's address, and stops before building if `index.json` is not
there.

**The first copy is still where it was first uploaded:** the site's bucket,
`meltysite-frontend`, under `sprite-viewer/data/` (decided 2026-12-03). The page no longer
reads it. Every release mirrors the site's bucket to the build with
`aws s3 sync --delete` (the shared `enpicie/gh-action-workflow-s3-upload` action, as
find-my-fgc does), and the data is never in the build, so the release passes the action
`exclude: sprite-viewer/data/*` (`.github/workflows/workflow-deploy.yml`, action v1.1.0). The
sync neither uploads to nor deletes from an excluded path, so a release leaves the data alone.
Steps 1 to 4 of the move below were done on 2026-12-05; step 5, removing that line, is what is
left.

### Moving it to the static data bucket (once)

1. Run **Data Bucket** from the Actions tab. It makes the buckets; its summary prints the
   address the sprite data is read from.
2. Copy the data from bucket to bucket, with `aws login` done. Files first, `index.json` last:

   ```
   aws s3 sync s3://meltysite-frontend/sprite-viewer/data/ s3://meltysite-static-data/sprite-viewer/ --exclude index.json
   ```

   ```
   aws s3 cp s3://meltysite-frontend/sprite-viewer/data/index.json s3://meltysite-static-data/sprite-viewer/index.json
   ```

   Neither command deletes anything, in either bucket.
3. Check the new copy: `index.json` must come back as JSON, with a CORS header.

   ```
   curl -sI -H "Origin: https://play.melty.here" <the address from step 1>/index.json
   ```

   Look for `200`, `content-type: application/json` and `access-control-allow-origin`. If it
   answers 403, CloudFront may be holding the answer from before the copy: wait an hour, or
   clear the folder (`aws cloudfront create-invalidation --distribution-id <ID> --paths
   "/sprite-viewer/*"`, with the distribution ID from the same summary).
4. Release. The page now reads the new copy.
5. Only after the released page is seen loading sprites: remove `sprite-viewer/data/*` from
   the `exclude` list in `workflow-deploy.yml`. The release after that deletes the old copy
   from the site's bucket.

### Uploading it from this PC (if it is ever needed again)

The steps below are how the data was first uploaded to the site's bucket. To upload to the
static data bucket instead, use `s3://meltysite-static-data/sprite-viewer/` as the destination
and `/sprite-viewer/*` as the path to clear.

Until it is uploaded, the deployed sprite viewer has no data. On a wide screen it shows its
"Couldn't load the game data from /sprite-viewer/data: …" line in the footer (the missing
`index.json` is answered with the home page, by the CloudFront rule that answers every missing
file with `/index.html`, so the reason given is that `index.json` is not JSON). On a screen
900px wide or less it shows the narrow-screen line and reads no data, as everywhere.

The upload has three rules:

- files first and `index.json` last, so the page never lists a file that isn't there yet;
- long-lived cache headers;
- `index.json` sent as `application/json`, because the page checks that it is JSON.

The other files are read as raw bytes, so their content type doesn't matter.

1. Copy what the listed characters read (the served set, see
   [The character list](#the-character-list), from `MBAACC_DATA` as set in `.env.local`) to a
   new folder **outside the repo** and outside the game install, with its `index.json`. Nothing
   is compressed. On 2026-11-27, with the list as it was then, this was 372 files plus
   `index.json`, 708,592,326 bytes (676 MiB). Before that date the copy took every top-level
   moon manifest and every `.HA6`, `.cg` and `.pal`, listed or not: 469 files plus `index.json`,
   859,495,484 bytes (820 MiB) on 2026-11-24. A copy made then holds 97 files the page no longer
   reads; make a fresh one into an empty folder.

   ```
   npm run data:copy -- C:\Users\iknow\Documents\meltysite-sprite-data
   ```

   It needs Node 22.18 or later (it runs a TypeScript file directly). It refuses a folder
   inside the repo or the data folder, or one that isn't empty, and it only reads the data
   folder.

2. Upload it. This must come after the first release, which creates the bucket, and needs
   `aws login` first. Run these from the folder step 1 made (here
   `C:\Users\iknow\Documents\meltysite-sprite-data`).

   First the files, everything but `index.json`:

   ```
   aws s3 sync . s3://meltysite-frontend/sprite-viewer/data/ --exclude index.json --cache-control "public, max-age=31536000, immutable"
   ```

   Then `index.json`, last:

   ```
   aws s3 cp index.json s3://meltysite-frontend/sprite-viewer/data/index.json --content-type application/json --cache-control "public, max-age=31536000"
   ```

   Browsers may keep these files for a year, which is fine for data that never changes. If it
   ever does change, upload it under a new folder and build with `VITE_DATA_URL` pointing at
   it, rather than overwriting.

3. Clear CloudFront's copy of the folder. Until the data was there, CloudFront answered
   `index.json` with the home page, and it may still be holding that answer. First find the
   distribution's ID:

   ```
   aws cloudfront list-distributions --query "DistributionList.Items[?contains(Origins.Items[0].DomainName, 'meltysite-frontend.')].Id" --output text
   ```

   Then clear the folder, with that ID in place of `<ID>`:

   ```
   aws cloudfront create-invalidation --distribution-id <ID> --paths "/sprite-viewer/data/*"
   ```

4. Open the site's `/sprite-viewer/` on a wide screen. akiha opens in Crescent, and the footer
   starts with `Site`. No release is needed: the page already reads `/sprite-viewer/data/`.
