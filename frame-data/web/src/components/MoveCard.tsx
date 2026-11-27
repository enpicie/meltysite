import { memo, useEffect, useReducer } from "react";
import type { Move } from "../../../shared/types.ts";
import { HITBOX_START, type HitboxEvent, type HitboxState, cardFields, displayValue, fieldLabel, hitboxStep, hitboxWait, imageUrl, isEmptyValue } from "../model.ts";

/** One move: its hitbox image and its rows (cardFields: no alts), known fields in canonical order. */
export const MoveCard = memo(function MoveCard({ move, label, id }: { move: Move; label: string; id: string }) {
  const src = imageUrl(move);
  return (
    <article className="move" aria-labelledby={id}>
      <h3 id={id} className="move-title">{label}</h3>
      {src ? (
        <Hitbox key={src} src={src} label={label} />
      ) : isEmptyValue(move.image) ? (
        <div className="hitbox"><span className="hitbox-note">No hitbox image</span></div>
      ) : (
        // Not an http(s) URL: show what the data holds rather than hiding it (never as a link or <img>).
        <div className="hitbox">
          <span className="hitbox-note">
            Image (not a web address):
            <code className="image-raw">{displayValue(move.image)}</code>
          </span>
        </div>
      )}
      <dl className="fields">
        {cardFields(move).map((field) => {
          const value = move[field];
          return (
            <div key={field} className="field">
              <dt>{fieldLabel(field)}</dt>
              {isEmptyValue(value) ? (
                <dd className="empty">
                  <span aria-hidden="true">—</span>
                  <span className="sr-only">none</span>
                </dd>
              ) : Array.isArray(value) && value.every((v) => typeof v === "string") ? (
                <dd>
                  <ul className="chips">
                    {value.map((entry, i) => <li key={i} className="chip">{entry}</li>)}
                  </ul>
                </dd>
              ) : (
                <dd>{displayValue(value)}</dd>
              )}
            </div>
          );
        })}
      </dl>
    </article>
  );
});

/**
 * The image stays in the layout while it loads (a hidden lazy image would never
 * load), with a note behind it until it arrives or fails. A failed picture is
 * tried again (hitboxStep, HITBOX_RETRY_WAITS_MS) as a new <img>, which makes a
 * new request; until the last try fails the card shows it as loading. The wait
 * is cleared with the card, so nothing outlives it. The images are the wiki's;
 * no referrer is sent to it.
 */
function Hitbox({ src, label }: { src: string; label: string }) {
  const [state, dispatch] = useReducer((now: HitboxState, event: HitboxEvent) => hitboxStep(now, event), HITBOX_START);
  const wait = hitboxWait(state);
  useEffect(() => {
    if (wait === null) return;
    const timer = setTimeout(() => dispatch("retry"), wait);
    return () => clearTimeout(timer);
  }, [wait, state.failures]);
  const shown = state.status === "waiting" ? "loading" : state.status;
  return (
    <div className={`hitbox ${shown}`}>
      {shown !== "failed" && (
        <img
          key={state.attempt}
          src={src}
          alt={`Hitbox for ${label}`}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => dispatch("load")}
          onError={() => dispatch("error")}
        />
      )}
      {shown === "loading" && <span className="hitbox-note" aria-hidden="true">Loading image…</span>}
      {shown === "failed" && (
        <span className="hitbox-note">
          Image didn't load. <a href={src} target="_blank" rel="noopener noreferrer">Open it</a>
        </span>
      )}
    </div>
  );
}
