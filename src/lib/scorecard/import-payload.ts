import { parseShotNotation } from './notation';
import { RULE_VERSIONS, verificationFor } from './program-catalog';
import type { ClassificationInput, ClassifiedScorecard, ClassifiedSeries, SeriesRole } from './program';
import type {
  ResultCompleteness,
  ResultSourceId,
  ResultSourceType,
  ScorecardResult,
  ScorecardSeries,
  ScorecardVendor,
  ShotDirection,
} from './types';

/*
 * Turns a confirmed lab result into the payload scorecard_import_finalize accepts.
 * Pure and deterministic. The database recomputes and re-checks every number; this
 * module only refuses early what the server would refuse anyway, with a readable reason.
 */

export const IMPORT_PAYLOAD_SCHEMA_VERSION = 1;
/** Multi-image import: original shot numbers, image traceability, unknown counts stay unknown. */
export const COLLECTION_PAYLOAD_SCHEMA_VERSION = '2';
export const READING_SCHEMA_VERSION = 2;

export interface PayloadSource {
  type: ResultSourceType | null;
  id: ResultSourceId | 'mixed' | null;
  uncertain: boolean;
  completeness: ResultCompleteness | null;
  vendor: ScorecardVendor | null;
  panel: { index: number; lane: string | null; target_number: number | null } | null;
}

export type ImportSessionType = 'training' | 'range_match';

export interface ImportOptions {
  sessionType: ImportSessionType;
  title: string;
  /** YYYY-MM-DD, confirmed by the user. */
  sessionDate: string;
  weaponId: string | null;
  notes: string | null;
}

export interface PayloadShot {
  shot_number: number;
  original_shot_number?: number | null;
  source_image_id?: string | null;
  original_notation: string;
  value_status: 'valid' | 'miss' | 'invalid';
  score: number | null;
  decimal_score: number | null;
  is_inner_ten: boolean;
  direction: ShotDirection | null;
  direction_uncertain: boolean;
  position: string | null;
  position_source: 'card' | 'user' | null;
}

export interface PayloadSeries {
  role: SeriesRole;
  shot_count: number;
  shot_count_known?: boolean;
  score: number;
  /** Null only in the collection payload, when the source does not show the inner-ten count. */
  inner_hits: number | null;
  source_image_id?: string | null;
  original_label: string;
  program_series_ref: string | null;
  shots: PayloadShot[];
}

export interface FinalizePayload {
  confirmed: true;
  schema_version: typeof IMPORT_PAYLOAD_SCHEMA_VERSION | typeof COLLECTION_PAYLOAD_SCHEMA_VERSION;
  shot_logging: 'not_requested';
  source?: PayloadSource;
  session: {
    session_type: ImportSessionType;
    title: string;
    session_date: string;
    weapon_id: string | null;
    distance_m: number | null;
    location: string | null;
    class_code: string | null;
    notes: string | null;
  };
  series: PayloadSeries[];
  totals: { main_score: number; main_inner: number; main_shots: number };
  confirmed_result: ScorecardResult;
  classification: ClassificationInput;
  program: { id: string; rule_version: string | null; rule_revision: number | null; snapshot: ProgramSnapshot };
  result_fingerprint: string;
}

/** Shot counts per group. Null means the card has no such series, which is not the same as zero. */
export interface ImportCounts {
  counting: number;
  sighters: number | null;
  extra: number | null;
  unclassified: number | null;
  total: number;
  /** Series stored as sums only, without single shots. */
  aggregateSeries: number;
  mainScore: number;
  mainInner: number;
  /** False when a main series stored as a sum only has no inner-ten count. */
  mainInnerKnown: boolean;
}

export type BuildResult =
  | { ok: true; payload: FinalizePayload; counts: ImportCounts; omittedSeries: string[] }
  | { ok: false; errors: string[] };

const COUNTING: SeriesRole[] = ['program', 'omgang', 'extra'];
const MAIN: SeriesRole[] = ['program', 'omgang'];

