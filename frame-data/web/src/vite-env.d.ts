/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The deployed API endpoint (the Function URL). Unset: same-origin /api/frame-data. */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
