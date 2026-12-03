/**
 * What the resources page needs from a YouTube address (config.ts, RESOURCES): a video's id and
 * whether it is a Short (9:16, so its player stands upright), or a playlist's id. Everything the
 * page loads from YouTube is built from those ids alone — never from the address as typed — so a
 * stray query string or a lookalike host can't reach an <iframe> or an <img>.
 */

export type YouTubeLink = { type: "video"; id: string; short: boolean } | { type: "playlist"; list: string };

/** A video's id: 11 characters of A–Z, a–z, 0–9, - and _. */
export const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
/** A playlist's id: the same characters, longer (PL… is 34). */
const LIST_ID = /^[A-Za-z0-9_-]{12,64}$/;
const HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com"]);

/**
 * The video at a youtube.com/watch?v=, youtube.com/shorts/ or youtu.be/ address, or the playlist
 * at a youtube.com/playlist?list= one, over https. Anything else — another host, another path, an
 * id of the wrong shape — is null.
 */
export function youtubeLink(address: string): YouTubeLink | null {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const [first, second, ...rest] = url.pathname.split("/").filter(Boolean);
  if (rest.length) return null;
  const youtube = HOSTS.has(url.hostname);
  if (youtube && first === "playlist" && !second) {
    const list = url.searchParams.get("list");
    return list && LIST_ID.test(list) ? { type: "playlist", list } : null;
  }
  let id: string | null | undefined;
  let short = false;
  if (url.hostname === "youtu.be" && !second) id = first;
  else if (youtube && first === "watch" && !second) id = url.searchParams.get("v");
  else if (youtube && first === "shorts") [id, short] = [second, true];
  return id && VIDEO_ID.test(id) ? { type: "video", id, short } : null;
}

/** The player, from youtube-nocookie.com: no cookies are set until the visitor presses play. */
export const embedUrl = (link: YouTubeLink) =>
  link.type === "playlist"
    ? `https://www.youtube-nocookie.com/embed/videoseries?list=${link.list}`
    : `https://www.youtube-nocookie.com/embed/${link.id}`;
/**
 * A video's own thumbnail, the 4:3 one (480 × 360). The card crops it to fill its slot: a 16:9
 * video's 4:3 thumbnail carries black bars above and below, which the crop takes off, where the
 * 16:9 thumbnail of a 4:3 video carries them at the sides, which no crop can. A playlist has no
 * thumbnail of its own; its card uses one of its videos' (`cover` in config).
 */
export const thumbnailUrl = (videoId: string) => `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
/** A Google Doc's id, as Google writes them: the same characters, 25 or more of them. */
const DOC_ID = /^[A-Za-z0-9_-]{25,}$/;

/**
 * The id of the Google Doc at a docs.google.com/document/d/<id>/… address over https, or null
 * for any other address. It is all a doc's card preview is built from.
 */
export function googleDocId(address: string): string | null {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  const [document, d, id] = url.pathname.split("/").filter(Boolean);
  if (url.protocol !== "https:" || url.hostname !== "docs.google.com" || document !== "document" || d !== "d") return null;
  return id && DOC_ID.test(id) ? id : null;
}

/**
 * A picture of the doc's first page, served by Google Drive for a doc shared by link (an
 * 800 × 1035 PNG at this size, tested on Noah's two docs on 2026-12-02). It follows the doc as
 * it changes; a doc that stops being shared gives no picture, and the card falls back to the
 * doc's opening lines as text (pages/Learn.tsx).
 */
export const docPreviewUrl = (docId: string) => `https://drive.google.com/thumbnail?id=${docId}&sz=w800`;

/** The video or playlist on YouTube, without whatever tracking the shared address carried. */
export const watchUrl = (link: YouTubeLink) =>
  link.type === "playlist"
    ? `https://www.youtube.com/playlist?list=${link.list}`
    : link.short
      ? `https://www.youtube.com/shorts/${link.id}`
      : `https://www.youtube.com/watch?v=${link.id}`;