const isoDay = (text: string | null | undefined) => (text ?? '').match(/^\d{4}-\d{2}-\d{2}$/)?.[0] ?? null;
const trimOrNull = (text: string | null | undefined, max: number) => {
  const t = (text ?? '').trim();
  return t ? t.slice(0, max) : null;
};

function programSeriesRef(c: ClassifiedSeries): string | null {
  if (c.role === 'program' || c.role === 'omgang') return c.normalizedName.slice(0, 100);
  if (c.role === 'extra') return (c.extraId ?? c.extraName ?? 'Tilleggskonkurranse').slice(0, 100);
  return null;
}

type SeriesBuild = { ok: true; series: PayloadSeries | null } | { ok: false; error: string };

function buildSeries(s: ScorecardSeries, c: ClassifiedSeries, v2: boolean): SeriesBuild {
  const name = c.normalizedName || s.label || `Serie ${c.order + 1}`;
  const position = c.position ? c.position.notation.slice(0, 30) : null;
  const shots: PayloadShot[] = [];
  for (const [i, shot] of s.shots.entries()) {
    const notation = shot.notation.trim();
    if (!notation) return { ok: false, error: `${name}: skudd ${i + 1} mangler verdi.` };
    if (notation.length > 16) return { ok: false, error: `${name}: skudd ${i + 1} har for lang notasjon.` };
    const p = parseShotNotation(notation);
    if (!p.ok && COUNTING.includes(c.role)) return { ok: false, error: `${name}: skudd ${i + 1} («${notation}») er ugyldig og må rettes.` };
    const original = shot.shotNumber;
    shots.push({
      shot_number: i + 1,
      ...(v2 && {
        original_shot_number: typeof original === 'number' && Number.isInteger(original) && original >= 1 && original <= 999 ? original : null,
        source_image_id: shot.sourceImageId ?? s.sourceImageId ?? null,
      }),
      original_notation: notation,
      value_status: !p.ok ? 'invalid' : p.points === 0 ? 'miss' : 'valid',
      score: p.ok ? p.points : null,
      decimal_score: p.ok ? p.decimal : null,
      is_inner_ten: p.ok && p.isInnerTen,
      direction: shot.direction,
      direction_uncertain: shot.direction !== null && shot.directionUncertain === true,
      position,
      position_source: position ? c.positionSource : null,
    });
  }

  const base = {
    role: c.role,
    original_label: (s.label || name).slice(0, 100),
    program_series_ref: programSeriesRef(c),
    ...(v2 && { source_image_id: s.sourceImageId ?? null }),
  };
  const shotSum = shots.reduce((a, x) => a + (x.score ?? 0), 0);
  const count = s.expectedShotCount ?? 0;

  // Some shots shown, the series sum covers more: keep the reported sum and the shots as read, never fill gaps.
  if (v2 && shots.length > 0 && count > shots.length && s.reportedSum !== null && s.reportedSum >= shotSum && s.reportedSum <= count * 10) {
    return { ok: true, series: { ...base, shot_count: count, shot_count_known: true, score: s.reportedSum, inner_hits: s.reportedInnerTens, shots } };
  }
  if (shots.length > 0) {
    return {
      ok: true,
      series: {
        ...base,
        shot_count: shots.length,
        ...(v2 && { shot_count_known: true }),
        score: shotSum,
        inner_hits: shots.filter((x) => x.is_inner_ten).length,
        shots,
      },
    };
  }

  if (count >= 1 && s.reportedSum !== null && s.reportedSum <= count * 10 && (s.reportedInnerTens ?? 0) <= count) {
    return {
      ok: true,
      series: v2
        ? { ...base, shot_count: count, shot_count_known: true, score: s.reportedSum, inner_hits: s.reportedInnerTens, shots: [] }
        : { ...base, shot_count: count, score: s.reportedSum, inner_hits: s.reportedInnerTens ?? 0, shots: [] },
    };
  }
  if (v2 && count === 0 && s.reportedSum !== null && s.reportedSum >= 0 && s.reportedSum <= 1000 && c.role !== 'sighter') {
    return { ok: true, series: { ...base, shot_count: 0, shot_count_known: false, score: s.reportedSum, inner_hits: s.reportedInnerTens, shots: [] } };
  }
  if (c.role === 'sighter') return { ok: true, series: null };
  return { ok: false, error: `${name}: serien har verken enkeltskudd eller en gyldig seriesum med antall skudd.` };
}

