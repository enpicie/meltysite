/**
 * One item you can open (docs/events-resources-design.md, section 3, and its 2026-12-02
 * amendment): a wide card, its words on the left — the kind, the item's title, its description,
 * and, quieter at the foot, who made it — and its media on the right, running the card's full height and touching its border. The
 * whole card is the button that opens the item's modal, the site's one modal (Modal.tsx).
 *
 * `blurb` is the description, clamped to two lines by views.css and shown whole in the modal.
 * `media` is a ReactNode so the page fills the slot its own way (the resources page: a video's
 * thumbnail, a doc's opening lines, an infographic's top) and this component stays ignorant of
 * what went in. It is part of the button, so the caller keeps anything in it out of the
 * button's accessible name (alt="", aria-hidden): the title already names the card.
 */
import type { ReactNode } from "react";
import { ModalButton } from "./Modal.tsx";

export function ItemCard({
  media,
  kind,
  heading,
  byline,
  blurb,
  wide,
  titleId,
  content,
}: {
  media: ReactNode;
  kind?: string;
  heading: string;
  /** Who made it ("by Alps"), under the description and quieter than it. */
  byline?: string;
  blurb?: string;
  /** Takes the whole row rather than sharing it (views.css, .item-card.wide). */
  wide?: boolean;
  titleId: string;
  content: (close: () => void) => ReactNode;
}) {
  const label = (
    <>
      <span className="item-text">
        {kind && <span className="item-kind">{kind}</span>}
        <strong className="item-heading">{heading}</strong>
        {blurb && <span className="item-blurb">{blurb}</span>}
        {byline && <span className="item-sub item-byline">{byline}</span>}
      </span>
      <span className="item-media">{media}</span>
    </>
  );
  return <ModalButton label={label} className={wide ? "item-card wide" : "item-card"} titleId={titleId} content={content} />;
}
