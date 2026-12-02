/**
 * Events (/events/): the signboard of Melty events (docs/events-resources-design.md,
 * section 2.1). Region pills pick the one region whose band shows; the band holds the
 * region's next major and next regional as cards and its online series as rows, and a slot
 * with no event shows nothing at all. A card or row opens the event's modal. Read-only: the
 * list comes from GET /events (events.ts), and every value is shown as text. Organizers add
 * and edit events through the Teatime bot; the page has no submit action.
 */
import type { EventRecord, RegionId } from "meltysite-site-shared/events";
import { useEffect, useState } from "react";
import { dateBlock, fetchEvents, localToday, organizerProfileUrl, proximityLine, regionEvents, regionTabs, TYPE_LABELS, whenLine, type DateBlock as DateBlockText, type RegionEvents } from "../events.ts";
import { FilterPills } from "../FilterPills.tsx";
import { ItemCard } from "../ItemCard.tsx";
import { ItemRow } from "../ItemRow.tsx";
import { ModalBody } from "../Modal.tsx";
import { ExternalLink, Panel } from "../Page.tsx";
import { SectionBand } from "../SectionBand.tsx";
import { SubGroup } from "../SubGroup.tsx";

export type EventsLoad = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; events: EventRecord[] };

export function Events() {
  const [load, setLoad] = useState<EventsLoad>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoad({ status: "loading" });
    fetchEvents(controller.signal)
      .then((events) => setLoad({ status: "ready", events }))
      .catch((error: Error) => {
        if (error.name !== "AbortError") setLoad({ status: "error", message: error.message });
      });
    return () => controller.abort();
  }, [attempt]);

  return <EventsView load={load} now={Date.now()} onRetry={() => setAttempt((n) => n + 1)} />;
}

/** The page for one state of the load; `now` is the moment it is drawn (Date.now()). */
export function EventsView({ load, now, onRetry }: { load: EventsLoad; now: number; onRetry: () => void }) {
  return (
    <Panel title="Events" wide>
      {load.status === "loading" && (
        <p className="muted" role="status">
          {/* PLACEHOLDER: wording */}
          Loading events…
        </p>
      )}
      {load.status === "error" && (
        <>
          <div role="alert" className="stack">
            {/* PLACEHOLDER: wording */}
            <p><strong>Events couldn't load.</strong></p>
            <p className="muted small">{load.message}</p>
          </div>
          <div>
            {/* PLACEHOLDER: wording */}
            <button type="button" className="big" onClick={onRetry}>Try again</button>
          </div>
        </>
      )}
      {load.status === "ready" && <EventBands events={load.events} now={now} />}
    </Panel>
  );
}

/**
 * The pills and the band they pick: every region, in the home page's Discord order, each
 * split once, so a region's pill count and its band can never disagree. One region's band
 * shows at a time, the first region's (North America's) when the page opens, as the home
 * page's Discord tabs do. An event is over at `now` the same moment for everyone; how close
 * one is reads from the visitor's own date.
 */
export function EventBands({ events, now }: { events: readonly EventRecord[]; now: number }) {
  const today = localToday(new Date(now));
  const bands = regionTabs().map((tab) => ({ ...tab, shown: regionEvents(events, tab.id, now) }));
  const [region, setRegion] = useState<RegionId>(bands[0]!.id);
  // regionTabs() always lists every region, so this finds it; the first band is the default.
  const band = bands.find((candidate) => candidate.id === region) ?? bands[0]!;
  return (
    <>
      <FilterPills
        label="Regions"
        options={bands.map((option) => ({ id: option.id, name: option.name, count: option.shown.count }))}
        selected={band.id}
        onSelect={(id) => setRegion(id as RegionId)}
      />
      <div className="bands">
        <RegionBand key={band.id} region={band.id} name={band.name} shown={band.shown} today={today} />
      </div>
    </>
  );
}

/**
 * One region's band: its two dated slots, then its online series, or one line saying there is
 * nothing yet. It is the page's only band, so its index is always 01.
 */
export function RegionBand({ region, name, shown, today }: { region: RegionId; name: string; shown: RegionEvents; today: string }) {
  const slot = (event: EventRecord | undefined) => (event ? [event] : []);
  return (
    <SectionBand id={`events-${region}`} index={1} name={name} count={shown.count}>
      {shown.count === 0 ? (
        // PLACEHOLDER: wording
        <p className="muted">No events listed for {name} yet.</p>
      ) : (
        <>
          {/* PLACEHOLDER: wording (Noah's own labels) */}
          <SubGroup label="Next Major" items={slot(shown.nextMajor)}>
            {(event) => <EventCard key={event.name} event={event} titleId={`events-${region}-major`} today={today} />}
          </SubGroup>
          <SubGroup label="Next Regional" items={slot(shown.nextRegional)}>
            {(event) => <EventCard key={event.name} event={event} titleId={`events-${region}-regional`} today={today} />}
          </SubGroup>
          <SubGroup label="Online Series" items={shown.online}>
            {(event, at) => <EventRow key={at} event={event} titleId={`events-${region}-online-${at}`} />}
          </SubGroup>
        </>
      )}
    </SectionBand>
  );
}

