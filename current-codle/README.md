# Current Codle

The daily game, at `/current-codle/`. Each day the page shows one still of a move's boxes, with
no sprite, and the player guesses the moon, the character and the move, typed as for the frame
data bot. Each part comes back green or red; the move is yellow when it is partly right: its
first step fits the answer's first step, or its last button fits the answer's last button
whatever the directions (5B against 2B), and the yellow cell shows that part where the check or
cross would be ("236A", "B", or both: "236A, A"). The last button is the one typed; only a guess
typed by a name with no last button the rule can read (`2BB` ends in two capitals together) is
read from the input the name stands for, and
not at all when it stands for several that disagree. When several moves are the answer (below), a
guess that is none of them is marked against the one it is closest to, so `j.A` is green when
Kohaku's `j.A` is one of them, though the move shown at the end is the Maids' `Kj.A`. A day takes up to 10 guesses: from the 5th
the player can give up and see the answer, and after the 10th it is shown. Plain TypeScript with
the site's shared sidebar mounted on its page, like the sprite viewer.

## How a day gets its answer

Nothing is picked when the page runs. Every answer is put in a queue ahead of time, and the page
counts.

- **An answer is a group of moves** whose stills have the same attack boxes (Akiha's and V. Akiha's
  Crescent and Half 5B are one answer). A guess naming any move of the group is right,
  including a move of the group that is never an answer itself.
- **The queue** lists every answer in the order it is played. An answer's place in it is its
  **puzzle number**.
- **The page** counts the days since the launch day (`LAUNCH` in `src/daily.ts`; puzzle #1 is
  that day) to the player's own date, the date on their device in its time zone, and fetches
  that number's answer file, so the move changes at each player's own midnight, as Wordle's
  does. It fetches two files in all: the day's answer (about half a kilobyte, 2.5 KB at most)
  and the valid guesses (62 KB). A page left open past midnight keeps the day it loaded with
  until it is reloaded.
- **A pass** plays every group once, so no move comes up twice in a pass, alone or with its
  group. When every group has been played the next pass begins, in a different order. With 662 groups a pass is 662 days.
- **What a day on the player's own calendar costs:** the same move is live somewhere in the
  world for about 50 hours rather than 24 (from midnight at UTC+14 to midnight at UTC-12), so a
  player ahead can tell the answer to one behind. A player's day is at most one ahead of the UTC
  date or one behind it; the build and the stats service count in UTC and allow for that.
