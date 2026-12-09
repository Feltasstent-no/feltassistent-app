import { parse, type HTMLElement } from 'node-html-parser';
import type { DfsAdapterResult, DfsDay, DfsEntryList, DfsIssue, DfsIssueCode, DfsRelay, DfsSlot } from './types';
import type { DfsEventIdSource } from './types';
import { cleanText, isKnownDfsClass, parseClockTime, parseNorwegianDate, parseOfficialRelayNumber, resolveDfsUrl, safeHttpUrl, splitClubAndClass } from './normalize';

/*
 * Reads a Mitt DFS entry-list page (lagoppsett) as inert text. Selectors come from one documented sample
 * (Haustminiatyr 2026); every one is a hypothesis and a missing element is reported, never filled in.
 * Scripts are removed before reading, nothing is executed, and form fields (VIEWSTATE etc.) are never read.
 */

const ISSUE_TEXT: Record<DfsIssueCode, string> = {
  empty_document: 'Dokumentet er tomt eller ikke HTML.',
  missing_event_name: 'Fant ikke stevnenavn (h1).',
  missing_organizer: 'Fant ikke arrangør (h2).',
  missing_event_info: 'Fant ingen lenke til stevneinformasjon.',
  unsafe_link: 'En lenke ble avvist fordi den ikke er en vanlig nettadresse.',
  no_days: 'Fant ingen stevnedager (div.dayExercise select option).',
  no_selected_day: 'Ingen stevnedag er merket som valgt.',
  invalid_day_value: 'En stevnedag har en verdi som ikke kunne tolkes.',
  type_index_mismatch: 'URL-parameteren type stemmer ikke med valgt dag. Hypotesen om type som dagindeks holder ikke her.',
  no_entry_table: 'Fant ikke lagoversikten (table.attendants).',
  no_relays: 'Fant ingen lag (tr.header).',
  relay_without_time: 'Et lag mangler skytetid.',
  invalid_target_number: 'Et skivenummer kunne ikke tolkes.',
  missing_event_id: 'Fant ikke ekstern stevne-ID (eventId).',
  invalid_source_url: 'Kildeadressen er ikke en gyldig nettadresse.',
  event_id_conflict: 'Dokumentet inneholder ulike stevne-ID-er. Ingen av dem er valgt.',
  unknown_class: 'En klasse er ukjent og vises som rå tekst.',
};

const ERRORS = new Set<DfsIssueCode>(['empty_document', 'no_entry_table', 'no_relays']);

export const DFS_SELECTORS = {
  eventName: 'h1',
  organizer: 'h2',
  eventInfo: 'h2 a[href]',
  days: 'div.dayExercise select option',
  entryTable: 'table.attendants',
  relayHeader: 'tr.header',
  relayTime: 'tr.header th',
  relaySlots: 'table.attendant',
  targetNumber: 'td.tight',
  shooterName: 'p.attendantName',
  shooterInfo: 'p.attendantInfo',
} as const;

export const MAX_DFS_HTML_BYTES = 3_000_000;

function text(el: HTMLElement | null | undefined): string | null {
  return el ? cleanText(el.text) : null;
}

function hasClass(el: HTMLElement, cls: string): boolean {
  return el.classList?.contains(cls) ?? false;
}

function readHeader(root: HTMLElement, sourceUrl: string | null, issue: (c: DfsIssueCode) => void) {
  let organizer: string | null = null;
  let infoHref: string | null = null;
  for (const h2 of root.querySelectorAll('h2')) {
    const links = h2.querySelectorAll('a[href]');
    const sibling = h2.nextElementSibling;
    const siblingLink = sibling ? (sibling.tagName === 'A' ? sibling : sibling.querySelector('a[href]')) : null;
    const link = links[0] ?? siblingLink;
    if (!infoHref && link) infoHref = link.getAttribute('href') ?? null;
    let own = h2.text;
    links.forEach((a) => (own = own.replace(a.text, ' ')));
    if (!organizer) organizer = cleanText(own.replace(/^\s*Arrangør\s*:\s*/i, ''));
  }
  const eventInfoUrl = resolveDfsUrl(infoHref, sourceUrl);
  if (!organizer) issue('missing_organizer');
  if (!infoHref) issue('missing_event_info');
  else if (!eventInfoUrl) issue('unsafe_link');
  return { organizer, eventInfoUrl };
}

function readDays(root: HTMLElement, issue: (c: DfsIssueCode) => void): DfsDay[] {
  const days = root.querySelectorAll(DFS_SELECTORS.days).map((opt, index): DfsDay => {
    const value = opt.getAttribute('value') ?? '';
    const parts = value.split(';');
    const date = parseNorwegianDate(parts[2]);
    if (parts.length < 3 || !date) issue('invalid_day_value');
    return {
      index,
      exerciseId: cleanText(parts[0]),
      exercise: cleanText(parts[1]),
      date,
      label: text(opt) ?? value,
      selected: opt.hasAttribute('selected'),
    };
  });
  if (days.length === 0) issue('no_days');
  else if (!days.some((d) => d.selected)) issue('no_selected_day');
  return days;
}

/** Walks the entry table in document order: each tr.header opens a relay, td.tight cells after it are its slots. */
function readRelays(table: HTMLElement, issue: (c: DfsIssueCode) => void): DfsRelay[] {
  const relays: DfsRelay[] = [];
  const visit = (el: HTMLElement) => {
    if (el.tagName === 'TR' && hasClass(el, 'header')) {
      const headerText = cleanText(el.querySelectorAll('th').map((th) => th.text).join(' ')) ?? '';
      const time = parseClockTime(headerText);
      if (!time) issue('relay_without_time');
      relays.push({ order: relays.length + 1, officialNumber: parseOfficialRelayNumber(headerText), time, headerText, slots: [] });
      return;
    }
    if (el.tagName === 'TD' && hasClass(el, 'tight')) {
      const current = relays[relays.length - 1];
      if (current && el.closest(DFS_SELECTORS.relaySlots)) current.slots.push(readSlot(el, issue));
      return;
    }
    el.childNodes.forEach((c) => {
      if ((c as HTMLElement).tagName) visit(c as HTMLElement);
    });
  };
  visit(table);
  return relays;
}

