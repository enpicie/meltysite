/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Build-time URL of this page's data folder (src/moves.ts dataUrl). */
  readonly VITE_SITUATION_TOOL_DATA_URL?: string;
  /** Build-time URL of the sprite viewer's game data, which this page reads too (src/game.ts). */
  readonly VITE_DATA_URL?: string;
}
