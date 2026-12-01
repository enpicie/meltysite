/**
 * Events (/events/): the signboard of Melty events (docs/events-resources-design.md,
 * section 2.1). Region pills filter one scroll with a band per region; each band holds the
 * region's next major and next regional as cards and its online series as rows, and a slot
 * with no event shows nothing at all. A card or row opens the event's modal. Read-only: the
 * list comes from GET /events (events.ts), and every value is shown as text.
 */
import type { EventRecord, RegionId } from "meltysite-site-shared/events";
import { useEffect, useState } from "react";
import { dateBlock, fetchEvents, hostProfileUrl, localToday, proximityLine, regionEvents, regionTabs, TYPE_LABELS, whenLine, type DateBlock as DateBlockText, type RegionEvents } from "../events.ts";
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
    <Panel title="Events" action={<SubmitEvent className="big" />} wide>
      {/* PLACEHOLDER: intro copy */}
      <p>Online series, majors and regionals, by region. Pick an event for details and links.</p>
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
 * The web form that will carry this is build step 3; until then it is the same text, in the
 * same place, as plain text. `className` is its weight: the one beside the page's title is a
 * button, the one in an empty region's band is a quiet line under it.
 */
function SubmitEvent({ className }: { className: string }) {
  // PLACEHOLDER: the submit form's URL (build step 3)
  return <ExternalLink href={null} className={className}>Submit or edit an event</ExternalLink>;
}

/**
 * The pills and the bands they filter: every region, in the home page's Discord order, each
 * split once. A region's pill count and its band come from that one split, so they can
 * never disagree. `All regions` shows every band; a region shows its own, and the band
 * index is per page, in display order. An event is over at `now` the same moment for everyone;
 * how close one is reads from the visitor's own date.
 */
export function EventBands({ events, now }: { events: readonly EventRecord[]; now: number }) {
  const [region, setRegion] = useState<RegionId | null>(null);
  const today = localToday(new Date(now));
  const bands = regionTabs().map((tab) => ({ ...tab, shown: regionEvents(events, tab.id, now) }));
  const here = region === null ? bands : bands.filter((band) => band.id === region);
  return (
    <>
      <FilterPills
        label="Regions"
        allLabel="All regions"
        options={bands.map((band) => ({ id: band.id, name: band.name, count: band.shown.count }))}
        selected={region}
        onSelect={(id) => setRegion(id as RegionId | null)}
      />
      <div className="bands">
        {here.map((band, index) => (
          <RegionBand key={band.id} index={index + 1} region={band.id} name={band.name} shown={band.shown} today={today} />
        ))}
      </div>
    </>
  );
}

/** One region's band: its two dated slots, then its online series, or one line saying there is nothing yet. */
function RegionBand({ index, region, name, shown, today }: { index: number; region: RegionId; name: string; shown: RegionEvents; today: string }) {
  const slot = (event: EventRecord | undefined) => (event ? [event] : []);
  return (
    <SectionBand id={`events-${region}`} index={index} name={name} count={shown.count}>
      {shown.count === 0 ? (
        <div className="stack">
          {/* PLACEHOLDER: wording */}
          <p className="muted">No events listed for {name} yet.</p>
          <SubmitEvent className="small muted" />
        </div>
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

/** A dated event's card: its date block, its name, its host, its type and how close it is. */
export function EventCard({ event, titleId, today }: { event: EventRecord; titleId: string; today: string }) {
  const block = event.start_at ? dateBlock(event.start_at, event.end_at) : undefined;
  return (
    <ItemCard
      media={block && <DateBlock block={block} />}
      heading={event.name}
      // PLACEHOLDER: wording
      lines={[event.host_name && `Hosted by ${event.host_name}`]}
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

/** The card's media slot: the month over the day, with the rest of a range beneath. */
function DateBlock({ block }: { block: DateBlockText }) {
  return (
    <span className="date-block">
      <span className="date-month">{block.month}</span>
      <span className="date-day">{block.day}</span>
      {block.through && <span className="date-through">{block.through}</span>}
    </span>
  );
}

/** The modal: the type and frequency or days and start time, the host (linked to their Discord profile), the description, the links. */
export function EventDetails({ event, titleId, onClose }: { event: EventRecord; titleId: string; onClose: () => void }) {
  return (
    <ModalBody titleId={titleId} title={event.name} onClose={onClose}>
      <p className="muted">{whenLine(event)}</p>
      {event.host_name && (
        <p>
          {/* PLACEHOLDER: wording */}
          Hosted by{" "}
          {event.host_discord_id ? <ExternalLink href={hostProfileUrl(event.host_discord_id)}>{event.host_name}</ExternalLink> : event.host_name}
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
