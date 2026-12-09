import { parse } from 'node-html-parser';
import { detectDfsDocumentType } from '../coverage';
import { DFS_CALENDAR_PATH, DFS_PERIODS } from '../geography';

/*
 * Rules for the server-side LegacyDfsHtmlAdapter (P3-A.4 §10). Pure: no network here. Only public pages on the
 * allowlisted host and paths; no login, cookies, CAPTCHA handling or proxies. Every address the server is about to
 * request, and every redirect target, passes validateDfsFetchUrl.
 */

export const DFS_ADAPTER_VERSION = 'legacy-dfs-html/1.0';
export const DFS_USER_AGENT = 'Feltassistenten-DFS-Beta/1.0 (offentlig kalender og lagoppsett; ingen innlogging; lav frekvens)';

export const DFS_FETCH_LIMITS = {
  timeoutMs: 15_000,
  maxBytes: 3_000_000,
  maxRedirects: 2,
  maxConcurrency: 1,
  maxRetries: 2,
  backoffMs: [10_000, 30_000],
} as const;

export const DFS_FETCH_HOSTS = ['mittdfs.no', 'www.mittdfs.no'] as const;
export const DFS_ENTRY_LIST_PATH = `${DFS_CALENDAR_PATH}pamelding/`;

const NUM = /^\d{1,12}$/;
const IDS = /^\d{1,9}(?:,\d{1,9}){0,19}$/;

export type DfsFetchKind = 'calendar' | 'entry_list';
export type DfsUrlRejection = 'invalid' | 'not_https' | 'host_not_allowed' | 'credentials' | 'port' | 'path_not_allowed' | 'query_not_allowed';

export function validateDfsFetchUrl(value: string): { ok: true; kind: DfsFetchKind; url: string } | { ok: false; reason: DfsUrlRejection } {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  if (url.protocol !== 'https:') return { ok: false, reason: 'not_https' };
  if (url.username || url.password) return { ok: false, reason: 'credentials' };
  if (url.port) return { ok: false, reason: 'port' };
  if (!(DFS_FETCH_HOSTS as readonly string[]).includes(url.hostname)) return { ok: false, reason: 'host_not_allowed' };
  if (url.hash) return { ok: false, reason: 'query_not_allowed' };
  const params = [...url.searchParams.entries()];
  const only = (allowed: Record<string, RegExp>, required: string[]) =>
    params.every(([k, v]) => allowed[k]?.test(v)) && required.every((k) => url.searchParams.has(k)) && new Set(params.map(([k]) => k)).size === params.length;
  if (url.pathname === DFS_CALENDAR_PATH) {
    const times = new RegExp(`^(?:${DFS_PERIODS.join('|')})$`);
    return only({ time: times, includeLocal: /^False$/, a: /^False$/, region: IDS }, ['time', 'region']) ? { ok: true, kind: 'calendar', url: url.toString() } : { ok: false, reason: 'query_not_allowed' };
  }
  if (url.pathname === DFS_ENTRY_LIST_PATH) {
    return only({ eventId: NUM, arrType: /^STEVNE$/, type: /^\d{1,2}$/ }, ['eventId', 'type']) ? { ok: true, kind: 'entry_list', url: url.toString() } : { ok: false, reason: 'query_not_allowed' };
  }
  return { ok: false, reason: 'path_not_allowed' };
}

/** The entry list for one competition day. The day index is the page's own `type` parameter, never a date. */
export function buildDfsEntryListUrl(externalEventId: string, dayIndex: number): string | null {
  if (!NUM.test(externalEventId) || !Number.isInteger(dayIndex) || dayIndex < 0 || dayIndex > 30) return null;
  return `https://mittdfs.no${DFS_ENTRY_LIST_PATH}?eventId=${externalEventId}&arrType=STEVNE&type=${dayIndex}`;
}

function ipv4Parts(ip: string): number[] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!m) return null;
  const parts = m.slice(1).map(Number);
  return parts.every((p) => p <= 255) ? parts : null;
}

