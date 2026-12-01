/**
 * The home page's Discord button and its modal: Noah's text, then one tab per region
 * with that region's servers. Everything shown comes from DISCORD in
 * site-shared/config.ts; each server's icon from DISCORD_ICONS (discordIcons.ts, generated
 * by `npm run discord:icons`). The dialog itself (open, close, focus, content mounted only while
 * open, so no invite link is in the page until then) is the site's one modal, Modal.tsx; the
 * tabs are RegionTabs.tsx, which this modal is now the only user of.
 */
import { DISCORD } from "meltysite-site-shared/config";
import { discordInviteCode } from "meltysite-site-shared/discordInvite";
import { DISCORD_ICONS } from "./discordIcons.ts";
import { ModalBody, ModalButton } from "./Modal.tsx";
import { Row } from "./Page.tsx";
import { RegionTabs } from "./RegionTabs.tsx";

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
      <RegionTabs
        idPrefix="discord"
        tabs={DISCORD.regions.map((region) => ({
          name: region.name,
          content: region.links.map((link) => (
            <Row key={`${link.label} ${link.url}`} title={link.label} sub={link.handle} href={link.url} icon={DISCORD_ICONS[discordInviteCode(link.url) ?? ""]} />
          )),
        }))}
      />
    </ModalBody>
  );
}
