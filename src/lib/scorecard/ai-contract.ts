import { newId } from './factory';
import type {
  ResultCompleteness,
  ResultPanelInfo,
  ResultSourceDetection,
  ResultSourceId,
  ResultSourceType,
  ScorecardEventType,
  ScorecardPosition,
  ScorecardReadDetails,
  ScorecardResult,
  ScorecardSeries,
  ScorecardShot,
  ScorecardVendor,
  SeriesKind,
  ShotDirection,
  TargetRegion,
} from './types';

/**
 * Contract the scorecard-analyze edge function returns. The function keeps its own
 * copy of the JSON schema (edge functions cannot import app code); keep them in sync.
 */
export const SCORECARD_AI_SCHEMA_VERSIONS = [1, 2, 3] as const;

export interface ScorecardAiShot {
  notation: string;
  direction?: ShotDirection | null;
  directionUncertain?: boolean;
  confidence?: number | null;
  uncertain?: boolean;
}

export interface ScorecardAiSeries {
  label: string;
  kind: SeriesKind;
  expectedShotCount?: number | null;
  reportedSum?: number | null;
  reportedInnerTens?: number | null;
  positionText?: string | null;
  targetBox?: { x: number; y: number; width: number; height: number; uncertain: boolean } | null;
  shots: ScorecardAiShot[];
}

export interface ScorecardAiResponse {
  schemaVersion: (typeof SCORECARD_AI_SCHEMA_VERSIONS)[number];
  vendor: ScorecardVendor;
  metadata: {
    shooterName?: string | null;
    date?: string | null;
    eventType?: ScorecardEventType | null;
    eventName?: string | null;
    organizer?: string | null;
    shooterClass?: string | null;
    program?: string | null;
    distanceMeters?: number | null;
    position?: ScorecardPosition | null;
  };
  series: ScorecardAiSeries[];
  reportedTotal: number | null;
  reportedInnerTens: number | null;
  details?: Partial<Record<keyof ScorecardReadDetails, string | null>> | null;
  warnings?: string[];
}

export type NormalizeResult =
  | { ok: true; result: ScorecardResult; panels: ScorecardResult[]; readerWarnings: string[] }
  | { ok: false; errors: string[] };

export const SOURCE_TYPES: ResultSourceType[] = ['scorecard', 'monitor', 'live', 'unknown'];
export const SOURCE_IDS: ResultSourceId[] = [
  'megalink_scorecard', 'kongsberg_scorecard', 'megalink_monitor', 'kongsberg_monitor', 'megalink_live', 'kongsberg_w5_live', 'unknown',
];
const COMPLETENESS: ResultCompleteness[] = ['complete', 'partial', 'in_progress', 'aggregates_only', 'partial_shots', 'unknown'];
export const MAX_PANELS = 24;

