import { mergeObservation, scopeOf } from '../registrations';
import type { DfsRegistration } from '../types';

/*
 * Applies one examined day (one lagoppsett) to the stored registrations of one user, reusing the P3-A.3 rules
 * (mergeObservation): a move on the same day is an update, another day of the same event is a reconciliation
 * candidate, duplicates stay separate. Server additions: an older observation never overwrites a newer one, and
 * absence only counts when the document was complete and for the right day. Nothing is ever deleted.
 */

export type DfsObservationState = 'present' | 'possibly_missing' | 'event_canceled';
export type DfsUserStatus = 'unconfirmed' | 'confirmed' | 'withdrawn';

export interface StoredDfsRegistration extends DfsRegistration {
  id: string | null;
  observationState: DfsObservationState;
  userStatus: DfsUserStatus;
}

export type DfsChangeKind = 'new' | 'updated' | 'possibly_missing' | 'reappeared' | 'reconcile' | 'event_canceled';

export interface DfsChangeRecord {
  key: string;
  kind: DfsChangeKind;
  fields: string[];
  summary: string;
}

export interface DayObservationResult {
  stale: boolean;
  rows: StoredDfsRegistration[];
  changes: DfsChangeRecord[];
}

const FIELD_TEXT: Record<string, string> = { time: 'skytetid', targetNumber: 'skive', relayOrder: 'lag', className: 'klasse' };

function fieldValue(r: DfsRegistration, f: string): string {
  const v = f === 'relayOrder' ? r.relayOfficialNumber ?? r.relayOrder : (r as unknown as Record<string, unknown>)[f];
  return v === null || v === undefined || v === '' ? 'ukjent' : String(v);
}

export function describeRegistration(r: Pick<DfsRegistration, 'date' | 'time' | 'targetNumber' | 'exercise'>): string {
  const date = r.date ? `${r.date.slice(8, 10)}.${r.date.slice(5, 7)}.${r.date.slice(0, 4)}` : 'ukjent dato';
  return [date, r.exercise, r.time ? `kl. ${r.time}` : null, r.targetNumber !== null ? `skive ${r.targetNumber}` : null].filter(Boolean).join(', ');
}

export function applyDayObservation(input: {
  existing: StoredDfsRegistration[];
  observed: DfsRegistration[];
  scope: string;
  observedAt: string;
  /** Valid document for the requested day without errors. Only then can absence be recorded. */
  complete: boolean;
}): DayObservationResult {
  const inScope = input.existing.filter((r) => scopeOf(r) === input.scope);
  if (inScope.some((r) => r.lastObservedAt > input.observedAt)) return { stale: true, rows: [], changes: [] };

  const before = new Map(input.existing.map((r) => [r.key, r]));
  const state = {
    registrations: input.existing.map((r) => ({ ...r, missingFromLatest: r.observationState === 'possibly_missing' })),
    documents: [],
    reconciliation: [],
  };
  const { state: next, changes } = mergeObservation(state, { fingerprint: `obs-${input.observedAt}`, scope: input.scope, registrations: input.observed, observedAt: input.observedAt });
  const byKey = new Map(next.registrations.map((r) => [r.key, r]));
  const rows: StoredDfsRegistration[] = [];
  const out: DfsChangeRecord[] = [];

  for (const c of changes) {
    if (c.kind === 'duplicate_document') continue;
    if (c.kind === 'reconcile') {
      const [fromKey, toKey] = c.id.split('>');
      const from = byKey.get(fromKey);
      const to = byKey.get(toKey);
      if (from && to) out.push({ key: toKey, kind: 'reconcile', fields: [], summary: `Mulig flytting eller ekstra påmelding: ${describeRegistration(from)} / ${describeRegistration(to)}. Du avgjør selv.` });
      continue;
    }
    const prev = before.get(c.key);
    const r = byKey.get(c.key)!;
    if (c.kind === 'missing') {
      if (!input.complete || !prev || prev.observationState !== 'present') continue;
      rows.push({ ...prev, observationState: 'possibly_missing', missingFromLatest: true });
      out.push({ key: c.key, kind: 'possibly_missing', fields: [], summary: `Ikke funnet i siste lagoppsett: ${describeRegistration(prev)}. Kan være avmelding eller endring – ingenting er slettet.` });
      continue;
    }
    const row: StoredDfsRegistration = {
      ...r,
      id: prev?.id ?? null,
      observationState: 'present',
      userStatus: prev?.userStatus ?? 'unconfirmed',
      missingFromLatest: false,
      lastObservedAt: input.observedAt,
    };
    rows.push(row);
    if (c.kind === 'new') out.push({ key: c.key, kind: 'new', fields: [], summary: `Ny påmelding funnet: ${describeRegistration(row)}.` });
    else if (c.kind === 'updated') out.push({ key: c.key, kind: 'updated', fields: c.fields, summary: `Endret ${c.fields.map((f) => `${FIELD_TEXT[f] ?? f} ${fieldValue(prev!, f)} → ${fieldValue(row, f)}`).join(', ')} (${describeRegistration(row)}).` });
    else if (prev && prev.observationState !== 'present') out.push({ key: c.key, kind: 'reappeared', fields: [], summary: `Funnet igjen i lagoppsettet: ${describeRegistration(row)}.` });
  }
  return { stale: false, rows, changes: out };
}
