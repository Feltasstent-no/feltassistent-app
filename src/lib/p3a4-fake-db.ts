import { buildDfsCalendarUrl } from './dfs/geography';
import { buildSyntheticEntryListHtml, SYNTHETIC_PROFILE } from './dfs/synthetic-fixture';
import { buildDfsEntryListUrl } from './dfs/server/fetch-policy';
import { fetchDfsDocument } from './dfs/server/legacy-dfs-adapter';
import type { DfsSyncStore } from './dfs/server/sync-job';
import type { JobRunnerDeps } from './dfs/server/scheduler';
import { createDfsStore } from '../../supabase/functions/dfs-sync/store';

/*
 * Test helper (not a suite): in-memory Supabase client that mirrors the DFS server functions of the planned migration
 * (lock, budget, interval, heartbeat facts) closely enough to run the real job and store against it. No network.
 */

type Row = Record<string, unknown>;
const ISO_Z = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
// Postgres returns timestamptz as «…+00:00»; the store must normalise before comparing as text.
const pgStyle = (r: Row): Row => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'string' && ISO_Z.test(v) ? v.replace('.000Z', '+00:00') : v]));

export interface FakeDbOptions {
  maxPer24h?: number;
  /** Legacy suites run the job directly as «job1» and therefore start holding the lock. */
  lockedBy?: string | null;
}

