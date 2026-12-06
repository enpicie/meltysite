// Narrow screens: at a viewport of 900px and under
// the page shows its heading and a one-line notice in place of the viewer, and the viewer does
// not start. The notice itself is CSS (style.css, the @media block at the end), so it is there
// from the first paint and needs no script. This is the script side: whether the viewer has
// started, and whether its keys are live. Pure state, no DOM: src/page.ts feeds it the media
// query's answer and acts on the change.

/**
 * The viewer's cut-off. The bar's controls need a 898px window to sit on one row, so the
 * notice shows up to 900px, wherever the bar would wrap. max-width is inclusive, so 900px is narrow and 901px is not. style.css uses the
 * same query for the notice.
 */
export const NARROW_QUERY = '(max-width: 900px)';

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
