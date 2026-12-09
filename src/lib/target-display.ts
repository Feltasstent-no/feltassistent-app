import { parseShotNotation } from './scorecard/notation';
import { LOW_CONFIDENCE_THRESHOLD } from './scorecard/validation';
import type { ShotDirection } from './scorecard/types';

/**
 * Display model for the digital target. It only describes what was read: score value, decimal,
 * inner-ten flag and the coarse arrow. The drawn marker is an estimate from those values and is
 * never stored or used for any calculation.
 */

export interface TargetShotInput {
  notation: string;
  direction: ShotDirection | null;
  directionUncertain?: boolean;
  uncertain: boolean;
  confidence: number | null;
}

/** Hit measured by an electronic target, as fractions of the face radius from centre (x right, y up). */
export interface MeasuredHit {
  x: number;
  y: number;
}

export type DirectionStatus = 'read' | 'uncertain' | 'missing';

export interface TargetShotView {
  index: number;
  number: number;
  notation: string;
  valid: boolean;
  points: number | null;
  decimal: number | null;
  innerTen: boolean;
  direction: ShotDirection | null;
  directionStatus: DirectionStatus;
  uncertain: boolean;
  isLast: boolean;
}

export interface TargetSeriesView {
  shots: TargetShotView[];
  sum: number;
  innerTens: number;
  shotCount: number;
  decimalSum: number | null;
  lastIndex: number | null;
}

export function buildTargetView(shots: TargetShotInput[]): TargetSeriesView {
  let sum = 0;
  let innerTens = 0;
  let decimalSum = 0;
  let allDecimals = shots.length > 0;

  const views = shots.map((shot, index): TargetShotView => {
    const parsed = parseShotNotation(shot.notation);
    if (parsed.ok) {
      sum += parsed.points;
      if (parsed.isInnerTen) innerTens += 1;
      if (parsed.decimal === null) allDecimals = false;
      else decimalSum += parsed.decimal;
    } else {
      allDecimals = false;
    }
    const directionStatus: DirectionStatus = !shot.direction ? 'missing' : shot.directionUncertain ? 'uncertain' : 'read';
    return {
      index,
      number: index + 1,
      notation: shot.notation,
      valid: parsed.ok,
      points: parsed.ok ? parsed.points : null,
      decimal: parsed.ok ? parsed.decimal : null,
      innerTen: parsed.ok && parsed.isInnerTen,
      direction: shot.direction,
      directionStatus,
      uncertain: shot.uncertain || (shot.confidence !== null && shot.confidence < LOW_CONFIDENCE_THRESHOLD),
      isLast: index === shots.length - 1,
    };
  });

  return {
    shots: views,
    sum,
    innerTens,
    shotCount: shots.length,
    decimalSum: allDecimals ? Math.round(decimalSum * 10) / 10 : null,
    lastIndex: shots.length > 0 ? shots.length - 1 : null,
  };
}

/** Normalised 10-ring face: each ring is a tenth of the radius, the inner ten half of ring 10. */
export const RING_VALUES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
export const BLACK_FROM_RING = 7;
export const INNER_TEN_RADIUS = 0.05;
const RING_WIDTH = 0.1;

export const ESTIMATE_NOTICE = 'Estimert treffplassering basert på registrerte retnings- og poengdata.';

export function ringOuterRadius(value: number): number {
  return (11 - value) / 10;
}

const DIRECTION_ANGLE: Record<Exclude<ShotDirection, 'C'>, number> = {
  N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315,
};

export const DIRECTION_GLYPH: Record<ShotDirection, string> = {
  C: '●', N: '↑', NE: '↗', E: '→', SE: '↘', S: '↓', SW: '↙', W: '←', NW: '↖',
};

/** Clockwise degrees from 12 o'clock. */
export interface ScoreZone {
  inner: number;
  outer: number;
  sector: { start: number; end: number } | null;
  directionUncertain: boolean;
}

