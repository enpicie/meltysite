/**
 * The home page's Download button and its modal (2026-11-24; it replaced the Get the Game
 * page at /get/). Noah's text (DOWNLOAD in site-shared/config.ts), the one download button
 * (the single INSTALLER_URL), the Steam version, Poverty Caster, and the parts to download by
 * hand if the installer doesn't work. The dialog itself is the site's one modal, Modal.tsx.
 */
import { DOWNLOAD, INSTALLER_URL, URLS } from "meltysite-site-shared/config";
import { ModalBody, ModalButton } from "./Modal.tsx";
import { ExternalLink, Row } from "./Page.tsx";

export function DownloadButton() {
  return <ModalButton label="Download" className="big fill" titleId="download-title" content={(close) => <DownloadContent onClose={close} />} />;
}

/** The modal's content: heading and Close, Noah's text, the installer, Steam, the parts. */
export function DownloadContent({ onClose }: { onClose: () => void }) {
  return (
    <ModalBody titleId="download-title" title={DOWNLOAD.title} onClose={onClose}>
      {DOWNLOAD.intro.map((paragraph, index) => (
        <p key={index}>{paragraph}</p>
      ))}
      <div>
        {INSTALLER_URL ? (
          <a className="big fill" href={INSTALLER_URL}>Download the installer</a>
        ) : (
          <span className="big fill">Download the installer</span>
        )}
      </div>
      <hr className="rule" />
      <div className="stack">
        <Row title="Steam version" sub={DOWNLOAD.steamLine} href={URLS.steam} />
        <Row title="Poverty Caster" sub={DOWNLOAD.povertyCasterLine} href={URLS.povertyCaster} />
        <details>
          {/* PLACEHOLDER: disclosure wording */}
          <summary>Installer not working? Download the parts yourself</summary>
          <div className="stack small">
            {/* PLACEHOLDER: label */}
            <span><ExternalLink href={URLS.manual.gameFiles}>Game files</ExternalLink></span>
            {/* PLACEHOLDER: label */}
            <span><ExternalLink href={URLS.manual.cccaster}>CCCaster</ExternalLink></span>
            {/* PLACEHOLDER: label */}
            <span><ExternalLink href={URLS.manual.concerto}>Concerto</ExternalLink></span>
            {/* PLACEHOLDER: instruction copy */}
            <span className="muted">Extract them into the same folder.</span>
          </div>
        </details>
      </div>
    </ModalBody>
  );
}
