/**
 * The resources page (site/src/pages/Learn.tsx, site/src/resources.ts): reading a YouTube
 * address down to the one id everything is built from, the list in config being one the page
 * can show, and what each kind of resource puts on its card and in its modal.
 */
import * as fs from "node:fs";
import { RESOURCES, type Resource } from "meltysite-site-shared/config";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { kindLabel, ResourceCard, ResourceContent, Thumbnail } from "../src/pages/Learn.tsx";
import { docPreviewUrl, embedUrl, googleDocId, thumbnailUrl, VIDEO_ID, watchUrl, youtubeLink } from "../src/resources.ts";

const render = renderToStaticMarkup;
const all = RESOURCES.flatMap((category) => category.groups.flatMap((group) => group.items));
const LIST = "PL3NbUEgkeU7zhT-KzgEr6Sa9xKHPxxyyI";
const DOC = "1IByGNk6nI1ftfXxJJ99GqEZH_qkiDLZKL6JyFQ1eXuE";
/** The small page mark every doc thumbnail carries in its corner. */
const MARK = /<svg class="thumb-mark"[^>]*>.*?<\/svg>/;

describe("googleDocId", () => {
  it("reads a Google Doc's id from its address, whatever follows it", () => {
    expect(googleDocId(`https://docs.google.com/document/d/${DOC}/edit?usp=sharing`)).toBe(DOC);
    expect(googleDocId(`https://docs.google.com/document/d/${DOC}`)).toBe(DOC);
  });

  it("is null for anything else: another host, a lookalike, plain http, a sheet, a malformed id", () => {
    for (const address of [
      "https://share.evernote.com/note/ccd22107-9fc3-4143-9794-52c15988267c",
      `https://docs.google.com.evil.example/document/d/${DOC}/edit`,
      `http://docs.google.com/document/d/${DOC}/edit`,
      `https://docs.google.com/spreadsheets/d/${DOC}/edit`,
      "https://docs.google.com/document/d/abc/edit",
      'https://docs.google.com/document/d/"><img src=x onerror=alert(1)>/edit',
      "not a url",
    ]) {
      expect(googleDocId(address), address).toBeNull();
    }
  });

  it("builds the page preview from the id alone", () => {
    expect(docPreviewUrl(DOC)).toBe(`https://drive.google.com/thumbnail?id=${DOC}&sz=w800`);
  });
});

describe("youtubeLink", () => {
  it("reads the id from a watch, a Short and a youtu.be address, tracking and all", () => {
    expect(youtubeLink("https://www.youtube.com/watch?v=mYRYyAH7mVE")).toEqual({ type: "video", id: "mYRYyAH7mVE", short: false });
    expect(youtubeLink("https://youtube.com/watch?v=mYRYyAH7mVE&t=42s")).toEqual({ type: "video", id: "mYRYyAH7mVE", short: false });
    expect(youtubeLink("https://youtu.be/yKPJWNZ8Idw?si=aov-Jy3j_5fuHX_C")).toEqual({ type: "video", id: "yKPJWNZ8Idw", short: false });
    expect(youtubeLink("https://youtube.com/shorts/dOcWDzeoelw")).toEqual({ type: "video", id: "dOcWDzeoelw", short: true });
    expect(youtubeLink("https://m.youtube.com/shorts/dOcWDzeoelw?feature=share")).toEqual({ type: "video", id: "dOcWDzeoelw", short: true });
  });

  it("reads a playlist's id from a playlist address", () => {
    expect(youtubeLink(`https://www.youtube.com/playlist?list=${LIST}`)).toEqual({ type: "playlist", list: LIST });
    expect(youtubeLink(`https://youtube.com/playlist?list=${LIST}&si=abc`)).toEqual({ type: "playlist", list: LIST });
  });

  it("is null for anything else: another host, a lookalike, plain http, another path, a malformed id", () => {
    for (const address of [
      "https://vimeo.com/123456789",
      "https://youtube.com.evil.example/watch?v=mYRYyAH7mVE",
      "https://evil.example/youtu.be/mYRYyAH7mVE",
      "http://www.youtube.com/watch?v=mYRYyAH7mVE",
      `http://www.youtube.com/playlist?list=${LIST}`,
      `https://youtube.com.evil.example/playlist?list=${LIST}`,
      "https://www.youtube.com/playlist?list=PL01",
      'https://www.youtube.com/playlist?list="><script>alert(1)</script>',
      "https://www.youtube.com/playlist",
      "https://www.youtube.com/watch",
      "https://www.youtube.com/watch?v=short",
      'https://www.youtube.com/watch?v="><script>',
      "https://youtu.be/mYRYyAH7mVE/extra",
      "javascript:alert(1)",
      "not a url",
      "",
    ]) {
      expect(youtubeLink(address), address).toBeNull();
    }
  });

  it("builds the player and the link out from the id alone, and a thumbnail from a video's id", () => {
    const video = { type: "video", id: "yKPJWNZ8Idw", short: false } as const;
    expect(embedUrl(video)).toBe("https://www.youtube-nocookie.com/embed/yKPJWNZ8Idw");
    expect(watchUrl(video)).toBe("https://www.youtube.com/watch?v=yKPJWNZ8Idw");
    expect(watchUrl({ type: "video", id: "dOcWDzeoelw", short: true })).toBe("https://www.youtube.com/shorts/dOcWDzeoelw");
    expect(embedUrl({ type: "playlist", list: LIST })).toBe(`https://www.youtube-nocookie.com/embed/videoseries?list=${LIST}`);
    expect(watchUrl({ type: "playlist", list: LIST })).toBe(`https://www.youtube.com/playlist?list=${LIST}`);
    expect(thumbnailUrl("yKPJWNZ8Idw")).toBe("https://i.ytimg.com/vi/yKPJWNZ8Idw/hqdefault.jpg");
  });
});

