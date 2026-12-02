/**
 * The site's one config file: its name, the sidebar list, and every external URL.
 * Every page (the site package and frame-data) reads from here, so a change made here
 * shows up everywhere on the next build.
 *
 * Find every placeholder with one search for the word PLACEHOLDER.
 * A URL that is null hasn't been decided: the element still shows in its place, as
 * plain text instead of a link, so nothing points at a made-up address.
 */

// ---- the name ------------------------------------------------------------------
/**
 * The site's name, in normal case (ruled 2026-11-24). It is the page titles' suffix
 * (%SITE_NAME% in each index.html, and frame-data's own titles) and the sidebar logo,
 * which CSS shows in capitals.
 */
export const SITE_NAME = "Melty Blood AACC";
/**
 * The home page title: the game's full logo, with its drop shadow (Noah, 2026-11-24/25),
 * drawn by HomeTitle (site/src/pages/Home.tsx) as the page's one <h1>, whose name is `alt`.
 * The file is site/public/logo.png, used as it is; `width` and `height` are its natural
 * size, so the page keeps the space while it loads.
 */
export const HOME_LOGO: { src: string; alt: string; width: number; height: number } = {
  src: "/logo.png",
  alt: "Melty Blood Actress Again Current Code",
  width: 933,
  height: 332,
};

// ---- the download --------------------------------------------------------------
/**
 * The ONE installer link: the GitHub page of the all-in-one installer's latest release,
 * which offers MeltyBloodSetup.exe. It follows new releases with no site change (GitHub's
 * "latest" skips drafts and prereleases); Noah chose this over a link to one release on
 * 2026-11-25, so the link names no version. A new game client will replace the installer:
 * repointing is an edit here and nowhere else.
 */
export const INSTALLER_URL: string | null = "https://github.com/chzylee/mbaacc-all-in-one/releases/latest";

// ---- every other external URL ------------------------------------------------
export const URLS = {
  watchMelty: "https://watch.meltyblood.org/",
  matchDatabase: "https://mbaacc.melty.games/",
  /** The sidebar's Wiki entry (2026-11-25, Noah's address). */
  wiki: "https://mizuumi.wiki/w/Melty_Blood/MBAACC",
  /**
   * The sidebar's Events entry (2026-12-02): melty.here owns the events calendar, not this
   * site. One page per game there; `/aacc` is this community's.
   */
  eventsCalendar: "https://melty.here/aacc",
  steam: "https://store.steampowered.com/app/411370/Melty_Blood_Actress_Again_Current_Code/",
  /** "Installer not working?" fallback in the Download modal. */
  manual: {
    gameFiles: null, // PLACEHOLDER: undecided
    cccaster: null, // PLACEHOLDER: undecided
    concerto: null, // PLACEHOLDER: undecided
  },
  /** The four rows on Learn Melty. */
  learn: {
    beginnersGuide: null, // PLACEHOLDER: undecided
    beginnerCharacters: null, // PLACEHOLDER: undecided
    mizuumiWiki: null, // PLACEHOLDER: undecided
    matchVideos: null, // PLACEHOLDER: undecided
  },
} as const satisfies UrlTree;

type UrlTree = { readonly [key: string]: string | null | UrlTree };

// ---- the Download modal (home page "Download" button) -------------------------
/**
 * Noah's text for the Download modal (2026-11-24), as he wrote it: `title` is the modal's
 * heading (and its accessible name); `intro` is the text under
 * the heading, one string per paragraph; `steamLine` is the line under the "Steam version"
 * row. The modal's button is INSTALLER_URL (above); the Steam row and the "Installer not
 * working?" downloads link to URLS.steam and URLS.manual.
 */
export const DOWNLOAD: { title: string; intro: readonly string[]; steamLine: string } = {
  title: "Download Melty Blood",
  intro: [
    'MBAACC "community edition" is the standard for playing online with rollback netcode through CCCaster or Concerto. The community edition is also the standard for offline play and supports many additional tools such as Extended Training Mode and Replay Takeover.',
  ],
  steamLine: "Buy the game on Steam to support the developers.",
};

