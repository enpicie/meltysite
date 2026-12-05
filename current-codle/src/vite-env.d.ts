/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Build-time URL of the data folder for the built page (Terraform output current_codle_data_url of terraform/data; src/data.ts dataUrl). */
  readonly VITE_CODLE_DATA_URL?: string;
  /** Build-time URL of the stats endpoint (Terraform output current_codle_stats_url; src/tally-client.ts tallyUrl). */
  readonly VITE_CURRENT_CODLE_STATS_URL?: string;
}
