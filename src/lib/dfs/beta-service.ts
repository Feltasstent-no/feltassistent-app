import type { DfsRegistration } from './types';
import { upcomingRegistrations } from './registrations';
import { continuationPending, nextScheduledSync, parseSchedulerFacts, SCHEDULER_SILENT_AFTER_MINUTES, type NextSyncKind, type SchedulerFacts } from './server/scheduler';

/** Minimal client surface so the parsing and gating logic can be tested without a live backend. */
export interface BetaClient {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>;
}

export type BackendIssue = 'not_installed' | 'not_allowed' | 'failed';

/** PostgREST/Postgres codes for a function or table that does not exist yet (migration not applied). */
const MISSING_CODES = new Set(['PGRST202', 'PGRST205', '42883', '42P01']);

export function classifyBackendError(error: { code?: string; message?: string } | null | undefined): BackendIssue | null {
  if (!error) return null;
  if (error.code && MISSING_CODES.has(error.code)) return 'not_installed';
  if (/could not find the (function|table)|does not exist/i.test(error.message ?? '')) return 'not_installed';
  if (error.code === '42501' || error.code === '28000' || /not_allowed|not_authenticated/.test(error.message ?? '')) return 'not_allowed';
  return 'failed';
}

const SAMLAG_NAMES: Record<string, string> = { '10042': 'Nordmør', '10041': 'Romsdal', '10043': 'Sunnmør', '10040': 'Søre Sunnmøre' };
export const samlagName = (id: string): string => SAMLAG_NAMES[id] ?? `Samlag ${id}`;

export const NOT_INSTALLED_TEXT = 'Databaseendring ikke utført – venter på verifisert backup.';

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);
const bool = (v: unknown): boolean => v === true;
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

export interface DfsMyBeta {
  beta: boolean;
  integrationEnabled: boolean;
  pilotKrets: string | null;
  pilotSamlagIds: string[];
}

export function parseMyBeta(raw: unknown): DfsMyBeta | null {
  const o = obj(raw);
  if (!o || typeof o.beta !== 'boolean') return null;
  return {
    beta: o.beta,
    integrationEnabled: bool(o.integration_enabled),
    pilotKrets: str(o.pilot_krets),
    pilotSamlagIds: Array.isArray(o.pilot_samlag_ids) ? o.pilot_samlag_ids.filter((x): x is string => typeof x === 'string') : [],
  };
}

/** Fails closed: any error, missing function or malformed answer means «no beta». */
export async function fetchMyBeta(client: BetaClient): Promise<DfsMyBeta | null> {
  try {
    const { data, error } = await client.rpc('dfs_my_beta');
    if (error) return null;
    const parsed = parseMyBeta(data);
    return parsed?.beta ? parsed : null;
  } catch {
    return null;
  }
}

export interface DfsJobSummary {
  status: string;
  startedAt: string | null;
  finishedAt: string | null;
  stopReason: string | null;
}

export interface DfsMyStatus {
  integrationEnabled: boolean;
  lastJob: DfsJobSummary | null;
  lastSuccessAt: string | null;
  daysExamined: number;
  daysPending: number;
  daysStale: number;
  unseenChanges: number;
}

export function parseMyStatus(raw: unknown): DfsMyStatus | null {
  const o = obj(raw);
  if (!o || o.beta !== true) return null;
  const job = obj(o.last_job);
  const days = obj(o.own_events_days) ?? {};
  return {
    integrationEnabled: bool(o.integration_enabled),
    lastJob: job && str(job.status) ? { status: str(job.status)!, startedAt: str(job.started_at), finishedAt: str(job.finished_at), stopReason: str(job.stop_reason) } : null,
    lastSuccessAt: str(o.last_success_at),
    daysExamined: num(days.examined) ?? 0,
    daysPending: num(days.pending) ?? 0,
    daysStale: num(days.stale) ?? 0,
    unseenChanges: num(o.unseen_changes) ?? 0,
  };
}

export type NoticeTone = 'info' | 'ok' | 'warning' | 'error';
export interface SyncNotice {
  tone: NoticeTone;
  title: string;
  text: string;
}

const STALE_MS = 24 * 3600 * 1000;

