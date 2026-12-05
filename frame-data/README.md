# Frame data page

The site's read-only **Frame data** tool. It shows every move for every MBAACC
character and moon: hitbox image, first active, active, recovery, frame advantage,
proration, guard, invuln, and any other field the data has except alt inputs (`alts`, other
ways of writing a move's input), which only the move search uses. It reads whatever is in
the `MBAACC-Frame-Data` DynamoDB table and never writes to it.

The same Lambda also serves Current Codle's stats across players (`/current-codle-stats`,
"Current Codle's stats endpoint" below). That is the only thing it writes: counters in that
game's own table, nothing else, and never the frame data table.

Editing stays in the scraper repo's local viewer (`mizuumi-frame-data-scraper/viewer`)
and its *Push to DynamoDB* workflow. This page only displays what that pushed.

```
frame-data/
  web/            the page: Vite + React + TypeScript, built to static files (web/dist/)
  api/src/        one Lambda, two endpoints: /frame-data (this page), read-only, which Scans
                  its table and returns JSON; and /current-codle-stats (Current Codle), which
                  adds to and reads that game's counters
  api/dev/        local server that runs the same handlers on your machine (the stats in a
                  local file)
  api/build.mjs   bundles the Lambda to api/dist/index.mjs
  shared/         the response type, used by both sides
  tests/          vitest: handler and display helpers
```

The site sidebar, the colour and font tokens, the site name and the font links are not
here: they come from `../site-shared/` (see the repo's `README.md`).

## Run it locally

Needs Node 22 or newer. This package is an npm workspace of the repo, so dependencies
install once at the repo root (one `package-lock.json` there, none here).

```sh
npm install            # once, at the repo root (meltysite/)
cd frame-data
npm start              # API on 127.0.0.1:5185, page on http://127.0.0.1:5184
```

`npm start` runs in **fixture mode**: no AWS, no network. The API reads every `.json`
file under `../../mizuumi-frame-data-scraper/data` (the scraper repo's copy of the table,
minus `content_hash`) through the same paginated Scan code the Lambda uses. Point it
somewhere else with `FRAME_DATA_FIXTURE_DIR` (relative to `frame-data/`, or absolute).

**Against the real table** (read-only, with your own AWS credentials):

```sh
AWS_PROFILE=your-profile npm run start:dynamodb    # or leave AWS_PROFILE unset for the default profile
```

This is a Scan of the whole table on every page load (the dev server doesn't cache),
so don't leave it running against production. If your profile uses SSO or `aws login`,
sign in first; an expired session shows up as the page's "couldn't load" state, with the
real reason in the API's terminal.

## The page

- The top bar reads: **character · moon · search** (2026-11-25: the visible "Frame data" title
  is gone, since the sidebar already marks the page; the page's heading is still there for
  screen readers). Above 720px its controls are the tools' compact height, 30px
  (`--tool-control-h` in `site-shared/site.css`), the same as the sprite viewer's bar; at
  720px and under, where the page is used by touch, they keep the 44px phone height.
  Above 720px the bar is always one row (2026-11-25): where room runs short, the empty space
  goes first, then the search box narrows, down to a floor that still shows a typed input like
  `63214c` whole with the browser's clear button (about 99px in the page font; the floor is
  set in `ch` and `em`, so it follows the font in use). The character field (wide enough for
  "Akiha Tohno (Seifuku)") and the moons keep their size. Where the box is narrower than its
  placeholder, the placeholder is cut off at the box's padding. From an 839px window (with a
  page scrollbar) every control has the width it had before. At 720px and under the bar wraps
  as before. The bar is as tall as its contents; it publishes that height as `--toolbar-h`,
  which only the "Skip to moves" target reads, so the moves land just below the bar.
  **Character**: a field you can type in, and the only way to pick a character. Focus or
  click it (or press its arrow) to open the whole list, alphabetical by the name shown; type to
  narrow it to characters whose name shown, wiki name or short name contains what you typed
  (case and spaces ignored, those with a name that starts with it first);
  Up and Down move, Enter picks, Escape closes and puts the current name back. It is the
  shared combobox in `site-shared/combobox/`. **Moon**: a moon icon plus its letter, C
  (Crescent), F (Full), H (Half); the full name is each button's accessible name and tooltip. **Search**: filters
  this moon's moves by input or alt input (the cards don't show alt inputs), ignoring case
  and spaces (`5[b]`, `j.236c`).
  Escape clears it.