export function fakeDb(clock: () => number, opts: FakeDbOptions = {}) {
  const iso = (ms = clock()) => new Date(ms).toISOString();
  const lockedBy = opts.lockedBy === undefined ? 'job1' : opts.lockedBy;
  const tables: Record<string, Row[]> = {
    dfs_integration_settings: [{
      id: 1, integration_enabled: true, background_sync_enabled: true, pilot_samlag_ids: ['10042', '10041', '10043', '10040'], time_horizon: 'NextThirtyDays',
      sync_interval_hours: 6, max_requests_per_24h: opts.maxPer24h ?? 100, max_requests_per_run: 20, max_serious_errors: 3, consecutive_serious_errors: 0,
      auto_paused_until: null, blocked_until: null, lock_job_id: lockedBy, lock_expires_at: lockedBy ? iso(clock() + 365 * 86_400_000) : null,
    }],
    dfs_beta_users: [{ user_id: 'u1', enabled: true }, { user_id: 'u2', enabled: false }],
    dfs_user_preferences: [{ user_id: 'u1', auto_sync: true, samlag_ids: [], organizer_filter: [] }],
    profiles: [{ id: 'u1', full_name: SYNTHETIC_PROFILE.fullName, club_name: SYNTHETIC_PROFILE.club, shooter_class: SYNTHETIC_PROFILE.className, dfs_shooter_id: null }],
    dfs_events: [],
    dfs_event_days: [],
    dfs_registrations: [],
    dfs_registration_changes: [],
    dfs_sync_jobs: [{ id: 'job1', trigger: 'manual', status: 'running', started_at: iso() }],
    dfs_request_log: [],
    dfs_scheduler_heartbeats: [],
  };
  const defaults: Record<string, () => Row> = {
    dfs_events: () => ({ first_seen_at: iso(), canceled: false }),
    dfs_event_days: () => ({ status: 'not_examined', last_checked_at: null }),
    dfs_registrations: () => ({ observation_state: 'present', user_status: 'unconfirmed', user_status_at: null, first_observed_at: iso() }),
    dfs_registration_changes: () => ({ seen_at: null }),
    dfs_sync_jobs: () => ({ status: 'running', started_at: iso(), stop_reason: null, requests_made: 0 }),
  };
  let seq = 0;
  const guard = (table: string, old: Row, next: Row) => {
    if (table !== 'dfs_registrations') return Object.assign(old, next);
    const older = typeof next.last_observed_at === 'string' && String(next.last_observed_at) < String(old.last_observed_at);
    const merged: Record<string, unknown> = { ...old, ...next, user_id: old.user_id, registration_key: old.registration_key };
    if (older) for (const k of ['observation_state', 'day_date', 'start_time', 'relay_order', 'target_number', 'class_name', 'last_observed_at']) merged[k] = old[k];
    return Object.assign(old, merged);
  };

  class Query implements PromiseLike<{ data: unknown; error: null | { message: string } }> {
    filters: ((r: Row) => boolean)[] = [];
    op: 'select' | 'update' | 'upsert' | 'insert' = 'select';
    payload: Row | Row[] = {};
    conflict: string[] = [];
    ignore = false;
    mode: 'many' | 'maybe' | 'single' = 'many';
    constructor(readonly table: string) {}
    select() { return this; }
    eq(c: string, v: unknown) { this.filters.push((r) => r[c] === v); return this; }
    neq(c: string, v: unknown) { this.filters.push((r) => r[c] !== v); return this; }
    in(c: string, v: unknown[]) { this.filters.push((r) => v.includes(r[c])); return this; }
    not(c: string, _op: string, v: unknown) { this.filters.push((r) => r[c] !== v && r[c] !== undefined); return this; }
    update(p: Row) { this.op = 'update'; this.payload = p; return this; }
    insert(p: Row | Row[]) { this.op = 'insert'; this.payload = p; return this; }
    upsert(p: Row | Row[], o: { onConflict: string; ignoreDuplicates?: boolean }) { this.op = 'upsert'; this.payload = p; this.conflict = o.onConflict.split(','); this.ignore = !!o.ignoreDuplicates; return this; }
    maybeSingle() { this.mode = 'maybe'; return this; }
    single() { this.mode = 'single'; return this; }
    exec(): Row[] {
      const t = tables[this.table];
      if (!t) throw new Error(`ukjent tabell ${this.table}`);
      const rows = Array.isArray(this.payload) ? this.payload : [this.payload];
      if (this.op === 'select') return t.filter((r) => this.filters.every((f) => f(r)));
      if (this.op === 'update') return t.filter((r) => this.filters.every((f) => f(r))).map((r) => guard(this.table, r, this.payload as Row));
      if (this.op === 'insert') return rows.map((r) => { const n = { id: `${this.table}-${++seq}`, ...defaults[this.table]?.(), ...r }; t.push(n); return n; });
      const out: Row[] = [];
      for (const r of rows) {
        const hit = t.find((x) => this.conflict.every((c) => x[c] === r[c]));
        if (hit) { if (!this.ignore) out.push(guard(this.table, hit, r)); continue; }
        const n = { id: `${this.table}-${++seq}`, ...defaults[this.table]?.(), ...r };
        t.push(n);
        out.push(n);
      }
      return out;
    }
    then<A, B>(res?: ((v: { data: unknown; error: null | { message: string } }) => A | PromiseLike<A>) | null, rej?: ((e: unknown) => B | PromiseLike<B>) | null) {
      let value: { data: unknown; error: null | { message: string } };
      try {
        const rows = this.exec().map(pgStyle);
        value = { data: this.mode === 'many' ? rows : rows[0] ?? null, error: null };
      } catch (e) {
        value = { data: null, error: { message: (e as Error).message } };
      }
      return Promise.resolve(value).then(res, rej);
    }
  }

  const s = tables.dfs_integration_settings[0];
  const lockActive = () => s.lock_job_id != null && Date.parse(String(s.lock_expires_at)) > clock();
  const requests24h = () => tables.dfs_request_log.filter((r) => Date.parse(String(r.reserved_at)) > clock() - 86_400_000).length;
  const latest = (rows: Row[]) => [...rows].sort((a, b) => String(b.started_at).localeCompare(String(a.started_at)))[0] ?? null;

  const facts = (): Row => {
    const scheduled = tables.dfs_sync_jobs.filter((j) => j.trigger === 'scheduled');
    const cycle = latest(scheduled.filter((j) => j.run_mode === 'due' && j.status !== 'skipped'));
    const last = latest(scheduled.filter((j) => j.status !== 'skipped' && j.status !== 'running'));
    const prefs = new Map(tables.dfs_user_preferences.map((p) => [p.user_id, p]));
    return {
      now: iso(),
      integration_enabled: s.integration_enabled,
      background_sync_enabled: s.background_sync_enabled,
      auto_paused_until: s.auto_paused_until,
      blocked_until: s.blocked_until,
      lock_active: lockActive(),
      active_auto_sync_users: tables.dfs_beta_users.filter((b) => b.enabled && prefs.get(b.user_id)?.auto_sync !== false).length,
      requests_24h: requests24h(),
      max_requests_per_24h: s.max_requests_per_24h,
      sync_interval_hours: s.sync_interval_hours,
      last_cycle_started_at: cycle?.started_at ?? null,
      last_scheduled_run: last ? { started_at: last.started_at, status: last.status, stop_reason: last.stop_reason ?? null, run_mode: last.run_mode ?? null } : null,
    };
  };

  const rpcLog: string[] = [];
  const rpc = async (name: string, args: Row = {}) => {
    rpcLog.push(name);
    if (name === 'dfs_try_lock') {
      if (lockActive()) return { data: false, error: null };
      s.lock_job_id = args.p_job_id;
      s.lock_expires_at = iso(clock() + Math.min(Math.max(Number(args.p_ttl_seconds), 30), 900) * 1000);
      return { data: true, error: null };
    }
    if (name === 'dfs_release_lock') {
      if (s.lock_job_id === args.p_job_id) Object.assign(s, { lock_job_id: null, lock_expires_at: null });
      return { data: null, error: null };
    }
    if (name === 'dfs_reserve_request') {
      if (!s.integration_enabled) return { data: { ok: false, reason: 'disabled', wait_ms: 0 }, error: null };
      if (s.lock_job_id !== args.p_job_id) return { data: { ok: false, reason: 'lock_lost', wait_ms: 0 }, error: null };
      if (requests24h() >= Number(s.max_requests_per_24h)) return { data: { ok: false, reason: 'budget', wait_ms: 0 }, error: null };
      const log = tables.dfs_request_log;
      const last = log[log.length - 1];
      const since = last ? clock() - Date.parse(String(last.reserved_at)) : Infinity;
      if (since < 5000) return { data: { ok: false, reason: 'interval', wait_ms: 5000 - since }, error: null };
      log.push({ id: log.length + 1, job_id: args.p_job_id, kind: args.p_kind, reserved_at: iso(), outcome: null });
      s.lock_expires_at = iso(Math.max(Date.parse(String(s.lock_expires_at)), clock() + 120_000));
      return { data: { ok: true, request_id: log.length }, error: null };
    }
    if (name === 'dfs_record_serious_error') {
      s.consecutive_serious_errors = Number(s.consecutive_serious_errors) + 1;
      return { data: Number(s.consecutive_serious_errors) >= Number(s.max_serious_errors), error: null };
    }
    if (name === 'dfs_set_blocked') {
      s.blocked_until = args.p_until;
      return { data: null, error: null };
    }
    if (name === 'dfs_scheduler_heartbeat') {
      for (const j of tables.dfs_sync_jobs) {
        const own = lockActive() && s.lock_job_id === j.id;
        if (j.status === 'running' && Date.parse(String(j.started_at)) < clock() - 15 * 60_000 && !own) Object.assign(j, { status: 'failed', stop_reason: 'abandoned', finished_at: iso() });
      }
      const beat = { id: tables.dfs_scheduler_heartbeats.length + 1, received_at: iso(), decision: null, job_id: null };
      tables.dfs_scheduler_heartbeats.push(beat);
      return { data: { ...facts(), heartbeat_id: beat.id }, error: null };
    }
    if (name === 'dfs_scheduler_record') {
      const beat = tables.dfs_scheduler_heartbeats.find((b) => b.id === args.p_heartbeat_id);
      if (beat) Object.assign(beat, { decision: args.p_decision, job_id: args.p_job_id });
      return { data: null, error: null };
    }
    return { data: null, error: { message: `ukjent rpc ${name}` } };
  };

  return { client: { from: (t: string) => new Query(t), rpc }, tables, rpcLog, settings: s };
}

