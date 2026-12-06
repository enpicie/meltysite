/**
 * Events (/events/): melty.here's AACC page, shown in a frame beside the sidebar (Noah,
 * 2026-12-03: "something like an embed of what i have on melty.here would be better than
 * recreating anything"). melty.here stays the one place the events live; this page only
 * frames it, so a change there shows here with nothing to do in this repo.
 */
import { URLS } from "meltysite-site-shared/config";

export function Events() {
  return (
    <main id="content" className="events" tabIndex={-1}>
      <h1 className="sr-only">Events</h1>
      <iframe className="events-frame" src={URLS.eventsCalendar} title="Upcoming events and ongoing netplay series." />
    </main>
  );
}
