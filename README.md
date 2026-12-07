# meltysite

The community site for Melty Blood Actress Again Current Code. The release pipeline
publishes it to S3 + CloudFront (see [Deploy](#deploy)); it is live at https://play.melty.here.

```
site-shared/   what every page shares: the sidebar (SiteNav.tsx), the tokens and sidebar/shell
               CSS (site.css), the character field (combobox/: a framework-free typeable
               dropdown, used by both tools), the character list (characters.ts: the sprite
               viewer's characters and the name each is shown under, which frame data uses for
               the characters it shares; frame data also shows three teams no line names, Koha &
               Mech, Hisui & Kohaku and Neco & Mech, under the wiki's names, and Dust of Osiris
               (hermes) and Neco (Necomech) (neco_p) are in the sprite viewer only; the list also
               decides which game files the sprite viewer's data server and data copy serve:
               only those its characters read), the site config (config.ts: site
               name, sidebar list, every outside URL, the installer link, the home logo and art),
               and the Vite plugin that fills
               in the site name and font links in each page's <head>. Source only, no build.
site/          the site shell: Home (/, with the Download and Discord modals) and Learn Melty
               (/learn/). Vite + React + TypeScript; each view is its own index.html.
frame-data/    the frame data page (/frame-data/) and the site's API: /frame-data (read-only)
               and /current-codle-stats (Current Codle's counters). See frame-data/README.md.
sprite-viewer/ the sprite viewer (/sprite-viewer/): plain TypeScript, with the shared sidebar
               mounted on its page. On a screen 900px wide or less (where its bar would not fit
               one row) the page shows a one-line notice in place of the viewer, and the
               viewer doesn't start. See
               sprite-viewer/README.md. Its game data is never in git.
current-codle/ Current Codle (/current-codle/), the daily game: one still of a move's boxes, no
               sprite; guess the moon, the character and the move. Plain TypeScript, with the
               shared sidebar mounted on its page. Each day's answer is one small file, built
               ahead of time into a queue from the move data (`npm run match`, then
               `npm run answers` there). See current-codle/README.md. Its move data and data
               folder are never in git.
situation-tool/ the situation tool (/situation-tool/): one game screen of a stage with two
               players on it, each a character, a moon and a move, dragged into place to show a
               situation. Plain TypeScript, with the shared sidebar mounted on its page. Its move
               lists come from Current Codle's move data (`npm run moves` there), its stage
               pictures from the game's stage files (`npm run stages`), its sprites from the
               sprite viewer's game data. See situation-tool/README.md. Its data folder is never
               in git; the deployed page reads it from the static data bucket.
terraform/     frontend/ (the site: an S3 bucket behind CloudFront), backend/ (the API:
               Lambda + API Gateway, and Current Codle's stats table) and data/ (the data
               kept apart from the site: a served bucket behind its own CloudFront
               address, and a bucket that is never served). See Deploy below.
scripts/       dev.mjs (the whole site from source, with live reload), assemble.mjs (builds dist/),
               preview.mjs (serves it) and discord-icons.ts (updates the Discord server icons).
```

`site-shared`, `site`, `frame-data`, `sprite-viewer`, `current-codle` and `situation-tool` are npm workspaces: one
`npm install` at the root, one `package-lock.json` at the root.

## Commands

Needs Node 22 or newer. From the repo root.

**While working on the site:** `npm run dev`, then open http://127.0.0.1:5200. It serves the
whole site on that one address, from source: the site pages at `/` and `/learn/`,
the frame data page at `/frame-data/` (with its dev API on 5201; see "Local data" below),
the sprite viewer at `/sprite-viewer/` (reading `MBAACC_DATA` from `sprite-viewer/.env.local`), and
Current Codle at `/current-codle/` (reading the folder `CODLE_DATA` names in `current-codle/.env.local`), and the
situation tool at `/situation-tool/` (reading `situation-tool/data/`, and the sprite viewer's game data). Saving a file in
`site/`, `frame-data/`, `sprite-viewer/`, `current-codle/`, `situation-tool/` or `site-shared/` updates the open page, with no
rebuild. Ctrl+C stops it. Node 22.18 or later. One exception: the sprite viewer's data server
works out which game files to serve from `site-shared/characters.ts` when it starts, so after
editing that list, restart `npm run dev` (see "The character list" in `sprite-viewer/README.md`).

**To see the site as it will be deployed:** `npm run build`, then `npm run preview`. That serves
the built `dist/`, with no live reload; rebuild to see a change.

```sh
npm install        # once
npm run dev        # the whole site from source on http://127.0.0.1:5200, with live reload (above)
npm run dev:live   # the same, with the API reading the real table, read-only (see "Local data")
npm run build      # builds every package, then assembles dist/: the site at /, frame data at /frame-data/,
                   # the sprite viewer at /sprite-viewer/ (no game data in it), Current Codle at
                   # /current-codle/ (its data folder not in it), the situation tool at /situation-tool/ (its
                   # data folder not in it)
npm run preview    # serves dist/ on http://127.0.0.1:5189, with /api going to frame-data's fixture API (on 5191:
                   # /api/frame-data)
                   # and /sprite-viewer/data/ reading MBAACC_DATA (sprite-viewer/.env.local) in place, read-only:
                   # only the files the characters in site-shared/characters.ts read.
                   # /current-codle/data/ is the folder CODLE_DATA names (current-codle/.env.local).
                   # /situation-tool/data/ is situation-tool/data/.
                   # Node 22.18 or later. Without MBAACC_DATA the viewer says it has no data, and without
                   # CODLE_DATA the game says it couldn't load; the rest works.
npm run check      # typecheck, tests and build for every package
```

### Local data

`npm run dev` and `npm run dev:live` run the same site; only where the API reads from differs.

- **`npm run dev`: sample data, offline.** Frame data comes from the scraper repo's `data/`
  folder, and the API says at start which folder it reads.
- **`npm run dev:live`: the real table** (`MBAACC-Frame-Data`, us-east-2), to check the site
  against what is really there. Read-only:
  it only ever reads, and it says so at start. It needs an AWS login with read access to
  the frame data table: `aws login`, or `AWS_PROFILE` set to a profile that has it. If the read fails
  (not logged in, no access), the page shows its error state and the API log says why in one
  line; it never falls back to sample data.

In both, Current Codle's stats across players are counted in a local file,
`frame-data/api/dev/current-codle-stats.local` (git-ignored; delete it to start again), never in
AWS. Both use ports 5200 and 5201; `SITE_DEV_PORT` and `DEV_API_PORT` change them.

While working on one package:

```sh
npm run dev --workspace site     # the site shell on http://127.0.0.1:5188
cd frame-data && npm start       # the frame data page on 5184, its fixture API on 5185
```

## Changing things

- **The site name, the sidebar, any outside URL, the installer link, the home art:**
  `site-shared/config.ts`, then rebuild. The home title is the game's logo, `site/public/brand/logo.png`
  (`HOME_LOGO` in the config: its path, alt text and natural size; replace the file and those
  values together). An undecided URL is `null`: the element still shows,
  as plain text instead of a link.
- **The Discord server icons:** `npm run discord:icons` (Node 22.18 or later) downloads each
  invite's server icon from Discord into `site/public/discord-icons/` and rewrites
  `site/src/discordIcons.ts`, the map the Discord modal reads. Commit both. Run it after
  changing an invite in `DISCORD`, or if a server changes its icon.
- **A new page:** a folder with an `index.html` under `site/`, listed in `PAGES` in
  `site/vite.config.ts`, and in `NAV_GROUPS` if it belongs in the sidebar. The release
  publishes it with no pipeline change (see Deploy).

## Deploy

GitHub Actions, in the shape of find-my-fgc's pipeline. Push a tag starting with `v` (e.g.
`v0.1.0`) or run **Release Pipeline** by hand from the Actions tab.
`.github/workflows/release.yml` then runs:

1. **config**: reads `.github/deployment.env` (app name, region, environment, the Lambda
   artifact bucket, Node runtime, Lambda architecture, the frame data table, allowed
   origins).
2. **test**: `workflow-test.yml`, the same tests CI runs on pull requests (`test.yml`).
3. **deploy-backend**: `workflow-deploy-backend.yml` builds the API's Lambda bundle, uploads
   it, applies `terraform/backend/` and checks the frame data endpoint answers. Its outputs are
   the frame data endpoint's URL and Current Codle's stats endpoint's URL. See "Deploy" in
   `frame-data/README.md`.
4. **deploy-data**, alongside deploy-backend: `workflow-deploy-data.yml` applies
   `terraform/data/` (state at `projects/meltysite/<env>/data.tfstate`): the served bucket
   `meltysite-static-data` (the same module, v1.3.1, with versioning) and the bucket that is
   never served, `meltysite-private-data`. It reads the addresses Current Codle's and the
   sprite viewer's data are served at. It uploads nothing: the data is uploaded by hand.
   **Data Bucket** (`data.yml`) runs this step alone, from the Actions tab.
5. **build**: `workflow-build.yml`, `npm ci` and `npm run build` at the repo root with
   `VITE_API_URL`, `VITE_CURRENT_CODLE_STATS_URL`, `VITE_CODLE_DATA_URL` and `VITE_DATA_URL`
   set to those addresses. Before building it fetches each tool's first data file
   (`guesses.json`; the sprite data's `index.json`) and stops the release if either is not
   there. It uploads the root `dist/` (the whole site) as the `frontend-dist` artifact.
6. **deploy**: `workflow-deploy.yml`:
   - applies `terraform/frontend/` (`enpicie/tf-module-s3-cloudfront-website` v1.2.0; bucket
     `meltysite-frontend`; state at `projects/meltysite/<env>/frontend.tfstate`);
   - uploads `frontend-dist` to the bucket root with `enpicie/gh-action-workflow-s3-upload`,
     which runs `aws s3 sync --delete`: anything in the bucket that isn't in the build is
     deleted;
   - stores each folder's `index.html` under the folder's own key too (`learn/`,
     `frame-data/`, `sprite-viewer/`, and any page folder added later), found by walking the
     artifact. CloudFront asks S3 for the key `learn/` when `/learn/` is requested, and the
     module only answers `/` with `index.html` by itself;
   - invalidates CloudFront and prints the site's URL in the run's summary.

The backend goes first because the frame data page needs the API's URL at build time, and
API Gateway only gives it once the backend is applied. The data buckets go before the build
for the same reason: Current Codle and the sprite viewer need the served address at build time.

**The domain** is `play.melty.here`, set as `DOMAIN_NAME` at the top of the deploy job in
`workflow-deploy.yml`. With it empty the site is served at its CloudFront address
(`https://<id>.cloudfront.net/`), which the release prints. A release with a new domain
requests a certificate in us-east-1 and waits for it: add its DNS validation record by hand
at the DNS provider (the record is in ACM in the AWS console), then point the domain (a
CNAME) at the CloudFront address. The data is not under this domain: the static data bucket
is served at its own CloudFront address.

**URLs the site has no page for.** The module answers every missing file (S3's 403) with
`/index.html` and a 200, for single-page apps. So an unknown URL shows the home page, and so
does a page URL without its trailing slash (`/learn`, `/frame-data`). The sidebar's links
all have the slash (`NAV_GROUPS` in `site-shared/config.ts`).

**The data** is not part of any release, and no release uploads to its buckets or deletes
from them (`terraform/data`). Both buckets keep old versions of every file.

| Bucket | Served | Folder | Holds |
|---|---|---|---|
| `meltysite-static-data` | at its own CloudFront address, with a CORS header | `current-codle/` | one answer file per day and the valid guesses |
| | | `sprite-viewer/` | the sprite viewer's game data |
| `meltysite-private-data` | never: it has no distribution and no bucket policy | `current-codle/` | the record (`queue.json`) and the move data |

The served address is the `current_codle_data_url` output of `terraform/data`, without
its last folder.

**The sprite viewer's game data** has one home, the static data bucket, and the page reads
it from there. See "The game data on the site (once)" in `sprite-viewer/README.md`.

**Current Codle's data folder** (one answer file per day and the valid guesses) is not part of
any release either. It lives in the static data bucket, folder `current-codle/`; it is uploaded by
hand, and a release stops before building if it is not there. The same upload first copies
the record and the move data to the private bucket. See "On the deployed site" in `current-codle/README.md`.

**The situation tool's data folder** (the move lists, the stage pictures and the partners' game
files) is not part of any release either. It lives in the static data bucket, folder
`situation-tool/`; it is uploaded by hand, and a release stops before building if it is not there.
See "On the deployed site" in `situation-tool/README.md`.

**AWS roles** are `enpicie` organization secrets published by `aws-tf-iam-roles`, so this repo
adds no secrets of its own, but it has to live in the `enpicie` org:
`AWS_ROLE_ARN_S3_CLOUDFRONT` (the site's Terraform, upload and invalidation, and the data
buckets' Terraform), and
`AWS_ROLE_ARN_S3` and `AWS_ROLE_ARN_LAMBDA_APIGW_DDB_SQS` (the backend; see
`frame-data/README.md`).
