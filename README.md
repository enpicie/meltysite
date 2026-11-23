# framedisplay-poc

A browser viewer for Melty Blood: Actress Again Current Code character sprites, frames and
boxes. Pick a character, then a moon (Crescent by default; Full and Half switchable), browse and
search its patterns, step or play through frames, and see the boxes. It reads the game's
extracted data files from your disk; nothing is uploaded and the data folder is only read.

Display names (character and move names, for readability) are edited with a small local editor
and kept in git as `names/*.json`; the viewer shows them in place of the game's own names (see
[Display names](#display-names-the-editor)).

Design: [`docs/design/phase-2-poc.md`](docs/design/phase-2-poc.md) (builds on
[`phase-1.md`](docs/design/phase-1.md)), changed by
[`2026-11-21-viewer-fixes-and-editor.md`](docs/design/2026-11-21-viewer-fixes-and-editor.md).
File formats: [`docs/formats/`](docs/formats/README.md).

## Run it

You need Node.js 22.12 or later (Vite needs ^20.19 or ≥22.12, and the test runner, Vitest,
needs ^22.12, ^24 or ≥26; this was built on 24.14) and the extracted data folder (the one holding `akiha.HA6`,
`akiha.cg`, `akiha.pal`, `akiha_0.txt` and so on).

1. Install the dependencies once:

   ```
   npm install
   ```

2. Tell the dev server where the data is. Create a file named `.env.local` in the repo root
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
`.env.local` and restart `npm run dev`. The dev server is the only data source: there is no
folder picker, and the production build (`npm run build`) has no data source yet.

## Using it

- **Character**: the drop-down at the top. Main characters come first, then "Specials &
  bosses".
- **Moon**: the moon control next to it: C / F / H with the moon icons (Crescent, Full, Half). Specials show their own variant
  numbers (for example "9"). Switching moon keeps the pattern and frame when the new moon has
  them.
- **Patterns**: the list on the left (`id · name · frames`). Type in the search box to filter
  by id prefix or by part of the name. Patterns with no frames are hidden; the footer counts
  them. A name in *italics* was borrowed from an earlier file because the pattern that wins has
  none (hover for the file name).
- **Stage**: the sprite, its boxes, the origin `+` and the ground line. Every move is drawn at
  the same scale, so sizes compare across moves: the stage shows about 320 game pixels of
  height, with the origin centred across and the ground line low, 84% of the way down. The
  scale follows the stage height when the window changes (fractional scale, sharp pixels).
- **Zoom**: **−**, **+** and **Reset** at the right of the transport bar, or the `+` / `-`
  keys. Each step is ×1.25 on top of the default scale, from about ×0.26 to ×9.3, centred on
  the stage; Reset goes back to the default. The zoom stays until Reset, across frames,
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
- **Readout**: hidden by default; the Readout button or `R` shows it on the right (pattern,
  game name and note when a display name replaces it, moon, source file, frame, duration,
  sprite, offset, every box).
- `?char=<name>` in the URL opens that character directly, for example
  <http://localhost:5173/?char=arc>.

### Keyboard shortcuts

| Key | Action |
|---|---|
| ← / → | previous / next frame (pauses) |
| Home / End | first / last frame (pauses) |
| ↑ / ↓ | previous / next pattern in the (filtered) list |
| Space | play / pause (anywhere except while typing in a text field) |
| Tab / Shift+Tab | next / previous colour palette, wrapping (not while typing in a text field) |
| + / - | zoom in / out (also `=` and the numpad + / −; not while typing in a text field) |
| 1 / 2 / 3 | Crescent / Full / Half |
| B | all boxes on / off |
| R | readout show / hide |
| / | jump to the pattern search |
| Esc | leave the search box (or any control) |

Space, Tab / Shift+Tab and + / - work with a button, the slider or the character drop-down
focused (in the search box, Tab moves focus as usual). The other shortcuts
don't fire while you're typing in the search box or using a drop-down; press `Esc` to get them
back.

## Display names (the editor)

`names/<character>.json` holds display names, one file per character (`<character>` is the
lower-case file base, for example `akiha`). They are plain JSON in git: the truth for what the
viewer shows. With no files, the viewer shows the game's own names.

To edit them, start the editor (it needs the same `.env.local` as the viewer):

```
npm run editor
```

Open <http://127.0.0.1:5180/>. Pick a character and a moon; type the character's name, and for
any move a name for **all moons**, a name for **this moon only** (overrides the all-moons name
in that moon), and a **note** (shown in the viewer's readout and the pattern's tooltip). Leave a
field empty to use the game's name. **Save** writes the changed files under `names/`; nothing
else is written, and the game data is only read. Keep the terminal open while you use it; stop
it with `Ctrl+C`. Then commit `names/` with git.

The editor's server listens on 127.0.0.1 only and answers only local requests. A save is
refused, and nothing is written, if the file changed on disk since the editor loaded it (reload
and redo the edit) or if the text fails the check.

**Format.** UTF-8 JSON, 2-space indent, an LF at the end; keys `name` then `moves`; moves by
pattern id in ascending order, each with `name`, `moons` (by moon index: 0 Crescent, 1 Full,
2 Half) and `note`, in that order, each optional; no empty strings. `npm run names:check` checks
every file (it is also part of `npm test`). The viewer picks the files up when it is built, and
the dev server reloads the page when one changes.

## Not supported yet

`.pat` effect graphics (a `.pat`-only character such as g_akiha shows its patterns and boxes
with a "no .cg" message), palettes other than palette 0, blend/tint/rotation/scale, jump and
loop tags during playback (frames play in order), exports and `.p` archives.

## Development

| Command | What it does |
|---|---|
| `npm test` | unit tests on synthetic inputs (no game data needed) |
| `npm run test:data` | tests against the real data; set `MBAACC_DATA` (or `.env.local`), otherwise they are reported as skipped |
| `npm run build` | type-check and production build into `dist/` (the dev data server isn't included; `names/` is bundled) |
| `npm run editor` | the display-name editor on <http://127.0.0.1:5180/> |
| `npm run names:check` | checks every `names/*.json` is valid and in the canonical format |
| `npx vitest run test/diagnostics/phase2-measure.test.ts` | re-runs the phase 2 measurements behind the design doc (needs `MBAACC_DATA`) |
| `npx vitest run test/diagnostics/moon-names.test.ts` | re-runs the per-moon name measurement behind the `moons` override (needs `MBAACC_DATA`) |

Never commit game files: `.gitignore` excludes them, and the data folder stays outside the
repo.