/** The ring a shot scored in, narrowed by its arrow when one was read. Null for misses and invalid values. */
export function scoreZone(shot: TargetShotView): ScoreZone | null {
  if (!shot.valid || shot.points === null || shot.points < 1) return null;
  const outer = shot.innerTen ? INNER_TEN_RADIUS : ringOuterRadius(shot.points);
  const inner = shot.innerTen || shot.points === 10 ? 0 : ringOuterRadius(shot.points + 1);
  const angle = shot.direction && shot.direction !== 'C' ? DIRECTION_ANGLE[shot.direction] : null;
  return {
    inner,
    outer,
    sector: angle === null ? null : { start: angle - 22.5, end: angle + 22.5 },
    directionUncertain: shot.directionStatus === 'uncertain',
  };
}

/**
 * Where a shot marker is drawn, in polar form (radius as a fraction of the face, clockwise degrees
 * from 12 o'clock). The angle is the read arrow; the radius comes from the decimal, or the middle of
 * the scored band when there is none. Shots without a usable arrow (none, or the centre symbol) are
 * not placed. Identical data gives identical positions; nothing is spread apart.
 */
export type RadialBasis = 'decimal' | 'decimal_adjusted' | 'ring_midpoint';

export type ShotPlacement =
  | { kind: 'placed'; basis: 'estimated'; radius: number; angle: number; radialBasis: RadialBasis; directionUncertain: boolean }
  | { kind: 'unplaced'; reason: 'no_direction' | 'miss' | 'invalid' };

/** Keeps a clamped marker visibly inside its band instead of on the ring line. */
const BAND_INSET = 0.002;

/**
 * Scored band in which the hit centre lies. Inner tens lie inside the inner circle and other tens
 * outside it, because the inner-ten flag from the source decides that, never the decimal.
 */
function scoredBand(shot: TargetShotView): { low: number; high: number } {
  const points = shot.points!;
  if (shot.innerTen) return { low: 0, high: INNER_TEN_RADIUS };
  if (points === 10) return { low: INNER_TEN_RADIUS, high: ringOuterRadius(10) };
  return { low: ringOuterRadius(points + 1), high: ringOuterRadius(points) };
}

/**
 * Distance from centre for a shot. A decimal d covers [d, d + 0.1) on a face with equal ring widths,
 * so its hit centre lies at the middle of that step: (11 − d − 0.05) × ring width. Where the source's
 * inner-ten boundary differs from this face, the radius is held at the edge of the scored band.
 */
export function estimatedRadius(shot: TargetShotView): { radius: number; radialBasis: RadialBasis } | null {
  if (!shot.valid || shot.points === null || shot.points < 1) return null;
  const { low, high } = scoredBand(shot);
  if (shot.decimal === null) return { radius: (low + high) / 2, radialBasis: 'ring_midpoint' };
  const raw = (11 - shot.decimal - 0.05) * RING_WIDTH;
  if (raw >= low && raw <= high) return { radius: raw, radialBasis: 'decimal' };
  return { radius: raw < low ? low + BAND_INSET : high - BAND_INSET, radialBasis: 'decimal_adjusted' };
}

export function estimatedPlacements(view: TargetSeriesView): ShotPlacement[] {
  return view.shots.map((s): ShotPlacement => {
    if (!s.valid || s.points === null) return { kind: 'unplaced', reason: 'invalid' };
    if (s.points < 1) return { kind: 'unplaced', reason: 'miss' };
    if (!s.direction || s.direction === 'C') return { kind: 'unplaced', reason: 'no_direction' };
    const { radius, radialBasis } = estimatedRadius(s)!;
    return { kind: 'placed', basis: 'estimated', radius, angle: DIRECTION_ANGLE[s.direction], radialBasis, directionUncertain: s.directionStatus === 'uncertain' };
  });
}

export type ZoomMode = 'full' | 'normal' | 'detail' | 'auto';

/** Fixed magnification of the centre, like the detail view on electronic monitors. */
export const DETAIL_ZOOM_FACTOR = 4.5;

/** Fixed intermediate magnification, like the normal view on electronic monitors. */
export const NORMAL_ZOOM_FACTOR = 2.27;

/** Smallest visible face is the black; the margin leaves room around the outermost ring in use. */
export const MIN_ZOOM_EXTENT = ringOuterRadius(BLACK_FROM_RING);
export const ZOOM_MARGIN = 1.1;

