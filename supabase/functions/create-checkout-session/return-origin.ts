// Kept identical in create-checkout-session and create-customer-portal-session (edge functions cannot share code).
// Per environment: set STRIPE_ALLOWED_RETURN_ORIGINS (comma-separated exact origins). Unset = DEV only.
export const DEV_RETURN_ORIGINS = ["https://feltassistent-dev.bolt.host"];

function normalizeOrigin(raw: string): string | null {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:" && !(url.protocol === "http:" && url.hostname === "localhost")) return null;
    if (url.username || url.password) return null;
    if (url.origin !== raw.trim().replace(/\/$/, "")) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function parseAllowedOrigins(env: string | undefined): string[] {
  if (env === undefined || env.trim() === "") return [...DEV_RETURN_ORIGINS];
  return env
    .split(",")
    .map((v) => normalizeOrigin(v))
    .filter((v): v is string => v !== null);
}

export function resolveReturnOrigin(raw: string | null, allowed: string[]): string | null {
  if (!raw) return null;
  const origin = normalizeOrigin(raw);
  if (!origin) return null;
  return allowed.includes(origin) ? origin : null;
}
