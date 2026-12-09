import { parseDfsCalendar } from '../calendar-parser';
import { parseDfsEntryList } from '../entry-list-parser';
import type { DfsAdapterResult, DfsSourceAdapter } from '../types';
import {
  checkDfsDocument,
  classifyDfsResponse,
  DFS_ADAPTER_VERSION,
  DFS_FETCH_LIMITS,
  DFS_USER_AGENT,
  isAcceptedContentType,
  isPrivateAddress,
  validateDfsFetchUrl,
  type DfsFetchKind,
} from './fetch-policy';

/*
 * LegacyDfsHtmlAdapter: reads the public Mitt DFS calendar and entry-list pages server-side. One request per call,
 * no retries here (the job decides, because every attempt counts against the shared budget). The HTML only lives
 * in memory for the duration of one parse; it is never returned to callers that persist data.
 */

export type DfsFetchFailure =
  | 'url_rejected'
  | 'private_address'
  | 'redirect_blocked'
  | 'too_many_redirects'
  | 'blocked'
  | 'retryable'
  | 'not_found'
  | 'unexpected_status'
  | 'content_type'
  | 'too_large'
  | 'timeout'
  | 'network'
  | 'login_page'
  | 'error_page'
  | 'wrong_document'
  | 'structure_changed'
  | 'empty_body';

export type DfsFetchOutcome =
  | { ok: true; kind: DfsFetchKind; html: string; empty: boolean; status: number; bytes: number; durationMs: number }
  | { ok: false; failure: DfsFetchFailure; status: number | null; retryAfterMs: number | null; durationMs: number };

export interface DfsFetchEnv {
  fetch: typeof fetch;
  /** Resolves a host to addresses. Undefined when the runtime cannot resolve; the host allowlist still applies. */
  resolveHost?: (host: string) => Promise<string[]>;
  now: () => Date;
}

async function readLimited(res: Response, maxBytes: number): Promise<string | null> {
  const declared = Number(res.headers.get('content-length') ?? '0');
  if (declared > maxBytes) return null;
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    all.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder('utf-8').decode(all);
}

export async function fetchDfsDocument(env: DfsFetchEnv, startUrl: string, expected: DfsFetchKind): Promise<DfsFetchOutcome> {
  const started = env.now().getTime();
  const fail = (failure: DfsFetchFailure, status: number | null = null, retryAfterMs: number | null = null): DfsFetchOutcome => ({
    ok: false,
    failure,
    status,
    retryAfterMs,
    durationMs: env.now().getTime() - started,
  });
  let url = startUrl;
  for (let hop = 0; hop <= DFS_FETCH_LIMITS.maxRedirects; hop++) {
    const valid = validateDfsFetchUrl(url);
    if (!valid.ok) return fail(hop === 0 ? 'url_rejected' : 'redirect_blocked');
    if (valid.kind !== expected) return fail(hop === 0 ? 'url_rejected' : 'redirect_blocked');
    if (env.resolveHost) {
      let addresses: string[] = [];
      try {
        addresses = await env.resolveHost(new URL(valid.url).hostname);
      } catch {
        return fail('network');
      }
      if (addresses.length === 0 || addresses.some(isPrivateAddress)) return fail('private_address');
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DFS_FETCH_LIMITS.timeoutMs);
    let res: Response;
    try {
      res = await env.fetch(valid.url, {
        method: 'GET',
        redirect: 'manual',
        credentials: 'omit',
        signal: controller.signal,
        headers: { 'User-Agent': DFS_USER_AGENT, Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'nb-NO,nb;q=0.9' },
      });
    } catch (err) {
      clearTimeout(timer);
      return fail(controller.signal.aborted || (err as Error)?.name === 'AbortError' ? 'timeout' : 'network');
    }
    const cls = classifyDfsResponse(res.status, res.headers.get('retry-after'), env.now());
    if (cls.kind === 'redirect') {
      clearTimeout(timer);
      const location = res.headers.get('location');
      await res.body?.cancel().catch(() => undefined);
      if (!location) return fail('redirect_blocked', res.status);
      url = new URL(location, valid.url).toString();
      continue;
    }
    if (cls.kind !== 'ok') {
      clearTimeout(timer);
      await res.body?.cancel().catch(() => undefined);
      if (cls.kind === 'blocked') return fail('blocked', cls.status, cls.retryAfterMs);
      if (cls.kind === 'retryable') return fail('retryable', cls.status);
      if (cls.kind === 'not_found') return fail('not_found', cls.status);
      return fail('unexpected_status', cls.status);
    }
    if (!isAcceptedContentType(res.headers.get('content-type'))) {
      clearTimeout(timer);
      await res.body?.cancel().catch(() => undefined);
      return fail('content_type', res.status);
    }
    let html: string | null;
    try {
      html = await readLimited(res, DFS_FETCH_LIMITS.maxBytes);
    } catch {
      clearTimeout(timer);
      return fail(controller.signal.aborted ? 'timeout' : 'network', res.status);
    }
    clearTimeout(timer);
    if (html === null) return fail('too_large', res.status);
    const check = checkDfsDocument(html, expected);
    if (!check.ok) return fail(check.reason, res.status);
    return { ok: true, kind: expected, html, empty: check.empty, status: res.status, bytes: html.length, durationMs: env.now().getTime() - started };
  }
  return fail('too_many_redirects');
}

export function createLegacyDfsHtmlAdapter(env: DfsFetchEnv): DfsSourceAdapter<{ url: string }, { url: string }> & {
  fetchEntryList(url: string): Promise<{ outcome: DfsFetchOutcome; parsed: DfsAdapterResult | null }>;
} {
  return {
    id: 'dfs-legacy-html',
    kind: 'legacy_html',
    version: DFS_ADAPTER_VERSION,
    available: true,
    usesNetwork: true,
    async load({ url }) {
      const outcome = await fetchDfsDocument(env, url, 'entry_list');
      return outcome.ok ? parseDfsEntryList(outcome.html, url) : { list: null, issues: [{ code: 'empty_document', message: `Lagoppsett ikke lest (${outcome.failure}).`, severity: 'error' }] };
    },
    async loadCalendar({ url }) {
      const outcome = await fetchDfsDocument(env, url, 'calendar');
      if (!outcome.ok) return { result: null, failure: outcome.failure };
      return { result: outcome.empty ? { events: [], issues: [], rejectedLinks: [] } : parseDfsCalendar(outcome.html), failure: null };
    },
    async fetchEntryList(url) {
      const outcome = await fetchDfsDocument(env, url, 'entry_list');
      return { outcome, parsed: outcome.ok ? parseDfsEntryList(outcome.html, url) : null };
    },
  };
}