- The URL holds the view, so links can be shared: `?char=akiha&moon=crescent&q=236`.
  `char` accepts, in any case: any alias from `web/src/characters.ts` (`arc`, `arcueid`,
  `nero`, `nrvnqsr`, ...), the full wiki name as stored (`Hisui_%26_Kohaku`) or decoded
  (`Hisui_&_Kohaku`), or the wiki name with spaces (`Hisui & Kohaku`), never the name shown
  from the character list, so a rename doesn't change what a link opens. The page then rewrites the URL
  to the canonical short name (the first alias, e.g. `maids`). An unknown character or moon
  falls back to the first one, and the URL is corrected the same way.
  Back and forward move between views.
- Every card lists the same fields in the same order. A field the move lacks, or that is
  empty, shows a muted dash.
- Hitbox images load straight from the Mizuumi wiki (lazily, with no referrer sent). A stored
  address on the wiki's old host, `wiki.gbl.gg`, is requested from `mizuumi.wiki` instead,
  same path, skipping the old host's redirect (`imageUrl` in `web/src/model.ts`). If a picture
  fails, it is tried twice more, after 1 s and then 2 s, showing "Loading image…" meanwhile;
  if the last try fails too, the card says so and links to it (`HITBOX_RETRY_WAITS_MS`,
  same file). An `image` value that isn't an http(s) address
  is shown as text in the image box (never loaded or linked), so bad data is visible.
- Keyboard: a "Skip to moves" link comes first, the character field is an ARIA combobox,
  the moons are a radio group (arrow keys), and every control has a label.

**Character names** come from the site's one hand-edited list,
[`site-shared/characters.ts`](../site-shared/characters.ts), which the sprite viewer reads too:
a line whose `frameData` is a character's `character_name` (as the table stores it) gives the
name the field, the heading and the page title show, and the field sorts by. A character no
line names (today the three teams) shows the wiki's name, `Hisui_%26_Kohaku` as
"Hisui & Kohaku". The wiki link always uses the stored `character_name`.

**Short names** (`akiha`, `maids`, `neco-mech`...) live in `web/src/characters.ts`, a
copy of `CHAR_MAPPINGS` from `mizuumi-frame-data-scraper/src/data/mizuumi.py`. Every alias
is accepted in URLs; the first alias for each wiki name is the one the page writes. When
that file changes, copy the pairs over in the same order. `npm test` checks the copy
against the Python file (`tests/charMappings.test.ts`); it skips, saying so, when the
scraper repo isn't checked out next to `meltysite/`, and `CHAR_MAPPINGS_FILE=<path>` points
it at another copy. A character missing from the copy still shows up; its URL just uses
the full wiki name.

**Moon icons** are in `web/src/assets/moons/` (`crescent.png`, `full.png`, `half.png`), the
owner's icons (the same files as the sprite viewer's `public/moons/`), wired through one
map, `web/src/moonIcons.ts`. To change one, replace the file, or point the matching
`import ... from "./assets/moons/...."` line at the top of `moonIcons.ts` at a new file, and
rebuild. Nothing else refers to the icons. Any image type works; they are drawn at
20 x 20 px, so a square image with a transparent background reads best. The buttons show
C, F, H in that order (`MOON_BAR_ORDER` in `web/src/model.ts`); only the bar's order
differs from the API's Crescent, Half, Full.

