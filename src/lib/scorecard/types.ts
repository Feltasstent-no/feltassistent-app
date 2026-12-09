export type ScorecardVendor = 'megalink' | 'kongsberg' | 'unknown';

export type ScorecardEventType = 'competition' | 'training' | 'unknown';

export type ScorecardPosition = 'prone' | 'standing' | 'kneeling' | 'unknown';

export type ShotDirection = 'C' | 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';

export type SeriesKind = 'sighter' | 'counting';

export type ScorecardSourceKind = 'synthetic' | 'manual' | 'ai';

export type ResultSourceType = 'scorecard' | 'monitor' | 'live' | 'unknown';

export type ResultSourceId =
  | 'megalink_scorecard'
  | 'kongsberg_scorecard'
  | 'megalink_monitor'
  | 'kongsberg_monitor'
  | 'megalink_live'
  | 'kongsberg_w5_live'
  | 'unknown'
  /** Several known source types in one multi-image import; never returned by the AI reader. */
  | 'mixed';

export type ResultCompleteness = 'complete' | 'partial' | 'in_progress' | 'aggregates_only' | 'partial_shots' | 'unknown';

/** Detected in the same AI call as the reading; the user can correct it. */
export interface ResultSourceDetection {
  type: ResultSourceType;
  id: ResultSourceId;
  uncertain: boolean;
  /** Source type per image, only when `id` is 'mixed'. */
  parts?: { id: ResultSourceId; imageIds: string[] }[] | null;
}

/** One shooter's panel in a monitor or live view. Values are as shown, never computed. */
export interface ResultPanelInfo {
  index: number;
  shooterName: string | null;
  club: string | null;
  shooterClass: string | null;
  lane: string | null;
  targetNumber: number | null;
  seriesProgram: string | null;
  visibleSeriesLabel: string | null;
  visibleTotal: number | null;
  visibleInnerTens: number | null;
  accumulatedTotal: number | null;
  accumulatedInnerTens: number | null;
  region: TargetRegion | null;
  uncertain: boolean;
}

/** Never computed by the app; only carried through if a future reader supplies it. */
export interface EstimatedCoordinates {
  x: number;
  y: number;
  unit: 'mm' | 'relative';
  source: 'ai_estimate';
}

export interface ScorecardShot {
  id: string;
  /** Raw notation exactly as printed on the card, e.g. "*.7", "X.4", "9.9", "*10.7". */
  notation: string;
  direction: ShotDirection | null;
  /** 0..1 reader confidence. Null for manual or synthetic data. */
  confidence: number | null;
  uncertain: boolean;
  /** Reader could not tell the arrow direction reliably. Absent for older readings. */
  directionUncertain?: boolean;
  /** Shot number as shown on the source (e.g. 21 on a Kongsberg monitor). Absent when not shown. */
  shotNumber?: number | null;
  /** Stored source image the shot was read from (multi-image import). */
  sourceImageId?: string | null;
  /** Set when the direction was supplied by another image of the same shot. */
  directionSourceImageId?: string | null;
  estimatedCoordinates: EstimatedCoordinates | null;
}

export interface ScorecardSeries {
  id: string;
  label: string;
  kind: SeriesKind;
  expectedShotCount: number | null;
  /** Sum as printed on the card. Compared against the computed sum, never overwritten. */
  reportedSum: number | null;
  reportedInnerTens: number | null;
  /** Position text exactly as printed for this series, e.g. "Liggende" or "6K+4L". */
  positionText?: string | null;
  /** Where the AI located this series' printed target graphic, as fractions (0..1) of the analyzed image. */
  targetRegion?: TargetRegion | null;
  /** Series number as shown, e.g. 3 for "Serie 3". */
  seriesNumber?: number | null;
  /** Stored source image the series was taken from (multi-image import). */
  sourceImageId?: string | null;
  /** The user's crop decision. Kept apart from `targetRegion`, which stays the reader's original suggestion. */
  confirmedCrop?: ConfirmedCrop | null;
  shots: ScorecardShot[];
}

/** 'manual': drawn or adjusted by the user. 'removed': the user chose to show the whole image instead of the suggestion. */
export interface ConfirmedCrop {
  status: 'manual' | 'removed';
  rect: { x: number; y: number; w: number; h: number } | null;
  /** Image the rectangle belongs to; null means the import's only image. */
  sourceImageId: string | null;
}

export interface TargetRegion {
  x: number;
  y: number;
  w: number;
  h: number;
  uncertain: boolean;
}

export interface ScorecardMetadata {
  shooterName: string;
  date: string;
  eventType: ScorecardEventType;
  eventName: string;
  organizer: string;
  shooterClass: string;
  program: string;
  distanceMeters: number | null;
  position: ScorecardPosition;
}

export interface ScorecardSource {
  kind: ScorecardSourceKind;
  label: string;
  note: string;
  model: string | null;
}

/** Extra fields from instruction v2. Read values only, except the explicitly suggested ones. */
export interface ScorecardReadDetails {
  eventDate: string | null;
  eventNameDate: string | null;
  printedAt: string | null;
  classField: string | null;
  relayOrLane: string | null;
  targetDefinition: string | null;
  suggestedEventType: ScorecardEventType | null;
  suggestionReason: string | null;
}

export interface ScorecardResult {
  vendor: ScorecardVendor;
  metadata: ScorecardMetadata;
  details?: ScorecardReadDetails | null;
  series: ScorecardSeries[];
  reportedTotal: number | null;
  reportedInnerTens: number | null;
  source: ScorecardSource;
  /** Present for readings from instruction v3 (AI-Resultatimport). */
  sourceDetection?: ResultSourceDetection | null;
  panel?: ResultPanelInfo | null;
  completeness?: ResultCompleteness | null;
}

export type ParsedShot =
  | { ok: true; points: number; decimal: number | null; isInnerTen: boolean }
  | { ok: false; reason: 'empty' | 'invalid' };

export type IssueSeverity = 'error' | 'warning';

export type IssueCode =
  | 'shot_empty'
  | 'shot_invalid'
  | 'shot_uncertain'
  | 'shot_low_confidence'
  | 'series_shot_count'
  | 'series_sum_mismatch'
  | 'series_inner_mismatch'
  | 'series_sum_missing'
  | 'series_empty'
  | 'series_aggregate_only'
  | 'no_counting_series'
  | 'total_mismatch'
  | 'total_inner_mismatch'
  | 'total_missing'
  | 'reported_series_vs_total'
  | 'vendor_unknown';

export interface ValidationIssue {
  severity: IssueSeverity;
  code: IssueCode;
  message: string;
  seriesId?: string;
  shotId?: string;
}

export interface SeriesComputation {
  seriesId: string;
  kind: SeriesKind;
  shotCount: number;
  computedSum: number;
  computedInnerTens: number;
  /** False for a sum-only series whose inner tens were not shown; computedInnerTens is then not a count. */
  innerTensKnown: boolean;
  decimalSum: number | null;
  hasInvalidShots: boolean;
  /** No single shots; sums are the totals shown on the source, never constructed shots. */
  aggregateOnly: boolean;
}

export interface ScorecardValidation {
  series: SeriesComputation[];
  countingTotal: number;
  countingInnerTens: number;
  countingInnerTensKnown: boolean;
  countingDecimalTotal: number | null;
  /** Individual counting shots only; aggregate-only series are not included. */
  countingShotCount: number;
  aggregateSeriesCount: number;
  /** Shots behind aggregate-only series; null when any of them has an unknown count. */
  aggregateShotCount: number | null;
  issues: ValidationIssue[];
  status: 'ok' | 'warnings' | 'errors';
}
