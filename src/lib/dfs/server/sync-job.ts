import type { DfsCalendarEvent } from '../calendar-parser';
import { calendarTotals, parseDfsCalendar } from '../calendar-parser';
import { layoutFingerprint } from '../coverage';
import { entryListCounts, parseDfsEntryList } from '../entry-list-parser';
import { buildDfsCalendarUrl, type DfsPeriod } from '../geography';
import { normalizeClub, normalizeName } from '../normalize';
import { findOwnRegistrations, listScope } from '../profile-match';
import { documentFingerprint } from '../registrations';
import type { DfsDay, DfsEntryList, DfsProfile } from '../types';
import { buildDfsEntryListUrl, DFS_ADAPTER_VERSION, DFS_FETCH_LIMITS, type DfsFetchKind } from './fetch-policy';
import type { DfsFetchFailure, DfsFetchOutcome } from './legacy-dfs-adapter';
import { applyDayObservation, type DfsChangeRecord, type StoredDfsRegistration } from './observation';
import { planDfsTasks, type DfsTask, type PlanEvent } from './sync-plan';

/*
 * The one central DFS job (P3-A.4 §11). Order: switches → active beta users → area → calendar → unique event ids →
 * days → each lagoppsett at most once → match → update own registrations → discard everything else → status.
 * Switches are read again before every request. A request already sent finishes (max timeout); if a switch was
 * turned off meanwhile, its result is discarded without updating anything. Unexamined days are never marked done.
 * HTML and entry lists live only in memory for one step; only metadata, counts and the user's own rows are saved.
 */

export type DfsTrigger = 'manual' | 'scheduled' | 'live_test';

export interface DfsControl {
  integrationEnabled: boolean;
  backgroundEnabled: boolean;
  pausedUntil: string | null;
  blockedUntil: string | null;
  samlagIds: string[];
  time: DfsPeriod;
  maxRequestsPerRun: number;
  maxSeriousErrors: number;
}

export interface DfsBetaUser {
  userId: string;
  profile: DfsProfile;
  samlagIds: string[];
  organizerFilter: string[];
  autoSync: boolean;
  /** False when the user has never saved their own preferences: no matching at all until they activate it themselves. */
  consented?: boolean;
}

export interface StoredEventState {
  externalEventId: string;
  registrationCount: number | null;
  firstSeenAt: string | null;
  days: { dayIndex: number; date: string | null; lastCheckedAt: string | null; status?: string | null; lastAttemptAt?: string | null }[];
}

export type DfsReserve = { ok: true; requestId: string } | { ok: false; reason: 'budget' | 'interval' | 'blocked' | 'paused' | 'disabled' | 'lock_lost'; waitMs: number };

export type DfsDayStatus = 'examined' | 'failed' | 'structure_changed';

export interface DfsSyncStore {
  loadControl(): Promise<DfsControl>;
  loadBetaUsers(): Promise<DfsBetaUser[]>;
  loadEventStates(externalEventIds: string[]): Promise<StoredEventState[]>;
  ownEventIds(userIds: string[]): Promise<string[]>;
  reserveRequest(kind: DfsFetchKind, ref: { externalEventId: string | null; dayIndex: number | null }): Promise<DfsReserve>;
  completeRequest(requestId: string, result: { status: number | null; outcome: string; bytes: number; durationMs: number }): Promise<void>;
  saveCalendar(events: DfsCalendarEvent[], samlagIds: string[]): Promise<void>;
  markCanceled(externalEventIds: string[]): Promise<number>;
  saveDays(externalEventId: string, days: DfsDay[]): Promise<void>;
  saveDayStatus(externalEventId: string, dayIndex: number, status: DfsDayStatus, info: { fingerprint: string | null; relays: number; slots: number; entered: number; issue: string | null }): Promise<void>;
  loadRegistrations(userId: string, externalEventId: string): Promise<StoredDfsRegistration[]>;
  saveRegistrations(userId: string, rows: StoredDfsRegistration[], changes: DfsChangeRecord[]): Promise<void>;
  setBlocked(untilIso: string, cause: string): Promise<void>;
  recordSeriousError(cause: string): Promise<{ paused: boolean }>;
  clearSeriousErrors(): Promise<void>;
  progress(p: DfsJobProgress): Promise<void>;
}