## The API

`GET` returns the whole table:

```json
{ "items": [ { "character_name": "Akiha_Tohno", "moon": "Crescent_Moon", "moves": [ ... ] } ],
  "generatedAt": "2026-11-24T07:12:22.623Z" }
```

- Scans the table to the last page, drops `content_hash`, leaves out any item without a
  string `character_name` and `moon` (logged as a warning), and sorts by `character_name`,
  then Crescent, Half, Full. Moves stay in table order, which is display order.
- Gzips when the client accepts it (measured on the current 93-item table: about 864 KB of
  JSON becomes about 68 KB).
- `HEAD` answers like `GET` with no body. `OPTIONS` answers a CORS preflight: an allowed
  origin asking for GET or HEAD gets `Access-Control-Allow-Methods: GET, HEAD`, its requested
  headers echoed back, and `Access-Control-Max-Age: 7200`; anything else gets no grant. The
  page's own request is a CORS "simple request" and needs no preflight today, but a custom
  request header added later won't break it. Any other method gets `405` with
  `Allow: GET, HEAD, OPTIONS`.
- **What the caching does and doesn't do.** `Cache-Control: public, max-age=300` lets each
  *browser* skip re-fetching for 5 minutes; it does nothing across visitors unless a shared
  cache sits in front. A warm Lambda instance also reuses its own last read for 60 s, but
  that only helps requests that land on that instance: a burst that spins up several
  instances costs one Scan per instance. With API Gateway called directly, every request
  under the throttle limit still runs (and bills) the Lambda. **What actually caches for
  everyone is CloudFront (or another CDN) in front of the API**; see "Plugging it into the
  site". Until then, the API Gateway throttle (below) is the hard limit on cost.
- Errors are `{"error": "..."}` with a fixed message and `Cache-Control: no-store`. The
  real error goes to the function's log, never to the client.
- Reads are eventually consistent (half the cost of `ConsistentRead`). A push shows up
  within seconds, plus whatever the caches above hold.

### Current Codle's stats endpoint

`/current-codle-stats` (`api/src/current-codle-stats.ts`) keeps one row per Current Codle
puzzle number in that game's own table: `finished`, `solved`, `gave_up`, `ran_out` and
`solved_in_1` to `solved_in_10`, 14 counters and nothing about any player. What a send and a
row look like, and which puzzles are open, are `current-codle/src/tally.ts`, the file the game
page is built from too; the launch day is `current-codle/src/daily.ts`. Both are compiled into
the bundle, so the page and the endpoint count the same puzzle number.

- `POST` with `Content-Type: application/json` and exactly
  `{"puzzle": 12, "finish": "solved" | "gave-up" | "ran-out", "guesses": 4}` (at most 256
  bytes): one `UpdateItem` adds 1 to `finished`, to the way the player finished, and (when
  solved) to `solved_in_<guesses>`, and the answer is the whole row:
  `{"puzzle":12,"finished":40,"solved":31,"gaveUp":6,"ranOut":3,"solvedIn":[...10 counts]}`.
  Never cached. A puzzle is taken from two behind the UTC date's puzzle number to one ahead of
  it: every player's today and yesterday (players run from UTC-12 to UTC+14), and a little more,
  the number one ahead before anyone has reached it and the oldest after it is nobody's yesterday
  (`takesResults` in `current-codle/src/tally.ts`). The counter names come from
  a fixed list in the code, never from the request.
- `GET ?puzzle=12`: the row for a puzzle up to one ahead of the UTC date's number (today's
  somewhere in the world) or earlier; a puzzle nobody has finished
  answers with zeros. Cached 30 s in a warm instance and 30 s in the browser, so it is at most
  about a minute old.
- `OPTIONS`: the preflight a cross-origin JSON `POST` causes, by `ALLOWED_ORIGINS`
  (`Access-Control-Allow-Methods: GET, POST`).