export const CAL_URL = buildDfsCalendarUrl({ samlagIds: ['10042', '10041', '10043', '10040'] })!;
const calendar = (count: number) => `<html><head><title>Arrangementskalender</title></head><body><select id="uxGunRegion"><option value="10042,10041,10043,10040">Mørekretsen</option></select>
<table class="dfsTable"><caption>November 2026</caption>
<tr class="dfsTableHeader"><th>Dato</th><th>Stevne</th><th>Skytterlag</th><th>Påmelding</th><th>Ant.</th></tr>
<tr><td>02.11 - 07.11</td><td><a href="/hovedside/aktuelt-na/stevneinformasjon/?eventId=262976">Syntetisk innendørs</a></td><td>Sykkylven og Stranda Skyttarlag</td><td class="commandControls"><a href="/hovedside/aktuelt-na/arrangementskalender/pamelding/?eventId=262976&amp;type=0">P</a></td><td><span data-eventId="262976">${count}</span></td></tr>
</table></body></html>`;

export function setup(opts: FakeDbOptions = {}) {
  let t = new Date('2026-11-01T12:00:00Z').getTime();
  const clock = () => t;
  const db = fakeDb(clock, opts);
  let count = 24;
  const fetchLog: string[] = [];
  const routes: Record<string, () => string> = { [CAL_URL]: () => calendar(count) };
  for (const i of [0, 1, 2, 3]) routes[buildDfsEntryListUrl('262976', i)!] = () => buildSyntheticEntryListHtml({ selectedIndex: i });
  const fakeFetch = (async (input: RequestInfo | URL) => {
    const body = routes[String(input)];
    if (!body) throw new TypeError('network');
    return new Response(body(), { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
  }) as typeof fetch;
  const fetchDocument = async (url: string, kind: 'calendar' | 'entry_list') => {
    fetchLog.push(url);
    t += 1000;
    return fetchDfsDocument({ fetch: fakeFetch, now: () => new Date(t) }, url, kind);
  };
  const store = createDfsStore(db.client as never, 'job1', () => new Date(t)) as unknown as DfsSyncStore;
  const deps = { store, now: () => new Date(t), sleep: async (ms: number) => { t += ms; }, maxRunMs: 120_000, fetchDocument };
  const runner = (over: Partial<JobRunnerDeps> = {}): JobRunnerDeps => ({
    db: db.client,
    createStore: (c, jobId, now) => createDfsStore(c as never, jobId, now),
    fetchDocument,
    now: () => new Date(t),
    sleep: async (ms: number) => { t += ms; },
    maxRunMs: 120_000,
    lockTtlSeconds: 300,
    ...over,
  });
  return {
    db, deps, fetchLog, runner,
    advance: (ms: number) => (t += ms),
    setCount: (n: number) => (count = n),
    freshStore: () => createDfsStore(db.client as never, 'job1', () => new Date(t)) as unknown as DfsSyncStore,
  };
}