const VENDORS: ScorecardVendor[] = ['megalink', 'kongsberg', 'unknown'];
const EVENT_TYPES: ScorecardEventType[] = ['competition', 'training', 'unknown'];
const POSITIONS: ScorecardPosition[] = ['prone', 'standing', 'kneeling', 'unknown'];
const DIRECTIONS: ShotDirection[] = ['C', 'N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const KINDS: SeriesKind[] = ['sighter', 'counting'];

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function int(v: unknown): number | null {
  const n = num(v);
  return n !== null && Number.isInteger(n) && n >= 0 ? n : null;
}

function oneOf<T extends string>(v: unknown, allowed: T[], fallback: T): T {
  return allowed.includes(v as T) ? (v as T) : fallback;
}

function normalizeShot(raw: unknown, where: string, errors: string[]): ScorecardShot | null {
  if (!isRecord(raw) || typeof raw.notation !== 'string') {
    errors.push(`${where}: mangler notasjon.`);
    return null;
  }
  const confidence = num(raw.confidence);
  const shotNumber = int(raw.shotNumber);
  return {
    id: newId(),
    notation: raw.notation,
    direction: DIRECTIONS.includes(raw.direction as ShotDirection) ? (raw.direction as ShotDirection) : null,
    confidence: confidence !== null && confidence >= 0 && confidence <= 1 ? confidence : null,
    uncertain: raw.uncertain === true,
    ...(raw.directionUncertain === true ? { directionUncertain: true } : {}),
    ...(shotNumber !== null && shotNumber >= 1 && shotNumber <= 999 ? { shotNumber } : {}),
    estimatedCoordinates: null,
  };
}

const REGION_MIN_SIZE = 0.02;
const REGION_EDGE_TOLERANCE = 0.02;
const REGION_MAX_AREA = 0.6;

export type RegionCheck = { ok: true; region: TargetRegion } | { ok: false; reason: string };

/** Validates a model-proposed target box. Small overshoots past the image edge are clamped; anything else is rejected. */
export function normalizeTargetRegion(raw: unknown): RegionCheck | null {
  if (raw === null || raw === undefined) return null;
  if (!isRecord(raw)) return { ok: false, reason: 'ugyldig format' };
  const [x, y, w, h] = [num(raw.x), num(raw.y), num(raw.width), num(raw.height)];
  if (x === null || y === null || w === null || h === null) return { ok: false, reason: 'mangler koordinater' };
  if (x < 0 || y < 0 || x > 1 || y > 1) return { ok: false, reason: 'utenfor bildet' };
  if (w < REGION_MIN_SIZE || h < REGION_MIN_SIZE) return { ok: false, reason: 'for lite område' };
  if (x + w > 1 + REGION_EDGE_TOLERANCE || y + h > 1 + REGION_EDGE_TOLERANCE) return { ok: false, reason: 'går utenfor bildet' };
  const cw = Math.min(w, 1 - x);
  const ch = Math.min(h, 1 - y);
  if (cw < REGION_MIN_SIZE || ch < REGION_MIN_SIZE) return { ok: false, reason: 'for lite område' };
  if (cw * ch > REGION_MAX_AREA) return { ok: false, reason: 'dekker nesten hele bildet' };
  return { ok: true, region: { x, y, w: cw, h: ch, uncertain: raw.uncertain === true } };
}

function normalizeSeries(raw: unknown, index: number, errors: string[], warnings: string[], prefix = 'Serie'): ScorecardSeries | null {
  const where = `${prefix} ${index + 1}`;
  if (!isRecord(raw) || !Array.isArray(raw.shots)) {
    errors.push(`${where}: mangler skuddliste.`);
    return null;
  }
  if (!KINDS.includes(raw.kind as SeriesKind)) {
    errors.push(`${where}: ukjent serietype.`);
    return null;
  }
  const shots = raw.shots
    .map((s, i) => normalizeShot(s, `${where}, skudd ${i + 1}`, errors))
    .filter((s): s is ScorecardShot => s !== null);
  const label = str(raw.label) || `Serie ${index + 1}`;
  const region = normalizeTargetRegion(raw.targetBox);
  if (region && !region.ok) warnings.push(`Skiveutsnitt for «${label}» ble forkastet (${region.reason}).`);
  const seriesNumber = int(raw.seriesNumber);

  return {
    id: newId(),
    label,
    kind: raw.kind as SeriesKind,
    expectedShotCount: int(raw.expectedShotCount),
    reportedSum: int(raw.reportedSum),
    reportedInnerTens: int(raw.reportedInnerTens),
    ...(typeof raw.positionText === 'string' && raw.positionText.trim() ? { positionText: raw.positionText.trim() } : {}),
    ...(region?.ok ? { targetRegion: region.region } : {}),
    ...(seriesNumber !== null && seriesNumber >= 1 ? { seriesNumber } : {}),
    shots,
  };
}

export interface ScorecardAiUsage {
  model: string;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  /** Already included in outputTokens; shown for information only. */
  reasoningTokens: number;
  totalTokens: number;
  estimatedCostUsd: number | null;
  durationMs: number | null;
}

export type AnalyzeEnvelopeResult =
  | { ok: true; result: ScorecardResult; panels: ScorecardResult[]; readerWarnings: string[]; usage: ScorecardAiUsage; promptVersion: string }
  | { ok: false; errors: string[]; usage: ScorecardAiUsage | null };

function tokens(v: unknown): number {
  return int(v) ?? 0;
}

export function parseAiUsage(raw: unknown): ScorecardAiUsage | null {
  if (!isRecord(raw) || typeof raw.model !== 'string' || !raw.model) return null;
  const cost = num(raw.estimatedCostUsd);
  return {
    model: raw.model,
    inputTokens: tokens(raw.inputTokens),
    cachedInputTokens: tokens(raw.cachedInputTokens),
    outputTokens: tokens(raw.outputTokens),
    reasoningTokens: tokens(raw.reasoningTokens),
    totalTokens: tokens(raw.totalTokens),
    estimatedCostUsd: cost !== null && cost >= 0 ? cost : null,
    durationMs: int(raw.durationMs),
  };
}

/** Checks the full edge function response: `{ result, usage }` on success, `{ error, usage? }` on failure. */
export function parseAnalyzeEnvelope(raw: unknown): AnalyzeEnvelopeResult {
  if (!isRecord(raw)) return { ok: false, errors: ['Tomt eller ugyldig svar fra serveren.'], usage: null };
  const usage = parseAiUsage(raw.usage);
  if (typeof raw.error === 'string') return { ok: false, errors: [raw.error], usage };
  if (!usage) return { ok: false, errors: ['Svaret mangler forbruksdata.'], usage: null };
  const normalized = normalizeAiResponse(raw.result, usage.model);
  const promptVersion = typeof raw.promptVersion === 'string' && raw.promptVersion ? raw.promptVersion : 'v1';
  return normalized.ok ? { ...normalized, usage, promptVersion } : { ok: false, errors: normalized.errors, usage };
}

function nullableText(v: unknown): string | null {
  const s = str(v);
  return s ? s : null;
}

function normalizeDetails(raw: unknown): ScorecardReadDetails | null {
  if (!isRecord(raw)) return null;
  const suggested = raw.suggestedEventType;
  return {
    eventDate: nullableText(raw.eventDate),
    eventNameDate: nullableText(raw.eventNameDate),
    printedAt: nullableText(raw.printedAt),
    classField: nullableText(raw.classField),
    relayOrLane: nullableText(raw.relayOrLane),
    targetDefinition: nullableText(raw.targetDefinition),
    suggestedEventType: suggested === 'competition' || suggested === 'training' ? suggested : null,
    suggestionReason: nullableText(raw.suggestionReason),
  };
}

/** Checks untrusted reader output. Values are carried over as read; nothing is corrected. */
export function normalizeAiResponse(raw: unknown, model: string | null): NormalizeResult {
  if (!isRecord(raw)) return { ok: false, errors: ['Svaret er ikke et objekt.'] };
  if (!(SCORECARD_AI_SCHEMA_VERSIONS as readonly unknown[]).includes(raw.schemaVersion)) {
    return { ok: false, errors: [`Ukjent skjemaversjon (forventet ${SCORECARD_AI_SCHEMA_VERSIONS.join(', ')}).`] };
  }
  if (raw.schemaVersion === 3) return normalizeV3(raw, model);
  const single = normalizeCard(raw, raw, model, raw.schemaVersion === 2 ? normalizeDetails(raw.details) : null, 'Serie');
  if (!single.ok) return single;
  return { ok: true, result: single.result, panels: [single.result], readerWarnings: [...readerWarningsOf(raw), ...single.warnings] };
}

function readerWarningsOf(raw: Record<string, unknown>): string[] {
  return Array.isArray(raw.warnings) ? raw.warnings.filter((w): w is string => typeof w === 'string').slice(0, 50) : [];
}

function normalizeV3(raw: Record<string, unknown>, model: string | null): NormalizeResult {
  if (!Array.isArray(raw.panels)) return { ok: false, errors: ['Svaret mangler resultatpaneler.'] };
  if (raw.panels.length === 0) return { ok: false, errors: ['Fant ingen resultater i bildet.'] };
  const sourceId = oneOf(raw.sourceId, SOURCE_IDS, 'unknown');
  const detection: ResultSourceDetection = {
    type: oneOf(raw.sourceType, SOURCE_TYPES, 'unknown'),
    id: sourceId,
    uncertain: raw.sourceUncertain === true || sourceId === 'unknown',
  };
  const details = normalizeDetails(raw.details);
  const warnings = readerWarningsOf(raw);
  const panels: ScorecardResult[] = [];
  const errors: string[] = [];
  const list = raw.panels.slice(0, MAX_PANELS);
  if (raw.panels.length > MAX_PANELS) warnings.push(`Bildet viste flere enn ${MAX_PANELS} paneler; bare de første ble lest.`);

  list.forEach((p, index) => {
    const prefix = list.length > 1 ? `Panel ${index + 1}, serie` : 'Serie';
    if (!isRecord(p)) {
      errors.push(`Panel ${index + 1}: ugyldig format.`);
      return;
    }
    const card = normalizeCard(raw, p, model, details, prefix);
    if (!card.ok) {
      errors.push(...card.errors);
      return;
    }
    warnings.push(...card.warnings);
    const unshot = card.result.series.filter((s) => s.shots.length === 0 && s.reportedSum === 0);
    if (unshot.length > 0) {
      warnings.push(`${unshot.map((s) => s.label).join(', ')}: viser 0 uten skudd og er tolket som ikke skutt ennå (ikke bom). Utelatt.`);
      card.result.series = card.result.series.filter((s) => !unshot.includes(s));
    }
    const region = normalizeTargetRegion(p.panelBox);
    const panel: ResultPanelInfo = {
      index,
      shooterName: nullableText(p.shooterName),
      club: nullableText(p.club),
      shooterClass: nullableText(p.shooterClass),
      lane: nullableText(p.lane),
      targetNumber: int(p.targetNumber),
      seriesProgram: nullableText(p.seriesProgram),
      visibleSeriesLabel: nullableText(p.visibleSeriesLabel),
      visibleTotal: int(p.visibleTotal),
      visibleInnerTens: int(p.visibleInnerTens),
      accumulatedTotal: int(p.accumulatedTotal),
      accumulatedInnerTens: int(p.accumulatedInnerTens),
      region: region?.ok ? region.region : null,
      uncertain: p.uncertain === true,
    };
    const result = card.result;
    panels.push({
      ...result,
      metadata: {
        ...result.metadata,
        shooterName: panel.shooterName ?? result.metadata.shooterName,
        shooterClass: panel.shooterClass ?? result.metadata.shooterClass,
      },
      details: details ? { ...details, relayOrLane: panel.lane ?? details.relayOrLane } : details,
      sourceDetection: detection,
      panel,
      completeness: oneOf(p.completeness, COMPLETENESS, 'unknown'),
    });
  });

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, result: panels[0], panels, readerWarnings: warnings.slice(0, 80) };
}

