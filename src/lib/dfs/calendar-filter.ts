import type { DfsCalendarEvent } from './calendar-parser';
import type { EventCoverage } from './coverage';
import { normalizeClub, normalizeName } from './normalize';

/*
 * Local filtering of parsed calendar events (Finn stevner) and linking to imported entry lists.
 * Rows carry no krets/samlag, so geography narrows only by organizer club; krets/samlag selection belongs
 * to the calendar address the document was saved from. Linking uses the verified event id only.
 */

export interface CalendarFilters {
  fromDate?: string | null;
  toDate?: string | null;
  type?: string | null;
  organizer?: string | null;
  /** Club names from the team list (select#uxGunTeam); matched against the organizer column. */
  teamNames?: string[];
  name?: string | null;
  /** Only events whose deadline is on or after this date (deadline unknown = kept, marked unknown). */
  openOn?: string | null;
  includeCanceled?: boolean;
}

export function calendarTypes(events: DfsCalendarEvent[]): string[] {
  return [...new Set(events.map((e) => e.type).filter((t): t is string => !!t))].sort((a, b) => a.localeCompare(b, 'nb'));
}

const sortKey = (e: DfsCalendarEvent) => `${e.startDate ?? '9999-99-99'}|${e.name ?? ''}`;

export function filterCalendarEvents(events: DfsCalendarEvent[], f: CalendarFilters): DfsCalendarEvent[] {
  const name = normalizeName(f.name);
  const organizer = normalizeName(f.organizer);
  const teams = (f.teamNames ?? []).map(normalizeClub).filter(Boolean);
  return events
    .filter((e) => {
      if (!f.includeCanceled && e.canceled) return false;
      const end = e.endDate ?? e.startDate;
      if (f.fromDate && (!end || end < f.fromDate)) return false;
      if (f.toDate && (!e.startDate || e.startDate > f.toDate)) return false;
      if (f.type && e.type !== f.type) return false;
      if (name && !normalizeName(e.name).includes(name)) return false;
      if (organizer && !normalizeName(e.organizer).includes(organizer)) return false;
      if (teams.length && !teams.includes(normalizeClub(e.organizer))) return false;
      if (f.openOn && e.deadlineDate && e.deadlineDate < f.openOn) return false;
      return true;
    })
    .sort((a, b) => sortKey(a).localeCompare(sortKey(b), 'nb'));
}

export type LinkStatus = 'not_examined' | 'partial' | 'full';

export interface CalendarLink {
  event: DfsCalendarEvent;
  status: LinkStatus;
  coverage: EventCoverage | null;
}

export function linkCalendar(events: DfsCalendarEvent[], coverage: EventCoverage[]): CalendarLink[] {
  return events.map((event) => {
    const c = event.externalEventId && !event.eventIdConflict ? coverage.find((x) => x.externalEventId === event.externalEventId) ?? null : null;
    return { event, coverage: c, status: c ? c.status : 'not_examined' };
  });
}

export const LINK_TEXT: Record<LinkStatus, string> = {
  not_examined: 'Lagoppsett ikke undersøkt',
  partial: 'Delvis undersøkt',
  full: 'Alle dager undersøkt',
};