/** Plain-language status for the beta user. Never claims data is current unless a finished job says so. */
export function describeSyncState(s: DfsMyStatus, now: Date): SyncNotice {
  if (!s.integrationEnabled) {
    return { tone: 'info', title: 'Automatisk henting er ikke slått på', text: 'Administrator har ikke aktivert stevneintegrasjonen ennå. Opplysningene under kan være ufullstendige eller mangle.' };
  }
  const job = s.lastJob;
  if (!job) return { tone: 'info', title: 'Ingen synkronisering gjennomført ennå', text: 'Ingen stevner er undersøkt. Påmeldinger vises når første synkronisering er fullført.' };
  if (job.status === 'running') return { tone: 'info', title: 'Synkronisering pågår', text: 'Nye opplysninger hentes nå. Listen oppdateres når kjøringen er ferdig.' };
  if (job.status === 'failed' || job.status === 'stopped') {
    return { tone: 'error', title: 'Siste synkronisering ble ikke fullført', text: 'Opplysningene under er fra tidligere kjøringer og kan være utdaterte.' };
  }
  const finished = job.finishedAt ? new Date(job.finishedAt).getTime() : NaN;
  if (!Number.isFinite(finished) || now.getTime() - finished > STALE_MS || s.daysStale > 0) {
    return { tone: 'warning', title: 'Opplysningene kan være utdaterte', text: 'Det er mer enn ett døgn siden noen av stevnedagene ble kontrollert.' };
  }
  if (job.status === 'partial' || s.daysPending > 0) {
    return { tone: 'warning', title: 'Delvis undersøkt', text: `${s.daysPending} stevnedag${s.daysPending === 1 ? '' : 'er'} er ikke undersøkt ennå. Mangler i listen betyr ikke at du ikke er påmeldt.` };
  }
  return { tone: 'ok', title: 'Oppdatert', text: 'Alle stevnedager som er kjent i ditt område, er kontrollert. Det betyr ikke full dekning: stevner som ikke er åpnet for påmelding eller ikke står i terminlisten, er ikke med.' };
}

export interface DfsRegistrationRow {
  id: string;
  event_id: string | null;
  external_event_id: string | null;
  event_name: string | null;
  organizer: string | null;
  exercise_id: string | null;
  exercise: string | null;
  day_date: string | null;
  start_time: string | null;
  relay_order: number | null;
  relay_official_number: number | null;
  target_number: number | null;
  class_name: string | null;
  club: string | null;
  match_kind: DfsRegistration['match'];
  match_reason: string | null;
  class_mismatch: boolean;
  observation_state: 'present' | 'possibly_missing' | 'event_canceled';
  user_status: 'unconfirmed' | 'confirmed' | 'withdrawn';
  user_status_at: string | null;
  superseded_by: string | null;
  last_observed_at: string;
}

export const REGISTRATION_COLUMNS =
  'id,event_id,external_event_id,event_name,organizer,exercise_id,exercise,day_date,start_time,relay_order,relay_official_number,target_number,class_name,club,match_kind,match_reason,class_mismatch,observation_state,user_status,user_status_at,superseded_by,last_observed_at';

export interface BetaRegistration extends DfsRegistration {
  userStatus: DfsRegistrationRow['user_status'];
  eventCanceled: boolean;
}

export function rowToRegistration(row: DfsRegistrationRow, infoUrl: string | null = null): BetaRegistration {
  return {
    key: row.id,
    externalEventId: row.external_event_id,
    eventName: row.event_name,
    organizer: row.organizer,
    eventInfoUrl: infoUrl,
    sourceUrl: null,
    exerciseId: row.exercise_id,
    exercise: row.exercise,
    date: row.day_date,
    time: row.start_time,
    relayOrder: row.relay_order ?? 0,
    relayOfficialNumber: row.relay_official_number,
    targetNumber: row.target_number,
    className: row.class_name,
    club: row.club,
    shooterName: '',
    match: row.match_kind,
    matchReason: row.match_reason ?? 'Ukjent',
    classMismatch: row.class_mismatch,
    status: row.user_status === 'confirmed' ? 'confirmed' : 'unconfirmed',
    lastObservedAt: row.last_observed_at,
    lastConfirmedAt: row.user_status === 'confirmed' ? row.user_status_at : null,
    missingFromLatest: row.observation_state === 'possibly_missing',
    supersededBy: row.superseded_by,
    userStatus: row.user_status,
    eventCanceled: row.observation_state === 'event_canceled',
  };
}

