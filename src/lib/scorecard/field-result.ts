import { validRect } from './lab-session';
import type { ScorecardResult } from './types';

/*
 * Felt results (hits and inner hits per hold) kept apart from range scoring. Unknown stays null, never 0.
 * Nothing here reads images or calls AI; saving felt results waits for an approved database change.
 */

export type ResultKind = 'bane' | 'felt' | 'ukjent';

export const RESULT_KIND_LABELS: Record<ResultKind, string> = { bane: 'Banestevne', felt: 'Feltstevne', ukjent: 'Ukjent' };

export interface FieldHold {
  id: string;
  holdNumber: number | null;
  originalName: string | null;
  shots: number | null;
  hits: number | null;
  innerHits: number | null;
  misses: number | null;
  sourceImageId: string | null;
  crop: { x: number; y: number; w: number; h: number } | null;
  /** Set only when the user confirmed which hold this is. */
  identityConfirmed: boolean;
}

export interface FieldResult {
  eventName: string | null;
  date: string | null;
  organizer: string | null;
  shooter: string | null;
  className: string | null;
  source: string | null;
  holds: FieldHold[];
}

/** A v3 reading is ring scoring: shots or series sums mean range. Felt is never guessed from a range reading. */
export function detectResultKind(result: Pick<ScorecardResult, 'series'>): ResultKind {
  return result.series.some((s) => s.shots.length > 0 || s.reportedSum !== null) ? 'bane' : 'ukjent';
}

export function effectiveResultKind(detected: ResultKind, userChoice: ResultKind | null): ResultKind {
  return userChoice ?? detected;
}

/** Range points are only computed and saved for range results. */
export function allowsRangeScoring(kind: ResultKind): boolean {
  return kind === 'bane';
}

export type FieldIssueCode = 'invalid_number' | 'inner_over_hits' | 'hits_over_shots' | 'misses_mismatch' | 'duplicate_hold' | 'identity_unconfirmed';

export interface FieldIssue {
  holdId: string;
  code: FieldIssueCode;
  message: string;
}

const count = (n: number | null) => n === null || (Number.isInteger(n) && n >= 0);

export function validateFieldHold(h: FieldHold): FieldIssue[] {
  const issues: FieldIssue[] = [];
  const add = (code: FieldIssueCode, message: string) => issues.push({ holdId: h.id, code, message });
  if (![h.shots, h.hits, h.innerHits, h.misses].every(count)) {
    add('invalid_number', 'Antall må være hele tall fra 0 og oppover.');
    return issues;
  }
  if (h.innerHits !== null && h.hits !== null && h.innerHits > h.hits) add('inner_over_hits', 'Flere innertreff enn treff.');
  if (h.hits !== null && h.shots !== null && h.hits > h.shots) add('hits_over_shots', 'Flere treff enn skudd.');
  if (h.misses !== null && h.shots !== null && h.hits !== null && h.misses !== h.shots - h.hits) add('misses_mismatch', 'Bom stemmer ikke med skudd minus treff.');
  if (h.misses !== null && h.shots !== null && h.misses > h.shots) add('misses_mismatch', 'Flere bom enn skudd.');
  return issues;
}

const sameValues = (a: FieldHold, b: FieldHold) => a.shots === b.shots && a.hits === b.hits && a.innerHits === b.innerHits && a.misses === b.misses;

/**
 * One hold per hold number. A repeat with the same values (the same hold on two images) is kept once;
 * different values are a conflict the user resolves. Holds without a number are never merged.
 */
export function dedupeHolds(holds: FieldHold[]): { unique: FieldHold[]; repeats: string[]; conflicts: FieldIssue[] } {
  const unique: FieldHold[] = [];
  const repeats: string[] = [];
  const conflicts: FieldIssue[] = [];
  for (const h of holds) {
    const first = h.holdNumber === null ? undefined : unique.find((u) => u.holdNumber === h.holdNumber);
    if (!first) unique.push(h);
    else if (sameValues(first, h)) repeats.push(h.id);
    else conflicts.push({ holdId: h.id, code: 'duplicate_hold', message: `Hold ${h.holdNumber} finnes med ulike verdier.` });
  }
  return { unique, repeats, conflicts };
}

export interface FieldTotals {
  holds: number;
  /** Null when some hold lacks the value. */
  hits: number | null;
  innerHits: number | null;
  shots: number | null;
}

/** Totals over unique holds; a single unknown makes that total unknown instead of counting it as 0. */
export function fieldTotals(holds: FieldHold[]): FieldTotals {
  const { unique } = dedupeHolds(holds);
  const sum = (pick: (h: FieldHold) => number | null) => (unique.some((h) => pick(h) === null) ? null : unique.reduce((a, h) => a + pick(h)!, 0));
  return { holds: unique.length, hits: sum((h) => h.hits), innerHits: sum((h) => h.innerHits), shots: sum((h) => h.shots) };
}

/** Every issue that blocks saving, including holds whose identity the user has not confirmed. */
export function fieldResultIssues(result: FieldResult): FieldIssue[] {
  const { conflicts } = dedupeHolds(result.holds);
  const unconfirmed = result.holds
    .filter((h) => !h.identityConfirmed)
    .map((h) => ({ holdId: h.id, code: 'identity_unconfirmed' as const, message: 'Bekreft hvilket hold dette er.' }));
  return [...result.holds.flatMap(validateFieldHold), ...conflicts, ...unconfirmed];
}

/** Draft contract for felt readings. Not sent to any model until approved. */
export const FIELD_CONTRACT_V4_DRAFT = { schemaVersion: 4, active: false } as const;

const text = (v: unknown, max = 200): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 1000 ? v : null);
const isoDate = (v: unknown): string | null => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

/**
 * Reads a v4 draft felt reading defensively: anything missing or malformed becomes unknown (null), never 0.
 * Hold identity always starts unconfirmed.
 */
export function normalizeFieldReadingV4(raw: unknown): { kind: ResultKind; result: FieldResult } | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (r.schemaVersion !== FIELD_CONTRACT_V4_DRAFT.schemaVersion) return null;
  const kind: ResultKind = r.resultKind === 'felt' || r.resultKind === 'bane' ? r.resultKind : 'ukjent';
  const meta = (typeof r.metadata === 'object' && r.metadata !== null ? r.metadata : {}) as Record<string, unknown>;
  const holdsRaw = Array.isArray(r.holds) ? r.holds.slice(0, 50) : [];
  const holds: FieldHold[] = holdsRaw.map((h, i) => {
    const o = (typeof h === 'object' && h !== null ? h : {}) as Record<string, unknown>;
    const crop = o.crop && typeof o.crop === 'object' ? validRect(o.crop as { x: unknown; y: unknown; w: unknown; h: unknown }) : null;
    return {
      id: `hold-${i + 1}`,
      holdNumber: num(o.holdNumber),
      originalName: text(o.originalName, 80),
      shots: num(o.shots),
      hits: num(o.hits),
      innerHits: num(o.innerHits),
      misses: num(o.misses),
      sourceImageId: text(o.sourceImageId, 100),
      crop,
      identityConfirmed: false,
    };
  });
  return {
    kind,
    result: {
      eventName: text(meta.eventName),
      date: isoDate(meta.date),
      organizer: text(meta.organizer),
      shooter: text(meta.shooter),
      className: text(meta.className, 50),
      source: text(meta.source, 50),
      holds,
    },
  };
}
