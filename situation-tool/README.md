# Situation Tool

A page at `/situation-tool/` for drawing a game situation: one game screen of a stage, with two
players on it, each a character in a moon doing a move. Drag a player to where it stands; drag
it up to put it in the air. Plain TypeScript, with the site's shared sidebar mounted on its page.

## The settings

To the right of the screen (under it on a narrow screen):

- **Stage**: every stage the game lets you pick, by the English name on the game's stage select,
  spelled as the game draws it (`STAGES` in `src/stages.ts` is the one table of them; a few
  stages share a name there).
- **Player 1** and **Player 2**: each a moon, a character and a move. The move field lists its
  poses first (Stand, Crouch, Dash, Back Dash, Jump (j8), Jump Back (j7), Jump Forward (j9), Air
  Dash, Air Dash Back; after Crouch, Catwalk ([3]) for Len and Crawl ([3]) for Crescent Kohaku), then the
  character's moves in that moon in the frame data's order, by input; typing narrows the list.
  A jump or an air dash is drawn where the player stands: drag it up to put it in the air.
  A jump is the first frame whose hurt boxes have left the floor; the back jump, the frame off
  the floor whose hurt boxes stand the least tall (several characters tuck up small in it).
  A dash or a back dash is the first frame where its hurt boxes stand the least tall; one whose
  hurt boxes never shrink (most back dashes), the middle one of its frames that have a hurt box.

Player 1 faces right and Player 2 left. Player 2 is drawn in the character's second palette.
A player can also be moved with the keyboard: Tab to it (it comes just before the settings), then the arrow
keys move it a pixel at a time, ten with Shift. The last player moved is drawn on top. Nothing is
saved: a reload starts again on stage 52 ("stranger") with both players on Crescent Akiha Tohno, standing.

## What a move draws

- **The frame data's picture** (the wiki's full-size image), for a move whose picture the match
  measured (`picture`, from `npm run match` in `current-codle/`): its scale, the picture pixel
  the character's origin is at, and for a picture of several moments of the move side by side,
  the part that holds one moment (`crop`), so the character is on the stage once. The picture is
  drawn at that scale, the character's origin where the player stands. Its boxes are drawn into
  it. The scale is the game frame's that the picture matched, else what the picture's own pixels
  say (see "A picture's measure" in `current-codle/README.md`).
- **The game's own frame**, for a pose, and for a move whose picture's scale isn't known or that
  has no picture, when the move data names a frame (`sprite`): that frame's sprite, decoded by
  the sprite viewer's decoders from the same game data the sprite viewer reads, at game scale,
  its origin where the player stands, with the frame's boxes drawn over it in the sprite
  viewer's colours. A team's partner (`kohaku_m`, `m_hisui_m`, `m_hisui_p`), whose files the
  sprite viewer doesn't serve, is read from this page's own data folder (`data/game/`).
- **Nothing** (a small cross where the player stands) when the move has neither: no picture, or
  one whose scale isn't known and no frame to draw instead. A picture of unknown scale is never
  drawn: it would stand the wrong size beside the other player. A line under the move says which.

## Run it

From the repo root, `npm run dev` serves it at http://127.0.0.1:5200/situation-tool/ with the
rest of the site. It needs its data folder, `situation-tool/data/` (git-ignored), written by two
commands run in this folder, and the sprite viewer's game data (`MBAACC_DATA` in
`sprite-viewer/.env.local`):

1. `npm run match` in `current-codle/`, when the move data changes (about 25 minutes; see
   `current-codle/README.md`). It writes the move data, which says for every matched move which
   game frame it matched.
2. `npm run moves` writes the character list (`data/index.json`) and one move list per character
   and moon (`data/moves/<character>/<moon>.json`): the poses, read from the game data (each
   is a pattern of the character's own files, `scripts/poses.ts`), then that move data's moves,
   each with its input, its picture's address and its game frame. No boxes. And `data/game/`: the game files of the bases a
   frame is in that the sprite viewer doesn't serve, exactly the files the sprite viewer's own rule
   gives for a base (`servedNames`, `sprite-viewer/src/data/roster.ts`) less any it serves, copied
   from its game data (`MBAACC_DATA` in `sprite-viewer/.env.local`, only ever read), with an
   `index.json` listing them.
3. `npm run stages` renders every stage from the game's stage files (the folder `MBAACC_STAGES`
   names in `situation-tool/.env.local`, holding `BgList.ini` and the `bg*.dat` files; only ever
   read) into `data/stages/`: per stage the picture behind the players (`bgNN.png`), the pictures
   over them where it has them (`bgNN-front.png`, `bgNN-light.png`), and a `.json` of their size
   and where stage (0, 0) falls. `npm run stages bg52 bg02` renders only those. About two minutes.

