export type AppEnv = 'dev' | 'prod';

/** Only an explicit VITE_APP_ENV=dev marks a build as DEV; anything else (including unset) is production. */
export function resolveAppEnv(raw: string | undefined): AppEnv {
  return raw?.trim().toLowerCase() === 'dev' ? 'dev' : 'prod';
}

export const DEV_APP_NAME = 'Feltassistent DEV';
export const DEV_MANIFEST_PATH = '/manifest.dev.json';
export const DEV_ROBOTS_TXT = 'User-agent: *\nDisallow: /\n';

/** Rewrites index.html for a DEV build: name, separate manifest and noindex. Production HTML is never passed here. */
export function applyDevHtml(html: string): string {
  return html
    .replace(/<title>[^<]*<\/title>/, `<title>${DEV_APP_NAME}</title>\n    <meta name="robots" content="noindex, nofollow" />`)
    .replace('href="/manifest.json"', `href="${DEV_MANIFEST_PATH}"`)
    .replace(/(name="apple-mobile-web-app-title" content=")[^"]*"/, `$1FA DEV"`)
    .replace(/(property="og:title" content=")[^"]*"/, `$1${DEV_APP_NAME}"`);
}