/** Upcoming entries that still count as the user's own: not withdrawn, not moved, not on a canceled event, not a conflicting ID. */
export function activeUpcoming(list: BetaRegistration[], now: Date): BetaRegistration[] {
  const active = list.filter((r) => r.userStatus !== 'withdrawn' && !r.supersededBy && !r.eventCanceled && r.match !== 'conflicting');
  return upcomingRegistrations(active, now) as BetaRegistration[];
}

export function nextEventSummary(list: BetaRegistration[], now: Date): { next: BetaRegistration | null; moreCount: number } {
  const upcoming = activeUpcoming(list, now);
  return { next: upcoming[0] ?? null, moreCount: Math.max(upcoming.length - 1, 0) };
}

export interface DfsAdminOverview {
  settings: {
    integrationEnabled: boolean;
    backgroundSyncEnabled: boolean;
    pilotKrets: string;
    pilotSamlagIds: string[];
    timeHorizon: string;
    syncIntervalHours: number;
    minRequestIntervalMs: number;
    maxRequestsPer24h: number;
    maxRequestsPerRun: number;
    maxSeriousErrors: number;
    consecutiveSeriousErrors: number;
    autoPausedUntil: string | null;
    autoPauseReason: string | null;
    blockedUntil: string | null;
    blockedCause: string | null;
    locked: boolean;
  };
  scheduler: SchedulerMonitor;
  betaUsers: { total: number; active: number };
  events: number;
  days: { examined: number; pending: number; structureChanged: number };
  registrations: number;
  requests24h: number;
  budgetRemaining: number;
  errors24h: Record<string, number>;
  jobs: AdminJob[];
}

export interface SchedulerMonitor {
  /** True only when an authenticated heartbeat arrived recently. The secret itself is never visible here. */
  configured: boolean;
  lastHeartbeatAt: string | null;
  lastHeartbeatDecision: string | null;
  heartbeats24h: number;
  lastSyncAt: string | null;
  nextSyncAt: string | null;
  nextSyncKind: NextSyncKind | 'unknown';
  continuationPending: boolean;
}

export function parseSchedulerMonitor(raw: unknown): SchedulerMonitor {
  const o = obj(raw) ?? {};
  const facts: SchedulerFacts | null = parseSchedulerFacts(o);
  const lastHeartbeatAt = str(o.last_heartbeat_at);
  const nowMs = facts ? Date.parse(facts.now) : NaN;
  const beatMs = lastHeartbeatAt ? Date.parse(lastHeartbeatAt) : NaN;
  const next = facts ? nextScheduledSync(facts) : null;
  return {
    configured: Number.isFinite(nowMs) && Number.isFinite(beatMs) && nowMs - beatMs <= SCHEDULER_SILENT_AFTER_MINUTES * 60_000,
    lastHeartbeatAt,
    lastHeartbeatDecision: str(o.last_heartbeat_decision),
    heartbeats24h: num(o.heartbeats_24h) ?? 0,
    lastSyncAt: str(o.last_sync_at),
    nextSyncAt: next?.at ?? null,
    nextSyncKind: next?.kind ?? 'unknown',
    continuationPending: facts ? continuationPending(facts) : false,
  };
}

export const HEARTBEAT_DECISION_TEXT: Record<string, string> = {
  run_due: 'Startet ordinær synk',
  run_continuation: 'Fortsatte delvis jobb',
  not_due: 'Ikke forfalt – ingen DFS-trafikk',
  integration_disabled: 'Hovedbryter av',
  background_disabled: 'Bakgrunnssynk av',
  auto_paused: 'Automatisk pause',
  blocked_retry_after: 'Sperret av DFS (Retry-After)',
  no_active_beta_users: 'Ingen aktive betabrukere',
  locked: 'En jobb kjører allerede',
  budget_exhausted: 'Døgnbudsjett brukt opp',
};

export interface AdminJob {
  id: string;
  trigger: string;
  status: string;
  stopReason: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  requestsMade: number;
  eventsIdentified: number;
  daysExamined: number;
  daysPending: number;
  ownFound: number;
  ownChanged: number;
  errors: number;
  lastError: string | null;
}

