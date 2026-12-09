import { parse, type HTMLElement } from 'node-html-parser';
import { cleanText, resolveDfsUrl, safeHttpUrl } from './normalize';

/*
 * Reads a saved Mitt DFS arrangementskalender page (table.dfsTable per month). Untrusted input: scripts and
 * embedded objects are removed, nothing is fetched, form state is never read. Missing values stay null.
 * Registration counts are totals for the whole event, not unique persons.
 */

export const MAX_DFS_CALENDAR_BYTES = 3_000_000;

export interface DfsCalendarEvent {
  externalEventId: string | null;
  eventIdConflict: boolean;
  name: string | null;
  organizer: string | null;
  startDate: string | null;
  endDate: string | null;
  type: string | null;
  description: string | null;
  deadlineDate: string | null;
  deadlineTime: string | null;
  deadlineRaw: string | null;
  registrationCount: number | null;
  registrationUrl: string | null;
  infoUrl: string | null;
  liveUrl: string | null;
  mapUrl: string | null;
  coordinates: { lat: number; lng: number } | null;
  canceled: boolean;
  monthCaption: string | null;
}

export type DfsCalendarIssueCode = 'empty_document' | 'no_calendar_table' | 'missing_caption' | 'missing_columns' | 'event_id_conflict' | 'missing_event_id' | 'unsafe_link' | 'unparsed_date' | 'merged_rows' | 'count_conflict';

export interface DfsCalendarIssue {
  code: DfsCalendarIssueCode;
  message: string;
  count: number;
}

export type DfsRejectedLinkReason = 'not_https' | 'script_link' | 'not_dfs_host' | 'credentials' | 'invalid';

/** A rejected link without the address itself: column, reason and (for http/https) host only. */
export interface DfsRejectedLink {
  eventId: string | null;
  column: 'registration' | 'info' | 'live' | 'map';
  reason: DfsRejectedLinkReason;
  host: string | null;
}

export interface DfsCalendarResult {
  events: DfsCalendarEvent[];
  issues: DfsCalendarIssue[];
  rejectedLinks: DfsRejectedLink[];
}

const ISSUE_TEXT: Record<DfsCalendarIssueCode, string> = {
  empty_document: 'Dokumentet er tomt eller ikke HTML.',
  no_calendar_table: 'Fant ingen kalendertabell (table.dfsTable).',
  missing_caption: 'En kalendertabell mangler måned og år. Datoer i tabellen er ikke tolket.',
  missing_columns: 'En kalendertabell mangler forventede kolonner.',
  event_id_conflict: 'Et stevne har ulike stevne-ID-er i samme rad. Ingen ID er valgt.',
  missing_event_id: 'Et stevne mangler stevne-ID.',
  unsafe_link: 'En lenke ble avvist fordi den ikke er en trygg nettadresse.',
  unparsed_date: 'En dato kunne ikke tolkes og er satt som ukjent.',
  merged_rows: 'Et stevne stod på flere rader med samme stevne-ID og navn. Radene er slått sammen til ett datointervall.',
  count_conflict: 'Sammenslåtte rader for samme stevne oppga ulikt antall påmeldte. Antallet er satt som ukjent.',
};

export function rejectedLinkReason(raw: string): DfsRejectedLinkReason {
  const t = raw.trim().toLowerCase();
  if (/^(javascript|data|vbscript):/.test(t)) return 'script_link';
  try {
    const url = new URL(raw, 'https://www.mittdfs.no');
    if (url.username || url.password) return 'credentials';
    if (url.protocol === 'http:') return 'not_https';
    if (url.protocol !== 'https:') return 'script_link';
    return 'not_dfs_host';
  } catch {
    return 'invalid';
  }
}

function hostOf(raw: string): string | null {
  try {
    const url = new URL(raw, 'https://www.mittdfs.no');
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.hostname : null;
  } catch {
    return null;
  }
}

const MONTHS = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];

const COLUMN_KEYS = { dato: 'date', stevne: 'name', live: 'live', kart: 'map', skytterlag: 'organizer', type: 'type', beskrivelse: 'description', frist: 'deadline', påmelding: 'registration', ant: 'count' } as const;
type ColumnKey = (typeof COLUMN_KEYS)[keyof typeof COLUMN_KEYS];

const pad = (n: number) => String(n).padStart(2, '0');

function validIso(y: number, m: number, d: number): string | null {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
}

