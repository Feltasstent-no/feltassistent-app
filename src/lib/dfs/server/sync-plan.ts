/*
 * Order of work inside one sync round (P3-A.5 §9): existing own registrations, new events and days never examined,
 * changed entry counts, events in the coming days, failed days whose backoff has expired, and old checks. A failed day
 * waits out a persistent backoff (from its stored last attempt) so it cannot block others run after run. A day that has
 * waited longer than the starvation limit is lifted to the front, so no event is left out forever. Each lagoppsett once.
 */

export interface PlanDay {
  dayIndex: number;
  date: string | null;
  lastCheckedAt: string | null;
  status?: string | null;
  lastAttemptAt?: string | null;
}

export interface PlanEvent {
  externalEventId: string;
  startDate: string | null;
  endDate: string | null;
  canceled: boolean;
  isNew: boolean;
  countChanged: boolean;
  hasOwnRegistrations: boolean;
  /** Days known from an earlier entry-list page. Empty = day list not discovered yet (fetch type=0 first). */
  days: PlanDay[];
  firstSeenAt: string | null;
}

export type DfsTaskReason = 'own_registration' | 'new_event' | 'count_changed' | 'upcoming' | 'not_examined' | 'stale' | 'starving' | 'discover_days' | 'retry_ready';

export interface DfsTask {
  externalEventId: string;
  dayIndex: number;
  reason: DfsTaskReason;
  tier: number;
  discover: boolean;
}

export const DFS_PLAN_DEFAULTS = { staleAfterHours: 5, upcomingDays: 14, starvationHours: 48 } as const;

/** Backoff after a failed page: grows with how long the day has been failing, never below 1 h or above one sync interval. */
export const DFS_RETRY_BACKOFF = { minHours: 1, maxHours: 6 } as const;

const hours = (from: string | null | undefined, now: Date) => (from ? (now.getTime() - Date.parse(from)) / 3_600_000 : Infinity);

export const isFailedDay = (d: Pick<PlanDay, 'status'>) => d.status === 'failed' || d.status === 'structure_changed';

/** When a failed day may be fetched again. Null = not failed or no recorded attempt (nothing to wait for). */
export function retryReadyAt(d: PlanDay, firstSeenAt: string | null): string | null {
  if (!isFailedDay(d) || !d.lastAttemptAt) return null;
  const attempt = Date.parse(d.lastAttemptAt);
  if (!Number.isFinite(attempt)) return null;
  const since = Date.parse(d.lastCheckedAt ?? firstSeenAt ?? d.lastAttemptAt);
  const failingHours = Number.isFinite(since) ? Math.max(0, (attempt - since) / 3_600_000) : 0;
  const delay = Math.min(DFS_RETRY_BACKOFF.maxHours, Math.max(DFS_RETRY_BACKOFF.minHours, failingHours));
  return new Date(attempt + delay * 3_600_000).toISOString();
}

function isoDay(now: Date): string {
  return now.toISOString().slice(0, 10);
}

export function planDfsTasks(events: PlanEvent[], now: Date, opts: Partial<typeof DFS_PLAN_DEFAULTS> = {}): DfsTask[] {
  const o = { ...DFS_PLAN_DEFAULTS, ...opts };
  const today = isoDay(now);
  const soon = isoDay(new Date(now.getTime() + o.upcomingDays * 86_400_000));
  const tasks: (DfsTask & { sortDate: string; waited: number })[] = [];
  for (const e of events) {
    if (e.canceled) continue;
    const end = e.endDate ?? e.startDate;
    if (end && end < today) continue;
    const days: PlanDay[] = e.days.length ? e.days.filter((d) => !d.date || d.date >= today) : [{ dayIndex: 0, date: e.startDate, lastCheckedAt: null }];
    for (const d of days) {
      const failed = isFailedDay(d);
      const ready = retryReadyAt(d, e.firstSeenAt);
      if (ready && Date.parse(ready) > now.getTime()) continue;
      const waited = hours(d.lastCheckedAt, now);
      const neverChecked = d.lastCheckedAt === null;
      const discover = e.days.length === 0;
      let tier: number;
      let reason: DfsTaskReason;
      if (e.hasOwnRegistrations) [tier, reason] = [0, 'own_registration'];
      else if (failed && d.lastAttemptAt) [tier, reason] = [4.5, 'retry_ready'];
      else if (e.isNew) [tier, reason] = [1, 'new_event'];
      else if (neverChecked) [tier, reason] = [1.5, discover ? 'discover_days' : 'not_examined'];
      else if (e.countChanged) [tier, reason] = [2, 'count_changed'];
      else if (e.startDate && e.startDate <= soon && waited >= o.staleAfterHours) [tier, reason] = [3, 'upcoming'];
      else if (waited >= o.staleAfterHours) [tier, reason] = [5, 'stale'];
      else continue;
      const starvingFor = reason === 'retry_ready' ? hours(d.lastAttemptAt, now) : neverChecked ? hours(e.firstSeenAt, now) : waited;
      if (tier > 1 && starvingFor >= o.starvationHours) [tier, reason] = [0.5, 'starving'];
      tasks.push({ externalEventId: e.externalEventId, dayIndex: d.dayIndex, reason, tier, discover, sortDate: d.date ?? e.startDate ?? '9999-99-99', waited: Number.isFinite(waited) ? waited : 1e9 });
    }
  }
  tasks.sort((a, b) => a.tier - b.tier || a.sortDate.localeCompare(b.sortDate) || b.waited - a.waited || a.externalEventId.localeCompare(b.externalEventId) || a.dayIndex - b.dayIndex);
  const seen = new Set<string>();
  return tasks
    .filter((t) => {
      const k = `${t.externalEventId}#${t.dayIndex}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .map(({ sortDate: _s, waited: _w, ...t }) => t);
}
