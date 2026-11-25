/**
 * The home page's Discord button and its modal: Noah's text, then one tab per region
 * with that region's servers. Everything shown comes from DISCORD in
 * site-shared/config.ts; each server's icon from DISCORD_ICONS (discordIcons.ts, generated
 * by `npm run discord:icons`). The dialog itself (open, close, focus, content mounted only while
 * open, so no invite link is in the page until then) is the site's one modal, Modal.tsx.
 */
import { DISCORD, type DiscordRegion } from "meltysite-site-shared/config";
import { discordInviteCode } from "meltysite-site-shared/discordInvite";
import { useRef, useState, type KeyboardEvent } from "react";
import { DISCORD_ICONS } from "./discordIcons.ts";
import { ModalBody, ModalButton } from "./Modal.tsx";
import { Row } from "./Page.tsx";

export function DiscordButton() {
  return <ModalButton label="Discord" className="big" titleId="discord-title" content={(close) => <DiscordContent onClose={close} />} />;
}

/** The modal's content: heading and Close, the text, then the region tabs. */
export function DiscordContent({ onClose }: { onClose: () => void }) {
  return (
    <ModalBody titleId="discord-title" title={DISCORD.title} onClose={onClose}>
      {DISCORD.intro.map((paragraph, index) => (
        <p key={index}>{paragraph}</p>
      ))}
      <RegionTabs regions={DISCORD.regions} />
    </ModalBody>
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
            <Row key={`${link.label} ${link.url}`} title={link.label} sub={link.handle} href={link.url} icon={DISCORD_ICONS[discordInviteCode(link.url) ?? ""]} />
          ))}
        </div>
      ))}
    </div>
  );
}