export interface DfsJobProgress {
  requestsMade: number;
  eventsIdentified: number;
  daysExamined: number;
  daysPending: number;
  ownFound: number;
  ownChanged: number;
  errors: number;
  partialEvents: number;
  lastError: string | null;
}

export type DfsJobStatus = 'completed' | 'partial' | 'skipped' | 'stopped' | 'failed';

export interface DfsJobResult extends DfsJobProgress {
  status: DfsJobStatus;
  stopReason: string | null;
  adapterVersion: string;
}

export interface DfsSyncDeps {
  store: DfsSyncStore;
  fetchDocument(url: string, kind: DfsFetchKind): Promise<DfsFetchOutcome>;
  now(): Date;
  sleep(ms: number): Promise<void>;
  /** Wall-clock budget for one run (edge function limit). */
  maxRunMs: number;
  /** Continuation of a partial cycle: days checked at or after this time are already done and are not fetched again. */
  resumeSince?: string | null;
}

const SERIOUS: DfsFetchFailure[] = ['login_page', 'error_page', 'wrong_document', 'structure_changed', 'redirect_blocked', 'too_many_redirects', 'content_type', 'private_address'];
const DEFAULT_BLOCK_MS = 6 * 3_600_000;
/**
 * Retries inside one run. Only the calendar gets one short retry, because nothing else can proceed without it.
 * A failed entry-list page is recorded and deferred to a later run (persistent backoff in the planner) instead.
 */
export const IN_RUN_RETRIES: Record<DfsFetchKind, number> = { calendar: 1, entry_list: 0 };