function readSlot(cell: HTMLElement, issue: (c: DfsIssueCode) => void): DfsSlot {
  const raw = text(cell);
  const targetNumber = raw && /^\d{1,4}$/.test(raw) ? Number(raw) : null;
  if (raw && targetNumber === null) issue('invalid_target_number');
  const row = cell.closest('tr') ?? cell;
  const shooterName = text(row.querySelector(DFS_SELECTORS.shooterName));
  const infoRaw = shooterName ? text(row.querySelector(DFS_SELECTORS.shooterInfo)) : null;
  const { club, className } = splitClubAndClass(infoRaw);
  return { targetNumber, shooterName, club: shooterName ? club : null, className: shooterName ? className : null, infoRaw };
}

function eventIdFrom(url: string | null): string | null {
  if (!url) return null;
  try {
    const id = new URL(url, 'https://www.mittdfs.no').searchParams.get('eventId');
    return id && /^\d{1,12}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

function returnUrlFrom(href: string | null): string | null {
  if (!href) return null;
  try {
    return new URL(href, 'https://www.mittdfs.no').searchParams.get('ReturnUrl');
  } catch {
    return null;
  }
}

/** Collects eventId candidates from the source URL, the form action and encoded ReturnUrl links; differing ids are a conflict, never resolved. */
export function collectEventIds(root: HTMLElement, sourceUrl: string | null): { id: string; source: DfsEventIdSource }[] {
  const found: { id: string; source: DfsEventIdSource }[] = [];
  const add = (id: string | null, source: DfsEventIdSource) => {
    if (id && !found.some((f) => f.id === id && f.source === source)) found.push({ id, source });
  };
  add(eventIdFrom(sourceUrl), 'source_url');
  for (const form of root.querySelectorAll('form[action]')) add(eventIdFrom(form.getAttribute('action') ?? null), 'form_action');
  for (const a of root.querySelectorAll('a[href]')) add(eventIdFrom(returnUrlFrom(a.getAttribute('href') ?? null)), 'return_url');
  return found;
}

function typeParamFrom(url: string | null): number | null {
  if (!url) return null;
  try {
    const t = new URL(url).searchParams.get('type');
    return t !== null && /^\d{1,2}$/.test(t) ? Number(t) : null;
  } catch {
    return null;
  }
}

export function parseDfsEntryList(html: string, sourceUrlInput: string | null): DfsAdapterResult {
  const issues: DfsIssue[] = [];
  const seen = new Set<DfsIssueCode>();
  const issue = (code: DfsIssueCode) => {
    if (seen.has(code)) return;
    seen.add(code);
    issues.push({ code, message: ISSUE_TEXT[code], severity: ERRORS.has(code) ? 'error' : 'warning' });
  };

  const sourceUrl = sourceUrlInput?.trim() ? safeHttpUrl(sourceUrlInput, null) : null;
  if (sourceUrlInput?.trim() && !sourceUrl) issue('invalid_source_url');

  if (typeof html !== 'string' || !html.trim() || html.length > MAX_DFS_HTML_BYTES || !/<[a-z!]/i.test(html)) {
    issue('empty_document');
    return { list: null, issues };
  }

  const root = parse(html, { comment: false });
  root.querySelectorAll('script, style, noscript, template, iframe, object, embed').forEach((n) => n.remove());

  const eventName = text(root.querySelector(DFS_SELECTORS.eventName));
  const pageTitle = text(root.querySelector('title'));
  if (!eventName) issue('missing_event_name');
  const { organizer, eventInfoUrl } = readHeader(root, sourceUrl, issue);
  const days = readDays(root, issue);
  const selectedDay = days.find((d) => d.selected) ?? null;
  const typeParam = typeParamFrom(sourceUrl);
  if (typeParam !== null && selectedDay && typeParam !== selectedDay.index) issue('type_index_mismatch');

  const eventIdCandidates = collectEventIds(root, sourceUrl);
  const distinctIds = [...new Set(eventIdCandidates.map((c) => c.id))];
  const externalEventId = distinctIds.length === 1 ? distinctIds[0] : null;
  const eventIdSources = externalEventId ? eventIdCandidates.map((c) => c.source) : [];
  if (distinctIds.length > 1) issue('event_id_conflict');
  else if (!externalEventId) issue('missing_event_id');

  const table = root.querySelector(DFS_SELECTORS.entryTable);
  let relays: DfsRelay[] = [];
  if (!table) issue('no_entry_table');
  else {
    relays = readRelays(table, issue);
    if (relays.length === 0) issue('no_relays');
    if (relays.some((r) => r.slots.some((s) => s.className && !isKnownDfsClass(s.className)))) issue('unknown_class');
  }

  const list: DfsEntryList = { externalEventId, eventIdSources, eventIdCandidates, eventName, pageTitle, organizer, eventInfoUrl, sourceUrl, days, selectedDay, relays };
  return { list, issues };
}

export function entryListCounts(list: DfsEntryList) {
  const slots = list.relays.reduce((n, r) => n + r.slots.length, 0);
  const entered = list.relays.reduce((n, r) => n + r.slots.filter((s) => s.shooterName).length, 0);
  return { relays: list.relays.length, slots, entered, empty: slots - entered };
}