/** Strict: a missing or wrongly typed core field rejects the whole overview instead of showing invented values. */
export function parseAdminOverview(raw: unknown): DfsAdminOverview | null {
  const o = obj(raw);
  const s = obj(o?.settings);
  const sch = obj(o?.scheduler);
  const days = obj(o?.days);
  const beta = obj(o?.beta_users);
  if (!o || !s || !sch || !days || !beta) return null;
  const required = [s.sync_interval_hours, s.min_request_interval_ms, s.max_requests_per_24h, s.max_requests_per_run, s.max_serious_errors, o.requests_24h, o.budget_remaining];
  if (required.some((v) => num(v) === null) || typeof s.integration_enabled !== 'boolean' || typeof s.background_sync_enabled !== 'boolean') return null;
  const errors: Record<string, number> = {};
  for (const [k, v] of Object.entries(obj(o.errors_24h) ?? {})) if (num(v) !== null) errors[k] = v as number;
  const jobs = (Array.isArray(o.jobs) ? o.jobs : [])
    .map(obj)
    .filter((j): j is Record<string, unknown> => !!j && !!str(j.id) && !!str(j.status))
    .map((j) => ({
      id: j.id as string,
      trigger: str(j.trigger) ?? 'ukjent',
      status: j.status as string,
      stopReason: str(j.stop_reason),
      startedAt: str(j.started_at),
      finishedAt: str(j.finished_at),
      requestsMade: num(j.requests_made) ?? 0,
      eventsIdentified: num(j.events_identified) ?? 0,
      daysExamined: num(j.days_examined) ?? 0,
      daysPending: num(j.days_pending) ?? 0,
      ownFound: num(j.own_found) ?? 0,
      ownChanged: num(j.own_changed) ?? 0,
      errors: num(j.errors) ?? 0,
      lastError: str(j.last_error),
    }));
  return {
    settings: {
      integrationEnabled: s.integration_enabled as boolean,
      backgroundSyncEnabled: s.background_sync_enabled as boolean,
      pilotKrets: str(s.pilot_krets) ?? '',
      pilotSamlagIds: Array.isArray(s.pilot_samlag_ids) ? s.pilot_samlag_ids.filter((x): x is string => typeof x === 'string') : [],
      timeHorizon: str(s.time_horizon) ?? 'NextThirtyDays',
      syncIntervalHours: s.sync_interval_hours as number,
      minRequestIntervalMs: s.min_request_interval_ms as number,
      maxRequestsPer24h: s.max_requests_per_24h as number,
      maxRequestsPerRun: s.max_requests_per_run as number,
      maxSeriousErrors: s.max_serious_errors as number,
      consecutiveSeriousErrors: num(s.consecutive_serious_errors) ?? 0,
      autoPausedUntil: str(s.auto_paused_until),
      autoPauseReason: str(s.auto_pause_reason),
      blockedUntil: str(s.blocked_until),
      blockedCause: str(s.blocked_cause),
      locked: bool(s.locked),
    },
    scheduler: parseSchedulerMonitor(sch),
    betaUsers: { total: num(beta.total) ?? 0, active: num(beta.active) ?? 0 },
    events: num(o.events) ?? 0,
    days: { examined: num(days.examined) ?? 0, pending: num(days.pending) ?? 0, structureChanged: num(days.structure_changed) ?? 0 },
    registrations: num(o.registrations) ?? 0,
    requests24h: o.requests_24h as number,
    budgetRemaining: o.budget_remaining as number,
    errors24h: errors,
    jobs,
  };
}

export interface SettingsDraft {
  pilotKrets: string;
  pilotSamlagIds: string;
  timeHorizon: string;
  syncIntervalHours: number;
  minRequestIntervalMs: number;
  maxRequestsPer24h: number;
  maxRequestsPerRun: number;
  maxSeriousErrors: number;
}

export const TIME_HORIZONS: { value: string; label: string }[] = [
  { value: 'NextSevenDays', label: 'Neste 7 dager' },
  { value: 'NextThirtyDays', label: 'Neste 30 dager' },
  { value: 'NextSix', label: 'Neste 6 måneder' },
  { value: 'PrevThree', label: 'Siste 3 måneder' },
  { value: 'Alle', label: 'Alle' },
];