- **The view**: every answer shares one view, the bounds of every box of every move that
  can be an answer (and the character's feet). The still shows part of it, at one of five zoom
  levels (`ZOOMS` in `src/stage.ts`: the whole view, then 1.5, 2, 2.5 and 3 times that), centred
  on the day's boxes and kept inside the view. A still opens at 2, so sizes compare from day to
  day; boxes too large for that open at the closest lower level that shows them whole. The two
  zoom buttons in the still's corner step through the levels; a phone has none.

## The move data

`npm run match` builds the move data: one file holding every move of every character and moon in
the frame data, each with its still (the boxes of the frame its frame data image shows), whether
it can be an answer, the look-alike groups, and every move name a guess can use. Beside it, the
record of what is omitted.

1. `npm run match:images` downloads each image the frame data names (the full-size original of
   its thumbnail) into `match-report/images/<h>/<hh>/<name>`, the wiki's own folders, so two
   images with the same name never share a file. Only `https://mizuumi.wiki/images/…png`
   addresses, one request at a time, 2 seconds apart, under a plain client name, redirects
   refused, at most 8 MB a file and 16 million pixels an image. Every request is logged in
   `match-report/images/requests.jsonl`. Three failures in a row stop it; running it again
   carries on, and asks for nothing already kept or already answered 404. Once: the images are
   kept, and nothing else downloads them.
2. `npm run match` reads the boxes off each image and finds the frames of the game's data whose
   boxes match (`scripts/image-boxes.ts`, `scripts/frame-match.ts`). It makes no request. The
   game's files are decoded by the sprite viewer's own decoders (`sprite-viewer/src/formats/`,
   `sprite-viewer/src/data/roster.ts`), used where they are, and only ever read. A box's border
   is read as a straight line one pixel wide in a box colour; a part of the sprite in a box colour
   is two pixels wide or more (the sprite is drawn at the boxes' scale) and is not read as border,
   however straight (Riesbyfe's shield is the collision box's grey). What that rule can't tell
   apart: two borders of one colour in neighbouring rows or columns (two boxes drawn touching)
   look like such a part, so a line lying wholly beside the other is dropped (no answer depends on
   it), and a straight edge of the sprite that carries on a border's line is kept with it. It runs
   twice: once to measure which colour each game slot is drawn in, per colour scheme, then again
   with that measured rule. A frame matches when at most 2% of the border disagrees. A match in
   doubt (over 1.5%, or a frame with other boxes within 4%) is not used, and neither is an image
   drawn in two colour schemes: read in one, it is read only in part.
   - **Two drawings: on the lines, and one pixel in.** Most images draw every box on the frame's
     own lines. Some draw the attack boxes one image pixel in at the top and the right, and every
     other box on its lines. Checked against each matched still's image pixels, each side of
     each box: on the 88 images matched one pixel in (155 moves,
     13 characters, Hime's among them) all 298 attack boxes lie exactly so, and every hurt and
     collision box on its lines; on the 722 images matched on the lines, no side of any box is one
     pixel off. When no frame matches an image on the lines, the frames are drawn one pixel in
     and tried again, by the same lines (2%; in doubt over 1.5% or with another frame within 4%,
     the frame drawn on the lines counting as another); never at 1 image pixel per game pixel,
     where a box one pixel in would be another box. The still is the frame's own boxes either way.
3. It writes the move data, `CODLE_MOVE_DATA`: every move, its still the matched frame's boxes the
   image shows, and its own frame data entry's names and image (an input listed twice in one file
   gets `#2`, `#3` on its id, and keeps its own picture), and the game frame the situation tool
   draws for it (`sprite`: the file base, the pattern and the frame; `situation-tool/`): for a move
   that matched, the frame it matched, else one the loose rules give (below). The game reads no
   part of it: a move that matched no frame has no boxes and is never an answer, whatever its
   `sprite`. A move **can be an answer** when it
   matched, its still shows at least one hurt box (green, slots 1 to 8) and at least one attack
   box (red, slots 25 to 32), a guess can name it, and it is not omitted by ruling (below). Two moves **look
   alike** when the attack boxes on their stills are the same colour, size and place; they are
   one answer. The rules for all of this are `scripts/match-rules.ts` and `scripts/moves.ts`.
4. Beside it, `<name>-omitted.json` (`move-data-omitted.json`): every move that is never an
   answer, with one reason from a fixed list ("no red box on the image", "no green box on the
   image", and so on); a reason says only what was computed, and where no cause was shown it says
   "why is not established". Every move stays a valid guess.
5. And `match-report/`: `index.html`, a page per character and moon (each row says which drawing
   it was judged in, and for a move that didn't match, its closest fit in whichever drawing came
   closer), and `omitted.html`; and `sprites.html`, the loose rules' frames: per rule and per
   character and moon the counts, and a page per character and moon (`<character>-<moon>-sprites.html`)
   with each frame given drawn as the situation tool draws it (its sprite at the game's scale, its
   boxes over it, from `match-report/sprites/`) beside the move's image, the rule and its misfit,
   and at the foot the moves left on the wiki picture and why. Serve that folder's root with any
   static file server to read them (`python -m http.server` in it).

**The loose rules** (`scripts/loose-sprites.ts`): the situation tool needs a sprite of the move at
the game's scale, not the exact frame the wiki drew, so a move whose image matched no frame is
given one by the first of these that gives a frame whose sprite draws, each measured against the
exact matches (the numbers are in that file):

1. **normal**: a plain normal (5A to 2C, j.A to j.C) at the pattern every character holds it in,
   unless an exact match of the character's same input sits elsewhere;
2. **command file**: the pattern the game's command file (`<base>_<moon index>_c.txt`) starts for
   the input, on the ground or in the air, the metered line of several;
   for both, the frame is the image's own where an image rule picked one in that pattern, else
   the first frame the pattern plays with an attack box whose sprite draws, and with none (a move
   whose attack is on what it throws) the middle one of the frames that draw;
3. **held back**: the matcher's pick for a match in doubt, or of frames with different boxes;
4. **nearest**: the nearest frame, when its misfit is under 13%;
5. **other moon**: the pattern of an exact match of the same input in another moon;
6. **pieces**: for an image of several frames at once, the piece that is the character (a hurt
   box, a close fit, the most hurt box area).

Never the standing pattern 0. A move none of them gives a frame keeps the wiki picture.

**A picture's measure** (`picture`, `picturePlace` in the same file): the situation tool draws a
move's image, and for that the match writes the image's scale (image pixels to a game pixel),
the image pixel the character's origin is at, and the part of the image to draw. The scale is
the best the match has:

1. the scale and place of the frame the image matched, matched in doubt, or came nearest under
   13%;
2. for an image of several frames, those of a piece with a hurt box. Such an image can be several
   moments of the move side by side, or in rows; the measure then carries a `crop` to one moment
   (halfway to the pieces with a hurt box on either side, and to the next ones in its column),
   the first that shows an attack box;
3. else, for a sprite cut out on a see-through background, the scale the image's own pixels say
   (`scripts/image-scale.ts`: enlarged pixel art keeps a grid, read tile by tile), with the
   character taken to stand at the image's bottom centre. A screenshot is never drawn: on a
   stage it would bring its own background;
4. else none: the tool doesn't draw an image whose scale isn't known.

The floor is put at the lowest box foot of the moment when a box reaches below the character's
origin, so a character caught in the air stays in the air and nothing is drawn under the floor.

**Omitted by ruling.** `scripts/omitted-by-ruling.ts` lists moves that are never an
answer, each with the other character's omitted move it is tied to and the kind of tie: moves
whose still a frame in another character's files draws exactly, where that character has an
omitted move tied to the same frame, so a player naming that move would be marked wrong. It is a
record of a ruling: no matching rule reads it. A listed move keeps its boxes, stays a valid guess
and stays in its look-alike group; its reason is "omitted by ruling: …", after the reasons the
match computes. The run stops, writing nothing, if a listed id is not in the data or did not
match, or if an answer left shows the same still (hurt and attack boxes) as a listed move, with a
line naming both ids.

Which game files belong to which frame data character: `site-shared/characters.ts`, read and
never edited here, and for the three teams it doesn't name, `scripts/game-bases.ts`.

The move data is derived from the game's files and the wiki's images, so it is never in git.
Name the three paths in `current-codle/.env.local` (git-ignored); a relative path is read from
this folder:

```
MBAACC_DATA=C:\path\to\the game's extracted data folder (the sprite viewer's MBAACC_DATA)
CODLE_FRAME_DATA=C:\path\to\mizuumi-frame-data-scraper\data
CODLE_MOVE_DATA=C:\path\to\meltysite\current-codle\move-data.json
```

`move-data.json`, `move-data-omitted.json` and `match-report/` are git-ignored. The match refuses
to write the move data inside the game's folder, the scraper's folder or the data folder (which
is served to players). A setting that is missing or wrong stops it with a line saying which,
before anything is read; nothing is written.

## The data folder

`npm run answers` builds the folder the page reads, from the move data (above). It only reads the
move data, and never runs the match:

| File | What | Read by |
|---|---|---|
| `answers/<number>.json` | one puzzle's answer: its number, the group's moves, the still's boxes, the view | the page, one per day |
| `guesses.json` | the valid guesses: every move name the frame data has, by character and moon | the page |
| `queue.json` | the record: the launch day, which number plays which moves, and the SHA-256 of every file above, one answer per line | the build and the check only |

The answer files hold the game's boxes, so the folder is **never in git**. Name both paths in
`current-codle/.env.local` (git-ignored):

```
CODLE_MOVE_DATA=C:\path\to\meltysite\current-codle\move-data.json
CODLE_DATA=C:\path\to\meltysite\current-codle\data
```

**Running it again** (after the move data changes, or to reach further ahead):

- Answers already played, and the next 7 days', are kept exactly as recorded. Their files are
  never rewritten, and each must still match its checksum in the record: if one is missing or
  changed, the build stops and writes nothing (restore the file from a copy). So a rebuilt
  folder can be uploaded any time in the following week without a day's answer changing under
  players. The build counts "today" in UTC (`scripts/build-answers.ts`, `scripts/folder.ts`);
  a player's own date is at most one day ahead of it (UTC+14), so the answer they play is always
  one of these kept ones: the 7 days' lead covers it with 6 to spare.
- Everything after that is rebuilt from the move data. A group that has never been played comes
  before any repeat. The other upcoming groups keep their order.
- The queue always reaches at least five years past today, in whole passes, so the game doesn't
  run out if nobody rebuilds for a long time.
- A file that already holds the same text is left alone, so an upload only sends what changed.
- The same record, move data and day always give the same queue: the order comes from a hash of
  each group's id and the pass, not from a random number.

**The launch day** is 2026-12-05 (`LAUNCH`). The record holds that day: a build with a
different `LAUNCH` stops, because changing it would renumber days already played.

**Checking it is intact:** `npm run answers:check` checks the folder against the record: every
answer there, byte for byte the file that was built; the valid guesses likewise; the launch day
the code's; and at least 90 days of answers left. `npm run answers:check -- <url>` checks a
served copy the same way, one request per file (for example the live site's
`/current-codle/data`). It exits 1 and lists what is wrong.

| Where | How the page gets the folder |
|---|---|
| `npm run dev` (repo root, or here) | the dev server answers `<base>data/` from `CODLE_DATA`, read in place on every request, read-only: the answer files and `guesses.json` only; anything else under `<base>data/` is a 404, and with `CODLE_DATA` unset all of it is, so a folder at `current-codle/data/` is not served there as the dev server's own files (`vite.config.ts`) |
| `npm run preview` (repo root) | the preview answers `/current-codle/data/` from `CODLE_DATA` the same way; the folder is not in `dist/`, so with `CODLE_DATA` unset nothing is there |
| the deployed site | the page fetches the `current-codle/` folder of the static data bucket, at the address the release builds in (`VITE_CODLE_DATA_URL`); see "On the deployed site" below |

The built page fetches `data/` under its own base unless `VITE_CODLE_DATA_URL` was set when
building; the release sets it to the static data bucket's address. If the day's answer file or the valid guesses can't be loaded, or
don't read as what they should be, the page says so in a notice and nothing else runs. Before
the launch day it says when the game starts.

### The data pipeline

By hand, on purpose: the data changes rarely, so no release or pipeline ever
builds or uploads it. Five steps, each one a command someone chooses to run; the first is done
once:

| Step | Command | What it guards |
|---|---|---|
| 1. Images | `npm run match:images` | once; wiki PNGs only, one request at a time, size caps, every request logged; asks for nothing already kept |
| 2. Move data | `npm run match` | about 25 minutes, no request; reads the game's files and the images, never writes them; settings checked before anything is read; never writes into the game's, the scraper's or the data folder; stops, writing nothing, if the moves omitted by ruling don't hold |
| 3. Build | `npm run answers` | keeps every played answer and the next week's; stops if one was changed or lost |
| 4. Check | `npm run answers:check` | the folder matches its record, file by file |
| 5. Upload | `npm run answers:upload`, then `npm run answers:upload -- --go` | checks the folder first and sends nothing unless it is intact; copies the record and the move data to the private bucket, then sends the answers to the served one; the first form is a dry run |

A new match run can change which moves are answers (the frame data, the images or the rules
changed). Build after it: answers already played and the next week's stay as recorded; the rest
of the queue is rebuilt from the new move data.

Then, a few minutes later, `npm run answers:check -- <the URL the folder is served at>` proves
the live copy is the one that was built.

The upload needs the AWS CLI, `aws login`, and in `.env.local`:

```
CODLE_UPLOAD_TO=s3://<the served bucket>/<folder>
CODLE_PRIVATE_TO=s3://<the bucket that is never served>/<folder>
CODLE_DISTRIBUTION=<the CloudFront distribution in front of the served bucket; optional>
```

The **Data Bucket** workflow's summary prints all three (below).

What the upload does and never does:

- **First, the files that are never served** go to `CODLE_PRIVATE_TO`: the record
  (`queue.json`), the move data (`CODLE_MOVE_DATA`) and the record of what is omitted beside
  it. They are what the answers are built from. If one is missing,
  or this copy fails, nothing is sent anywhere.
- **Then the files the page reads** go to `CODLE_UPLOAD_TO`: the answer files and
  `guesses.json`, and only those that differ from what is in the bucket. The record is never
  sent there: that bucket is served to players, and the record lists every upcoming answer.
- `CODLE_PRIVATE_TO` must name another bucket than `CODLE_UPLOAD_TO`, or the upload stops.
- It never deletes anything from either bucket, and refuses a destination that is a bucket's
  root. Both buckets keep old versions, so a file replaced by mistake can be brought back.
- With `CODLE_DISTRIBUTION` set, it clears CloudFront's cache of the folder after a real upload.
  Without it CloudFront keeps its copies for up to an hour (the hosting module's default).

### On the deployed site

The data lives apart from the site, in two buckets (`terraform/data`):

| Bucket | Folder | Holds | Served |
|---|---|---|---|
| `meltysite-static-data` | `current-codle/` | the answer files and `guesses.json` | at the bucket's own CloudFront address |
| `meltysite-private-data` | `current-codle/` | `queue.json`, the move data and its record of what is omitted | never: the bucket has no distribution and no bucket policy |

No release uploads to either or deletes from either, and both keep old versions of every
file. The sprite viewer's data sits beside the game's in the served bucket, in a folder of its
own.

- **The buckets** are made by the **Data Bucket** workflow (`.github/workflows/data.yml`, run
  by hand from the Actions tab). Every release applies the same stack, which then changes
  nothing. The run's summary prints the address the page reads from, and the values for
  `CODLE_UPLOAD_TO`, `CODLE_PRIVATE_TO` and `CODLE_DISTRIBUTION`.
- **The page** is built with `VITE_CODLE_DATA_URL` set to that address; the release stops if
  it has none, and stops if `guesses.json` is not at it. The address is not the site's, so the bucket's distribution sends a CORS header
  for the origins in `ALLOWED_ORIGINS` (`.github/deployment.env`). Without that header a
  browser refuses the fetch, the page says "Couldn't load this game." and the console says which
  file it couldn't reach.
- **Until the folder is uploaded** no release goes through. So, the first time: run
  **Data Bucket**, upload (step 5 above), check the hosted copy, then release.
- **Everything in the served bucket is readable at its address.** The record, `queue.json`,
  must never be put in it.
- **If this PC's copy is lost,** bring the three files back with your AWS login, into the
  places `.env.local` names, then run `npm run answers:check`:

  ```
  aws s3 cp s3://meltysite-private-data/current-codle/queue.json <CODLE_DATA>queue.json
  aws s3 cp s3://meltysite-private-data/current-codle/move-data.json <CODLE_MOVE_DATA>
  aws s3 sync s3://meltysite-static-data/current-codle/ <CODLE_DATA>
  ```

Two things to know once it is there:

- Answer files for future days are still fetchable by anyone who works out the URL
  (`answers/<tomorrow's number>.json`), as with Wordle's, because every file is uploaded ahead
  of time. The page gives no way to reach them, and the record that lists them is not uploaded.
  Closing that too needs something in front of the files that knows the date.
- Played answers are never rewritten, and the 7-day lead is there so an upcoming one has time
  to be replaced and its cached copy to expire.

## Commands

From this folder, or with `--workspace current-codle` from the repo root.

| Command | What it does |
|---|---|
| `npm run dev` | this page alone, at `/` (the whole site: `npm run dev` at the repo root) |
| `npm run match:images` | downloads the frame data images `npm run match` reads, once, into `match-report/images/` (above). Node 22.18 or later. |
| `npm run match` | for every move of every character and moon, finds the frame of the game's data whose boxes match the move's frame data image; writes the move data, the record of what is omitted, and the report pages (above). Makes no request. Node 22.18 or later. |
| `npm run answers` | builds the data folder from the move data (above). Node 22.18 or later. |
| `npm run answers:check` | checks the data folder, or a served copy of it, against the record (above) |
| `npm run answers:upload` | a dry run of the upload; `-- --go` sends it (above). Run by hand only. |
| `npm test` | the unit tests, on hand-written move data (`test/helpers/fixture.ts`) and made-up pictures and entries: grading, saving, the guess cap, the stats, the puzzle number, the queue and the view, building and checking the folder, the upload's commands, the files' checks and the data middleware; which frames of a pattern a player sees, the look-alike groups, the frame data's names and image addresses; and for `npm run match`, reading a PNG (and its size caps), reading box borders from pixels (and not a sprite in a border's colour; what it does with two boxes drawn touching), scoring a frame against them (a missing, extra or wrong-colour box fails), the slot rule, the frame shown for a tie, pieces scored both ways, what an image comes to (one frame, in doubt, read only in part at the 100-pixel line, different boxes, several frames, more frames, why not established; drawn one pixel in: a match, in doubt by a frame drawn on the lines or by one with other boxes, different boxes fit, never at 1 image pixel per game pixel; the closest fit in either drawing), the boxes a still shows, whether a guess can name a move, what can be an answer (a hurt box and an attack box), each reason, the moves omitted by ruling (their reason and the checks that stop the run), and each move's id and own entry; the loose rules (the command files, the normals, which frame of a pattern, what the image matching held, their order); and the download's address filter, file names and size cap. Part of `npm run check`. |
| `npm run test:data` | what must hold for the real move data and the queue built from it (needs `CODLE_MOVE_DATA`): the counts, move names for every character a guess can name, a hurt box and an attack box on every answer, no move omitted by ruling among the answers, an answer for each of the 31 characters, the last button of every answer's input but the five named, and two passes of answer files that show only answers' stills; and every `sprite`, against the game's files: one of the character's bases, and a frame whose sprite draws (needs `MBAACC_DATA` too). Not part of `npm run check`: CI doesn't have the file. |
| `npm run typecheck` | type-checks `src/`, `test/`, `scripts/` and `vite.config.ts` |
| `npm run build` | builds for `/current-codle/` |

## Trying things

- `?day=YYYY-MM-DD` plays that day's puzzle. On the live site and in `npm run preview` it
  takes a past day only, from the launch day to the player's yesterday: that is the archive
  (below). A day ahead, or anything else, is refused with a notice and today is played, so players can't go to days not yet
  played. On the dev server it takes any real date, for testing. The day is otherwise the
  player's date today, on their device's clock and in its time zone.
- **The archive**: the small calendar button after the puzzle's number opens a calendar
  (`src/calendar.ts`), a month at a time. The days from launch to today can be picked and every
  other day is greyed out; the page goes to the day picked, and picking today comes back from a
  past day. A line at its foot says when puzzle #1 was.
  A past day played this way
  is kept in the browser like any day, adds nothing to the player's stats or streak, and sends
  nothing to the stats across players.
- `?today=YYYY-MM-DD`, **on the dev server only**, makes the page take that date as today: its
  game and the days its archive offers. `?today=2026-12-06&day=2026-12-05` plays the launch day
  from the archive, as it will be the day after. The built page has no such code.
- Guesses are kept per day in the browser's localStorage (`current-codle:<day>`); clear site data
  to replay a day.

## Stats

The player's own, as Wordle keeps them: played, solved %, streak, best streak, and how many
guesses each solve took (1 to 10). They show under the result once a day is over. They are kept
in this browser only (`current-codle:stats`: puzzle number → guesses it was solved in, or 0), so
there is no account and no server, and clearing site data clears them. A day played by `?day=` (a
past day from the archive, or any day on the dev server) shows them but adds nothing to them.

**Across players**, under the player's own: how many players have finished this puzzle, the share
who solved it, the average guesses among those who solved, and the spread of guesses as bars with
the player's own bar marked. One row per puzzle number on the site's API
(`/current-codle-stats`, in `frame-data/api/`; its own DynamoDB table): `finished`, `solved`,
`gave up`, `ran out`, and `solved in 1` to `solved in 10`. Nothing about any player is kept.

- **When the player finishes** (solves, gives up, or runs out of guesses), the result is saved in
  the browser first, as above; then the page sends the puzzle number, how they finished and the
  guess count, once, and shows the row the endpoint answers with.
- **When a player who has finished opens the page**, it reads the puzzle's row (up to about a
  minute old) and shows it the same way.
- **Once per puzzle per browser**: a send that was counted is remembered
  (`current-codle:tally-sent`) and never repeated, on a reload or in a second tab. A send that
  has started is recorded first, with its time (`current-codle:tally-sending`); for 10 seconds
  (`SENDING_HOLD_MS` in `src/tally-client.ts`, past the 3-second limit) no other tab or reload
  sends for that puzzle, and shows nothing from the service. A send that failed is kept
  (`current-codle:tally-pending`) and tried again on the next load (a send whose page was closed
  before it was answered: on the next load after those 10 seconds), only while the endpoint
  still takes that puzzle (today's or yesterday's on the player's calendar: the endpoint takes
  from two behind the UTC date's puzzle number to one ahead of it, so players from UTC-12 to
  UTC+14 all fit); after that it is dropped. A browser that can't record a send (no storage,
  or storage full) sends nothing: a count that can't be kept to once isn't sent. A device whose
  clock is wrong by more than that gets the endpoint's refusal: nothing from the service is
  shown, and the game plays as before.
- **Nothing is scheduled and the game never waits on it.** No request is made before the player
  has finished, and none for a day played by `?day=`. Each request gives up after 3 seconds; if
  it fails, is slow, answers with something that doesn't add up, or no address is configured,
  nothing from it is shown, no error is shown, and the game and the player's own stats are
  exactly as they would be without it.
- The address is `VITE_CURRENT_CODLE_STATS_URL` at build time (the release sets it from
  Terraform's `current_codle_stats_url`), else `/api/current-codle-stats`, which the root
  `npm run dev` and `npm run preview` send to the local API.

### Known limits

Nothing ties a send to a player, on purpose: no accounts, nothing kept about a player. So the
counts are what real players sent plus whatever anyone else chooses to send. The endpoint refuses
anything the game can't produce, and that is all it can check.

- **Made-up sends are counted.** Anyone can send a finished game the page could have sent, from
  a script, for any puzzle the window takes (four numbers at a time), and it counts like a real
  one.
- **Replaying after clearing site data counts twice** (so does a private window): the browser
  no longer knows it was counted.
- **A flood delays real players' sends.** Past the rate limit, every caller is answered `429`,
  real players included: their page shows nothing from the service, and their send is tried
  again on their next load while the puzzle is still taken.

What bounds them: the window (a puzzle's row takes sends from two behind the UTC date's number to
one ahead, so from the UTC day before its day to the UTC day two after it, then never changes:
every player's today and yesterday, and a little more, since it takes the number one ahead before
anyone has reached it and the oldest after it is nobody's yesterday);
the rate limit on the stats routes (5 a second, bursts of 10, shared by every caller; see "What
anonymous traffic can cost" in `frame-data/README.md`); and the table's deletion protection
and point-in-time recovery, so the table can't be deleted by mistake and its counts can be
restored to an earlier moment, by hand in AWS.

If it ever matters, the next step is a per-browser id: a random id the page keeps and sends with
each result, counted once per puzzle by the endpoint. It would stop repeats from one browser; it
would not stop a script that makes up a new id each time.

### See the stats count on this PC

No AWS needed: the local API keeps the counters in `frame-data/api/dev/current-codle-stats.local`.

1. Have the data folder built and `CODLE_DATA` set (see "The data folder" above).
2. At the repo root, run `npm run dev` and open `http://127.0.0.1:5200/current-codle/`. (Or
   `npm run build`, then `npm run preview` and `http://127.0.0.1:5189/current-codle/`.)
3. Play today's puzzle to the end: solve it, give up after 5 guesses, or use all 10. Under
   "Your stats", a section "Stats for all players" shows 1 player.
4. Reload: the same row is read again, not counted again (still 1).
5. To count another player, clear this site's data in the browser (or open a private window)
   and play again: it shows 2.
6. To start the counts again, stop the server, then at the repo root:

   ```powershell
   Remove-Item frame-data\api\dev\current-codle-stats.local
   ```

A day played by `?day=` never sends, so play today's.

**To see the game with the service down**, point the page at an address nothing answers.
(Stopping the local API doesn't do it: `npm run dev` stops as a whole when its API stops.) In
PowerShell, at the repo root:

```powershell
$env:VITE_CURRENT_CODLE_STATS_URL = 'http://127.0.0.1:9/x'
npm run dev
```

Play today's puzzle to the end: the result and your own stats show as before, with nothing from
the service. The rest of the site uses the local API as usual. Stop the server with Ctrl+C, then
clear the variable, so the next `npm run dev` or `npm run build` in that window counts again (it
lasts only in that window):

```powershell
Remove-Item Env:VITE_CURRENT_CODLE_STATS_URL
```

## What's where

- `src/bot.ts`: what the game takes from the frame data bot: its 31 characters under its names,
  and how it reads and matches a typed move. The game keeps this list of its own; it is not
  `site-shared/characters.ts`. If the bot's names or matching change, this file needs the same
  change.
- `src/steps.ts`: a move read as steps, and its last button (what makes a guess yellow).
- `src/guess.ts`: a guess and how it is graded against an answer.
- `src/game.ts`: one day's state, the guess cap, saving, and the share text.
- `src/stats.ts`: the player's own stats.
- `src/tally.ts`: the stats across players: what a send and a puzzle's row are, the checks both
  must pass, and which puzzles take results. The stats endpoint (`frame-data/api/`) is built from
  this file and `src/daily.ts` too. `src/tally-client.ts`: the page's send and read, the
  3-second limit, and what the browser remembers about them.
- `src/limits.ts`: the two limits (Give up after 5, at most 10 guesses), in a file of their own
  so the endpoint takes them without the rest of the game; `src/game.ts` passes them on.
- `src/daily.ts`: the launch day, which day it is, and the day's puzzle number.
- `src/data.ts`: the answer file's and the valid guesses' shapes, the data folder's file names,
  where they are fetched, and the checks they must pass.
- `src/stage.ts`: draws the still, and holds the slot rule (a slot's colour: `category`, hurt and
  attack) that `npm run match` compares and counts by too.
- `src/main.ts`: the page. `src/site.ts`: the site's CSS and sidebar.
- `scripts/match.ts` runs `npm run match`: it reads the files, runs the match twice, applies the
  ruling, and writes the move data, the omitted record and the report pages.
  `scripts/image-boxes.ts` reads box borders and boxes from a frame data image's pixels;
  `scripts/frame-match.ts` places a frame's boxes on the image, scores them, and holds the colour
  schemes, the two drawings and which colour the wiki draws each slot in;
  `scripts/match-rules.ts` decides what an image comes to, the boxes its still shows, whether a
  guess can name it, what can be an answer, the reason a move is omitted, the checks on the
  moves omitted by ruling, and each move's id and own entry; `scripts/omitted-by-ruling.ts` is
  the list of moves omitted by ruling; `scripts/loose-sprites.ts` holds the loose rules; `scripts/moves.ts` holds the move data's shape and its
  check, the frames of a pattern a player sees, the look-alike groups, and the frame data's names
  and image addresses; `scripts/game-files.ts` reads the game's files (through
  `sprite-viewer/scripts/node-imports.ts`, which lets Node load the viewer's decoders) and the
  frame data's;
  `scripts/walk.ts` reads the tags of the game's pattern files that the sprite viewer's decoder
  steps over (whether a pattern goes on after a frame); `scripts/png.ts` reads the PNG;
  `scripts/game-bases.ts` says which game files are which character.
  `scripts/fetch-images.ts` runs `npm run match:images`; `scripts/wiki-images.ts` holds what it
  may fetch and where it keeps it.
- `scripts/queue.ts`: the queue: the answer groups, the order of play, the view, what a rebuild
  keeps, and the check. `scripts/build-answers.ts` and `scripts/check-answers.ts` run them.
  `scripts/upload.ts`: the upload's AWS CLI commands; `scripts/upload-answers.ts` runs them.
- `scripts/folder.ts` reads the settings in `.env.local` for every script, the dev server and the
  preview, and the move data and the record for the build, the check and the upload.
