/**
 * Loads the pages and the sidebar against config values chosen by the test, so tests
 * check what the code does with a value (null → plain text, set → a link) rather than
 * what site-shared/config.ts happens to hold today. Filling in a URL or renaming the
 * site there must never need a test edit.
 */
import * as real from "meltysite-site-shared/config";
import { vi } from "vitest";

const CONFIG = "meltysite-site-shared/config";
const ICONS = "../src/discordIcons.ts";

type Urls = {
  watchMelty: string;
  matchDatabase: string;
  steam: string | null;
  manual: { gameFiles: string | null; cccaster: string | null; concerto: string | null };
  learn: { beginnersGuide: string | null; beginnerCharacters: string | null; mizuumiWiki: string | null; matchVideos: string | null };
};

export type ConfigOverrides = {
  SITE_NAME?: string;
  INSTALLER_URL?: string | null;
  URLS?: Urls;
  HOME_ART?: { landscape: string | null; portrait: string | null };
  DISCORD?: typeof real.DISCORD;
  /** In place of the generated DISCORD_ICONS map (site/src/discordIcons.ts). */
  ICONS?: Readonly<Record<string, string>>;
};

/** Every undecided URL null. */
export const ALL_NULL: Required<Pick<ConfigOverrides, "INSTALLER_URL" | "URLS">> = {
  INSTALLER_URL: null,
  URLS: {
    watchMelty: "https://watch.example/",
    matchDatabase: "https://matches.example/",
    steam: null,
    manual: { gameFiles: null, cccaster: null, concerto: null },
    learn: { beginnersGuide: null, beginnerCharacters: null, mizuumiWiki: null, matchVideos: null },
  },
};

/** Every URL set, each to a distinct address. */
export const ALL_SET: Required<Pick<ConfigOverrides, "INSTALLER_URL" | "URLS">> = {
  INSTALLER_URL: "https://dl.example/installer/latest",
  URLS: {
    watchMelty: "https://watch.example/",
    matchDatabase: "https://matches.example/",
    steam: "https://steam.example/app",
    manual: { gameFiles: "https://files.example/game", cccaster: "https://files.example/cccaster", concerto: "https://files.example/concerto" },
    learn: {
      beginnersGuide: "https://learn.example/guide",
      beginnerCharacters: "https://learn.example/characters",
      mizuumiWiki: "https://learn.example/wiki",
      matchVideos: "https://learn.example/videos",
    },
  },
};

/** Fresh copies of the modules under test, reading `overrides` in place of the real config. */
export async function withConfig(overrides: ConfigOverrides) {
  vi.resetModules();
  vi.doMock(CONFIG, () => ({ ...real, ...overrides }));
  if (overrides.ICONS) vi.doMock(ICONS, () => ({ DISCORD_ICONS: overrides.ICONS }));
  const [home, download, learn, nav, discord] = await Promise.all([
    import("../src/pages/Home.tsx"),
    import("../src/Download.tsx"),
    import("../src/pages/Learn.tsx"),
    import("meltysite-site-shared/SiteNav"),
    import("../src/Discord.tsx"),
  ]);
  return { Home: home.Home, DownloadContent: download.DownloadContent, Learn: learn.Learn, SiteNav: nav.SiteNav, DiscordContent: discord.DiscordContent };
}

export function resetConfig() {
  vi.doUnmock(CONFIG);
  vi.doUnmock(ICONS);
  vi.resetModules();
}

/** The text as React writes it into markup (for names with &, <, > or quotes). */
export function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
}
