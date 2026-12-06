/**
 * The moon picker's icons and letters: the one place that maps a moon to its icon.
 *
 * The SVGs are the site's moon icons, in site-shared/moons/ (the same three files as the sprite
 * viewer's public/moons/). To change one, replace the file or point the import below at a new
 * one. Vite fingerprints and bundles whatever is imported here; any image type works, and the
 * icons are drawn at 20px.
 */
import crescentIcon from "meltysite-site-shared/moons/crescent.svg";
import fullIcon from "meltysite-site-shared/moons/full.svg";
import halfIcon from "meltysite-site-shared/moons/half.svg";

export interface MoonIcon {
  src: string;
  /** The letter shown beside the icon: C, F or H. */
  letter: string;
}

export const MOON_ICONS: Readonly<Record<string, MoonIcon>> = {
  Crescent_Moon: { src: crescentIcon, letter: "C" },
  Full_Moon: { src: fullIcon, letter: "F" },
  Half_Moon: { src: halfIcon, letter: "H" },
};
