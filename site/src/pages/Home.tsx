/**
 * Home (/): a full-area stage with the title and two buttons, then a short
 * "About the game" reached by scrolling. Nothing sits below that.
 */
import { GET_THE_GAME_URL, HOME_ART, HOME_TITLE } from "meltysite-site-shared/config";
import { DiscordButton } from "../Discord.tsx";

export function Home() {
  return (
    <main id="content" tabIndex={-1}>
      <section className="stage home-stage gutter">
        <StageArt art={HOME_ART} />
        <HomeTitle />
        <div className="buttons">
          <a className="big fill" href={GET_THE_GAME_URL}>Get the Game</a>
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
 * The title on the stage, from HOME_TITLE in site-shared/config.ts.
 * PLACEHOLDER: text as the wireframe draws it. If the full game logo image replaces it,
 * this component is the one place to change (keep an <h1>, with the image's alt text as its name).
 */
export function HomeTitle() {
  return (
    <div className="title">
      <span className="play">{HOME_TITLE.above}</span>
      <h1>
        {HOME_TITLE.before}
        <span>{HOME_TITLE.accent}</span>
        {HOME_TITLE.after}
      </h1>
    </div>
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
