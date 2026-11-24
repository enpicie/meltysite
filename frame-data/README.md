# Frame data page

The site's read-only **Frame data** tool. It shows every move for every MBAACC
character and moon: hitbox image, first active, active, recovery, frame advantage,
proration, guard, invuln, alt inputs, and any other field the data has. It reads
whatever is in the `MBAACC-Frame-Data` DynamoDB table and never writes anything.

Editing stays in the scraper repo's local viewer (`mizuumi-frame-data-scraper/viewer`)
and its *Push to DynamoDB* workflow. This page only displays what that pushed.

```
frame-data/
  web/            the page: Vite + React + TypeScript, built to static files (web/dist/)
  api/src/        one Lambda handler: Scan the table, return JSON
  api/dev/        local server that runs the same handler on your machine
  api/build.mjs   bundles the Lambda to api/dist/index.mjs
  infra/          AWS SAM template: the Lambda, its public Function URL, a Scan-only role
  shared/         the response type, used by both sides
  tests/          vitest: handler and display helpers
```

## Run it locally

Needs Node 22 or newer.

```sh
cd frame-data
npm install            # once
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

- The top bar reads as in the wireframe: **Frame data · character · moon · search**.
  **Character**: the dropdown in the bar, at every width; on wide screens the list on the
  left is a second way to pick. **Moon**: a moon icon plus its letter, C (Crescent), H (Half),
  F (Full); the full name is each button's accessible name and tooltip. **Search**: filters
  this moon's moves by input or alt input, ignoring case and spaces (`5[b]`, `j.236c`).
  Escape clears it.
- The URL holds the view, so links can be shared: `?char=akiha&moon=crescent&q=236`.
  `char` accepts, in any case: any alias from `web/src/characters.ts` (`arc`, `arcueid`,
  `nero`, `nrvnqsr`, ...), the full wiki name as stored (`Hisui_%26_Kohaku`) or decoded
  (`Hisui_&_Kohaku`), or the display name (`Hisui & Kohaku`). The page then rewrites the URL
  to the canonical short name (the first alias, e.g. `maids`). An unknown character or moon
  falls back to the first one, and the URL is corrected the same way.
  Back and forward move between views.
- Every card lists the same fields in the same order. A field the move lacks, or that is
  empty, shows a muted dash.
- Hitbox images load straight from the Mizuumi wiki (lazily, with no referrer sent). If one
  fails, the card says so and links to it. An `image` value that isn't an http(s) address
  is shown as text in the image box (never loaded or linked), so bad data is visible.
- Keyboard: a "Skip to moves" link comes first, the characters are ordinary links, the
  moons are a radio group (arrow keys), and every control has a label.

**Short names** (`akiha`, `maids`, `neco-mech`...) live in `web/src/characters.ts`, a
copy of `CHAR_MAPPINGS` from `mizuumi-frame-data-scraper/src/data/mizuumi.py`. Every alias
is accepted in URLs; the first alias for each wiki name is the one the page writes. When
that file changes, copy the pairs over in the same order. `npm test` checks the copy
against the Python file (`tests/charMappings.test.ts`); it skips, saying so, when the
scraper repo isn't checked out next to `meltysite/`, and `CHAR_MAPPINGS_FILE=<path>` points
it at another copy. A character missing from the copy still shows up; its URL just uses
the full wiki name.

**Moon icons** are in `web/src/assets/moons/` (`crescent.svg`, `half.svg`, `full.svg`),
wired through one map, `web/src/moonIcons.ts`. The SVGs are drawn stand-ins for the site's
icons. To use the real ones: copy the files into `web/src/assets/moons/` (for example
`crescent.png`, `half.png`, `full.png`), change the three `import ... from
"./assets/moons/....svg"` lines at the top of `moonIcons.ts` to the new file names, and
rebuild. Nothing else refers to the icons. Any image type works; they are drawn at
20 x 20 px, so a square image with a transparent background reads best.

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
  instances costs one Scan per instance. With the Function URL called directly, every
  request still runs (and bills) the Lambda. **What actually caches for everyone is
  CloudFront (or another CDN) in front of the function**; see "Plugging it into the site".
  Until then, the reserved-concurrency cap (below) is the hard limit on cost.
- Errors are `{"error": "..."}` with a fixed message and `Cache-Control: no-store`. The
  real error goes to the function's log, never to the client.
- Reads are eventually consistent (half the cost of `ConsistentRead`). A push shows up
  within seconds, plus whatever the caches above hold.

### Settings

| Variable | Where | Default | Meaning |
|---|---|---|---|
| `TABLE_NAME` | Lambda, dev API | `MBAACC-Frame-Data` | Table to Scan |
| `TABLE_REGION` | Lambda, dev API | `us-east-2` | The table's region |
| `ALLOWED_ORIGINS` | Lambda, dev API | `*` | Comma-separated origins allowed to read from a browser; `*` = any |
| `CACHE_MAX_AGE` | Lambda, dev API | `300` (dev: `0`) | `Cache-Control` max-age, seconds; `0` sends `no-cache` |
| `MEMORY_CACHE_SECONDS` | Lambda, dev API | `60` (dev: `0`) | How long a warm Lambda reuses its last read |
| `FRAME_DATA_SOURCE` | dev API | `fixture` | `fixture` or `dynamodb` (`--source=` wins) |
| `FRAME_DATA_FIXTURE_DIR` | dev API | `../../mizuumi-frame-data-scraper/data` | Fixture directory |
| `FRAME_DATA_API_PORT` | dev API, Vite proxy | `5185` | Local API port |
| `FRAME_DATA_WEB_PORT` | Vite | `5184` | Local page port |
| `AWS_PROFILE` | dev API | SDK default | Credentials for `start:dynamodb` |
| `VITE_API_URL` | `npm run build:web` | `/api/frame-data` | The API URL the built page calls (baked in at build time) |

In the Lambda these come from the SAM template's parameters.

## Check it

```sh
npm run typecheck
npm test
npm run build          # api/dist/index.mjs and web/dist/
```

## Deploy

Nothing here deploys on its own. These are the steps to run yourself.

**Prerequisites:** the AWS SAM CLI, and credentials that can create a CloudFormation stack,
a Lambda function, an IAM role, a function URL and a log group, and upload to SAM's
artifact bucket (`sam deploy --guided` creates that bucket the first time).

```sh
cd frame-data
npm ci && npm test && npm run build:api
sam validate --lint -t infra/template.yaml
sam deploy --guided -t infra/template.yaml --region us-east-2 --capabilities CAPABILITY_IAM
```

There is no `sam build` step: `npm run build:api` already bundles the Lambda (with the
pinned AWS SDK) into `api/dist/`, which the template's `CodeUri` points at. Rebuild it
before every deploy. `--guided` asks for the parameters below and can save them to
`samconfig.toml` (git-ignored here), so later deploys are `npm run build:api && sam deploy`.

| Parameter | Default | Notes |
|---|---|---|
| `AllowedOrigins` | `*` | Set to the site's origin(s) once you know them, e.g. `https://melty.example` |
| `TableName` / `TableRegion` | `MBAACC-Frame-Data` / `us-east-2` | Deploy the stack in `us-east-2` too |
| `CacheMaxAgeSeconds` | `300` | |
| `MemoryCacheSeconds` | `60` | |
| `ReservedConcurrency` | `10` | Hard cap on concurrent runs; see below. `-1` removes it |
| `LogRetentionDays` | `30` | |

