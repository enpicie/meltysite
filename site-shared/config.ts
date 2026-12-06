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
 * (%SITE_NAME% in each index.html, and frame-data's own titles) and the phone bar's
 * wordmark's alt text (below).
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
/**
 * The sidebar's name (SiteNav): the "MELTY BLOOD" lettering lifted out of logo.png, its
 * white outline and red fill kept and the emblem behind it cut away (Noah, 2026-12-02: "even
 * better if we can get a png of the lifted text"). site/public/wordmark.png, 3x the 22px it is
 * shown at; `width` and `height` are its natural size. Its alt text is SITE_NAME. It is at
 * the top of the phone bar and at the foot of the wide sidebar.
 */
export const WORDMARK: { src: string; width: number; height: number } = {
  src: "/wordmark.png",
  width: 469,
  height: 66,
};

// ---- the resources (/learn/) -----------------------------------------------------
/**
 * One resource on the resources page (docs/events-resources-design.md: §2.2, §4.2 and the
 * 2026-12-02 amendment). Every one is a wide card that opens a modal:
 * - `video`: a YouTube video (`url`, any of youtube.com/watch, /shorts/ or youtu.be) or playlist
 *   (youtube.com/playlist?list=). The modal plays it and links out to YouTube; the card's
 *   thumbnail is the video's own. YouTube gives a playlist none, so `cover` names one of its
 *   videos (by id) whose thumbnail fronts it.
 * - `doc`: a written doc hosted elsewhere. The modal holds the description and a link to it,
 *   named by `source`. The card's thumbnail is `excerpt`, the doc's opening lines, set as text;
 *   without one it is the title.
 * - `image`: an infographic in site/public. The modal shows it whole; `thumb` is its top,
 *   cropped for the card; `url` links to the original once there is one.
 * `credit` is who made it, shown on the card under the title and in the modal (Noah, 2026-12-02:
 * "we should also have a note to denote the author"); a factual reference with no author has
 * none. Cards sit two to a row where there is room;
 * `wide` gives a card its row to itself (Noah, 2026-12-02: "lets make beginner video guide
 * wide"). `more` is a second line under the description that points somewhere else: its words,
 * then the address as a link. It is in the modal only: a card is a button and cannot hold a link.
 */
export type Resource = (
  | { kind: "video"; title: string; description: string; url: string; cover?: string; credit?: string }
  | { kind: "doc"; title: string; description: string; url: string; source: string; excerpt?: { heading: string; text: string }; credit?: string }
  | { kind: "image"; title: string; description: string; image: { src: string; width: number; height: number }; thumb: string; url: string | null; credit?: string }
) & { wide?: boolean; more?: { label: string; url: string } };

/** A category on the resources page: its name, then its sub-groups in display order. */
export type ResourceCategory = { name: string; groups: readonly { name: string; items: readonly Resource[] }[] };

/**
 * Noah's starter set, 2026-12-02, as he grouped it. The titles are his. He wrote the
 * descriptions of Beginner Video Guide, Escaping the corner and Melty Mumblings (2026-12-05) and
 * left the rest as they were ("others are fine as is"): taken from the source itself (the
 * video's own title, the doc's own opening lines, the infographic's heading). The Evernote note
 * serves its text only to a browser, so its lines were read from it in one (2026-12-02).
 */
export const RESOURCES: readonly ResourceCategory[] = [
  {
    name: "Beginner",
    groups: [
      {
        name: "Mechanics",
        items: [
          {
            kind: "video",
            title: "Beginner Video Guide",
            description: "Video going over the basics of the game. Especially helpful if you have played another fighting game before.",
            url: "https://youtu.be/yKPJWNZ8Idw",
            credit: "Alps",
            wide: true,
          },
          {
            kind: "image",
            title: "Moons Starter Guide",
            description: "Overview and description of each moon’s specialties and core mechanics.",
            image: { src: "/resources/moons-starter-guide.webp", width: 1000, height: 2000 },
            thumb: "/resources/moons-starter-guide-thumb.webp",
            url: "https://x.com/enpicie/status/2049623570817450357", // where it was posted
            credit: "enpicie",
          },
          {
            kind: "doc",
            title: "Mechanics overview",
            description: "Compiled list of mechanics that are good to know when starting off in MBAACC.",
            url: "https://docs.google.com/document/d/1_-o-1UpulqEX6C8_EhjMc-wgdwWEETDepGHzILzfnQY/edit?usp=sharing",
            source: "Google Docs",
            excerpt: {
              heading: "MBAACC Mechanics for Beginners",
              text: "Rebeat: short for reverse beat; system mechanic allowing C/H moon to cancel “backwards” to any normal that hasn’t been used in the string yet.",
            },
          },
        ],
      },
      {
        name: "Strategy",
        items: [
          {
            kind: "video",
            title: "Escaping the corner",
            description: "Short video guide on how to escape the corner in MBAACC.",
            more: { label: "Full guide here", url: "https://www.youtube.com/watch?v=I7oNR1qNOBg" },
            url: "https://youtube.com/shorts/dOcWDzeoelw",
            credit: "enpicie",
            wide: true,
          },
          {
            kind: "doc",
            title: "How to Learn MBAACC",
            description: "Intended to make learning Melty make sense to players of different fighting game experience levels.",
            url: "https://docs.google.com/document/d/1IByGNk6nI1ftfXxJJ99GqEZH_qkiDLZKL6JyFQ1eXuE/edit?usp=sharing",
            source: "Google Docs",
            excerpt: {
              heading: "About this Guide",
              text: "MBAACC is an old game with 93 characters, many system mechanics, and a lot of jank.",
            },
            credit: "enpicie",
            wide: true,
          },
        ],
      },
    ],
  },
  {
    name: "Experienced",
    groups: [
      {
        name: "Gameplay",
        items: [
          {
            kind: "video",
            title: "Movement discussion",
            description: "Foundations for Melty Blood movement.",
            url: "https://www.youtube.com/watch?v=mYRYyAH7mVE",
            credit: "j.g.",
          },
        ],
      },
      {
        name: "Mentality",
        items: [
          {
            kind: "doc",
            title: "Melty Mumblings",
            description:
              'Series of notes and "rants" by legacy player Butterfree. Contains a lot of helpful perspective about Melty. Recommended for anyone seeking additional insight in the process of learning Melty.',
            url: "https://share.evernote.com/note/ccd22107-9fc3-4143-9794-52c15988267c",
            source: "Evernote",
            excerpt: {
              heading: "Melty Mumblings Archive + Character Study List",
              text: "New players to the game typically struggle to find the relevant resources for Melty Blood.",
            },
            credit: "butterfree",
          },
          {
            kind: "video",
            title: "Melty Yapping streams",
            description: "Stream VODs discussing strategy for learning and improving at Melty",
            url: "https://www.youtube.com/playlist?list=PL3NbUEgkeU7zhT-KzgEr6Sa9xKHPxxyyI",
            cover: "gmpeEiNzUTw", // the playlist's first video, as YouTube's oEmbed reported it on 2026-12-02
            credit: "enpicie",
          },
        ],
      },
    ],
  },
];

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
   * What the Events page (/events/) frames (2026-12-03): melty.here owns the events calendar,
   * not this site. One page per game there; `/aacc` is this community's.
   */
  eventsCalendar: "https://melty.here/aacc",
  steam: "https://store.steampowered.com/app/411370/Melty_Blood_Actress_Again_Current_Code/",
  /** The Download modal's Poverty Caster row (2026-12-03, Noah's address). */
  povertyCaster: "https://povertycaster.com/",
  /** The parts to download by hand, in the Download modal's last row (DOWNLOAD.manualTitle). */
  manual: {
    gameFiles: "https://1g4i.short.gy/mbaacc",
    cccaster: "https://concerto-mbaacc.shib.live/mbaacc/stable",
    concerto: "https://github.com/shiburizu/concerto-mbaacc/releases/latest/download/Concerto.exe",
  },
} as const satisfies UrlTree;