describe("RESOURCES", () => {
  it("has a title and a description on every resource, and no empty category or sub-group", () => {
    for (const category of RESOURCES) {
      expect(category.groups.length, category.name).toBeGreaterThan(0);
      for (const group of category.groups) expect(group.items.length, group.name).toBeGreaterThan(0);
    }
    for (const resource of all) {
      expect(resource.title.trim(), JSON.stringify(resource)).not.toBe("");
      expect(resource.description.trim(), resource.title).not.toBe("");
    }
  });

  it("gives every video an address youtubeLink can read, so none falls back to a bare link, and every playlist a cover", () => {
    for (const resource of all) {
      if (resource.kind !== "video") continue;
      const link = youtubeLink(resource.url);
      expect(link, resource.title).not.toBeNull();
      if (link?.type === "playlist") expect(resource.cover, resource.title).toMatch(VIDEO_ID);
    }
  });

  it("links every doc over https, and names where it lives", () => {
    for (const resource of all) {
      if (resource.kind !== "doc") continue;
      expect(new URL(resource.url).protocol, resource.title).toBe("https:");
      expect(resource.source.trim(), resource.title).not.toBe("");
    }
  });

  it("has every image, and its thumbnail, in site/public", () => {
    for (const resource of all) {
      if (resource.kind !== "image") continue;
      for (const file of [resource.image.src, resource.thumb]) {
        expect(fs.existsSync(new URL(`../public${file}`, import.meta.url)), file).toBe(true);
      }
    }
  });

  it("gives every resource a different title, so no two cards read the same", () => {
    const titles = all.map((resource) => resource.title);
    expect(new Set(titles).size).toBe(titles.length);
  });
});

const video: Resource = { kind: "video", title: "A video", description: "What it shows.", url: "https://youtu.be/yKPJWNZ8Idw?si=x", credit: "Someone" };
const short: Resource = { kind: "video", title: "A Short", description: "Quick.", url: "https://youtube.com/shorts/dOcWDzeoelw" };
const playlist: Resource = { kind: "video", title: "A playlist", description: "Streams.", url: `https://www.youtube.com/playlist?list=${LIST}`, cover: "gmpeEiNzUTw" };
const doc: Resource = {
  kind: "doc",
  title: "A doc",
  description: "What it covers.",
  url: `https://docs.google.com/document/d/${DOC}/edit?usp=sharing`,
  source: "Google Docs",
  excerpt: { heading: "Its heading", text: "Its first lines." },
  credit: "enpicie",
};
const bareDoc: Resource = { kind: "doc", title: "A note", description: "Advice.", url: "https://share.evernote.com/note/abc", source: "Evernote" };
const image: Resource = {
  kind: "image",
  title: "An infographic",
  description: "Its heading.",
  image: { src: "/resources/x.webp", width: 1000, height: 2000 },
  thumb: "/resources/x-thumb.webp",
  url: null,
};

