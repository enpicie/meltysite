// The page's entry (dispatch 2026-11-25, narrow-screen notice): the site's sidebar and CSS
// always; the viewer (./main) only once the screen is wider than 900px (./view/narrow). On a narrow screen the
// CSS shows the notice in place of the viewer, and the viewer's code is not even fetched: no game
// data, no worker, no canvas, no keys. A screen that widens later starts it then, once; one that
// narrows again stops playback and turns its keys off until it is wide again (./view/narrow).
import './site';
import './style.css';
import { NARROW_QUERY, NOT_STARTED, viewerGate } from './view/narrow';

const narrow = window.matchMedia(NARROW_QUERY);
let gate = NOT_STARTED;
let viewer: Promise<typeof import('./main')> | null = null;

function update(): void {
  const next = viewerGate(gate, narrow.matches);
  if (next.started && !gate.started) viewer = import('./main');
  gate = next;
  // Read when the module is ready, so a screen that changed again meanwhile gets the latest.
  void viewer?.then((v) => v.setLive(gate.live));
}

narrow.addEventListener('change', update);
update();
