import type { DfsRegistration } from './types';

/*
 * In-memory merge of repeated observations of the user's own registrations. A registration is never
 * counted twice, a changed time or target is an update, absence from a later document only marks it
 * as not seen, and nothing (least of all a confirmed registration) is ever deleted automatically.
 * Date, time and target never define identity alone: the same person on another day of the same event
 * becomes a reconciliation candidate the user resolves, because it may be a move or a second entry.
 */

export type ReconciliationDecision = 'open' | 'moved' | 'separate';

export interface ReconciliationCandidate {
  id: string;
  /** Earlier registration. */
  fromKey: string;
  /** Newly observed registration. */
  toKey: string;
  reason: string;
  decision: ReconciliationDecision;
}

export interface RegistrationState {
  registrations: DfsRegistration[];
  documents: string[];
  reconciliation: ReconciliationCandidate[];
}

export interface Observation {
  fingerprint: string;
  /** Event + exercise + date the document covers; absence is judged only within this scope. */
  scope: string;
  registrations: DfsRegistration[];
  observedAt: string;
}

export type TrackedField = 'time' | 'targetNumber' | 'relayOrder' | 'className';

export type RegistrationChange =
  | { kind: 'duplicate_document' }
  | { kind: 'new'; key: string }
  | { kind: 'updated'; key: string; fields: TrackedField[] }
  | { kind: 'unchanged'; key: string }
  | { kind: 'missing'; key: string }
  | { kind: 'reconcile'; id: string };

export const EMPTY_REGISTRATIONS: RegistrationState = { registrations: [], documents: [], reconciliation: [] };

const TRACKED: TrackedField[] = ['time', 'targetNumber', 'relayOrder', 'className'];

export function scopeOf(r: Pick<DfsRegistration, 'key'>): string {
  return r.key.split('|').slice(0, 3).join('|');
}

/** Person part of a key (name tokens + club, plus a duplicate suffix when present). */
function personOf(key: string): string {
  return key.split('|').slice(3).join('|');
}

function eventOf(key: string): string {
  return key.split('|')[0];
}

/** FNV-1a over a text; identifies a re-import of the exact same content. */
export function documentFingerprint(html: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < html.length; i++) {
    h ^= html.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${(h >>> 0).toString(16).padStart(8, '0')}-${html.length}`;
}

function describe(r: DfsRegistration): string {
  return [r.date ?? 'ukjent dato', r.exercise, r.time ? `kl. ${r.time}` : null, r.targetNumber !== null ? `skive ${r.targetNumber}` : null].filter(Boolean).join(', ');
}

export function mergeObservation(state: RegistrationState, obs: Observation): { state: RegistrationState; changes: RegistrationChange[] } {
  if (state.documents.includes(obs.fingerprint)) return { state, changes: [{ kind: 'duplicate_document' }] };
  const changes: RegistrationChange[] = [];
  const byKey = new Map(state.registrations.map((r) => [r.key, r]));
  const observed = new Set<string>();
  const reconciliation = [...state.reconciliation];

  for (const incoming of obs.registrations) {
    if (observed.has(incoming.key)) continue;
    observed.add(incoming.key);
    const existing = byKey.get(incoming.key);
    if (!existing) {
      byKey.set(incoming.key, incoming);
      changes.push({ kind: 'new', key: incoming.key });
      // Only within one verified event id: entries from events without id are never related.
      if (eventOf(incoming.key).startsWith('dfs:')) {
        for (const other of state.registrations) {
          if (scopeOf(other) === obs.scope || eventOf(other.key) !== eventOf(incoming.key) || personOf(other.key) !== personOf(incoming.key)) continue;
          const id = `${other.key}>${incoming.key}`;
          if (reconciliation.some((c) => c.id === id)) continue;
          reconciliation.push({
            id,
            fromKey: other.key,
            toKey: incoming.key,
            reason: `Samme navn og skytterlag på samme stevne, men annen dag eller øvelse (${describe(other)} / ${describe(incoming)}). Kan være flytting eller en ekstra påmelding.`,
            decision: 'open',
          });
          changes.push({ kind: 'reconcile', id });
        }
      }
      continue;
    }
    const fields = TRACKED.filter((f) => existing[f] !== incoming[f]);
    byKey.set(incoming.key, {
      ...existing,
      ...incoming,
      match: existing.match === 'ambiguous' ? incoming.match : existing.match,
      status: existing.status,
      lastConfirmedAt: existing.lastConfirmedAt,
      missingFromLatest: false,
      supersededBy: existing.supersededBy,
    });
    changes.push(fields.length > 0 ? { kind: 'updated', key: incoming.key, fields } : { kind: 'unchanged', key: incoming.key });
  }

  for (const r of state.registrations) {
    if (scopeOf(r) === obs.scope && !observed.has(r.key)) {
      byKey.set(r.key, { ...r, missingFromLatest: true });
      changes.push({ kind: 'missing', key: r.key });
    }
  }

  return { state: { registrations: [...byKey.values()], documents: [...state.documents, obs.fingerprint], reconciliation }, changes };
}

/** The user's decision. "moved" only marks the earlier entry as replaced; it stays in the list. */
export function resolveReconciliation(state: RegistrationState, id: string, decision: Exclude<ReconciliationDecision, 'open'>): RegistrationState {
  const candidate = state.reconciliation.find((c) => c.id === id);
  if (!candidate) return state;
  return {
    ...state,
    reconciliation: state.reconciliation.map((c) => (c.id === id ? { ...c, decision } : c)),
    registrations: state.registrations.map((r) => (r.key === candidate.fromKey ? { ...r, supersededBy: decision === 'moved' ? candidate.toKey : null } : r)),
  };
}

export function confirmRegistration(state: RegistrationState, key: string, at: string): RegistrationState {
  return { ...state, registrations: state.registrations.map((r) => (r.key === key ? { ...r, status: 'confirmed', lastConfirmedAt: at } : r)) };
}

const sortKey = (r: DfsRegistration) => `${r.date ?? '9999-99-99'}T${r.time ?? '99:99'}#${String(r.targetNumber ?? 9999).padStart(4, '0')}`;

export function sortChronologically(list: DfsRegistration[]): DfsRegistration[] {
  return [...list].sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
}

function localDate(now: Date): { date: string; time: string } {
  const p = (n: number) => String(n).padStart(2, '0');
  return { date: `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`, time: `${p(now.getHours())}:${p(now.getMinutes())}` };
}

export function isUpcoming(r: DfsRegistration, now: Date): boolean {
  if (!r.date) return false;
  const today = localDate(now);
  if (r.date !== today.date) return r.date > today.date;
  return !r.time || r.time >= today.time;
}

/** Upcoming, not replaced and not a conflicting id; chronological. */
export function upcomingRegistrations(list: DfsRegistration[], now: Date): DfsRegistration[] {
  return sortChronologically(list.filter((r) => isUpcoming(r, now) && !r.supersededBy && r.match !== 'conflicting'));
}

export function nextUpcoming(list: DfsRegistration[], now: Date): DfsRegistration | null {
  return upcomingRegistrations(list, now)[0] ?? null;
}