/** Stable text identity of a result. Hash it before storing; equal text means a possible duplicate. */
export function resultIdentity(result: ScorecardResult, classification: ClassificationInput, series: PayloadSeries[]): string {
  const norm = (t: string | null | undefined) => (t ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  const main = series.filter((s) => MAIN.includes(s.role));
  return JSON.stringify([
    'v1',
    isoDay(result.metadata.date) ?? '',
    norm(result.metadata.shooterName),
    classification.classKey ?? norm(result.metadata.shooterClass),
    classification.distanceM ?? result.metadata.distanceMeters ?? null,
    main.reduce((a, s) => a + s.shot_count, 0),
    main.map((s) => `${s.score}/${s.inner_hits ?? '?'}`),
    main.reduce((a, s) => a + s.score, 0),
    main.reduce((a, s) => a + (s.inner_hits ?? 0), 0),
    norm(result.details?.relayOrLane),
    norm(result.details?.targetDefinition),
  ]);
}

export interface ProgramSnapshot {
  id: string;
  name: string;
  ruleVersion: string | null;
  ruleRevision: number | null;
  alternative: string | null;
  table: ClassifiedScorecard['program']['table'];
  classKey: string | null;
  variant: ClassifiedScorecard['variant'];
  scope: ClassifiedScorecard['scope'];
  distanceM: number | null;
  programShots: number | null;
  omgang: ClassifiedScorecard['program']['omgang'];
  /** Fixed times are maxima from the catalogue, never the time actually used. */
  timing: {
    sighterTimeSeconds: number | null;
    sighterNote: string | null;
    specialTimeRules: NonNullable<ClassifiedScorecard['program']['specialTimeRules']>;
  };
  /** innerTens is null when a sum-only series did not show its inner tens. */
  milestones: { label: string; sum: number; innerTens: number | null; shots: number }[];
  main: { label: string; sum: number; innerTens: number | null; shots: number };
  extras: { id: string; name: string; maxShots: number | null; maxTimeSeconds: number | null }[];
  sources: ClassifiedScorecard['program']['sources'];
  verification: ReturnType<typeof verificationFor>;
  uncertainty: string[];
  issues: string[];
}

/** Frozen copy of the program as used at import time; never read back as the active catalogue. */
export function programSnapshot(classified: ClassifiedScorecard, classification: ClassificationInput, distanceM: number | null): ProgramSnapshot {
  const p = classified.program;
  const classKey = classification.classKey ?? null;
  const sub = (s: { label: string; sum: number; innerTens: number; innerTensKnown: boolean; shots: number }) => ({
    label: s.label,
    sum: s.sum,
    innerTens: s.innerTensKnown ? s.innerTens : null,
    shots: s.shots,
  });
  return {
    id: p.id,
    name: p.name,
    ruleVersion: p.ruleVersion,
    ruleRevision: RULE_VERSIONS.find((r) => r.version === p.ruleVersion)?.revision ?? null,
    alternative: p.alternative,
    table: p.table,
    classKey,
    variant: classified.variant,
    scope: classified.scope,
    distanceM,
    programShots: p.programShots,
    omgang: p.omgang,
    timing: { sighterTimeSeconds: p.sighterTimeSeconds ?? null, sighterNote: p.sighterNote ?? null, specialTimeRules: p.specialTimeRules ?? [] },
    milestones: classified.milestones.map(sub),
    main: sub(classified.main),
    extras: classified.selectedExtras.map((x) => ({ id: x.id, name: x.name, maxShots: x.maxShots, maxTimeSeconds: x.maxTimeSeconds })),
    sources: p.sources,
    verification: verificationFor(p, classKey),
    uncertainty: p.uncertainty,
    issues: classified.issues,
  };
}

export function buildFinalizePayload(
  result: ScorecardResult,
  classified: ClassifiedScorecard,
  classification: ClassificationInput,
  options: ImportOptions,
  fingerprint: string,
  /** Present for the multi-image import; switches to payload schema 2. */
  collection?: { source: PayloadSource },
): BuildResult {
  const v2 = collection !== undefined;
  const errors: string[] = [];
  const title = options.title.trim();
  if (!title) errors.push('Tittel mangler.');
  if (title.length > 200) errors.push('Tittelen er for lang.');
  if (!isoDay(options.sessionDate)) errors.push('Dato må være oppgitt.');
  if (classified.series.length !== result.series.length) errors.push('Klassifiseringen er utdatert. Last resultatet på nytt.');

  const series: PayloadSeries[] = [];
  const omittedSeries: string[] = [];
  result.series.forEach((s, i) => {
    const c = classified.series[i];
    if (!c || c.seriesId !== s.id) return;
    const built = buildSeries(s, c, v2);
    if (!built.ok) errors.push(built.error);
    else if (built.series) series.push(built.series);
    else omittedSeries.push(c.normalizedName || s.label);
  });

  if (series.length > 40) errors.push('Gravlappen har flere enn 40 serier.');
  const main = series.filter((s) => MAIN.includes(s.role));
  if (main.length === 0) errors.push('Ingen serier er plassert i programmet (hovedskyting eller omgang).');
  if (errors.length > 0) return { ok: false, errors };

  const shotsOf = (roles: SeriesRole[]) => {
    const list = series.filter((s) => roles.includes(s.role));
    return list.length === 0 ? null : list.reduce((a, s) => a + s.shot_count, 0);
  };
  const totals = {
    main_score: main.reduce((a, s) => a + s.score, 0),
    main_inner: main.reduce((a, s) => a + (s.inner_hits ?? 0), 0),
    main_shots: main.reduce((a, s) => a + s.shot_count, 0),
  };
  const distanceM = classification.distanceM ?? result.metadata.distanceMeters ?? null;
  const snapshot = programSnapshot(classified, classification, distanceM);

  return {
    ok: true,
    omittedSeries,
    counts: {
      counting: totals.main_shots,
      sighters: shotsOf(['sighter']),
      extra: shotsOf(['extra']),
      unclassified: shotsOf(['unclassified']),
      total: series.reduce((a, s) => a + s.shot_count, 0),
      aggregateSeries: series.filter((s) => s.shots.length === 0).length,
      mainScore: totals.main_score,
      mainInner: totals.main_inner,
      mainInnerKnown: main.every((s) => s.inner_hits !== null),
    },
    payload: {
      confirmed: true,
      schema_version: v2 ? COLLECTION_PAYLOAD_SCHEMA_VERSION : IMPORT_PAYLOAD_SCHEMA_VERSION,
      shot_logging: 'not_requested',
      ...(collection && { source: collection.source }),
      session: {
        session_type: options.sessionType,
        title,
        session_date: options.sessionDate,
        weapon_id: options.weaponId || null,
        distance_m: distanceM !== null && Number.isInteger(distanceM) && distanceM > 0 && distanceM < 10000 ? distanceM : null,
        location: trimOrNull(result.metadata.eventName || result.metadata.organizer, 200),
        class_code: trimOrNull(classification.classKey, 50),
        notes: trimOrNull(options.notes, 2000),
      },
      series,
      totals,
      confirmed_result: result,
      classification,
      program: { id: snapshot.id, rule_version: snapshot.ruleVersion, rule_revision: snapshot.ruleRevision, snapshot },
      result_fingerprint: fingerprint,
    },
  };
}

/** Source fields for the collection payload. Of the panel only its position is kept, never other shooters. */
export function payloadSourceOf(result: ScorecardResult, mixed: boolean): PayloadSource {
  const d = result.sourceDetection ?? null;
  const p = result.panel ?? null;
  return {
    type: d?.type ?? null,
    id: mixed ? 'mixed' : (d?.id ?? null),
    uncertain: d?.uncertain ?? false,
    completeness: result.completeness ?? null,
    vendor: result.vendor,
    panel: p ? { index: p.index, lane: p.lane, target_number: p.targetNumber } : null,
  };
}
