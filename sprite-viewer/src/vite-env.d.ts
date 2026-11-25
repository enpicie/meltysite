/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Build-time data URL for the built page (src/data/httpSource.ts siteDataUrl). */
  readonly VITE_DATA_URL?: string;
}
