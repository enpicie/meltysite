/**
 * Get the Game (/get/): reached from the home page's button, not from the sidebar.
 * One download button (the single INSTALLER_URL), the Steam version, and the parts
 * to download by hand if the installer doesn't work.
 */
import { INSTALLER_URL, URLS } from "meltysite-site-shared/config";
import { ExternalLink, Panel, Row } from "../Page.tsx";

export function GetTheGame() {
  return (
    <Panel title="Get the Game">
      {/* PLACEHOLDER: intro copy */}
      <p>One or two lines: the free community installer sets up the game and everything needed to play online.</p>
      <div>
        {INSTALLER_URL ? (
          <a className="big fill" href={INSTALLER_URL}>Download the installer</a>
        ) : (
          <span className="big fill">Download the installer</span>
        )}
      </div>
      {/* PLACEHOLDER: what the installer includes */}
      <p className="small muted">Includes the game, CCCaster (rollback netplay), Concerto (lobbies) and training tools.</p>
      <hr className="rule" />
      <div className="stack">
        {/* PLACEHOLDER: row copy */}
        <Row title="Steam version" sub="Buy the game to support the developer." href={URLS.steam} />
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
    </Panel>
  );
}