// ---- the Discord modal (home page "Discord" button) ---------------------------
/**
 * Noah's text and servers for the Discord modal (2026-11-24), as he wrote them. Edit freely:
 * `intro` is the main text at the top, one string per paragraph; `regions` is one tab
 * each, in order, the first open by default. A link's `handle` (a channel, such as
 * "#lfg-na") shows under its label; leave it out when there is none. The invite links are
 * only put on the page while the modal is open.
 */
export type DiscordLink = { label: string; handle?: string; url: string };
export type DiscordRegion = { name: string; links: readonly DiscordLink[] };

export const DISCORD: { title: string; intro: readonly string[]; regions: readonly DiscordRegion[] } = {
  title: "Discord Community",
  intro: [
    "As an older fighting game, MBAACC has survived through online play via Discord and its community has changed significantly over the years.",
    "MBAACC Discord servers are the home base for finding online matches and chatting with others who enjoy Melty Blood. Each region has its own main server.",
  ],
  regions: [
    {
      name: "North America",
      links: [
        { label: "Matchmaking & Resources", url: "https://discord.gg/w5hqYGnu5q" },
        { label: "Community Chat", handle: "#lfg-na", url: "https://discordapp.com/invite/33cskPv" },
      ],
    },
    {
      name: "LATAM North",
      links: [{ label: "Matchmaking & Community", url: "https://discord.gg/HtsnBJ4yat" }],
    },
    {
      name: "South America",
      links: [{ label: "Matchmaking & Community", url: "https://discord.gg/K3aaVmE" }],
    },
    {
      name: "EMEA",
      links: [
        // The same server as North America's Community Chat, a different channel: intended.
        { label: "Matchmaking & Chat", handle: "#lfg-eu", url: "https://discordapp.com/invite/33cskPv" },
        { label: "Events & Community", url: "https://discord.gg/uspTG5VDxR" },
      ],
    },
    {
      name: "Asia",
      links: [{ label: "Matchmaking & Community", url: "https://discord.gg/xNB9DJH5a6" }],
    },
  ],
};

// ---- the home page art -------------------------------------------------------
/**
 * The art behind the home page title: a 16:9 landscape image, and a separate 4:5 crop
 * used on phones (560px wide and under). Keep the centre calm: the title sits there.
 * Paths or URLs; for files in site/public/, use a root path such as "/art/home-16x9.jpg".
 * While both are null the stage is plain dark.
 */
export const HOME_ART: { landscape: string | null; portrait: string | null } = {
  landscape: null, // PLACEHOLDER: no art yet
  portrait: null, // PLACEHOLDER: no art yet
};

// ---- the sidebar ---------------------------------------------------------------
/** Pages that can be marked as the current one. */
export type PageId = "home" | "learn" | "events" | "frame-data" | "sprite-viewer";

type NavItem = {
  label: string;
  /** null: shown as plain text, not a link. */
  href: string | null;
  /** The page this item is, so the sidebar can mark it. */
  page?: PageId;
  external?: boolean;
};

/**
 * The sidebar, top to bottom. Groups are separated by a rule: the site's own sections, tools,
 * outside links. Site links are root-absolute with a trailing slash; each one is a real
 * index.html in the built site.
 *
 * Events is the one exception, and deliberately so (2026-12-02): it is an outside link sitting
 * in the first group rather than the last, because the calendar moved to melty.here and Noah
 * asked for the entry to stay where visitors already look for it. A group is a place in the
 * site, not a promise about where a link points.
 */
export const NAV_GROUPS: readonly (readonly NavItem[])[] = [
  [
    { label: "Home", href: "/", page: "home" },
    { label: "Learn Melty", href: "/learn/", page: "learn" },
    { label: "Events", href: URLS.eventsCalendar, external: true },
  ],
  [
    { label: "Frame data", href: "/frame-data/", page: "frame-data" },
    { label: "Sprite viewer", href: "/sprite-viewer/", page: "sprite-viewer" },
  ],
  [
    { label: "Watch Melty", href: URLS.watchMelty, external: true },
    { label: "Match Database", href: URLS.matchDatabase, external: true },
    { label: "Wiki", href: URLS.wiki, external: true },
  ],
];

export const HOME_URL = "/";
