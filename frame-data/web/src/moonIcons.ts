/**
 * The moon picker's icons and letters: the one place that maps a moon to its icon.
 *
 * The SVGs in assets/moons/ are drawn stand-ins for the site's moon icons. To use
 * the real ones, put the files in assets/moons/ (e.g. crescent.png) and change the
 * three imports below to point at them. Vite fingerprints and bundles whatever is
 * imported here; any image type works, and the icons are drawn at about 20px.
 */
import crescentIcon from "./assets/moons/crescent.svg";
import fullIcon from "./assets/moons/full.svg";
import halfIcon from "./assets/moons/half.svg";

export interface MoonIcon {
  src: string;
  /** The letter shown beside the icon: C, H or F. */
  letter: string;
}

export const MOON_ICONS: Readonly<Record<string, MoonIcon>> = {
  Crescent_Moon: { src: crescentIcon, letter: "C" },
  Half_Moon: { src: halfIcon, letter: "H" },
  Full_Moon: { src: fullIcon, letter: "F" },
};