/**
 * A dated event's card: its icon box and its date box, then its name, its description on one
 * clamped line, its type and how close it is. The two boxes lead because they are what a
 * visitor scans for (design section 9, 2026-12-01); the page composes them and `ItemCard`
 * knows only that its media slot holds something. Both boxes are always there — an event
 * with no usable icon shows the placeholder (`EventIcon`), so the date boxes line up down a
 * band. Majors and regionals list no organizer. The row for an online event carries no
 * description line: Noah asked for it on the cards (design section 9), and whether the rows
 * want one too is his to say.
 */
export function EventCard({ event, titleId, today }: { event: EventRecord; titleId: string; today: string }) {
  const block = event.start_at ? dateBlock(event.start_at, event.end_at) : undefined;
  return (
    <ItemCard
      media={
        <>
          <EventIcon src={event.icon_url} />
          {block && <DateBlock block={block} />}
        </>
      }
      heading={event.name}
      blurb={event.description}
      badge={TYPE_LABELS[event.type]}
      note={proximityLine(event.start_at, today)}
      titleId={titleId}
      content={(close) => <EventDetails event={event} titleId={titleId} onClose={close} />}
    />
  );
}

/** An online event's row: its name and how often it runs. Its band already says these are the online series. */
export function EventRow({ event, titleId }: { event: EventRecord; titleId: string }) {
  return <ItemRow heading={event.name} note={event.frequency} titleId={titleId} content={(close) => <EventDetails event={event} titleId={titleId} onClose={close} />} />;
}

/**
 * The placeholder for an event with no usable icon (design section 9, 2026-12-01): a file in
 * the repo at site/public/notfound.png, served from the site's root. A local asset and not a
 * value off the record, so it does not go through `cleanImageLink` and widens no allowlist.
 */
const PLACEHOLDER_ICON = "/notfound.png";

/**
 * The icon box: the event's start.gg tournament icon, already checked by `cleanImageLink`
 * (site-shared/events.ts) before it reached the page. Where there is no usable icon — no
 * `icon_url` on the record, or one that passed the allowlist and then fails to load — the box
 * shows the placeholder rather than framing nothing (design section 9, 2026-12-01): to a
 * visitor both are "no usable icon here", and the box always being there is what lines the
 * date boxes up down a band. Decorative — the event's name is right beside it — so it carries
 * no alt text, and it loads lazily like all card media (design section 5).
 *
 * The state holds the src that failed rather than a flag, which is what keeps the fallback
 * from looping: once it is in use the img has no error handler at all, so a placeholder that
 * itself fails to load has nothing to re-enter. It also means a record whose `icon_url`
 * changes under a retry (the page refetches in place, and a card outlives that) is tried
 * again instead of staying written off.
 */
function EventIcon({ src }: { src?: string }) {
  const [broken, setBroken] = useState<string>();
  const usable = src && src !== broken ? src : undefined;
  return (
    <span className="event-box">
      <img src={usable ?? PLACEHOLDER_ICON} alt="" loading="lazy" onError={usable ? () => setBroken(usable) : undefined} />
    </span>
  );
}

/** The date box: the month over the day, with the rest of a range beneath. */
function DateBlock({ block }: { block: DateBlockText }) {
  return (
    <span className="event-box date-block">
      <span className="date-month">{block.month}</span>
      <span className="date-day">{block.day}</span>
      {block.through && <span className="date-through">{block.through}</span>}
    </span>
  );
}

/** The modal: the type and frequency or days and start time, an online event's organizer (linked to their Discord profile), the description, the links. */
export function EventDetails({ event, titleId, onClose }: { event: EventRecord; titleId: string; onClose: () => void }) {
  return (
    <ModalBody titleId={titleId} title={event.name} onClose={onClose}>
      <p className="muted">{whenLine(event)}</p>
      {event.organizer_name && (
        <p>
          {/* PLACEHOLDER: wording */}
          Organized by{" "}
          {event.organizer_discord_id ? (
            <ExternalLink href={organizerProfileUrl(event.organizer_discord_id)}>{event.organizer_name}</ExternalLink>
          ) : (
            event.organizer_name
          )}
        </p>
      )}
      {event.description && <p className="event-description">{event.description}</p>}
      {(event.event_url || event.community_url) && (
        <div className="event-links">
          {/* PLACEHOLDER: button labels */}
          {event.event_url && <ExternalLink href={event.event_url} className="big fill">Event</ExternalLink>}
          {event.community_url && <ExternalLink href={event.community_url} className="big">Community</ExternalLink>}
        </div>
      )}
    </ModalBody>
  );
}
