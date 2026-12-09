import { resolveAppEnv } from './app-env';

export const RELEASE = 'P3-A.5 – DFS Beta Polish';
export const AI_CONTRACT = 'v3';

export interface VersionInfo {
  env: 'DEV' | 'PROD';
  release: string;
  builtAt: string | null;
  aiContract: string;
  buildId: string | null;
}

/** Build time and id are stamped by the bundler; null when the code runs outside a normal build. */
export function versionInfo(rawEnv: string | undefined, builtAt: string | null, buildId: string | null): VersionInfo {
  return {
    env: resolveAppEnv(rawEnv) === 'dev' ? 'DEV' : 'PROD',
    release: RELEASE,
    builtAt: builtAt && !Number.isNaN(Date.parse(builtAt)) ? builtAt : null,
    aiContract: AI_CONTRACT,
    buildId: buildId?.trim() ? buildId.trim() : null,
  };
}

export function formatBuildTime(iso: string | null): string {
  if (!iso) return 'Ukjent';
  return new Date(iso).toLocaleString('nb-NO', { dateStyle: 'medium', timeStyle: 'short' });
}

export function currentVersionInfo(): VersionInfo {
  return versionInfo(
    import.meta.env.VITE_APP_ENV,
    typeof __BUILD_TIME__ !== 'undefined' ? __BUILD_TIME__ : null,
    typeof __BUILD_ID__ !== 'undefined' ? __BUILD_ID__ : null,
  );
}
