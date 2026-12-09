/**
 * Source-neutral DFS entry-list model. The UI depends only on these types, never on DFS's HTML,
 * so the local-HTML adapter can later be replaced by an official API adapter.
 */

export interface DfsDay {
  index: number;
  exerciseId: string | null;
  exercise: string | null;
  date: string | null;
  label: string;
  selected: boolean;
}

export interface DfsSlot {
  targetNumber: number | null;
  shooterName: string | null;
  club: string | null;
  className: string | null;
  infoRaw: string | null;
}

export interface DfsRelay {
  /** Position in the document; derived, never an official relay number. */
  order: number;
  /** Only set when the source states a relay number. */
  officialNumber: number | null;
  time: string | null;
  headerText: string;
  slots: DfsSlot[];
}

export type DfsEventIdSource = 'source_url' | 'form_action' | 'return_url';

export interface DfsEntryList {
  externalEventId: string | null;
  /** Where the accepted id was found; empty when missing or conflicting. */
  eventIdSources: DfsEventIdSource[];
  eventIdCandidates: { id: string; source: DfsEventIdSource }[];
  eventName: string | null;
  /** Document <title>; secondary evidence only, never used for identity. */
  pageTitle: string | null;
  organizer: string | null;
  eventInfoUrl: string | null;
  sourceUrl: string | null;
  days: DfsDay[];
  selectedDay: DfsDay | null;
  relays: DfsRelay[];
}

export type DfsIssueCode =
  | 'empty_document'
  | 'missing_event_name'
  | 'missing_organizer'
  | 'missing_event_info'
  | 'unsafe_link'
  | 'no_days'
  | 'no_selected_day'
  | 'invalid_day_value'
  | 'type_index_mismatch'
  | 'no_entry_table'
  | 'no_relays'
  | 'relay_without_time'
  | 'invalid_target_number'
  | 'missing_event_id'
  | 'invalid_source_url'
  | 'event_id_conflict'
  | 'unknown_class';

export interface DfsIssue {
  code: DfsIssueCode;
  message: string;
  severity: 'error' | 'warning';
}

export interface DfsAdapterResult {
  list: DfsEntryList | null;
  issues: DfsIssue[];
}

export interface DfsLocalHtmlInput {
  html: string;
  sourceUrl: string | null;
}

/** Common contract for every DFS source: local HTML (lab), the legacy public pages (server) and a future authorised API. */
export interface DfsEntryListAdapter<Input> {
  id: string;
  kind: 'local_html' | 'legacy_html' | 'official_api';
  /** True when the adapter contacts DFS over the network. */
  usesNetwork: boolean;
  load(input: Input): Promise<DfsAdapterResult>;
}

export interface DfsCalendarLoad {
  result: import('./calendar-parser').DfsCalendarResult | null;
  /** Set when the document could not be used; never an empty calendar in disguise. */
  failure: string | null;
}

export interface DfsSourceAdapter<EntryInput, CalendarInput> extends DfsEntryListAdapter<EntryInput> {
  version: string;
  /** False for placeholders that must never be selected. */
  available: boolean;
  loadCalendar(input: CalendarInput): Promise<DfsCalendarLoad>;
}

export interface DfsProfile {
  fullName: string | null;
  club: string | null;
  className: string | null;
  dfsShooterId: string | null;
}

/** conflicting: same name, but a shooter id in the source differs from the profile's. Never treated as a match. */
export type DfsMatchKind = 'verified_id' | 'name_club' | 'ambiguous' | 'conflicting';

export interface DfsRegistration {
  key: string;
  externalEventId: string | null;
  eventName: string | null;
  organizer: string | null;
  eventInfoUrl: string | null;
  sourceUrl: string | null;
  exerciseId: string | null;
  exercise: string | null;
  date: string | null;
  time: string | null;
  relayOrder: number;
  relayOfficialNumber: number | null;
  targetNumber: number | null;
  className: string | null;
  club: string | null;
  shooterName: string;
  match: DfsMatchKind;
  matchReason: string;
  /** The document's class differs from the profile's. Never blocks a match. */
  classMismatch: boolean;
  status: 'unconfirmed' | 'confirmed';
  lastObservedAt: string;
  lastConfirmedAt: string | null;
  /** Not seen in the latest document for the same day and exercise. Never proof of withdrawal. */
  missingFromLatest: boolean;
  /** Set only when the user confirmed that this entry was moved to another registration. Never deleted. */
  supersededBy: string | null;
}
