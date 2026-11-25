# meltysite

The community site for Melty Blood Actress Again Current Code. Built locally for now;
hosting (S3 + CloudFront) is not set up on `main`.

```
site-shared/   what every page shares: the sidebar (SiteNav.tsx), the tokens and sidebar/shell
               CSS (site.css), the character field (combobox/: a framework-free typeable
               dropdown, used by both tools), the site config (config.ts: site name, sidebar list, every
               outside URL, the installer link, the home logo and art), and the Vite plugin that fills
               in the site name and font links in each page's <head>. Source only, no build.
site/          the site shell: Home (/, with the Download and Discord modals), Learn Melty (/learn/),
               Events (/events/). Vite + React + TypeScript; each view is its own index.html.
frame-data/    the frame data page (/frame-data/) and its API. See frame-data/README.md.
sprite-viewer/ the sprite viewer (/sprite-viewer/): plain TypeScript, with the shared sidebar
               mounted on its page. On a screen 900px wide or less (where its bar would not fit
               one row) the page shows a one-line notice in place of the viewer, and the
               viewer doesn't start. See
               sprite-viewer/README.md. Its game data is never in git.
installer/     the game installer build. Not part of the npm workspaces.
terraform/     the frame data API's infrastructure.
design/        the wireframe (design/wireframe.html) the layout follows.
scripts/       dev.mjs (the whole site from source, with live reload), assemble.mjs (builds dist/),
               preview.mjs (serves it) and discord-icons.ts (updates the Discord server icons).
```

`site-shared`, `site`, `frame-data` and `sprite-viewer` are npm workspaces: one
`npm install` at the root, one `package-lock.json` at the root.

## Commands

Needs Node 22 or newer. From the repo root.

**While working on the site:** `npm run dev`, then open http://127.0.0.1:5200. It serves the
whole site on that one address, from source: the site pages at `/`, `/learn/` and `/events/`,
the frame data page at `/frame-data/` (with its fixture API on 5201), and the sprite viewer at
`/sprite-viewer/` (reading `MBAACC_DATA` from `sprite-viewer/.env.local`). Saving a file in
`site/`, `frame-data/`, `sprite-viewer/` or `site-shared/` updates the open page, with no
rebuild. Ctrl+C stops it. Node 22.18 or later.

**To see the site as it will be deployed:** `npm run build`, then `npm run preview`. That serves
the built `dist/`, with no live reload; rebuild to see a change.

```sh
npm install        # once
npm run dev        # the whole site from source on http://127.0.0.1:5200, with live reload (above)
npm run build      # builds every package, then assembles dist/: the site at /, frame data at /frame-data/,
                   # the sprite viewer at /sprite-viewer/ (no game data in it)
npm run preview    # serves dist/ on http://127.0.0.1:5189, with /api going to frame-data's fixture API (on 5191)
                   # and /sprite-viewer/data/ reading MBAACC_DATA (sprite-viewer/.env.local) in place, read-only.
                   # Node 22.18 or later. Without MBAACC_DATA the viewer says it has no data; the rest works.
npm run check      # typecheck, tests and build for every package
```

While working on one package:

```sh
npm run dev --workspace site     # the site shell on http://127.0.0.1:5188
cd frame-data && npm start       # the frame data page on 5184, its fixture API on 5185
```

## Changing things

- **The site name, the sidebar, any outside URL, the installer link, the home art:**
  `site-shared/config.ts`, then rebuild. The home title is the game's logo, `site/public/logo.png`
  (`HOME_LOGO` in the config: its path, alt text and natural size; replace the file and those
  values together). An undecided URL is `null`: the element still shows,
  as plain text instead of a link.
- **Placeholders:** every piece of stand-in copy, URL and art slot is marked with the word
  `PLACEHOLDER`; one search finds them all.
- **The Discord server icons:** `npm run discord:icons` (Node 22.18 or later) downloads each
  invite's server icon from Discord into `site/public/discord-icons/` and rewrites
  `site/src/discordIcons.ts`, the map the Discord modal reads. Commit both. Run it after
  changing an invite in `DISCORD`, or if a server changes its icon.
- **A new page:** a folder with an `index.html` under `site/`, listed in `PAGES` in
  `site/vite.config.ts`, and in `NAV_GROUPS` if it belongs in the sidebar.
