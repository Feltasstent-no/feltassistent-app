import type { DfsFetchKind } from './fetch-policy';
import type { DfsFetchOutcome } from './legacy-dfs-adapter';
import { runDfsSync, type DfsSyncStore, type DfsTrigger } from './sync-job';

/*
 * P3-A.4.2 external scheduler. The external service sends a heartbeat every 5 minutes; a heartbeat is NOT a DFS
 * request. The database only supplies facts; this module decides whether an ordinary sync is due or a partial job
 * should continue. When nothing is due the heartbeat returns without creating a job and without any DFS traffic.
 */

export const SCHEDULER_SECRET_HEADER = 'x-dfs-scheduler-secret';
export const SCHEDULER_SECRET_MIN_LENGTH = 32;
export const SCHEDULER_SILENT_AFTER_MINUTES = 15;

/** Stop reasons where the next heartbeat may resume the remaining work instead of waiting a full interval. */
const CONTINUABLE_STOPS = new Set(['run_time_limit', 'run_request_cap', 'budget_exhausted', 'interval', 'lock_lost', 'abandoned']);

export type SchedulerAuth = 'ok' | 'not_configured' | 'missing' | 'invalid';

async function sha256(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
}

/** Constant-time comparison. A configured value equal to a platform key is refused so privileged keys are never reused. */
export async function checkSchedulerSecret(provided: string | null, configured: string | undefined, forbidden: (string | undefined)[]): Promise<SchedulerAuth> {
  if (!configured || configured.length < SCHEDULER_SECRET_MIN_LENGTH || forbidden.some((f) => !!f && f === configured)) return 'not_configured';
  if (!provided) return 'missing';
  const [a, b] = await Promise.all([sha256(provided), sha256(configured)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0 ? 'ok' : 'invalid';
}

export interface SchedulerFacts {
  now: string;
  integrationEnabled: boolean;
  backgroundEnabled: boolean;
  pausedUntil: string | null;
  blockedUntil: string | null;
  lockActive: boolean;
  activeAutoSyncUsers: number;
  requests24h: number;
  maxRequestsPer24h: number;
  syncIntervalHours: number;
  lastCycleStartedAt: string | null;
  lastScheduledRun: { startedAt: string | null; status: string; stopReason: string | null; runMode: string | null } | null;
  heartbeatId: string | null;
}

const isoOrNull = (v: unknown): string | null => {
  if (typeof v !== 'string' || !v) return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
};
const count = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const record = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** Strict: anything malformed means «no decision possible», which callers treat as idle with zero DFS traffic. */
export function parseSchedulerFacts(raw: unknown): SchedulerFacts | null {
  const o = record(raw);
  if (!o) return null;
  const now = isoOrNull(o.now);
  const nums = [count(o.active_auto_sync_users), count(o.requests_24h), count(o.max_requests_per_24h), count(o.sync_interval_hours)];
  if (!now || nums.some((n) => n === null) || typeof o.integration_enabled !== 'boolean' || typeof o.background_sync_enabled !== 'boolean') return null;
  const last = record(o.last_scheduled_run);
  return {
    now,
    integrationEnabled: o.integration_enabled,
    backgroundEnabled: o.background_sync_enabled,
    pausedUntil: isoOrNull(o.auto_paused_until),
    blockedUntil: isoOrNull(o.blocked_until),
    lockActive: o.lock_active === true,
    activeAutoSyncUsers: nums[0]!,
    requests24h: nums[1]!,
    maxRequestsPer24h: nums[2]!,
    syncIntervalHours: Math.max(nums[3]!, 6),
    lastCycleStartedAt: isoOrNull(o.last_cycle_started_at),
    lastScheduledRun:
      last && typeof last.status === 'string'
        ? { startedAt: isoOrNull(last.started_at), status: last.status, stopReason: typeof last.stop_reason === 'string' ? last.stop_reason : null, runMode: typeof last.run_mode === 'string' ? last.run_mode : null }
        : null,
    heartbeatId: o.heartbeat_id == null ? null : String(o.heartbeat_id),
  };
}

export type SchedulerIdleReason =
  | 'integration_disabled'
  | 'background_disabled'
  | 'auto_paused'
  | 'blocked_retry_after'
  | 'no_active_beta_users'
  | 'locked'
  | 'budget_exhausted'
  | 'not_due';

export type SchedulerDecision = { run: true; mode: 'due' | 'continuation' } | { run: false; reason: SchedulerIdleReason };

export function continuationPending(f: SchedulerFacts): boolean {
  const r = f.lastScheduledRun;
  return !!r && ['partial', 'stopped', 'failed'].includes(r.status) && !!r.stopReason && CONTINUABLE_STOPS.has(r.stopReason);
}

const later = (...isos: (string | null)[]): string => isos.filter((x): x is string => !!x).reduce((a, b) => (b > a ? b : a));

function cycleDueAt(f: SchedulerFacts): string | null {
  return f.lastCycleStartedAt ? new Date(Date.parse(f.lastCycleStartedAt) + f.syncIntervalHours * 3_600_000).toISOString() : null;
}

export function decideScheduledRun(f: SchedulerFacts): SchedulerDecision {
  if (!f.integrationEnabled) return { run: false, reason: 'integration_disabled' };
  if (!f.backgroundEnabled) return { run: false, reason: 'background_disabled' };
  if (f.pausedUntil && f.pausedUntil > f.now) return { run: false, reason: 'auto_paused' };
  if (f.blockedUntil && f.blockedUntil > f.now) return { run: false, reason: 'blocked_retry_after' };
  if (f.activeAutoSyncUsers === 0) return { run: false, reason: 'no_active_beta_users' };
  if (f.lockActive) return { run: false, reason: 'locked' };
  if (f.requests24h >= f.maxRequestsPer24h) return { run: false, reason: 'budget_exhausted' };
  if (continuationPending(f)) return { run: true, mode: 'continuation' };
  const due = cycleDueAt(f);
  return !due || due <= f.now ? { run: true, mode: 'due' } : { run: false, reason: 'not_due' };
}

export type NextSyncKind = 'off' | 'no_users' | 'continuation' | 'first' | 'interval';

/** Next planned DFS sync (not the next heartbeat). The actual start is the first heartbeat at or after this time. */
export function nextScheduledSync(f: SchedulerFacts): { at: string | null; kind: NextSyncKind } {
  if (!f.integrationEnabled || !f.backgroundEnabled) return { at: null, kind: 'off' };
  if (f.activeAutoSyncUsers === 0) return { at: null, kind: 'no_users' };
  const due = cycleDueAt(f);
  const kind: NextSyncKind = continuationPending(f) ? 'continuation' : due ? 'interval' : 'first';
  const base = kind === 'interval' ? due! : f.now;
  return { at: later(base, f.now, f.pausedUntil, f.blockedUntil), kind };
}

// deno-lint-ignore no-explicit-any
type Db = { from(table: string): any; rpc(fn: string, args?: Record<string, unknown>): any };

export interface JobRunnerDeps {
  db: Db;
  createStore(db: Db, jobId: string, clock: () => Date): unknown;
  fetchDocument(url: string, kind: DfsFetchKind): Promise<DfsFetchOutcome>;
  now(): Date;
  sleep(ms: number): Promise<void>;
  maxRunMs: number;
  lockTtlSeconds: number;
}

export interface HandlerResult {
  status: number;
  body: Record<string, unknown>;
}

/** One job: create row → take lock → run → save status → release only our own lock (database checks the owner). */
export async function runSyncJob(d: JobRunnerDeps, trigger: DfsTrigger, requestedBy: string | null, runMode: 'due' | 'continuation' | null, resumeSince: string | null = null): Promise<HandlerResult> {
  const { data: job, error } = await d.db.from('dfs_sync_jobs').insert({ trigger, requested_by: requestedBy, run_mode: runMode }).select('id').single();
  if (error || !job?.id) return { status: 503, body: { error: 'Jobb kunne ikke opprettes' } };
  const jobId = String(job.id);
  const finished = () => d.now().toISOString();
  let locked = false;
  try {
    const { data: got, error: lockError } = await d.db.rpc('dfs_try_lock', { p_job_id: jobId, p_ttl_seconds: d.lockTtlSeconds });
    if (lockError || got !== true) {
      await d.db.from('dfs_sync_jobs').update({ status: 'skipped', stop_reason: 'locked', finished_at: finished() }).eq('id', jobId);
      return { status: 200, body: { status: 'skipped', stopReason: 'locked', jobId } };
    }
    locked = true;
    const store = d.createStore(d.db, jobId, d.now) as DfsSyncStore;
    const result = await runDfsSync({ store, fetchDocument: d.fetchDocument, now: d.now, sleep: d.sleep, maxRunMs: d.maxRunMs, resumeSince }, trigger);
    await d.db.from('dfs_sync_jobs').update({ status: result.status, stop_reason: result.stopReason, adapter_version: result.adapterVersion, finished_at: finished() }).eq('id', jobId);
    return { status: 200, body: { jobId, ...result } };
  } catch (err) {
    const message = err instanceof Error ? err.message.slice(0, 300) : 'ukjent feil';
    await d.db.from('dfs_sync_jobs').update({ status: 'failed', stop_reason: 'internal_error', last_error: message, finished_at: finished() }).eq('id', jobId);
    return { status: 500, body: { error: 'Synk feilet', jobId } };
  } finally {
    if (locked) await d.db.rpc('dfs_release_lock', { p_job_id: jobId });
  }
}

/**
 * Explicit consent (P3-A.5 §7): automatic matching needs an enabled beta user who has saved their own preferences with
 * automatic search on. Admin beta access alone is not consent. Any read error counts as «nobody» (no DFS traffic).
 */
export async function countConsentingUsers(db: Db): Promise<number> {
  const beta = await db.from('dfs_beta_users').select('user_id').eq('enabled', true);
  if (beta.error || !Array.isArray(beta.data) || beta.data.length === 0) return 0;
  const ids = beta.data.map((b: { user_id: unknown }) => String(b.user_id));
  const prefs = await db.from('dfs_user_preferences').select('user_id, auto_sync').in('user_id', ids);
  if (prefs.error || !Array.isArray(prefs.data)) return 0;
  return new Set(prefs.data.filter((p: { auto_sync: unknown }) => p.auto_sync === true).map((p: { user_id: unknown }) => String(p.user_id))).size;
}

/** Authenticated heartbeat. Only reaches DFS when the decision says a sync is due or a partial job should continue. */
export async function handleSchedulerHeartbeat(d: JobRunnerDeps): Promise<HandlerResult> {
  const { data, error } = await d.db.rpc('dfs_scheduler_heartbeat');
  const facts = error ? null : parseSchedulerFacts(data);
  if (!facts) return { status: 503, body: { status: 'unavailable', dfsRequests: 0 } };
  const note = (decision: string, jobId: unknown) =>
    facts.heartbeatId ? d.db.rpc('dfs_scheduler_record', { p_heartbeat_id: Number(facts.heartbeatId), p_decision: decision, p_job_id: typeof jobId === 'string' ? jobId : null }) : null;
  let decision = decideScheduledRun(facts);
  if (decision.run && (await countConsentingUsers(d.db)) === 0) decision = { run: false, reason: 'no_active_beta_users' };
  if (!decision.run) {
    await note(decision.reason, null);
    return { status: 200, body: { status: 'idle', reason: decision.reason, dfsRequests: 0, nextSyncAt: decision.reason === 'no_active_beta_users' ? null : nextScheduledSync(facts).at } };
  }
  const res = await runSyncJob(d, 'scheduled', null, decision.mode, decision.mode === 'continuation' ? facts.lastCycleStartedAt : null);
  await note(`run_${decision.mode}`, res.body.jobId);
  return {
    status: res.status,
    body: { status: res.body.status ?? 'failed', mode: decision.mode, stopReason: res.body.stopReason ?? null, dfsRequests: res.body.requestsMade ?? 0, jobId: res.body.jobId ?? null },
  };
}