export function parseCaption(value: string | null): { month: number; year: number } | null {
  const text = cleanText(value)?.toLowerCase();
  if (!text) return null;
  const m = /([a-zæøå]+)\s+(\d{4})/.exec(text);
  if (!m) return null;
  const month = MONTHS.indexOf(m[1]) + 1;
  return month > 0 ? { month, year: Number(m[2]) } : null;
}

/** Year for a day/month without year, relative to the month the table caption names (handles Dec → Jan). */
function yearFor(month: number, caption: { month: number; year: number }): number {
  if (caption.month === 12 && month === 1) return caption.year + 1;
  if (caption.month === 1 && month === 12) return caption.year - 1;
  return caption.year;
}

const WEEKDAYS = /\b(?:mandag|måndag|tirsdag|tysdag|onsdag|torsdag|fredag|lørdag|laurdag|søndag|sundag|man|tir|tys|ons|tor|fre|lør|lau|søn|sun|ma|ti|ty|on|to|fr|lø|la|sø|su)\b\.?/giu;

/**
 * "28.12", "28.12.2026", "28.12 - 29.12", "28.-29.12", "28 - 29.12", "Ma 28.12 Ti 29.12", "28/12–29/12" and the
 * same with start and end in separate elements → ISO start and end date. Only dates written in the cell are
 * used; the actual competition days always come from the entry-list page.
 */