/** Loopback, private, link-local, CGNAT, multicast, reserved and IPv4-mapped equivalents. Unknown formats count as private. */
export function isPrivateAddress(ip: string): boolean {
  const v4 = ipv4Parts(ip);
  if (v4) {
    const [a, b] = v4;
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
  }
  const v6 = ip.toLowerCase().replace(/^\[|\]$/g, '');
  if (!v6.includes(':')) return true;
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(v6);
  if (mapped) return isPrivateAddress(mapped[1]);
  return v6 === '::' || v6 === '::1' || /^f[cd]/.test(v6) || /^fe[89ab]/.test(v6) || /^ff/.test(v6) || v6.startsWith('::ffff:') || v6.startsWith('64:ff9b:');
}

export type DfsResponseClass =
  | { kind: 'ok' }
  | { kind: 'redirect' }
  | { kind: 'blocked'; status: number; retryAfterMs: number | null }
  | { kind: 'retryable'; status: number }
  | { kind: 'not_found'; status: number }
  | { kind: 'unexpected'; status: number };

export function parseRetryAfter(value: string | null, now: Date): number | null {
  if (!value) return null;
  const t = value.trim();
  if (/^\d{1,7}$/.test(t)) return Number(t) * 1000;
  const at = Date.parse(t);
  return Number.isNaN(at) ? null : Math.max(0, at - now.getTime());
}

export function classifyDfsResponse(status: number, retryAfter: string | null, now: Date): DfsResponseClass {
  if (status >= 200 && status < 300) return { kind: 'ok' };
  if ([301, 302, 303, 307, 308].includes(status)) return { kind: 'redirect' };
  if (status === 403 || status === 429 || status === 401) return { kind: 'blocked', status, retryAfterMs: parseRetryAfter(retryAfter, now) };
  if (status >= 500 && status < 600) return { kind: 'retryable', status };
  if (status === 404 || status === 410) return { kind: 'not_found', status };
  return { kind: 'unexpected', status };
}

export function isAcceptedContentType(value: string | null): boolean {
  const t = (value ?? '').split(';')[0].trim().toLowerCase();
  return t === 'text/html' || t === 'application/xhtml+xml';
}

export type DfsDocumentCheck =
  | { ok: true; kind: DfsFetchKind; empty: boolean }
  | { ok: false; reason: 'login_page' | 'error_page' | 'wrong_document' | 'structure_changed' | 'empty_body' };

/**
 * Document type is checked before parsing. A login page, an error page or a page whose structure no longer matches is
 * never treated as "no events" or "no registrations". An empty calendar counts as empty only when the filter form is
 * there and the page states nothing else.
 */
export function checkDfsDocument(html: string, expected: DfsFetchKind): DfsDocumentCheck {
  if (typeof html !== 'string' || html.trim().length < 50) return { ok: false, reason: 'empty_body' };
  const root = parse(html, { comment: false });
  root.querySelectorAll('script, style, noscript, template').forEach((n) => n.remove());
  if (root.querySelector('input[type="password"], input[type=password]')) return { ok: false, reason: 'login_page' };
  const type = detectDfsDocumentType(html);
  if (type === 'unknown') {
    const title = (root.querySelector('title')?.text ?? '').toLowerCase();
    if (/(logg inn|innlogging|login|sign in)/.test(title)) return { ok: false, reason: 'login_page' };
    if (/(feil|error|not found|ikke funnet|unavailable|utilgjengelig|server error)/.test(title)) return { ok: false, reason: 'error_page' };
  }
  if (expected === 'calendar') {
    if (type === 'calendar') return { ok: true, kind: 'calendar', empty: false };
    if (type === 'entry_list') return { ok: false, reason: 'wrong_document' };
    const hasFilterForm = !!root.querySelector('select#uxGunRegion');
    return hasFilterForm ? { ok: true, kind: 'calendar', empty: true } : { ok: false, reason: 'structure_changed' };
  }
  if (type === 'entry_list') return { ok: true, kind: 'entry_list', empty: false };
  if (type === 'calendar') return { ok: false, reason: 'wrong_document' };
  return { ok: false, reason: 'structure_changed' };
}

export function backoffFor(attempt: number): number {
  return DFS_FETCH_LIMITS.backoffMs[Math.min(attempt, DFS_FETCH_LIMITS.backoffMs.length - 1)];
}