- Refused with a fixed `{"error": "..."}` and `Cache-Control: no-store`, never echoing the
  request: a wrong method (`405`), a content type other than JSON (`415`), a body over 256
  bytes (`413`), anything but exactly those three fields, a number that isn't whole or is out
  of range, a combination the game can't produce (solved in 1 to 10; gave up after 5 to 9;
  ran out at 10) (`400`), and a puzzle that doesn't take results now (`400`). A failed table
  call is a `500` with the cause in the log only.
- Locally (`npm start`, the root `npm run dev` and `npm run preview`) the dev API counts in
  `api/dev/current-codle-stats.local` (git-ignored, JSON; `CURRENT_CODLE_STATS_FILE` moves it).
  Delete the file to start the counts again. It never writes to AWS, in either mode.

### Settings

| Variable | Where | Default | Meaning |
|---|---|---|---|
| `TABLE_NAME` | Lambda, dev API | `MBAACC-Frame-Data` | Table to Scan |
| `TABLE_REGION` | Lambda, dev API | `us-east-2` | The table's region |
| `ALLOWED_ORIGINS` | Lambda, dev API | `*` | Comma-separated origins allowed to read from a browser; `*` = any |
| `CACHE_MAX_AGE` | Lambda, dev API | `300` (dev: `0`) | `Cache-Control` max-age, seconds; `0` sends `no-cache` |
| `MEMORY_CACHE_SECONDS` | Lambda, dev API | `60` (dev: `0`) | How long a warm Lambda reuses its last read |
| `CURRENT_CODLE_STATS_TABLE` | Lambda | none (Terraform sets it) | Current Codle's stats table; unset, `/current-codle-stats` answers `500` |
| `CURRENT_CODLE_STATS_FILE` | dev API | `api/dev/current-codle-stats.local` | The local stand-in for that table |
| `FRAME_DATA_SOURCE` | dev API | `fixture` | `fixture` or `dynamodb` (`--source=` wins) |
| `FRAME_DATA_FIXTURE_DIR` | dev API | `../../mizuumi-frame-data-scraper/data` | Fixture directory |
| `FRAME_DATA_API_PORT` | dev API, Vite proxy | `5185` | Local API port |
| `FRAME_DATA_WEB_PORT` | Vite | `5184` | Local page port |
| `AWS_PROFILE` | dev API | SDK default | Credentials for `start:dynamodb` |
| `VITE_API_URL` | `npm run build:web` | `/api/frame-data` | The API URL the built page calls (baked in at build time) |

In the Lambda these are set by Terraform (`terraform/backend/` at the repo root)
from `.github/deployment.env` and the variables' defaults.

## Check it

```sh
npm run typecheck
npm test
npm run build          # api/dist/index.mjs and web/dist/
```

CI runs the same three on every pull request and push to `main`
(`.github/workflows/test.yml`).

## Deploy

**Not deployed yet.** The page ships with the rest of the site, and the API is the site's
backend: the release pipeline deploys both. How a release runs is in "Deploy" in the root
`README.md`; this section is the API's half of it.

The release's **deploy-backend** job (`.github/workflows/workflow-deploy-backend.yml`) runs
after the tests and before the site is built:

- `build-backend`: `npm run build:api`; uploads `api/dist/` as the `backend-dist` artifact;
- `deploy-backend`:
  - zips the bundle and uploads it with `enpicie/gh-action-workflow-upload-lambda-zip`
    to `s3://<ARTIFACT_S3_BUCKET>/meltysite-backend/meltysite-backend-latest.zip`
    (and `meltysite-backend-<tag>.zip` for a tag); `meltysite-backend` is `<APP_NAME>-backend`;
  - applies `terraform/backend/` with `enpicie/gh-action-workflow-terraform-run`
    (OpenTofu, `TF_VAR_app_name=meltysite-backend`, state at
    `projects/meltysite/<env>/backend.tfstate` in `<account-id>-terraform-state`);
  - reads the `api_url` output, checks that a `GET` returns `200`, and hands the URL to the
    site's build, which bakes it into this page as `VITE_API_URL`;
  - reads the `current_codle_stats_url` output and hands it to the site's build too, which
    bakes it into Current Codle as `VITE_CURRENT_CODLE_STATS_URL` (no smoke test of it).

