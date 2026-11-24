# Installer

A downloader for MBAACC Community Edition and its tools. It is built with
[Inno Setup](https://jrsoftware.org/isinfo.php) 6.7.2 or newer, but it is not a
system install. It downloads a normal folder:

- no admin prompt
- no uninstaller and no Add/Remove Programs entry
- no registry writes, no Start Menu entries, no shortcuts

To remove it, delete the folder.

The `.exe` contains no game files. It downloads each component from that
component's own release page and checks the file's SHA-256 hash before installing.

## What the player sees

1. **Pick a folder.**
2. **Pick what to get:**
   - **Everything**
   - **Light**: only the non-optional components
   - **Pick and choose**
3. **Download.** The finish screen offers to launch Concerto or open the folder.

**Re-running on the same folder is safe, and it's how players add what they
skipped.** Components already in the folder show as "(installed)". They are not
downloaded again, so the game isn't re-downloaded and saves and keybinds are left
alone. Anything newly selected, or newly added to `components.json` since the
player's last run, is downloaded. Nothing is ever deleted.

"Installed" means the component's `detect` file exists. An outdated copy counts
as installed and is not replaced. CCCaster, Concerto and Extended Training Mode
update themselves.

## Commands

```bash
node installer/build.mjs               # validate, generate, compile -> installer/dist/MeltyBloodSetup.exe
node installer/build.mjs --no-compile  # validate and generate build/MeltyBlood.iss only
node installer/build.mjs --check       # confirm every URL is still up and its size hasn't changed
node installer/build.mjs --hash <id>   # download a component and record its sha256 and size
node installer/build.mjs --hash all    # same for every component except "latest" ones
```

If `ISCC.exe` is not in a standard install location, set `ISCC=<path>`.
`build/MeltyBlood.iss` is generated, so don't edit it by hand.

## Adding a tool

Add an entry to `components`, run `--hash <id>`, then build. Entries are installed
in list order, and later ones overwrite earlier ones, so keep `base` first.

| Field | Required | Meaning |
|---|---|---|
| `id` | yes | Lowercase identifier, `[a-z][a-z0-9_]*`. |
| `name` | yes | Label shown on the installer's component list. |
| `description` | no | Longer text for the website's download page. The installer doesn't show it. |
| `optional` | no | `true` means the component is left out of the Light install and can be unchecked. Otherwise it's always installed. |
| `kind` | yes | `"zip"` (extracted) or `"file"` (copied as-is). |
| `url` | yes | HTTPS download URL. Prefer a version-pinned URL, such as a GitHub release tag. |
| `filename` | for `file` | Name to save the download as. |
| `detect` | for `zip` | File, relative to `dest`, whose presence means the component is installed. For `file` it defaults to `filename`. |
| `sha256` | recommended | Filled in by `--hash`. Setup refuses the download if the hash doesn't match. |
| `track` | no | `"latest"` marks a URL whose content changes over time, such as `bleeding-edge`. These entries can't have a hash. |
| `size` | for `file` | Download size in bytes. Filled in by `--hash`. |
| `installedSize` | for `zip` | Total unpacked size in bytes. Used for the disk-space check. |
| `dest` | no | Subfolder of the game folder. `""` means next to `MBAA.exe`. |
| `launch` | no | `{ label, target, checked? }` adds a launch checkbox to the finish screen. |
| `ini` | no | `[{ file, section, key, value }]`. Each key is written only if it's missing, so players' existing settings are never overwritten. |

Placement rules from each tool's own README:

- **RepReplay**: must be in the same folder as CCCaster and MBAA.exe.
- **Extended Training Mode**: can go anywhere.
- **Replay Takeover**: `takeover.exe` and `takeover-config.ini` must be in the same folder.

## Choosing pinned vs latest

- **Pinned + hash** (CCCaster, Concerto, Takeover, RepReplay): the installer fails if
  upstream replaces or deletes the file. That's intentional: run `--check` before
  each release.
- **`track: "latest"`** (Extended Training Mode bleeding-edge): always current, but the
  download isn't verified. Only use this for a source you trust that updates itself.

## Known limits

- **The disk-space estimate on a re-run counts components that will be skipped.** It
  can over-warn, but the player can continue.
- **Inno can't remember the previous folder.** Portable mode writes nothing to the
  registry, so players must pick the same folder again. The default, `C:\MBAACC`,
  is the same every time.