/** Share of the detail window a marker centre may use, so the marker itself stays inside the edge. */
const DETAIL_FIT = 0.9;

/**
 * Auto may go straight to the detail factor when every scoring shot is in the 9-ring or better and
 * every drawn marker fits inside the detail window. Misses and invalid values are not on the face and
 * do not block it; a series with no scoring shot never zooms.
 */
export function autoUsesDetail(view: TargetSeriesView, measuredHits?: (MeasuredHit | null)[]): boolean {
  const limit = (DETAIL_FIT / DETAIL_ZOOM_FACTOR);
  const placements = estimatedPlacements(view);
  let scoring = 0;
  for (const s of view.shots) {
    const hit = measuredHits?.[s.index];
    if (hit) {
      scoring += 1;
      if (Math.hypot(hit.x, hit.y) > limit) return false;
      continue;
    }
    if (!scoreZone(s)) continue;
    scoring += 1;
    if (!s.innerTen && (s.points ?? 0) < 9) return false;
    const p = placements[s.index];
    if (p.kind === 'placed' && p.radius > limit) return false;
  }
  return scoring > 0;
}

/**
 * Visible face radius (fraction of the full face) for a series. Auto uses the detail factor when
 * `autoUsesDetail` allows it, otherwise it snaps to the outer edge of the outermost ring any scoring
 * shot lies in. It depends only on the series, never on selection. Shots without a direction still
 * count with their ring; misses and invalid values are not on the face.
 */
export function visibleExtent(view: TargetSeriesView, mode: ZoomMode, measuredHits?: (MeasuredHit | null)[]): number {
  if (mode === 'full') return 1;
  if (mode === 'detail') return 1 / DETAIL_ZOOM_FACTOR;
  if (mode === 'normal') return 1 / NORMAL_ZOOM_FACTOR;
  if (autoUsesDetail(view, measuredHits)) return 1 / DETAIL_ZOOM_FACTOR;
  let outermost = 0;
  view.shots.forEach((s) => {
    const zone = scoreZone(s);
    if (zone) outermost = Math.max(outermost, zone.outer);
    const hit = measuredHits?.[s.index];
    if (hit) outermost = Math.max(outermost, Math.hypot(hit.x, hit.y));
  });
  if (outermost === 0) return 1;
  const ring = RING_VALUES.map(ringOuterRadius).filter((r) => r >= outermost - 1e-9).reduce((a, b) => Math.min(a, b), 1);
  const extent = Math.max(ring, MIN_ZOOM_EXTENT) * ZOOM_MARGIN;
  return extent >= 0.95 ? 1 : extent;
}

export interface RingLabel {
  value: number;
  /** Distance from centre in SVG units. */
  offset: number;
  fontSize: number;
}

/**
 * Ring numbers from the same geometry as the rings: centred in each band and shown only when the
 * whole label fits inside the visible window. Text grows with zoom; small cards need a wider band.
 */
export function ringLabels(extent: number, faceRadius: number, windowRadius: number, compact = false): RingLabel[] {
  const band = (0.1 / extent) * faceRadius;
  if (band < (compact ? 12 : 6)) return [];
  const fontSize = Math.min(compact ? 8 : 7, Math.max(4.2, band * 0.55));
  return RING_VALUES.filter((v) => v <= 9)
    .map((v) => ({ value: v, offset: ((ringOuterRadius(v) + ringOuterRadius(v + 1)) / 2 / extent) * faceRadius, fontSize }))
    .filter((l) => l.offset + fontSize * 0.6 <= windowRadius);
}

/**
 * Display offset of a marker kept inside the visible window. Shots outside a fixed detail window are
 * pinned to its edge in their own direction so none disappear; the shot data itself is untouched.
 */
export function pinToWindow(dx: number, dy: number, limit: number): { dx: number; dy: number; outside: boolean } {
  const d = Math.hypot(dx, dy);
  if (d <= limit) return { dx, dy, outside: false };
  return { dx: (dx / d) * limit, dy: (dy / d) * limit, outside: true };
}