describe("the card", () => {
  it("says what kind of thing it is", () => {
    expect([video, short, playlist, doc, bareDoc, image].map(kindLabel)).toEqual(["Video", "YouTube Short", "YouTube Playlist", "Doc · Google Docs", "Doc · Evernote", "Infographic"]);
  });

  it("shows a video as YouTube's thumbnail under a play mark", () => {
    expect(render(<Thumbnail resource={video} />)).toBe(
      '<span class="thumb thumb-video" aria-hidden="true"><img src="https://i.ytimg.com/vi/yKPJWNZ8Idw/hqdefault.jpg" alt="" width="480" height="360" loading="lazy"/><span class="thumb-play"></span></span>',
    );
  });

  it("fronts a playlist with its cover video's thumbnail, and with the play mark alone when the cover is missing or malformed", () => {
    expect(render(<Thumbnail resource={playlist} />)).toContain('<img src="https://i.ytimg.com/vi/gmpeEiNzUTw/hqdefault.jpg"');
    for (const cover of [undefined, "", "../../evil"]) {
      expect(render(<Thumbnail resource={{ ...playlist, cover }} />)).toBe('<span class="thumb thumb-video" aria-hidden="true"><span class="thumb-play"></span></span>');
    }
  });

  it("shows a Google Doc as a picture of its first page over its opening lines, with where it lives and the page mark", () => {
    const html = render(<Thumbnail resource={doc} />).replace(MARK, "[mark]");
    expect(html).toBe(
      '<span class="thumb thumb-doc" aria-hidden="true"><span class="thumb-doc-heading">Its heading</span><span class="thumb-doc-text">Its first lines.</span>' +
        `<img class="thumb-page" src="https://drive.google.com/thumbnail?id=${DOC}&amp;sz=w800" alt="" width="800" height="1035" loading="lazy"/>` +
        '<span class="thumb-tag">Google Docs[mark]</span></span>',
    );
  });

  it("shows any other doc as its opening lines, or its title when there are none, with where it lives and the page mark", () => {
    expect(render(<Thumbnail resource={bareDoc} />).replace(MARK, "[mark]")).toBe(
      '<span class="thumb thumb-doc" aria-hidden="true"><span class="thumb-doc-heading">A note</span><span class="thumb-tag">Evernote[mark]</span></span>',
    );
  });

  it("names who made it under the title, and no one where no one is named", () => {
    expect(render(<ResourceCard resource={doc} titleId="t" />)).toContain('<span class="item-sub item-byline">by enpicie</span>');
    expect(render(<ResourceCard resource={bareDoc} titleId="t" />)).not.toContain("item-byline");
  });

  it("shows an image as its cropped top", () => {
    expect(render(<Thumbnail resource={image} />)).toBe(
      '<span class="thumb thumb-image" aria-hidden="true"><img src="/resources/x-thumb.webp" alt="" width="480" height="270" loading="lazy"/></span>',
    );
  });

  // Every card opens a modal (Noah, 2026-12-02), so no card leaves the site and none carries the mark.
  it("is a button that opens a modal, never a link, and carries no ↗", () => {
    for (const resource of [video, doc, image]) {
      const html = render(<ResourceCard resource={resource} titleId="t" />);
      expect(html).toMatch(/^<button type="button" class="item-card" aria-haspopup="dialog">/);
      expect(html).not.toContain("<a ");
      expect(html).not.toContain('class="ext"');
    }
  });
});

describe("the modal", () => {
  it("plays a video from youtube-nocookie, with its description, its credit and a link to it on YouTube", () => {
    const html = render(<ResourceContent resource={video} />);
    expect(html).toContain('<div class="player"><iframe src="https://www.youtube-nocookie.com/embed/yKPJWNZ8Idw" title="A video"');
    expect(html).toContain("<p>What it shows.</p>");
    expect(html).toContain('<p class="small muted">by Someone</p>');
    expect(html).toContain('<a class="big" href="https://www.youtube.com/watch?v=yKPJWNZ8Idw" target="_blank" rel="noopener noreferrer"><span class="ext">Watch on YouTube</span></a>');
  });

  it("puts an entry's second line under its description, the address as a link; the card has neither", () => {
    const more = { label: "Full guide here", url: "https://www.youtube.com/watch?v=I7oNR1qNOBg" };
    const html = render(<ResourceContent resource={{ ...short, more }} />);
    expect(html).toContain(
      `<p>Quick.</p><p class="more">Full guide here: <a href="${more.url}" target="_blank" rel="noopener noreferrer"><span class="ext">${more.url}</span></a></p>`,
    );
    expect(render(<ResourceContent resource={short} />)).not.toContain('class="more"');
    const card = render(<ResourceCard resource={{ ...short, more }} titleId="t" />);
    expect(card).not.toContain("Full guide here");
    expect(card).not.toContain("<a ");
  });

  it("stands a Short's player upright and links to it as a Short", () => {
    const html = render(<ResourceContent resource={short} />);
    expect(html).toContain('<div class="player short"><iframe src="https://www.youtube-nocookie.com/embed/dOcWDzeoelw"');
    expect(html).toContain('href="https://www.youtube.com/shorts/dOcWDzeoelw"');
    expect(html).not.toContain("by ");
  });

  it("plays a playlist as a series, and links to the playlist", () => {
    const html = render(<ResourceContent resource={playlist} />);
    expect(html).toContain(`<div class="player"><iframe src="https://www.youtube-nocookie.com/embed/videoseries?list=${LIST}"`);
    expect(html).toContain(`href="https://www.youtube.com/playlist?list=${LIST}"`);
  });

  it("gives a doc its description and a link to it, named for where it lives", () => {
    const html = render(<ResourceContent resource={doc} />);
    expect(html).toBe(
      '<p>What it covers.</p><p class="small muted">by enpicie</p>' +
        `<a class="big" href="https://docs.google.com/document/d/${DOC}/edit?usp=sharing" target="_blank" rel="noopener noreferrer"><span class="ext">Open in Google Docs</span></a>`,
    );
  });

  it("shows an image whole, named by its title, with no link until there is an original", () => {
    const html = render(<ResourceContent resource={image} />);
    expect(html).toContain('<img class="infographic" src="/resources/x.webp" alt="An infographic" width="1000" height="2000"/>');
    expect(html).not.toContain("<a ");
    expect(render(<ResourceContent resource={{ ...image, url: "https://example.org/original" }} />)).toContain("See the original");
  });
});