**AWS roles** come from `aws-tf-iam-roles`. It owns the roles and publishes each role's
ARN as an `enpicie` **organization secret**, so this repo adds no secrets of its own. Its
trust policy accepts any repo in the `enpicie` org, so the repo has to live there.

| Org secret | Role | Used for |
|---|---|---|
| `AWS_ROLE_ARN_S3` | `tf-s3` | Uploading the Lambda zip to the artifact bucket |
| `AWS_ROLE_ARN_LAMBDA_APIGW_DDB_SQS` | `tf-apigw-ddb-lambda-sqs` | Running Terraform: Lambda, API Gateway, the execution role and its policy, the CloudWatch log group, Current Codle's stats table, and the state bucket and lock table |

The Terraform role is the one adomi-san-bot uses. The narrower `AWS_ROLE_ARN_LAMBDA_APIGW`
lacks the CloudWatch policy, and Terraform needs that policy to tag and read the log group
it creates. The execution role must be named `LambdaExecutionRole-*`, because the Lambda
policy in aws-tf-iam-roles only lets these roles create and pass roles with that prefix.

**What Terraform creates** (`terraform/backend/`):

| Resource | Name | Notes |
|---|---|---|
| Lambda function | `meltysite-backend-<env>` (`<app_name>-<env>`) | `nodejs22.x`, arm64, 256 MB, 15 s; handler `index.handler`; code from the S3 zip |
| IAM role and inline policy | `LambdaExecutionRole-<function>` | `dynamodb:Scan` on the frame data table; `dynamodb:UpdateItem` and `dynamodb:GetItem` on Current Codle's stats table only; write to its own log group |
| DynamoDB table | `<function>-current-codle-stats` (`meltysite-backend-prod-current-codle-stats`) | Current Codle's stats: key `puzzle` (number), pay-per-request, deletion protection and point-in-time recovery on |
| CloudWatch log group | `/aws/lambda/<function>` | 30-day retention |
| HTTP API (API Gateway v2) | `<function>-api` | Routes `GET`, `HEAD`, `OPTIONS` on `/frame-data`, and `GET`, `POST`, `OPTIONS` on `/current-codle-stats`; anything else is API Gateway's 404 |
| Stage | `<env>`, auto-deploy | Throttled: 10 requests/s steady, burst 20 (the default for its routes); the stats routes have their own, 5/s, burst 10 |

Output **`api_url`** is the frame data endpoint:
`https://<id>.execute-api.us-east-2.amazonaws.com/<env>/frame-data`. Output
**`current_codle_stats_url`** is the stats endpoint, the same with `/current-codle-stats`, and
**`current_codle_stats_table`** the table's name.

| Variable | Default | Notes |
|---|---|---|
| `allowed_origins` | `*` | From `ALLOWED_ORIGINS` in `deployment.env`. Set to the site's origin(s) once you know them, e.g. `https://melty.example` |
| `table_name` / `table_region` | `MBAACC-Frame-Data` / `us-east-2` | |
| `cache_max_age_seconds` | `300` | |
| `memory_cache_seconds` | `60` | |
| `throttle_rate_limit` / `throttle_burst_limit` | `10` / `20` | The cost cap; see below |
| `stats_throttle_rate_limit` / `stats_throttle_burst_limit` | `5` / `10` | The stats routes' own cap, so they can't use up the frame data route's |
| `reserved_concurrency` | `-1` (off) | Optional extra cap on concurrent Lambda runs |
| `log_retention_days` | `30` | |

