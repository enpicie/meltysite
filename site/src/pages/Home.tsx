/**
 * Home (/): a full-area stage with the title and two buttons, then a short
 * "About the game" reached by scrolling. Nothing sits below that.
 */
import { HOME_ART, HOME_LOGO } from "meltysite-site-shared/config";
import { DiscordButton } from "../Discord.tsx";
import { DownloadButton } from "../Download.tsx";
import { ExternalLink } from "../Page.tsx";

export function Home() {
  return (
    <main id="content" tabIndex={-1}>
      <section className="stage home-stage gutter">
        <StageArt art={HOME_ART} />
        <HomeTitle />
        <div className="buttons">
          <DownloadButton />
          <DiscordButton />
        </div>
      </section>
      <section className="about gutter" aria-labelledby="about-title">
        <div className="about-inner">
          <h2 id="about-title">About the game</h2>
          {/* Noah's text (2026-12-05), as he wrote it. */}
          <p className="muted">
            Melty Blood Actress Again Current Code (MBAACC) is the 5th version in fighting game series based off Type
            Moon's visual novel <ExternalLink href="https://en.wikipedia.org/wiki/Tsukihime">Tsukihime</ExternalLink>{" "}
            developed by{" "}
            <ExternalLink href="https://en.wikipedia.org/wiki/French_Bread_%28game_developer%29">French Bread</ExternalLink>.
            It was originally released in arcades on July 29, 2010 and it was first released worldwide on{" "}
            <ExternalLink href="https://store.steampowered.com/app/411370/Melty_Blood_Actress_Again_Current_Code/">Steam</ExternalLink>{" "}
            by Arc System Works in April 20, 2016.
          </p>
          <p className="muted">
            MBAACC is at its peak popularity in current day, featured as a main game at multiple FGC majors since 2025.
            Climax of Night 2025 also set a new record for most entrants in a Melty Blood tournament.
          </p>
          <p className="muted">
            MBAACC is still played in some Japanese arcades and at various locals worldwide. It has a very active
            online community with multiple online tournament series and new community tools.
          </p>
        </div>
      </section>
    </main>
  );
}

/**
 * The title on the stage: the game's logo (HOME_LOGO in site-shared/config.ts), the page's
 * one <h1>, named by the image's alt text. It sits straight on the stage: the image is
 * transparent and carries its own shadow.
 */
export function HomeTitle() {
  return (
    <h1 className="home-logo">
      <img src={HOME_LOGO.src} alt={HOME_LOGO.alt} width={HOME_LOGO.width} height={HOME_LOGO.height} />
    </h1>
  );
}

/**
 * The art behind the title (HOME_ART in site-shared/config.ts): the 16:9 image, with
 * the 4:5 crop on phones. With no art there is nothing here and the stage is plain dark.
 * Decorative, so the image has no alt text.
 */
export function StageArt({ art }: { art: { landscape: string | null; portrait: string | null } }) {
  const fallback = art.landscape ?? art.portrait;
  if (!fallback) return null;
  return (
    <picture className="stage-art">
      {art.portrait && art.landscape && <source media="(max-width: 560px)" srcSet={art.portrait} />}
      <img src={fallback} alt="" />
    </picture>
  );
}