export function parseCalendarDates(value: string | null, caption: { month: number; year: number } | null): { start: string | null; end: string | null } {
  const text = cleanText(value)?.replace(WEEKDAYS, ' ').replace(/(\d)\s*\/\s*(\d)/g, '$1.$2').replace(/[‐‑‒–—―]/g, '-').replace(/\s+/g, ' ');
  if (!text) return { start: null, end: null };
  const short = /(?<![\d.])(\d{1,2})\.?\s*(?:-|og|til)\s*(\d{1,2})\.(\d{1,2})(?![\d])(?:\.(\d{4}))?/i.exec(text);
  const parts: { d: number; m: number; y: number | null }[] = [];
  if (short) {
    const y = short[4] ? Number(short[4]) : null;
    parts.push({ d: Number(short[1]), m: Number(short[3]), y }, { d: Number(short[2]), m: Number(short[3]), y });
  } else {
    for (const m of text.matchAll(/(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?/g)) parts.push({ d: Number(m[1]), m: Number(m[2]), y: m[3] ? Number(m[3]) : null });
  }
  if (parts.length > 1 && parts[0].y === null && parts[parts.length - 1].y !== null) parts[0] = { ...parts[0], y: parts[0].m > parts[parts.length - 1].m ? parts[parts.length - 1].y! - 1 : parts[parts.length - 1].y };
  const toIso = (p: { d: number; m: number; y: number | null }) => {
    const y = p.y ?? (caption ? yearFor(p.m, caption) : null);
    return y === null ? null : validIso(y, p.m, p.d);
  };
  const start = parts[0] ? toIso(parts[0]) : null;
  const last = parts.length > 1 ? parts[parts.length - 1] : null;
  let end = last ? toIso(last) : start;
  if (start && end && end < start && last && last.y === null) end = validIso(Number(end.slice(0, 4)) + 1, last.m, last.d);
  if (start && end && end < start) end = null;
  return { start, end };
}

/** Cell text with a space between every element, so "<span>28.12</span><br><span>29.12</span>" keeps both dates apart. */
function spacedText(el: HTMLElement | null): string | null {
  if (!el) return null;
  const out: string[] = [];
  const walk = (n: HTMLElement['childNodes'][number]) => {
    if (n.nodeType === 3) out.push(n.text);
    else (n as HTMLElement).childNodes.forEach(walk);
    out.push(' ');
  };
  el.childNodes.forEach(walk);
  return cleanText(out.join(''));
}

/** Deadline relative to the event start: a deadline month after the event month belongs to the year before. */
export function parseDeadline(value: string | null, eventStart: string | null, caption: { month: number; year: number } | null): { date: string | null; time: string | null } {
  const text = cleanText(value);
  if (!text) return { date: null, time: null };
  const m = /(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?/.exec(text);
  const t = /(?:kl\.?\s*)?(\d{1,2})[:.](\d{2})(?!\.\d)/.exec(text.slice(m ? m.index + m[0].length : 0));
  const time = t && Number(t[1]) < 24 && Number(t[2]) < 60 ? `${pad(Number(t[1]))}:${t[2]}` : null;
  if (!m) return { date: null, time };
  const d = Number(m[1]);
  const mo = Number(m[2]);
  let y: number | null = m[3] ? Number(m[3]) : null;
  if (y === null && eventStart) {
    const ey = Number(eventStart.slice(0, 4));
    const em = Number(eventStart.slice(5, 7));
    y = mo > em ? ey - 1 : ey;
  }
  if (y === null && caption) y = yearFor(mo, caption);
  return { date: y === null ? null : validIso(y, mo, d), time };
}

function eventIdOf(href: string | null | undefined): string | null {
  if (!href) return null;
  try {
    const id = new URL(href, 'https://www.mittdfs.no').searchParams.get('eventId');
    return id && /^\d{1,12}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

/** https only, no credentials. Used for live and map links, which point outside DFS and are only ever shown. */
export function safeExternalUrl(value: string | null | undefined): string | null {
  const url = safeHttpUrl(value, null);
  return url && url.startsWith('https://') ? url : null;
}

export function coordinatesFromMapUrl(value: string | null): { lat: number; lng: number } | null {
  if (!value) return null;
  let candidates: string[] = [];
  try {
    const url = new URL(value);
    candidates = ['q', 'query', 'll', 'center', 'destination', 'daddr'].map((k) => url.searchParams.get(k) ?? '');
    const at = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(url.pathname);
    if (at) candidates.unshift(`${at[1]},${at[2]}`);
  } catch {
    return null;
  }
  for (const c of candidates) {
    const m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(c);
    if (!m) continue;
    const lat = Number(m[1]);
    const lng = Number(m[2]);
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
  }
  return null;
}

function columnMap(table: HTMLElement): Map<ColumnKey, number> | null {
  const header = table.querySelector('tr.dfsTableHeader');
  if (!header) return null;
  const map = new Map<ColumnKey, number>();
  header.querySelectorAll('th, td').forEach((cell, i) => {
    const label = (cleanText(cell.text) ?? '').toLowerCase().replace(/[.:]/g, '').trim();
    const key = COLUMN_KEYS[label as keyof typeof COLUMN_KEYS];
    if (key && !map.has(key)) map.set(key, i);
  });
  return map;
}

export function parseDfsCalendar(html: string): DfsCalendarResult {
  const counts = new Map<DfsCalendarIssueCode, number>();
  const issue = (code: DfsCalendarIssueCode) => counts.set(code, (counts.get(code) ?? 0) + 1);
  const rejectedLinks: DfsRejectedLink[] = [];
  const done = (events: DfsCalendarEvent[]): DfsCalendarResult => {
    const merged = mergeSameEventRows(events, issue);
    return { events: merged, issues: [...counts].map(([code, count]) => ({ code, message: ISSUE_TEXT[code], count })), rejectedLinks };
  };

  if (typeof html !== 'string' || !html.trim() || html.length > MAX_DFS_CALENDAR_BYTES || !/<[a-z!]/i.test(html)) {
    issue('empty_document');
    return done([]);
  }
  const root = parse(html, { comment: false });
  root.querySelectorAll('script, style, noscript, template, iframe, object, embed').forEach((n) => n.remove());
  const tables = root.querySelectorAll('table.dfsTable');
  if (tables.length === 0) {
    issue('no_calendar_table');
    return done([]);
  }

  const events: DfsCalendarEvent[] = [];
  for (const table of tables) {
    const captionText = cleanText(table.querySelector('caption')?.text);
    const caption = parseCaption(captionText);
    if (!caption) issue('missing_caption');
    const cols = columnMap(table);
    if (!cols || !cols.has('name') || !cols.has('date')) {
      issue('missing_columns');
      continue;
    }
    for (const row of table.querySelectorAll('tr')) {
      if (row.classList.contains('dfsTableHeader')) continue;
      const cells = row.querySelectorAll('td');
      if (cells.length === 0) continue;
      const cell = (k: ColumnKey) => (cols.has(k) ? cells[cols.get(k)!] ?? null : null);
      const textOf = (k: ColumnKey) => cleanText(cell(k)?.text);
      const linkOf = (k: ColumnKey) => cell(k)?.querySelector('a[href]')?.getAttribute('href') ?? null;
      const name = textOf('name');
      if (!name) continue;

      const dateText = spacedText(cell('date'));
      const { start, end } = parseCalendarDates(dateText, caption);
      if (dateText && !start) issue('unparsed_date');

      const commandLink = row.querySelector('td.commandControls a[href]')?.getAttribute('href') ?? linkOf('registration');
      const infoHref = linkOf('name');
      const countEl = row.querySelector('[data-eventId]') ?? row.querySelector('[data-eventid]');
      const ids = [eventIdOf(commandLink), countEl?.getAttribute('data-eventId') ?? countEl?.getAttribute('data-eventid') ?? null, eventIdOf(infoHref)].filter(
        (v): v is string => !!v && /^\d{1,12}$/.test(v),
      );
      const distinct = [...new Set(ids)];
      if (distinct.length > 1) issue('event_id_conflict');
      else if (distinct.length === 0) issue('missing_event_id');

      const registrationUrl = resolveDfsUrl(commandLink);
      const infoUrl = resolveDfsUrl(infoHref);
      const liveUrl = safeExternalUrl(linkOf('live'));
      const mapUrl = safeExternalUrl(linkOf('map'));
      const rowId = distinct.length === 1 ? distinct[0] : null;
      for (const [column, raw, safe] of [['registration', commandLink, registrationUrl], ['info', infoHref, infoUrl], ['live', linkOf('live'), liveUrl], ['map', linkOf('map'), mapUrl]] as const) {
        if (!raw || safe) continue;
        issue('unsafe_link');
        rejectedLinks.push({ eventId: rowId, column, reason: rejectedLinkReason(raw), host: hostOf(raw) });
      }

      const countText = cleanText(countEl?.text) ?? textOf('count');
      const countMatch = countText ? /^\d{1,6}$/.exec(countText) : null;
      const deadlineRaw = textOf('deadline');
      const deadline = parseDeadline(deadlineRaw, start, caption);

      events.push({
        externalEventId: distinct.length === 1 ? distinct[0] : null,
        eventIdConflict: distinct.length > 1,
        name,
        organizer: textOf('organizer'),
        startDate: start,
        endDate: end,
        type: textOf('type'),
        description: textOf('description'),
        deadlineDate: deadline.date,
        deadlineTime: deadline.time,
        deadlineRaw,
        registrationCount: countMatch ? Number(countMatch[0]) : null,
        registrationUrl,
        infoUrl,
        liveUrl,
        mapUrl,
        coordinates: coordinatesFromMapUrl(mapUrl),
        canceled: row.classList.contains('eventCanceled'),
        monthCaption: captionText,
      });
    }
  }
  return done(events);
}

/** Rows with the same event id and name (one row per competition day) become one event spanning all days. */
function mergeSameEventRows(events: DfsCalendarEvent[], issue: (code: DfsCalendarIssueCode) => void): DfsCalendarEvent[] {
  const out: DfsCalendarEvent[] = [];
  for (const e of events) {
    const prev = e.externalEventId ? out.find((x) => x.externalEventId === e.externalEventId && x.name === e.name) : undefined;
    if (!prev) {
      out.push({ ...e });
      continue;
    }
    issue('merged_rows');
    const starts = [prev.startDate, e.startDate].filter((d): d is string => !!d).sort();
    const ends = [prev.endDate, e.endDate, e.startDate].filter((d): d is string => !!d).sort();
    prev.startDate = starts[0] ?? null;
    prev.endDate = ends[ends.length - 1] ?? prev.startDate;
    if (prev.registrationCount !== e.registrationCount) {
      if (prev.registrationCount !== null && e.registrationCount !== null) issue('count_conflict');
      prev.registrationCount = prev.registrationCount === null || e.registrationCount === null ? prev.registrationCount ?? e.registrationCount : null;
    }
    prev.registrationUrl ??= e.registrationUrl;
    prev.infoUrl ??= e.infoUrl;
    prev.liveUrl ??= e.liveUrl;
    prev.mapUrl ??= e.mapUrl;
    prev.coordinates ??= e.coordinates;
  }
  return out;
}

export function calendarTotals(events: DfsCalendarEvent[]): { events: number; uniqueEventIds: number; registrations: number; canceled: number } {
  return {
    events: events.length,
    uniqueEventIds: new Set(events.map((e) => e.externalEventId).filter(Boolean)).size,
    registrations: events.reduce((s, e) => s + (e.registrationCount ?? 0), 0),
    canceled: events.filter((e) => e.canceled).length,
  };
}