The dev server and `npm run preview` serve that folder at `/situation-tool/data/`, read-only: GET
only, and only the files above (in `data/game/`, its `index.json` and files named like a game
file: a manifest, pattern file, `.cg` or `.pal`), by a path built from what was matched, never from
the request's text; everything else is a 404. The page fetches the character list once, a move list when a
player picks a character or moon, the pictures of the stage picked, and a partner's game files
the first time a move's frame is in one.

| Command | What it does |
|---|---|
| `npm test` | unit tests: the screen's geometry, what a move draws, the move lists, the data server's refusals, the stage decoder |
| `npm run test:data` | the stage list against `BgList.ini`, the data folder against the move data, and `data/game/` against the sprite viewer's game data; each skipped when its folder isn't there |
| `npm run build` | type-check and build into `dist/`, for `/situation-tool/` on the site |

## Measured, and set by eye

Measured on a picture of the running game (stage 52, two players near each other):

- the screen shows 640 × 480 stage pixels;
- a sprite pixel is drawn as 2 stage pixels, and so are a sprite's boxes (`SPRITE_SCALE`);
- the floor sits on screen row 440, which on stage 52 is stage y 228.

Every other number is a default set by eye (`src/stages.ts`, `src/board.ts`):

- the camera centres on the two players and stops at the stage's edges. It shows one screen
  while they are near each other, and widens, up to 1.5 screens, as they move apart (it keeps
  120 pixels outside each) or one is lifted (it keeps 240 above the higher one). The floor keeps
  the same share of the way down at every width;
- a player stands no nearer than 24 pixels to the stage's edge (the walls), and the two are at
  most the widest view less 120 at each side apart (720);
- they start 180 apart, centred on the stage;
- a drag that ends within 6 pixels of the floor puts the player back on it;
- every stage but 52 takes stage 52's floor;
- a move's picture is drawn only when its scale is known (from the game frame it matched, or
  from its own pixels);
- the canvas is sized for one screen at a whole number of screen pixels to a stage pixel where
  one fits, and smaller on a narrow screen.

## What differs from the game

- **Frozen stages.** Every layer is held on its first entry: nothing on a stage moves, and its
  generated parts (fog, light beams, snow), pattern layers and falling objects are missing.
- **No parallax.** Each stage is one picture cropped flat, so far layers move as fast as the floor.
- **No stage lighting or shadows.**
- **Floors.** One floor for every stage (above). Walls come from the stage picture's edges, which
  on a few stages (04, 08, 29, 34, 57, 58) reach past the playable area, and a few show black where
  no layer covers the picture (59's top left, 02's last columns and rows).
- **Effects and projectiles** a move spawns are not drawn: only the character's own frame.
- **Draw order**: the last player moved is on top, not the game's rule.
- **Palettes**: Player 2 always gets the character's second palette.
- **The frame data's pictures** are the wiki's, scaled to the game's size, with their own
  background and boxes.

## Two .cg readers? One

A stage file holds a `.cg` block whose cells are not always 16 pixels and whose type-2 images
treat palette index 0 as clear. The sprite viewer's decoder reads both when asked with
`{ stage: true }` (`sprite-viewer/src/formats/cg.ts`); a character's `.cg` reads as it always has.

## On the deployed site

The page reads its data folder from the static data bucket (`terraform/data`), in its own folder,
`situation-tool/`; the release builds it with `VITE_SITUATION_TOOL_DATA_URL` set to that folder's
address. Its sprites come from the sprite viewer's game data at `VITE_DATA_URL`, and the partners'
game files from its own folder's `game/`.

No release uploads the data: it is uploaded by hand, and a release stops if the folder's
`index.json` isn't at its address. To upload, with `aws login` done, from `situation-tool/data/`
after `npm run moves` and `npm run stages`:

First the stage pictures and the partners' game files, which browsers may keep for a year:

```
aws s3 sync stages s3://meltysite-static-data/situation-tool/stages/ --cache-control "public, max-age=31536000, immutable"
aws s3 sync game s3://meltysite-static-data/situation-tool/game/ --cache-control "public, max-age=31536000, immutable"
```

Then the move lists, and the character list last. These change when the move data does, so
browsers keep them for five minutes:

```
aws s3 sync moves s3://meltysite-static-data/situation-tool/moves/ --delete --cache-control "public, max-age=300"
aws s3 cp index.json s3://meltysite-static-data/situation-tool/index.json --content-type application/json --cache-control "public, max-age=300"
```

A stage picture or a game file that changes keeps its name, so after replacing one, clear the
distribution's copy of the folder (`aws cloudfront create-invalidation`, path
`/situation-tool/*`); a browser that already has the old one keeps it for up to a year.
