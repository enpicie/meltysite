/**
 * Events (/events/): the signboard of Melty events (docs/events-design.md, section 2). One tab
 * per region; in each, majors and regionals (soonest first, gone once over), then online
 * events. A card opens the event's modal. Read-only: the list comes from GET /events
 * (events.ts), and every value is shown as text.
 */
import type { EventRecord, RegionId } from "meltysite-site-shared/events";
import { useEffect, useState } from "react";
import { eventsForRegion, fetchEvents, hostProfileUrl, localToday, regionTabs, whenLine } from "../events.ts";
import { ModalBody, ModalButton } from "../Modal.tsx";
import { ExternalLink, Panel } from "../Page.tsx";
import { RegionTabs } from "../RegionTabs.tsx";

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

  return <EventsView load={load} today={localToday()} onRetry={() => setAttempt((n) => n + 1)} />;
}

/** The page for one state of the load; `today` is the visitor's date (YYYY-MM-DD). */
export function EventsView({ load, today, onRetry }: { load: EventsLoad; today: string; onRetry: () => void }) {
  return (
    <Panel title="Events">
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
      {load.status === "ready" && (
        <RegionTabs
          idPrefix="events"
          tabs={regionTabs().map((region) => ({ name: region.name, content: <RegionEvents events={load.events} region={region.id} name={region.name} today={today} /> }))}
        />
      )}
    </Panel>
  );
}

function RegionEvents({ events, region, name, today }: { events: readonly EventRecord[]; region: RegionId; name: string; today: string }) {
  const shown = eventsForRegion(events, region, today);
  // PLACEHOLDER: wording
  if (shown.length === 0) return <p className="muted">No events listed for {name} yet.</p>;
  return shown.map((event, index) => <EventCard key={index} event={event} titleId={`events-${region}-${index}-title`} />);
}

/** A card: name, type and frequency or dates, host. A button that opens the event's modal. */
export function EventCard({ event, titleId }: { event: EventRecord; titleId: string }) {
  const label = (
    <>
      <strong>{event.name}</strong>
      <span className="sub">{whenLine(event)}</span>
      {/* PLACEHOLDER: wording */}
      {event.host_name && <span className="sub">Hosted by {event.host_name}</span>}
    </>
  );
  return <ModalButton label={label} className="rowlink event-card" titleId={titleId} content={(close) => <EventDetails event={event} titleId={titleId} onClose={close} />} />;
}

/** The modal: the type and frequency or dates, the host (linked to their Discord profile), the description, the links. */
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
