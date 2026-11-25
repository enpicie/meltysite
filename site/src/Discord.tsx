/**
 * The home page's Discord button and its modal: Noah's text, then one tab per region
 * with that region's servers. Everything shown comes from DISCORD in
 * site-shared/config.ts.
 *
 * A native <dialog> opened with showModal(): the browser holds focus inside, closes it
 * on Escape and makes the page behind inert. It also closes on its Close button and on
 * a click on the backdrop, and focus goes back to the Discord button.
 * The content (and so every invite link) is only rendered while the modal is open.
 */
import { DISCORD, type DiscordRegion } from "meltysite-site-shared/config";
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { Row } from "./Page.tsx";

export function DiscordButton() {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  // Open once the content is mounted, so showModal() can focus inside it.
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
  }, [open]);

  const onClose = () => {
    setOpen(false);
    button.current?.focus();
  };
  // A click on the dialog element itself (not its content) is a click on the backdrop.
  const onClick = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget) dialog.current?.close();
  };

  return (
    <>
      <button type="button" className="big" ref={button} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        Discord
      </button>
      <dialog className="modal" ref={dialog} aria-labelledby="discord-title" onClose={onClose} onClick={onClick}>
        {open && <DiscordContent onClose={() => dialog.current?.close()} />}
      </dialog>
    </>
  );
}

/** The modal's content: heading and Close, the text, then the region tabs. */
export function DiscordContent({ onClose }: { onClose: () => void }) {
  return (
    <div className="modal-body">
      <div className="modal-head">
        <h2 id="discord-title">Discord</h2>
        <button type="button" className="modal-close" onClick={onClose}>Close</button>
      </div>
      {DISCORD.intro.map((paragraph, index) => (
        <p key={index}>{paragraph}</p>
      ))}
      <RegionTabs regions={DISCORD.regions} />
    </div>
  );
}

/**
 * WAI-ARIA tabs with automatic activation: arrow keys (and Home/End) move between tabs and
 * show that region; only the selected tab is in the Tab order.
 */
function RegionTabs({ regions }: { regions: readonly DiscordRegion[] }) {
  const [selected, setSelected] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  const select = (index: number) => {
    setSelected(index);
    tabs.current[index]?.focus();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const last = regions.length - 1;
    const next = { ArrowRight: selected === last ? 0 : selected + 1, ArrowLeft: selected === 0 ? last : selected - 1, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(next);
  };

  return (
    <div className="regions">
      <div className="tabs" role="tablist" aria-label="Regions" onKeyDown={onKeyDown}>
        {regions.map((region, index) => (
          <button
            key={region.name}
            type="button"
            role="tab"
            className="tab"
            id={`discord-tab-${index}`}
            aria-controls={`discord-panel-${index}`}
            aria-selected={index === selected}
            tabIndex={index === selected ? 0 : -1}
            ref={(element) => {
              tabs.current[index] = element;
            }}
            onClick={() => select(index)}
          >
            {region.name}
          </button>
        ))}
      </div>
      {regions.map((region, index) => (
        <div
          key={region.name}
          role="tabpanel"
          className="stack"
          id={`discord-panel-${index}`}
          aria-labelledby={`discord-tab-${index}`}
          hidden={index !== selected}
        >
          {region.links.map((link) => (
            <Row key={`${link.label} ${link.url}`} title={link.label} sub={link.handle} href={link.url} />
          ))}
        </div>
      ))}
    </div>
  );
}