type CardResult = { ok: true; result: ScorecardResult; warnings: string[] } | { ok: false; errors: string[] };

/** One card or panel: `seriesSource` holds series and totals, `root` holds vendor and metadata. */
function normalizeCard(
  root: Record<string, unknown>,
  seriesSource: Record<string, unknown>,
  model: string | null,
  details: ScorecardReadDetails | null,
  prefix: string,
): CardResult {
  const errors: string[] = [];
  if (!Array.isArray(seriesSource.series)) return { ok: false, errors: ['Svaret mangler serier.'] };

  const meta = isRecord(root.metadata) ? root.metadata : {};
  const regionWarnings: string[] = [];
  const series = seriesSource.series
    .map((s, i) => normalizeSeries(s, i, errors, regionWarnings, prefix))
    .filter((s): s is ScorecardSeries => s !== null);

  if (errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    warnings: regionWarnings,
    result: {
      vendor: oneOf(root.vendor, VENDORS, 'unknown'),
      metadata: {
        shooterName: str(meta.shooterName),
        date: str(meta.date),
        eventType: oneOf(meta.eventType, EVENT_TYPES, 'unknown'),
        eventName: str(meta.eventName),
        organizer: str(meta.organizer),
        shooterClass: str(meta.shooterClass),
        program: str(meta.program),
        distanceMeters: int(meta.distanceMeters),
        position: oneOf(meta.position, POSITIONS, 'unknown'),
      },
      series,
      details,
      reportedTotal: int(seriesSource.reportedTotal),
      reportedInnerTens: int(seriesSource.reportedInnerTens),
      source: { kind: 'ai', label: 'AI-avlesning', note: '', model },
    },
  };
}
