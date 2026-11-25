/**
 * Events (/events/): a static placeholder for the recurring events signboard.
 * Not the signboard: no data model, no forms, no backend. The rows are examples.
 */
import { Panel, Row } from "../Page.tsx";

export function Events() {
  return (
    <Panel title="Events">
      {/* PLACEHOLDER: the wireframe's "example events" tag */}
      <span className="example">example events</span>
      {/* PLACEHOLDER: example events from the wireframe; each organizer's Discord link is undecided (null) */}
      <div className="stack">
        <Row title="Weekly netplay bracket" sub="Thursdays 8pm ET · NA · organizer’s Discord" href={null} />
        <Row title="Beginner night" sub="Sundays 3pm ET · open · organizer’s Discord" href={null} />
        <Row title="Monthly regional" sub="First Saturday · EU · organizer’s Discord" href={null} />
      </div>
      {/* PLACEHOLDER: closing line */}
      <p className="small muted">Recurring events only. Week-to-week details live in each organizer’s Discord.</p>
    </Panel>
  );
}
