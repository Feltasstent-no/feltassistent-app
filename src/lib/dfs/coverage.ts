import type { DfsEntryList } from './types';
import { nameTokensKey, normalizeClub } from './normalize';
import { documentFingerprint } from './registrations';

/*
 * Day coverage and document duplicates for entry lists imported in one session. The selected option is the
 * primary day source; filename and page title are secondary and only produce warnings. File names are never
 * identity. Lists without a single verified event id are never grouped with other documents.
 */

export type DfsDocumentType = 'calendar' | 'entry_list' | 'unknown';

export function detectDfsDocumentType(html: string): DfsDocumentType {
  if (typeof html !== 'string') return 'unknown';
  if (/<table[^>]*class\s*=\s*["'][^"']*\bdfsTable\b/i.test(html)) return 'calendar';
  if (/<table[^>]*class\s*=\s*["'][^"']*\battendants\b/i.test(html) || /class\s*=\s*["'][^"']*\bdayExercise\b/i.test(html)) return 'entry_list';
  return 'unknown';
}

/** Normalised lagoppsett: event id, selected day and every relay/slot. Equal for two saves of the same list. */
export function layoutFingerprint(list: DfsEntryList): string {
  const day = list.selectedDay;
  const relays = list.relays.map((r) =>
    [r.time ?? '', r.officialNumber ?? '', ...r.slots.map((s) => [s.targetNumber ?? '', nameTokensKey(s.shooterName), normalizeClub(s.club), (s.className ?? '').toUpperCase()].join(':'))].join(','),
  );
  return documentFingerprint([list.externalEventId ?? '', day?.exerciseId ?? '', day?.date ?? '', ...relays].join(';'));
}

const MONTHS = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
const pad = (n: number) => String(n).padStart(2, '0');

/** Date ranges named in a filename or title: "28 - tirsdag 29. desember 2026", "29.12.2026". */
export function datesInText(value: string | null): { start: string; end: string }[] {
  if (!value) return [];
  const text = value.replace(/[_]+/g, ' ').toLowerCase();
  const ranges: { start: string; end: string }[] = [];
  const long = /(?:(\d{1,2})\.?\s*[-–]\s*(?:[a-zæøå]+\s+)?)?(\d{1,2})\.?\s+([a-zæøå]+)\s+(\d{4})/g;
  for (const m of text.matchAll(long)) {
    const month = MONTHS.indexOf(m[3]) + 1;
    if (!month) continue;
    const end = `${m[4]}-${pad(month)}-${pad(Number(m[2]))}`;
    const start = m[1] ? `${m[4]}-${pad(month)}-${pad(Number(m[1]))}` : end;
    ranges.push({ start: start <= end ? start : end, end });
  }
  for (const m of text.matchAll(/(\d{1,2})\.(\d{1,2})\.(\d{4})/g)) {
    const iso = `${m[3]}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`;
    ranges.push({ start: iso, end: iso });
  }
  return ranges;
}

/** Warning text when the filename or title names dates that do not include the selected day. */
export function secondaryDayConflict(list: DfsEntryList, fileName: string | null): string | null {
  const date = list.selectedDay?.date;
  if (!date) return null;
  for (const [label, value] of [['Filnavnet', fileName], ['Sidetittelen', list.pageTitle]] as const) {
    const ranges = datesInText(value);
    if (ranges.length && !ranges.some((r) => date >= r.start && date <= r.end)) return `${label} nevner en annen dato enn valgt stevnedag (${date}). Valgt dag i dokumentet brukes.`;
  }
  return null;
}

export interface CoverageDocument {
  id: string;
  fileName: string;
  html: string;
  list: DfsEntryList;
}

export type DuplicateKind = 'unique' | 'identical_content' | 'identical_layout' | 'same_day_changed';

export interface DocumentDuplicate {
  id: string;
  kind: DuplicateKind;
  /** Earlier document this one duplicates or replaces. */
  ofId: string | null;
}

const dayKey = (list: DfsEntryList) => `${list.selectedDay?.exerciseId ?? ''}|${list.selectedDay?.date ?? ''}`;

/** Classifies each document against the ones before it. Layout and day comparison require the same verified id. */
export function classifyDuplicates(docs: CoverageDocument[]): DocumentDuplicate[] {
  const out: DocumentDuplicate[] = [];
  docs.forEach((doc, i) => {
    const earlier = docs.slice(0, i);
    const content = earlier.find((e) => documentFingerprint(e.html) === documentFingerprint(doc.html));
    if (content) return out.push({ id: doc.id, kind: 'identical_content', ofId: content.id });
    const id = doc.list.externalEventId;
    if (!id || !doc.list.selectedDay) return out.push({ id: doc.id, kind: 'unique', ofId: null });
    const sameDay = earlier.filter((e) => e.list.externalEventId === id && dayKey(e.list) === dayKey(doc.list));
    const layout = sameDay.find((e) => layoutFingerprint(e.list) === layoutFingerprint(doc.list));
    if (layout) return out.push({ id: doc.id, kind: 'identical_layout', ofId: layout.id });
    if (sameDay.length) return out.push({ id: doc.id, kind: 'same_day_changed', ofId: sameDay[sameDay.length - 1].id });
    out.push({ id: doc.id, kind: 'unique', ofId: null });
  });
  return out;
}

export interface CoverageDay {
  exerciseId: string | null;
  exercise: string | null;
  date: string | null;
  label: string;
  imported: boolean;
  /** Documents that show this day as selected. */
  documentIds: string[];
}

export interface EventCoverage {
  /** Verified event id, or null for a single document without id (never merged). */
  externalEventId: string | null;
  eventName: string | null;
  days: CoverageDay[];
  status: 'full' | 'partial';
  documentIds: string[];
}

export function eventCoverage(docs: CoverageDocument[]): EventCoverage[] {
  const groups = new Map<string, CoverageDocument[]>();
  for (const doc of docs) {
    const key = doc.list.externalEventId ? `dfs:${doc.list.externalEventId}` : `doc:${doc.id}`;
    groups.set(key, [...(groups.get(key) ?? []), doc]);
  }
  return [...groups.values()].map((group) => {
    const days = new Map<string, CoverageDay>();
    for (const doc of group) {
      for (const d of doc.list.days) {
        const key = `${d.exerciseId ?? ''}|${d.date ?? ''}`;
        if (!days.has(key)) days.set(key, { exerciseId: d.exerciseId, exercise: d.exercise, date: d.date, label: d.label, imported: false, documentIds: [] });
      }
      const sel = doc.list.selectedDay;
      if (sel) {
        const key = `${sel.exerciseId ?? ''}|${sel.date ?? ''}`;
        const day = days.get(key)!;
        day.imported = true;
        if (!day.documentIds.includes(doc.id)) day.documentIds.push(doc.id);
      }
    }
    const list = [...days.values()].sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));
    return {
      externalEventId: group[0].list.externalEventId,
      eventName: group[0].list.eventName,
      days: list,
      status: list.length > 0 && list.every((d) => d.imported) ? 'full' : 'partial',
      documentIds: group.map((d) => d.id),
    };
  });
}

/** Wording for "not found": absence is only stated for the examined days. */
export function absenceText(coverage: EventCoverage): string {
  return coverage.status === 'full'
    ? 'Ikke funnet på noen av stevnedagene.'
    : `Ikke funnet på undersøkte dager. ${coverage.days.filter((d) => !d.imported).length} dag(er) er ikke undersøkt.`;
}
