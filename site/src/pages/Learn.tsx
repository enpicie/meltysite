/**
 * Learn Melty (/learn/): the resources page (docs/events-resources-design.md, §2.2 and the
 * 2026-12-02 amendment). Noah's curated list (RESOURCES in site-shared/config.ts), a band per
 * category and a sub-group per section, each resource a wide card that opens a modal.
 */
import { RESOURCES, type Resource } from "meltysite-site-shared/config";
import { ItemCard } from "../ItemCard.tsx";
import { ModalBody } from "../Modal.tsx";
import { ExternalLink, Panel } from "../Page.tsx";
import { useState } from "react";
import { docPreviewUrl, embedUrl, googleDocId, thumbnailUrl, VIDEO_ID, watchUrl, youtubeLink } from "../resources.ts";
import { SectionBand } from "../SectionBand.tsx";
import { SubGroup } from "../SubGroup.tsx";

export function Learn() {
  return (
    <Panel title="Learn Melty" wide>
      <div className="bands">
        {RESOURCES.map((category, c) => (
          <SectionBand key={category.name} id={`category-${c + 1}`} index={c + 1} name={category.name}>
            {category.groups.map((group, g) => (
              <SubGroup key={group.name} label={group.name} items={group.items}>
                {(resource, i) => <ResourceCard key={resource.title} resource={resource} titleId={`resource-${c + 1}-${g + 1}-${i + 1}`} />}
              </SubGroup>
            ))}
          </SectionBand>
        ))}
      </div>
    </Panel>
  );
}

/** What the card's first line says the resource is. */
export function kindLabel(resource: Resource): string {
  if (resource.kind === "video") {
    const link = youtubeLink(resource.url);
    // "YouTube" on the two a visitor might not place (Noah, 2026-12-03); a video is plain "Video".
    return link?.type === "playlist" ? "YouTube Playlist" : link?.short ? "YouTube Short" : "Video";
  }
  if (resource.kind === "doc") return `Doc · ${resource.source}`;
  return "Infographic";
}

export function ResourceCard({ resource, titleId }: { resource: Resource; titleId: string }) {
  return (
    <ItemCard
      media={<Thumbnail resource={resource} />}
      kind={kindLabel(resource)}
      heading={resource.title}
      byline={resource.credit && `by ${resource.credit}`}
      blurb={resource.description}
      wide={resource.wide}
      titleId={titleId}
      content={(close) => (
        <ModalBody titleId={titleId} title={resource.title} onClose={close}>
          <ResourceContent resource={resource} />
        </ModalBody>
      )}
    />
  );
}

/**
 * The card's right side, which says at a glance what kind of thing it is: a video is its
 * YouTube thumbnail under a play mark (a playlist, its cover video's); a doc is a picture of
 * its first page where Google can give one, else its opening lines set as a page, either way
 * with where it lives and a page mark along the foot; an image is its own top. Decorative to a
 * screen reader: the card's words name it. A playlist with no cover is the play mark on its own.
 * (Noah, 2026-12-02: a real page preview if it is simple, "the text thumbnails with a small
 * docs icon in the lower right corner" where it is not.)
 */
export function Thumbnail({ resource }: { resource: Resource }) {
  if (resource.kind === "video") {
    const link = youtubeLink(resource.url);
    const videoId = link?.type === "video" ? link.id : resource.cover;
    return (
      <span className="thumb thumb-video" aria-hidden="true">
        {videoId && VIDEO_ID.test(videoId) && <img src={thumbnailUrl(videoId)} alt="" width={480} height={360} loading="lazy" />}
        <span className="thumb-play" />
      </span>
    );
  }
  if (resource.kind === "doc") {
    const docId = googleDocId(resource.url);
    return (
      <span className="thumb thumb-doc" aria-hidden="true">
        <span className="thumb-doc-heading">{resource.excerpt?.heading ?? resource.title}</span>
        {resource.excerpt && <span className="thumb-doc-text">{resource.excerpt.text}</span>}
        {docId && <PagePreview src={docPreviewUrl(docId)} />}
        <span className="thumb-tag">
          {resource.source}
          <PageMark />
        </span>
      </span>
    );
  }
  return (
    <span className="thumb thumb-image" aria-hidden="true">
      <img src={resource.thumb} alt="" width={480} height={270} loading="lazy" />
    </span>
  );
}

/**
 * A picture of a doc's first page, laid over its opening lines. If it fails to load (the doc
 * is no longer shared, Google is unreachable) it removes itself and the lines show instead.
 */
function PagePreview({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  return failed ? null : <img className="thumb-page" src={src} alt="" width={800} height={1035} loading="lazy" onError={() => setFailed(true)} />;
}

/** The small page mark in a doc thumbnail's corner: a sheet with a folded corner and lines. */
function PageMark() {
  return (
    <svg className="thumb-mark" viewBox="0 0 16 20" width="12" height="15" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M2 1h8l4 4v14H2z M10 1v4h4" strokeLinejoin="round" />
      <path d="M5 10h6M5 13h6M5 16h4" strokeLinecap="round" />
    </svg>
  );
}

/** The description, and under it the entry's second line with its link, when it has one (`more` in config.ts). */
function Description({ resource }: { resource: Resource }) {
  return (
    <>
      <p>{resource.description}</p>
      {resource.more && (
        <p className="more">
          {resource.more.label}: <ExternalLink href={resource.more.url}>{resource.more.url}</ExternalLink>
        </p>
      )}
    </>
  );
}

/** Who made it, when that is known. */
function Credit({ credit }: { credit?: string }) {
  return credit ? <p className="small muted">by {credit}</p> : null;
}

/**
 * The modal's content (design amendment 2026-12-02, Noah: "if we set precedent of modal, docs
 * should also have modal with description and then a link to doc"). A video plays here, with a
 * link to it on YouTube for a video whose owner turned embedding off; a doc is its description
 * and a link to it; an image is shown whole, with a link to the original once there is one.
 */
export function ResourceContent({ resource }: { resource: Resource }) {
  if (resource.kind === "video") {
    const link = youtubeLink(resource.url);
    return (
      <>
        {link && (
          <div className={link.type === "video" && link.short ? "player short" : "player"}>
            <iframe
              src={embedUrl(link)}
              title={resource.title}
              allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
          </div>
        )}
        <Description resource={resource} />
        <Credit credit={resource.credit} />
        <ExternalLink href={link ? watchUrl(link) : resource.url} className="big">Watch on YouTube</ExternalLink>
      </>
    );
  }
  if (resource.kind === "doc") {
    return (
      <>
        <Description resource={resource} />
        <Credit credit={resource.credit} />
        <ExternalLink href={resource.url} className="big">Open in {resource.source}</ExternalLink>
      </>
    );
  }
  return (
    <>
      <Description resource={resource} />
      <img className="infographic" src={resource.image.src} alt={resource.title} width={resource.image.width} height={resource.image.height} />
      <Credit credit={resource.credit} />
      {resource.url && <ExternalLink href={resource.url} className="big">See the original</ExternalLink>}
    </>
  );
}
