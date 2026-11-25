/**
 * Home (/): a full-area stage with the title and two buttons, then a short
 * "About the game" reached by scrolling. Nothing sits below that.
 */
import { HOME_ART, HOME_LOGO } from "meltysite-site-shared/config";
import { DiscordButton } from "../Discord.tsx";
import { DownloadButton } from "../Download.tsx";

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
          {/* PLACEHOLDER: the wireframe's stand-in paragraph */}
          <p className="muted">
            One short paragraph: what Melty Blood Actress Again Current Code is, and that the community keeps it
            running. Nothing else sits below this.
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