type UrlTree = { readonly [key: string]: string | null | UrlTree };

// ---- the Download modal (home page "Download" button) -------------------------
/**
 * Noah's text for the Download modal (2026-11-24), as he wrote it: `title` is the modal's
 * heading (and its accessible name); `intro` is the text under
 * the heading, one string per paragraph; `steamLine` is the line under the "Steam version"
 * row, `povertyCasterLine` the line under the "Poverty Caster" row (2026-12-03); `manualTitle`
 * and `manualLine` are the last row, which opens in place to show the parts to download by hand
 * (2026-12-05). The modal's button is INSTALLER_URL (above); the Steam row, the Poverty Caster
 * row and the parts link to URLS.steam, URLS.povertyCaster and URLS.manual.
 */
export const DOWNLOAD: { title: string; intro: readonly string[]; steamLine: string; povertyCasterLine: string; manualTitle: string; manualLine: string } = {
  title: "Download Melty Blood",
  intro: [
    'MBAACC "community edition" is the standard for playing online with rollback netcode through CCCaster or Concerto. The community edition is also the standard for offline play and supports many additional tools such as Extended Training Mode and Replay Takeover.',
  ],
  steamLine: "Buy the game on Steam to support the developers.",
  povertyCasterLine: "In-Development new experience for playing Melty with new netcode and lobbies. Requires community edition downloaded first.",
  manualTitle: "If the installer isn't working...",
  manualLine: "Download parts of the community edition manually and add them to the same folder.",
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
export type PageId = "home" | "learn" | "events" | "frame-data" | "sprite-viewer" | "current-codle";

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
 * index.html in the built site. Events is one of them since 2026-12-03: a page of this site
 * that frames melty.here's calendar (site/src/pages/Events.tsx), so the sidebar stays beside it.
 */
export const NAV_GROUPS: readonly (readonly NavItem[])[] = [
  [
    { label: "Home", href: "/", page: "home" },
    { label: "Learn Melty", href: "/learn/", page: "learn" },
    { label: "Events", href: "/events/", page: "events" },
  ],
  [
    { label: "Frame data", href: "/frame-data/", page: "frame-data" },
    { label: "Sprite viewer", href: "/sprite-viewer/", page: "sprite-viewer" },
    { label: "Current Codle", href: "/current-codle/", page: "current-codle" },
  ],
  [
    { label: "Watch Melty", href: URLS.watchMelty, external: true },
    { label: "Match Database", href: URLS.matchDatabase, external: true },
    { label: "Wiki", href: URLS.wiki, external: true },
  ],
];

export const HOME_URL = "/";
