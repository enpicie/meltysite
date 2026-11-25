/** Learn Melty (/learn/): a short list of links out. */
import { URLS } from "meltysite-site-shared/config";
import { Panel, Row } from "../Page.tsx";

export function Learn() {
  return (
    <Panel title="Learn Melty">
      {/* PLACEHOLDER: the wireframe's four rows, titles and lines */}
      <div className="stack">
        <Row title="Beginner’s guide" sub="One video that covers the whole game. Start here." href={URLS.learn.beginnersGuide} />
        <Row title="Beginner characters" sub="Recommended first characters." href={URLS.learn.beginnerCharacters} />
        <Row title="Mizuumi wiki" sub="Mechanics and every character page." href={URLS.learn.mizuumiWiki} />
        <Row title="Match videos" sub="Watch matches for the character you play." href={URLS.learn.matchVideos} />
      </div>
    </Panel>
  );
}
