/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The deployed API endpoint (Terraform output api_url). Unset: same-origin /api/frame-data. */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
