import { cropsFromResult, type CropRect } from './lab-session';
import type { ProgramSnapshot } from './import-payload';
import { classifyScorecard, type ClassificationInput, type ClassifiedScorecard } from './program';
import { VERIFICATION_LABELS } from './program-catalog';
import type { ScorecardResult } from './types';

export interface HistoryResultLine {
  label: string;
  sum: number;
  /** Null when not known; never shown as 0. */
  innerTens: number | null;
  shots: number;
}

/** A saved import rebuilt for display from stored data only; nothing is read again and nothing is guessed. */
export interface HistoryView {
  programName: string | null;
  classLabel: string | null;
  distanceM: number | null;
  main: HistoryResultLine | null;
  subresults: HistoryResultLine[];
  extras: string[];
  /** Null when the stored result or classification is missing or unreadable; the page then falls back to stored shots. */
  targets: { result: ScorecardResult; classified: ClassifiedScorecard; crops: Record<string, CropRect> } | null;
  /** Real validation problems found at import time. Always shown. */
  warnings: string[];
  /** General rule notes relevant for this class. Shown in the technical section. */
  ruleNotes: string[];
  verification: string | null;
  /** The user confirmed the program before saving; placement notes that the program settles are then not repeated. */
  programConfirmed: boolean;
}

export interface HistoryInput {
  program_id: string | null;
  program_snapshot: unknown;
  confirmed_result: unknown;
  classification: unknown;
}

const isResult = (v: unknown): v is ScorecardResult =>
  typeof v === 'object' && v !== null && Array.isArray((v as ScorecardResult).series) && typeof (v as ScorecardResult).metadata === 'object';

const isClassification = (v: unknown): v is ClassificationInput =>
  typeof v === 'object' && v !== null && typeof (v as ClassificationInput).programId === 'string' && typeof (v as ClassificationInput).overrides === 'object';

export const snapshotOf = (v: unknown): Partial<ProgramSnapshot> | null => (typeof v === 'object' && v !== null ? (v as Partial<ProgramSnapshot>) : null);

/** Notes about a specific class; hidden unless the saved result is in that class. */
const CLASS_NOTES: { pattern: RegExp; applies: (classKey: string | null) => boolean }[] = [
  { pattern: /\bHK416\b/i, applies: (k) => !!k && k.startsWith('hk416') },
];

export function relevantNotes(notes: string[], classKey: string | null): string[] {
  return notes.filter((n) => CLASS_NOTES.every((c) => !c.pattern.test(n) || c.applies(classKey)));
}

/** "klasse_2" becomes "Klasse 2"; a table row label is used when it names exactly this class. */
export function classLabel(classKey: string | null, variant: { label: string; classes: string[] } | null | undefined): string | null {
  if (!classKey) return null;
  if (variant && variant.classes.length === 1 && variant.classes[0] === classKey) return variant.label;
  const text = classKey.replace(/_/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const line = (s: { label: string; sum: number; innerTens: number | null; innerTensKnown?: boolean; shots: number }): HistoryResultLine => ({
  label: s.label,
  sum: s.sum,
  innerTens: s.innerTensKnown === false ? null : s.innerTens,
  shots: s.shots,
});

function rebuild(input: HistoryInput): HistoryView['targets'] {
  if (!isResult(input.confirmed_result) || !isClassification(input.classification)) return null;
  try {
    const result = input.confirmed_result;
    return { result, classified: classifyScorecard(result, input.classification), crops: cropsFromResult(result) };
  } catch {
    return null;
  }
}

export function buildHistoryView(input: HistoryInput): HistoryView {
  const snap = snapshotOf(input.program_snapshot);
  const targets = rebuild(input);
  const classKey = snap?.classKey ?? null;

  const subresults = (snap?.milestones ?? []).map(line);
  const omgang = targets?.classified.omgang;
  if (omgang && omgang.shots > 0) subresults.push({ ...line(omgang), label: 'Omgang' });

  const v = snap?.verification;
  return {
    programName: snap?.name ?? input.program_id,
    classLabel: classLabel(classKey, snap?.variant),
    distanceM: snap?.distanceM ?? null,
    main: snap?.main ? line(snap.main) : null,
    subresults,
    extras: (snap?.extras ?? []).map((x) => x.name),
    targets,
    warnings: relevantNotes(snap?.issues ?? [], classKey),
    ruleNotes: relevantNotes(snap?.uncertainty ?? [], classKey),
    programConfirmed: isClassification(input.classification) && input.classification.programConfirmation?.by === 'user',
    verification: v ? `Oppsett: ${VERIFICATION_LABELS[v.layout].toLowerCase()} · tider: ${VERIFICATION_LABELS[v.time].toLowerCase()}` : null,
  };
}
