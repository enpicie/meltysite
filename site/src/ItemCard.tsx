/**
 * One item you can open (docs/events-resources-design.md, section 3): a fixed-ratio media
 * slot, the item's function as an uppercase heading, its supporting lines, and a badge with
 * a quiet note beside it. The whole card is the button that opens the item's modal — the
 * site's one modal (Modal.tsx), unchanged.
 *
 * `media` is a ReactNode so each page fills the slot its own way and this component stays
 * ignorant of both: the events page puts a date block there, the resources page an image or
 * an icon block. The caller decides what the slot means to a screen reader (an image that
 * only decorates the card carries alt=""); nothing here hides it. Below the two-up
 * breakpoint views.css tightens the card into the same shape as ItemRow, the slot a small
 * thumbnail.
 */
import type { ReactNode } from "react";
import { ModalButton } from "./Modal.tsx";

export function ItemCard({
  media,
  heading,
  lines,
  badge,
  note,
  titleId,
  content,
}: {
  media: ReactNode;
  heading: string;
  lines?: readonly (string | undefined)[];
  badge?: string;
  note?: string;
  titleId: string;
  content: (close: () => void) => ReactNode;
}) {
  const shown = (lines ?? []).filter((line): line is string => Boolean(line));
  const label = (
    <>
      <span className="item-media">{media}</span>
      <span className="item-text">
        <strong className="item-heading">{heading}</strong>
        {shown.map((line, index) => (
          <span key={index} className="item-sub">{line}</span>
        ))}
      </span>
      {(badge || note) && (
        <span className="item-meta">
          {badge && <span className="item-badge">{badge}</span>}
          {note && <span className="item-note">{note}</span>}
        </span>
      )}
    </>
  );
  return <ModalButton label={label} className="item-card" titleId={titleId} content={content} />;
}
