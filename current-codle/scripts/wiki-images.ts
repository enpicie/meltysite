// The frame data images, for `npm run match`: which address each move's image is fetched from,
// the one file it is kept in, and the fetch itself. The download (`npm run match:images`,
// scripts/fetch-images.ts) is the only part of the match that touches the network, and this file
// decides everything it may do:
//
// - only the wiki's own image addresses (https://mizuumi.wiki/images/<h>/<hh>/<name>.png) are
//   fetched, and redirects are refused;
// - one request at a time, PAUSE_MS apart, under a plain client name;
// - a response bigger than MAX_BYTES is refused, and a PNG that would decode to more than
//   MAX_PIXELS is refused (scripts/png.ts);
// - each image is kept once, at the wiki's own folder and name (`<h>/<hh>/<name>`), so two images
//   with the same name in different wiki folders never share a file.
import * as path from 'node:path';

export const PACKAGE = path.join(import.meta.dirname, '..');
/**
 * The match's report folder: the pages `npm run match` writes and, in images/, the one copy of
 * each image. Git-ignored (current-codle/.gitignore); a static file server can serve it from its root.
 */
export const REPORT = path.join(PACKAGE, 'match-report');
export const IMAGES = path.join(REPORT, 'images');

/**
 * The full-size original of a wiki image: a thumbnail's address with `thumb/` and the size taken
 * out. The frame data names thumbnails 175 pixels wide, of originals mostly 2 to 4 times that, and
 * a 1-pixel border can't survive being scaled down by a fraction; the original is read instead.
 * Any other address is returned as it is.
 */
export function originalUrl(url: string): string {
  const m = /^(.*\/images\/)thumb\/([0-9a-f]\/[0-9a-f]{2}\/[^/]+)\/[^/]+$/i.exec(url);
  return m ? `${m[1]}${m[2]}` : url;
}

/**
 * The only addresses fetched: a PNG in the wiki's image folders. The name may hold letters,
 * digits, `_ . ( ) ~ -` and percent escapes (the wiki writes `,` `(` `+` `!` as %2C %28 %2B %21),
 * so it can't hold a slash, a backslash or anything else that would reach outside its folder.
 */
const WIKI_IMAGE = /^https:\/\/mizuumi\.wiki\/images\/([0-9a-f])\/([0-9a-f]{2})\/((?:[\w.()~-]|%[0-9a-f]{2})+\.png)$/i;

/** The wiki image at `url`, as the file it is kept in under the images folder (`<h>/<hh>/<name>`), or null when `url` is not one this fetches. */
export function imageFile(url: string): string | null {
  const m = WIKI_IMAGE.exec(url);
  if (!m) return null;
  // A name made only of dots would be a folder step; WIKI_IMAGE already needs `.png` at the end.
  return [m[1].toLowerCase(), m[2].toLowerCase(), m[3]].join('/');
}

/** Where an image's file is, under `dir`. */
export const imagePath = (dir: string, file: string): string => path.join(dir, ...file.split('/'));

/** The client name every request carries: plain, nothing about who runs it. */
export const CLIENT = 'meltysite-codle-match/0.2 (one-off fetch of frame data images, one at a time)';
/** Time between one request's end and the next one's start. */
export const PAUSE_MS = 2000;
/** The biggest response kept. The largest of Crescent Ryougi's 41 originals is under 400 KB. */
export const MAX_BYTES = 8 * 1024 * 1024;
/** This many failed requests in a row means the wiki is refusing: the download stops. */
export const STOP_AFTER = 3;

/**
 * Reads a response's body, refusing one longer than `max` bytes: by its Content-Length when it
 * gives one, and by counting as it arrives when it doesn't (or lies).
 */
export async function readCapped(res: Response, max = MAX_BYTES): Promise<Uint8Array> {
  const said = Number(res.headers.get('content-length'));
  if (Number.isFinite(said) && said > max) throw new Error(`it is ${said} bytes, over the ${max}-byte cap`);
  if (!res.body) return new Uint8Array();
  const parts: Uint8Array[] = [];
  let n = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > max) {
      await reader.cancel();
      throw new Error(`it is over the ${max}-byte cap`);
    }
    parts.push(value);
  }
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