The stack output **`ApiUrl`** is the endpoint. Check it with
`curl -s --compressed <ApiUrl> | head -c 300`, then build the page against it:

```sh
VITE_API_URL=<ApiUrl> npm run build:web     # PowerShell: $env:VITE_API_URL="<ApiUrl>"; npm run build:web
```

and upload `web/dist/` wherever the site is hosted.

### What the deployed function may do

The execution role allows exactly one data action:

```json
{ "Effect": "Allow", "Action": "dynamodb:Scan",
  "Resource": "arn:aws:dynamodb:us-east-2:<account>:table/MBAACC-Frame-Data" }
```

plus SAM's standard `AWSLambdaBasicExecutionRole` (write its own CloudWatch logs).
The function URL is public (`AuthType: NONE`); SAM adds the resource policy that allows
`lambda:InvokeFunctionUrl` and `lambda:InvokeFunction` only through the URL.

### What anonymous traffic can cost

The URL is public, and with nothing in front of it **every request runs the Lambda**:
the caches described under "The API" don't stop that (browser caching is per visitor;
the 60 s memory cache is per warm instance). Two things bound it:

- **`ReservedConcurrency`, default `10`.** At most 10 copies of the function run at once,
  so at most 10 Scans are in flight. Requests beyond that get `429 Too Many Requests` (the
  page shows its "couldn't load" state with a retry) instead of new instances. AWS also
  limits requests per second to 10 times a function's concurrency, so about 100 per second
  here ([Lambda concurrency quotas](https://docs.aws.amazon.com/lambda/latest/dg/lambda-concurrency.html)).
- **CloudFront in front** (see below). This is the only thing that caches one response for
  everyone, so a busy page costs one Lambda run per cache period instead of one per visitor.

**Reserving concurrency can fail the deploy.** Lambda always keeps 100 units of the
account's concurrency unreserved, so a reservation fails if it would leave less than that
([AWS docs](https://docs.aws.amazon.com/lambda/latest/dg/configuration-concurrency.html)).
A standard account (limit 1,000) has room. A new account whose total limit is still 10
can't reserve anything. Check with `aws lambda get-account-settings`: you need
`UnreservedConcurrentExecutions` of at least 110. If you don't have that, either ask AWS for
a quota increase, or deploy without a cap by passing
`--parameter-overrides ReservedConcurrency=-1` (or answering `-1` in `sam deploy --guided`)
and accept that the function can then scale with whatever traffic arrives.

## Plugging it into the site

- `web/dist/` is a plain static page. Asset paths are relative, so it works under any path
  (`/frame-data/` or `/`). Fonts come from Google Fonts, the same as the wireframe.
- The navbar copies `design/wireframe.html`. "Sprite viewer" and "Discord" have no URLs yet;
  set them in `web/src/components/SiteNav.tsx`, along with the logo's home link (`/`).
- If the site ends up behind CloudFront, you can route `/api/frame-data` to the function URL
  as a second origin. The page's default `VITE_API_URL` (`/api/frame-data`) then works with
  no CORS at all, and CloudFront caches the response for `CacheMaxAgeSeconds`.
- When the site gets a shared shell (navbar, fonts, tokens), lift `SiteNav` and the `:root`
  tokens out of this package rather than keeping two copies.
