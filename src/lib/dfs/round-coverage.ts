import { isFailedDay, retryReadyAt } from './server/sync-plan';

/*
 * P3-A.5 §10: honest coverage numbers for the monitor. Counts only what the database knows. Days DFS has not published
 * (events not opened, missing from the calendar) are never counted as examined; «completed job» is not «full coverage».
 */

export interface CoverageDayRow {
  event_id: string;
  day_date: string | null;
  status: string | null;
  last_checked_at: string | null;
  last_attempt_at: string | null;
}

export interface CoverageEventRow {
  id: string;
  start_date: string | null;
  end_date: string | null;
  canceled: boolean | null;
  first_seen_at: string | null;
}

export interface DfsCoverage {
  upcomingEvents: number;
  /** Upcoming events whose days are not known yet (entry list not opened or not read). */
  eventsWithoutKnownDays: number;
  knownUpcomingDays: number;
  examined: number;
  /** Examined, but the newest check is older than the stale limit. */
  examinedStale: number;
  neverExamined: number;
  /** Failed, waiting for its backoff before the next attempt. */
  deferred: number;
  /** Failed, backoff expired: will be retried in the next round. */
  retryReady: number;
  pastDays: number;
}

const STALE_HOURS = 24;

export function computeCoverage(events: CoverageEventRow[], days: CoverageDayRow[], now: Date): DfsCoverage {
  const today = now.toISOString().slice(0, 10);
  const byEvent = new Map(events.map((e) => [e.id, e]));
  const isUpcomingEvent = (e: CoverageEventRow) => !e.canceled && (e.end_date ?? e.start_date ?? today) >= today;
  const upcoming = events.filter(isUpcomingEvent);
  const withDays = new Set(days.map((d) => d.event_id));
  const out: DfsCoverage = {
    upcomingEvents: upcoming.length,
    eventsWithoutKnownDays: upcoming.filter((e) => !withDays.has(e.id)).length,
    knownUpcomingDays: 0,
    examined: 0,
    examinedStale: 0,
    neverExamined: 0,
    deferred: 0,
    retryReady: 0,
    pastDays: 0,
  };
  for (const d of days) {
    const ev = byEvent.get(d.event_id);
    const date = d.day_date ?? ev?.start_date ?? null;
    if ((date && date < today) || (ev && !isUpcomingEvent(ev))) {
      out.pastDays++;
      continue;
    }
    out.knownUpcomingDays++;
    const plan = { dayIndex: 0, date: d.day_date, lastCheckedAt: d.last_checked_at, status: d.status, lastAttemptAt: d.last_attempt_at };
    if (isFailedDay(plan)) {
      const ready = retryReadyAt(plan, ev?.first_seen_at ?? null);
      if (ready && Date.parse(ready) > now.getTime()) out.deferred++;
      else out.retryReady++;
    } else if (d.status === 'examined' && d.last_checked_at) {
      out.examined++;
      if (now.getTime() - Date.parse(d.last_checked_at) > STALE_HOURS * 3_600_000) out.examinedStale++;
    } else out.neverExamined++;
  }
  return out;
}