### What the deployed function may do

The execution role allows one read on the frame data table and two actions on Current Codle's
stats table, and nothing on any other table:

```json
{ "Effect": "Allow", "Action": "dynamodb:Scan",
  "Resource": "arn:aws:dynamodb:us-east-2:<account>:table/MBAACC-Frame-Data" }
{ "Effect": "Allow", "Action": ["dynamodb:UpdateItem", "dynamodb:GetItem"],
  "Resource": "<the stats table's ARN>" }
```

plus `logs:CreateLogStream` and `logs:PutLogEvents` on its own log group. API Gateway may
invoke the function only for this API's stage and the `/frame-data` and
`/current-codle-stats` paths.

### What anonymous traffic can cost

The API is public, and with nothing in front of it **every request under the throttle
runs the Lambda**: the caches described under "The API" don't stop that (browser caching
is per visitor; the 60 s memory cache is per warm instance). Two things bound it:

- **The stats routes' own throttle, 5 requests/s with bursts of 10.** It is set route by
  route (`route_settings` on the stage), which overrides the stage default for those routes
  only ([AWS: throttle requests to your HTTP APIs](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-throttling.html)),
  so a flood of stats requests is answered `429` without using up the frame data route's
  allowance. Each counted send is one DynamoDB write; at the cap that is at most about 13
  million writes a month, which is what bounds the table's cost.
- **The stage throttle, 10 requests/s with bursts of 20.** Past that, API Gateway answers
  `429 Too Many Requests` itself, without invoking the Lambda or reading the table (the
  page shows its "couldn't load" state with a retry). Raise `throttle_rate_limit` if real
  traffic ever needs it.
- **CloudFront in front** (see below). This is the only thing that caches one response for
  everyone, so a busy page costs one Lambda run per cache period instead of one per visitor.

Reserved concurrency is off by default: the throttle already bounds traffic, and
reserving fails on accounts whose unreserved pool would drop below AWS's minimum of 100
([AWS docs](https://docs.aws.amazon.com/lambda/latest/dg/configuration-concurrency.html)).

## Plugging it into the site

- `web/dist/` is a plain static page. Asset paths are relative, so it works under any path
  (`/frame-data/` or `/`). Fonts come from Google Fonts, the same as the wireframe.
- The page is part of the site: `npm run build` at the repo root puts it at `/frame-data/`
  in the root `dist/`, beside the site shell, and `npm run preview` there serves both on one
  origin with this package's fixture API behind `/api`.
- The sidebar is the site's shared one, `SiteNav` from `site-shared/` (its list and URLs
  are in `site-shared/config.ts`); this page renders it with Frame data marked. The tokens,
  base styles and sidebar CSS are `site-shared/site.css`, imported before this page's own
  `web/src/styles.css`. The site name in the page titles is `SITE_NAME` from the same
  config, and the font links and the `%SITE_NAME%` in `web/index.html` are filled in by
  `site-shared/vite-plugin.ts`.
  The character field in the bar is the page's only way to pick a character (there is no
  list beside the moves); below 720px the sidebar folds behind a Menu button.
- The release builds the whole site against the deployed API (`VITE_API_URL` set to its
  `api_url`) and uploads it to the site's S3 bucket behind CloudFront (`terraform/frontend/`,
  `enpicie/tf-module-s3-cloudfront-website` as find-my-fgc uses). The page calls API Gateway
  directly, cross-origin; `ALLOWED_ORIGINS` is `*`.
- The site is behind CloudFront, so `/api/frame-data` could be routed to the API Gateway
  stage as a second origin. The page's default `VITE_API_URL` (`/api/frame-data`) would then
  work with no CORS at all, the build would no longer wait on the API's apply, and CloudFront
  would cache the response for `cache_max_age_seconds`. The shared module (v1.2.0) has one
  origin and no input for a second, so that is a module change; not done.