export type TargetViewMode = 'digital' | 'original' | 'values';

export const VIEW_MODE_LABELS: Record<TargetViewMode, string> = {
  digital: 'Digital skive',
  original: 'Originalt utsnitt',
  values: 'Skuddverdier',
};

export interface ViewerState {
  mode: TargetViewMode;
  selected: number | null;
  showNumbers: boolean;
  highlightLast: boolean;
  zoom: ZoomMode;
}

export const initialViewerState: ViewerState = { mode: 'digital', selected: null, showNumbers: true, highlightLast: true, zoom: 'auto' };

/** The large view opens with the zoom mode chosen in the overview. */
export function viewerStateFor(zoom: ZoomMode): ViewerState {
  return { ...initialViewerState, zoom };
}

export type ViewerAction =
  | { type: 'mode'; mode: TargetViewMode }
  | { type: 'select'; index: number | null }
  | { type: 'step'; delta: 1 | -1; count: number }
  | { type: 'toggle_numbers' }
  | { type: 'toggle_last' }
  | { type: 'zoom'; zoom: ZoomMode }
  | { type: 'reset_series' };

/** Mode is kept when the series changes so the user can compare series in the same view. */
export function viewerReducer(state: ViewerState, action: ViewerAction): ViewerState {
  switch (action.type) {
    case 'mode':
      return { ...state, mode: action.mode };
    case 'select':
      return { ...state, selected: action.index };
    case 'step': {
      if (action.count === 0) return { ...state, selected: null };
      const from = state.selected ?? (action.delta === 1 ? -1 : action.count);
      return { ...state, selected: (from + action.delta + action.count) % action.count };
    }
    case 'toggle_numbers':
      return { ...state, showNumbers: !state.showNumbers };
    case 'toggle_last':
      return { ...state, highlightLast: !state.highlightLast };
    case 'zoom':
      return { ...state, zoom: action.zoom };
    case 'reset_series':
      return { ...state, selected: null };
  }
}

/** Selection that still exists after shots were added or removed. */
export function selectedShot(view: TargetSeriesView, state: ViewerState): TargetShotView | null {
  return state.selected !== null ? view.shots[state.selected] ?? null : null;
}

export function formatDecimal(n: number | null): string {
  return n === null ? '–' : n.toFixed(1).replace('.', ',');
}

export interface DocumentationLevel {
  registered: number;
  /** Shots drawn in the target at a read arrow (certain or uncertain); the centre symbol is no arrow. */
  placed: number;
  uncertain: number;
  withoutDirection: number;
  /** Compact line, null when every shot has a certain direction. */
  text: string | null;
}

/** How much of the digital target rests on read directions; counts only, nothing is inferred. */
export function documentationLevel(view: TargetSeriesView): DocumentationLevel {
  const valid = view.shots.filter((s) => s.valid);
  const placed = valid.filter((s) => s.directionStatus !== 'missing' && s.direction !== 'C').length;
  const uncertain = valid.filter((s) => s.directionStatus === 'uncertain').length;
  const withoutDirection = valid.length - placed;
  const parts = [`${view.shotCount} skudd registrert`];
  if (placed > 0) parts.push(`${placed} med estimert plassering`);
  if (uncertain > 0) parts.push(`${uncertain} usikker retning`);
  if (withoutDirection > 0) parts.push(`${withoutDirection} uten retning`);
  return { registered: view.shotCount, placed, uncertain, withoutDirection, text: withoutDirection > 0 || uncertain > 0 ? parts.join(' · ') : null };
}

/** The crop is shown first when fewer than half the shots can be placed and a located crop exists. */
export function preferredViewMode(view: TargetSeriesView, hasCrop: boolean): TargetViewMode {
  if (!hasCrop || view.shotCount === 0) return 'digital';
  return documentationLevel(view).placed * 2 < view.shotCount ? 'original' : 'digital';
}

/** Where «Rediger skudd» leads: the selected shot's field, otherwise the series' editing card. */
export function editTargetId(seriesId: string, shotNumber: number | null): string {
  return shotNumber !== null ? `shot-${seriesId}-${shotNumber}` : `series-${seriesId}`;
}
