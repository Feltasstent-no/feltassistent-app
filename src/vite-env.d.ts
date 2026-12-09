/// <reference types="vite/client" />

declare const __BUILD_TIME__: string;
declare const __BUILD_ID__: string;

interface ImportMetaEnv {
  /** "true" shows the AI button in the scorecard lab. The server switch still decides. */
  readonly VITE_SCORECARD_AI_ENABLED?: string;
}