export async function runDfsSync(deps: DfsSyncDeps, trigger: DfsTrigger): Promise<DfsJobResult> {
  const { store } = deps;
  const startedAt = deps.now().getTime();
  const p: DfsJobProgress = { requestsMade: 0, eventsIdentified: 0, daysExamined: 0, daysPending: 0, ownFound: 0, ownChanged: 0, errors: 0, partialEvents: 0, lastError: null };
  const finish = async (status: DfsJobStatus, stopReason: string | null): Promise<DfsJobResult> => {
    await store.progress(p);
    return { ...p, status, stopReason, adapterVersion: DFS_ADAPTER_VERSION };
  };

  const gate = async (): Promise<string | null> => {
    const c = await store.loadControl();
    const now = deps.now().toISOString();
    if (!c.integrationEnabled) return 'integration_disabled';
    if (trigger === 'scheduled' && !c.backgroundEnabled) return 'background_disabled';
    if (c.pausedUntil && c.pausedUntil > now) return 'auto_paused';
    if (c.blockedUntil && c.blockedUntil > now) return 'blocked_retry_after';
    return null;
  };

  const closed = await gate();
  if (closed) return finish('skipped', closed);
  const control = await store.loadControl();

  const users = (await store.loadBetaUsers()).filter((u) => u.consented !== false && (trigger !== 'scheduled' || u.autoSync));
  if (users.length === 0) return finish('skipped', 'no_active_beta_users');
  const pilot = new Set(control.samlagIds);
  const area = [...new Set(users.flatMap((u) => (u.samlagIds.length ? u.samlagIds : control.samlagIds)).filter((id) => pilot.has(id)))];
  const calendarUrl = buildDfsCalendarUrl({ samlagIds: area, time: control.time });
  if (!calendarUrl) return finish('skipped', 'no_area');

  let requestsThisRun = 0;
  let consecutiveFailures = 0;
  type Fetched = { outcome: DfsFetchOutcome; stop: string | null };

  /** One logical fetch; see IN_RUN_RETRIES. Every attempt is reserved against the shared budget. */
  const request = async (url: string, kind: DfsFetchKind, ref: { externalEventId: string | null; dayIndex: number | null }): Promise<Fetched | { outcome: null; stop: string }> => {
    for (let attempt = 0; ; attempt++) {
      const closedNow = await gate();
      if (closedNow) return { outcome: null, stop: closedNow };
      if (requestsThisRun >= control.maxRequestsPerRun) return { outcome: null, stop: 'run_request_cap' };
      if (deps.now().getTime() - startedAt > deps.maxRunMs) return { outcome: null, stop: 'run_time_limit' };
      let reserve = await store.reserveRequest(kind, ref);
      for (let waits = 0; !reserve.ok && reserve.reason === 'interval' && waits < 3; waits++) {
        await deps.sleep(reserve.waitMs);
        reserve = await store.reserveRequest(kind, ref);
      }
      if (!reserve.ok) return { outcome: null, stop: reserve.reason === 'budget' ? 'budget_exhausted' : reserve.reason };
      requestsThisRun++;
      p.requestsMade++;
      const outcome = await deps.fetchDocument(url, kind);
      await store.completeRequest(reserve.requestId, {
        status: outcome.status,
        outcome: outcome.ok ? 'ok' : outcome.failure,
        bytes: outcome.ok ? outcome.bytes : 0,
        durationMs: outcome.durationMs,
      });
      const after = await gate();
      if (after) return { outcome: null, stop: after };
      if (outcome.ok) {
        consecutiveFailures = 0;
        return { outcome, stop: null };
      }
      p.errors++;
      p.lastError = outcome.failure;
      if (outcome.failure === 'blocked') {
        const until = new Date(deps.now().getTime() + (outcome.retryAfterMs ?? DEFAULT_BLOCK_MS)).toISOString();
        await store.setBlocked(until, `HTTP ${outcome.status ?? '?'}`);
        return { outcome, stop: 'blocked_by_dfs' };
      }
      if (SERIOUS.includes(outcome.failure)) {
        const { paused } = await store.recordSeriousError(outcome.failure);
        return { outcome, stop: paused ? 'auto_paused' : `serious_${outcome.failure}` };
      }
      if ((outcome.failure === 'retryable' || outcome.failure === 'network' || outcome.failure === 'timeout') && attempt < Math.min(IN_RUN_RETRIES[kind], DFS_FETCH_LIMITS.maxRetries)) {
        continue;
      }
      consecutiveFailures++;
      if (consecutiveFailures >= 3) {
        const { paused } = await store.recordSeriousError(`repeated_${outcome.failure}`);
        return { outcome, stop: paused ? 'auto_paused' : 'repeated_failures' };
      }
      return { outcome, stop: null };
    }
  };

  // Calendar
  const cal = await request(calendarUrl, 'calendar', { externalEventId: null, dayIndex: null });
  if (!cal.outcome || !cal.outcome.ok) return finish(cal.outcome ? 'failed' : 'stopped', cal.stop ?? `calendar_${cal.outcome && !cal.outcome.ok ? cal.outcome.failure : 'unknown'}`);
  const calendar = cal.outcome.empty ? { events: [], issues: [], rejectedLinks: [] } : parseDfsCalendar(cal.outcome.html);
  if (!cal.outcome.empty && calendar.events.length === 0) {
    await store.recordSeriousError('calendar_without_events');
    return finish('failed', 'calendar_structure_changed');
  }
  const events = calendar.events.filter((e) => e.externalEventId && !e.eventIdConflict);
  p.eventsIdentified = calendarTotals(events).uniqueEventIds;
  await store.saveCalendar(events, area);
  const canceledIds = events.filter((e) => e.canceled).map((e) => e.externalEventId!);
  if (canceledIds.length) p.ownChanged += await store.markCanceled(canceledIds);

  // Plan
  const ids = [...new Set(events.map((e) => e.externalEventId!))];
  const states = new Map((await store.loadEventStates(ids)).map((s) => [s.externalEventId, s]));
  const own = new Set(await store.ownEventIds(users.map((u) => u.userId)));
  const byId = new Map(events.map((e) => [e.externalEventId!, e]));
  const planEvents: PlanEvent[] = ids.map((id) => {
    const e = byId.get(id)!;
    const s = states.get(id);
    return {
      externalEventId: id,
      startDate: e.startDate,
      endDate: e.endDate,
      canceled: e.canceled,
      isNew: !s,
      countChanged: !!s && s.registrationCount !== e.registrationCount,
      hasOwnRegistrations: own.has(id),
      days: s?.days ?? [],
      firstSeenAt: s?.firstSeenAt ?? null,
    };
  });
  const resumeSince = deps.resumeSince ? Date.parse(deps.resumeSince) : NaN;
  const doneThisCycle = (t: DfsTask) =>
    Number.isFinite(resumeSince) && states.get(t.externalEventId)?.days.some((d) => d.dayIndex === t.dayIndex && !!d.lastCheckedAt && Date.parse(d.lastCheckedAt) >= resumeSince);
  const queue: DfsTask[] = planDfsTasks(planEvents, deps.now()).filter((t) => !doneThisCycle(t));
  const done = new Set<string>();
  const touchedEvents = new Map<string, { known: number; examined: number }>();
  let stopReason: string | null = null;

  while (queue.length) {
    const task = queue.shift()!;
    const taskKey = `${task.externalEventId}#${task.dayIndex}`;
    if (done.has(taskKey)) continue;
    const url = buildDfsEntryListUrl(task.externalEventId, task.dayIndex);
    if (!url) continue;
    const res = await request(url, 'entry_list', { externalEventId: task.externalEventId, dayIndex: task.dayIndex });
    if (!res.outcome) {
      stopReason = res.stop;
      queue.unshift(task);
      break;
    }
    done.add(taskKey);
    const ev = touchedEvents.get(task.externalEventId) ?? { known: 0, examined: 0 };
    touchedEvents.set(task.externalEventId, ev);
    if (!res.outcome.ok) {
      const status = SERIOUS.includes(res.outcome.failure) ? 'structure_changed' : 'failed';
      await store.saveDayStatus(task.externalEventId, task.dayIndex, status, { fingerprint: null, relays: 0, slots: 0, entered: 0, issue: res.outcome.failure });
      if (res.stop) {
        stopReason = res.stop;
        break;
      }
      continue;
    }
    const parsed = parseDfsEntryList(res.outcome.html, url);
    const list: DfsEntryList | null = parsed.list;
    const wrongDay = !list || list.externalEventId !== task.externalEventId || list.selectedDay?.index !== task.dayIndex;
    if (!list || wrongDay) {
      await store.saveDayStatus(task.externalEventId, task.dayIndex, 'failed', { fingerprint: null, relays: 0, slots: 0, entered: 0, issue: list ? 'wrong_day_or_event' : 'unparsed' });
      p.errors++;
      p.lastError = list ? 'wrong_day_or_event' : 'unparsed';
      continue;
    }
    if (list.days.length) {
      await store.saveDays(task.externalEventId, list.days);
      ev.known = list.days.length;
      if (task.discover) {
        for (const d of list.days) {
          const k = `${task.externalEventId}#${d.index}`;
          if (d.index !== task.dayIndex && !done.has(k) && (!d.date || d.date >= deps.now().toISOString().slice(0, 10))) queue.unshift({ ...task, dayIndex: d.index, discover: false, reason: 'not_examined' });
        }
      }
    }
    const complete = !parsed.issues.some((i) => i.severity === 'error') && list.relays.length > 0;
    const counts = entryListCounts(list);
    const event = byId.get(task.externalEventId);
    const observedAt = deps.now().toISOString();
    for (const u of users) {
      if (u.organizerFilter.length && !u.organizerFilter.some((f) => normalizeClub(f) === normalizeClub(event?.organizer ?? list.organizer) || normalizeName(event?.organizer).includes(normalizeName(f)))) continue;
      const observed = findOwnRegistrations(list, u.profile, observedAt).map((r) => ({ ...r, shooterName: '' }));
      const existing = await store.loadRegistrations(u.userId, task.externalEventId);
      const result = applyDayObservation({ existing, observed, scope: listScope(list), observedAt, complete });
      if (result.stale) continue;
      p.ownFound += observed.length;
      p.ownChanged += result.changes.length;
      if (result.rows.length || result.changes.length) await store.saveRegistrations(u.userId, result.rows, result.changes);
    }
    await store.saveDayStatus(task.externalEventId, task.dayIndex, complete ? 'examined' : 'failed', {
      fingerprint: documentFingerprint(layoutFingerprint(list)),
      relays: counts.relays,
      slots: counts.slots,
      entered: counts.entered,
      issue: complete ? null : 'incomplete_document',
    });
    if (complete) {
      p.daysExamined++;
      ev.examined++;
    }
    await store.progress(p);
    if (res.stop) {
      stopReason = res.stop;
      break;
    }
  }

  p.daysPending = queue.filter((t) => !done.has(`${t.externalEventId}#${t.dayIndex}`)).length;
  const partial = new Set([...touchedEvents].filter(([, e]) => e.known > e.examined).map(([id]) => id));
  queue.forEach((t) => partial.add(t.externalEventId));
  p.partialEvents = partial.size;
  if (p.daysExamined > 0 && !stopReason) await store.clearSeriousErrors();
  if (stopReason) return finish(p.daysExamined > 0 ? 'partial' : 'stopped', stopReason);
  return finish(p.daysPending > 0 ? 'partial' : 'completed', null);
}
