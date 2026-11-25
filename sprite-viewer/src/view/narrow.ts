// Narrow screens (dispatch 2026-11-25, narrow-screen notice): at a viewport of 720px and under
// the page shows its heading and a one-line notice in place of the viewer, and the viewer does
// not start. The notice itself is CSS (style.css, the @media block at the end), so it is there
// from the first paint and needs no script. This is the script side: whether the viewer has
// started, and whether its keys are live. Pure state, no DOM: src/page.ts feeds it the media
// query's answer and acts on the change.

/**
 * The site's own cut-off: where site-shared/site.css folds the sidebar into the top bar.
 * max-width is inclusive, so 720px is narrow and 721px is not. style.css uses the same query.
 */
export const NARROW_QUERY = '(max-width: 720px)';

export interface ViewerGate {
  /** The viewer has been started (it starts once, the first time the screen is wide). */
  readonly started: boolean;
  /** Its shortcuts work and it may play: the screen is wide now. */
  readonly live: boolean;
}

/** Before the first look at the screen: nothing started. */
export const NOT_STARTED: ViewerGate = { started: false, live: false };

/**
 * The gate after the screen is (re)measured. Wide: started (from now on) and live. Narrow: not
 * live, and started only if it already was; a started viewer stays loaded, as it was left.
 */
export function viewerGate(prev: ViewerGate, narrow: boolean): ViewerGate {
  return narrow ? { started: prev.started, live: false } : { started: true, live: true };
}