/** Mirrors the database CHECK constraints so the admin gets a clear message before the server rejects it. */
export function validateSettingsDraft(d: SettingsDraft): { ok: true; payload: Record<string, unknown> } | { ok: false; error: string } {
  const ids = d.pilotSamlagIds.split(/[\s,]+/).filter(Boolean);
  if (ids.length < 1 || ids.length > 20 || ids.some((x) => !/^[0-9]{1,8}$/.test(x))) return { ok: false, error: 'Samlags-ID-er må være 1–20 tall (maks 8 sifre), skilt med komma.' };
  const krets = d.pilotKrets.trim();
  if (!krets || krets.length > 80) return { ok: false, error: 'Kretsnavn må være 1–80 tegn.' };
  if (!TIME_HORIZONS.some((h) => h.value === d.timeHorizon)) return { ok: false, error: 'Ugyldig tidshorisont.' };
  const int = (v: number, min: number, max: number) => Number.isInteger(v) && v >= min && v <= max;
  if (!int(d.syncIntervalHours, 6, 24)) return { ok: false, error: 'Intervall må være 6–24 timer.' };
  if (!int(d.minRequestIntervalMs, 5000, 600000)) return { ok: false, error: 'Minst 5000 ms mellom forespørsler.' };
  if (!int(d.maxRequestsPer24h, 1, 100)) return { ok: false, error: 'Døgnbudsjett må være 1–100 forespørsler.' };
  if (!int(d.maxRequestsPerRun, 1, 50)) return { ok: false, error: 'Maks per kjøring må være 1–50.' };
  if (!int(d.maxSeriousErrors, 1, 10)) return { ok: false, error: 'Grense for alvorlige feil må være 1–10.' };
  return {
    ok: true,
    payload: {
      pilot_krets: krets,
      pilot_samlag_ids: ids,
      time_horizon: d.timeHorizon,
      sync_interval_hours: d.syncIntervalHours,
      min_request_interval_ms: d.minRequestIntervalMs,
      max_requests_per_24h: d.maxRequestsPer24h,
      max_requests_per_run: d.maxRequestsPerRun,
      max_serious_errors: d.maxSeriousErrors,
    },
  };
}

export const JOB_STATUS_TEXT: Record<string, string> = {
  running: 'Pågår',
  completed: 'Fullført',
  partial: 'Delvis',
  skipped: 'Hoppet over',
  stopped: 'Stoppet',
  failed: 'Feilet',
};

export const TRIGGER_TEXT: Record<string, string> = { manual: 'Manuell', scheduled: 'Automatisk', live_test: 'Live-test' };

export interface DfsEventRow {
  id: string;
  external_event_id: string;
  name: string | null;
  organizer: string | null;
  event_type: string | null;
  start_date: string | null;
  end_date: string | null;
  deadline_date: string | null;
  deadline_time: string | null;
  registration_count: number | null;
  previous_registration_count: number | null;
  canceled: boolean;
  info_url: string | null;
  registration_url: string | null;
  samlag_ids: string[];
  last_seen_at: string;
}

export const EVENT_COLUMNS =
  'id,external_event_id,name,organizer,event_type,start_date,end_date,deadline_date,deadline_time,registration_count,previous_registration_count,canceled,info_url,registration_url,samlag_ids,last_seen_at';

/** Stored links were already filtered server-side; this keeps any unexpected value out of an href. */
export function safeDfsUrl(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && (u.hostname === 'mittdfs.no' || u.hostname.endsWith('.mittdfs.no')) ? u.toString() : null;
  } catch {
    return null;
  }
}

export interface EventFilter {
  query: string;
  onlyMySamlag: boolean;
  mySamlag: string[];
  includeCanceled: boolean;
}

export function filterEvents(rows: DfsEventRow[], f: EventFilter, today: string): DfsEventRow[] {
  const q = f.query.trim().toLowerCase();
  return rows
    .filter((e) => (e.end_date ?? e.start_date ?? '') >= today)
    .filter((e) => f.includeCanceled || !e.canceled)
    .filter((e) => !f.onlyMySamlag || f.mySamlag.length === 0 || e.samlag_ids.some((id) => f.mySamlag.includes(id)))
    .filter((e) => !q || [e.name, e.organizer, e.event_type].some((v) => v?.toLowerCase().includes(q)))
    .sort((a, b) => (a.start_date ?? '9999').localeCompare(b.start_date ?? '9999'));
}

export function localIsoDate(now: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return '–';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '–' : d.toLocaleString('nb-NO', { dateStyle: 'short', timeStyle: 'short' });
}
