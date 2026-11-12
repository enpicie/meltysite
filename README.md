# framedisplay-poc

A browser viewer for Melty Blood: Actress Again Current Code character sprites, frames and
boxes. Pick a character, then a moon (Crescent by default; Full and Half switchable), browse and
search its patterns, step or play through frames, and see the boxes. It reads the game's
extracted data files from your disk; nothing is uploaded and the data folder is only read.

Design: [`docs/design/phase-2-poc.md`](docs/design/phase-2-poc.md) (builds on
[`phase-1.md`](docs/design/phase-1.md)). File formats: [`docs/formats/`](docs/formats/README.md).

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

### Without `.env.local`: the folder picker

If `MBAACC_DATA` isn't set, the page says "No game data loaded" and tells you what to do.
Click **📁 Data folder** in the top bar and choose the data folder. The page reads the files in
the browser; nothing is uploaded.

The folder picker is the browser's folder upload (`<input type="file" webkitdirectory>`). The
phase 1 design expects it to work in Chromium, Firefox and Safari
([`phase-1.md`](docs/design/phase-1.md) §Decisions), but no browser's folder picker has been
tried with this build yet.

## Using it

- **Character**: the drop-down at the top. Main characters come first, then "Specials &
  bosses".
- **Moon**: the Crescent / Full / Half control next to it. Specials show their own variant
  numbers (for example "9"). Switching moon keeps the pattern and frame when the new moon has
  them.
- **Patterns**: the list on the left (`id · name · frames`). Type in the search box to filter
  by id prefix or by part of the name. Patterns with no frames are hidden; the footer counts
  them. A name in *italics* was borrowed from an earlier file because the pattern that wins has
  none (hover for the file name).
- **Stage**: the sprite, its boxes and the origin crosshair. Zoom is Fit by default.
- **Legend**: under the stage. Click a box category to hide or show it.
- **Transport**: first, previous, play/pause, next, last, a scrubber, the frame position and
  duration, loop, speed and zoom. Playback runs at 60 game frames per second using each
  frame's duration tag.
- **Readout**: on the right (pattern, moon, source file, frame, duration, sprite, offset, every
  box). Collapse it with the Readout button or `R`.
- `?char=<name>` in the URL opens that character directly, for example
  <http://localhost:5173/?char=arc>.

### Keyboard shortcuts

| Key | Action |
|---|---|
| ← / → | previous / next frame (pauses) |
| Home / End | first / last frame (pauses) |
| ↑ / ↓ | previous / next pattern in the (filtered) list |
| Space | play / pause |
| L | loop on / off |
| [ / ] | slower / faster (0.25×, 0.5×, 1×, 2×) |
| 1 / 2 / 3 | Crescent / Full / Half |
| B | all box categories on / off |
| R | readout show / hide |
| F | zoom to Fit |
| + / − | zoom in / out (1–6×) |
| / | jump to the pattern search |
| Esc | leave the search box (or any control) |

Shortcuts don't fire while you're typing in the search box or using a drop-down; press `Esc`
to get them back.

## Not supported yet

`.pat` effect graphics (a `.pat`-only character such as g_akiha shows its patterns and boxes
with a "no .cg" message), palettes other than palette 0, blend/tint/rotation/scale, jump and
loop tags during playback (frames play in order), exports and `.p` archives.

## Development

| Command | What it does |
|---|---|
| `npm test` | unit tests on synthetic inputs (no game data needed) |
| `npm run test:data` | tests against the real data; set `MBAACC_DATA` (or `.env.local`), otherwise they are reported as skipped |
| `npm run build` | type-check and production build into `dist/` (the dev data server isn't included) |
| `npx vitest run test/diagnostics/phase2-measure.test.ts` | re-runs the phase 2 measurements behind the design doc (needs `MBAACC_DATA`) |

Never commit game files: `.gitignore` excludes them, and the data folder stays outside the
repo.
