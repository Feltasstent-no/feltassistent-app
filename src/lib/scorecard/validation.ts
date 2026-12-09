import { parseShotNotation } from './notation';
import type {
  ScorecardResult,
  ScorecardSeries,
  ScorecardValidation,
  SeriesComputation,
  ValidationIssue,
} from './types';

export const LOW_CONFIDENCE_THRESHOLD = 0.8;

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function computeSeries(series: ScorecardSeries, issues: ValidationIssue[]): SeriesComputation {
  let computedSum = 0;
  let computedInnerTens = 0;
  let decimalSum = 0;
  let allDecimals = series.shots.length > 0;
  let hasInvalidShots = false;

  series.shots.forEach((shot, i) => {
    const where = `${series.label}, skudd ${i + 1}`;
    const parsed = parseShotNotation(shot.notation);

    if (!parsed.ok) {
      hasInvalidShots = true;
      allDecimals = false;
      issues.push(
        parsed.reason === 'empty'
          ? { severity: 'error', code: 'shot_empty', message: `${where}: verdi mangler.`, seriesId: series.id, shotId: shot.id }
          : { severity: 'error', code: 'shot_invalid', message: `${where}: «${shot.notation}» er ikke gyldig notasjon.`, seriesId: series.id, shotId: shot.id },
      );
      return;
    }

    computedSum += parsed.points;
    if (parsed.isInnerTen) computedInnerTens += 1;
    if (parsed.decimal === null) allDecimals = false;
    else decimalSum += parsed.decimal;

    if (shot.uncertain) {
      issues.push({ severity: 'warning', code: 'shot_uncertain', message: `${where}: markert som usikker.`, seriesId: series.id, shotId: shot.id });
    } else if (shot.confidence !== null && shot.confidence < LOW_CONFIDENCE_THRESHOLD) {
      issues.push({
        severity: 'warning',
        code: 'shot_low_confidence',
        message: `${where}: lav sikkerhet (${Math.round(shot.confidence * 100)} %).`,
        seriesId: series.id,
        shotId: shot.id,
      });
    }
  });

  const aggregateOnly = series.shots.length === 0 && series.reportedSum !== null;
  return {
    seriesId: series.id,
    kind: series.kind,
    shotCount: series.shots.length,
    computedSum: aggregateOnly ? (series.reportedSum ?? 0) : computedSum,
    computedInnerTens: aggregateOnly ? (series.reportedInnerTens ?? 0) : computedInnerTens,
    innerTensKnown: !aggregateOnly || series.reportedInnerTens !== null,
    decimalSum: allDecimals ? round1(decimalSum) : null,
    hasInvalidShots,
    aggregateOnly,
  };
}

function checkCountingSeries(series: ScorecardSeries, calc: SeriesComputation, issues: ValidationIssue[]) {
  const id = series.id;

  if (calc.aggregateOnly) {
    const count = series.expectedShotCount !== null ? ` (${series.expectedShotCount} skudd)` : ', antall skudd ukjent';
    issues.push({
      severity: 'warning',
      code: 'series_aggregate_only',
      message: `${series.label}: ${series.reportedSum} poeng – individuelle skudd ikke tilgjengelige${count}.`,
      seriesId: id,
    });
    return;
  }

  if (series.shots.length === 0) {
    issues.push({ severity: 'error', code: 'series_empty', message: `${series.label}: ingen skudd registrert.`, seriesId: id });
    return;
  }

  if (series.expectedShotCount !== null && series.shots.length !== series.expectedShotCount) {
    issues.push({
      severity: 'error',
      code: 'series_shot_count',
      message: `${series.label}: ${series.shots.length} skudd registrert, forventet ${series.expectedShotCount}.`,
      seriesId: id,
    });
  }

  if (series.reportedSum === null) {
    issues.push({ severity: 'warning', code: 'series_sum_missing', message: `${series.label}: seriesummen er ikke lest i kilden. ${calc.computedSum} er beregnet fra skuddene og ikke kontrollert mot en lest seriesum.`, seriesId: id });
  } else if (!calc.hasInvalidShots && series.reportedSum !== calc.computedSum) {
    issues.push({
      severity: 'error',
      code: 'series_sum_mismatch',
      message: `${series.label}: skuddene summerer til ${calc.computedSum}, kilden viser ${series.reportedSum}.`,
      seriesId: id,
    });
  }

  if (series.reportedInnerTens !== null && !calc.hasInvalidShots && series.reportedInnerTens !== calc.computedInnerTens) {
    issues.push({
      severity: 'error',
      code: 'series_inner_mismatch',
      message: `${series.label}: ${calc.computedInnerTens} innertiere i skuddene, kilden viser ${series.reportedInnerTens}.`,
      seriesId: id,
    });
  }
}

/** Reports discrepancies only. It never changes the input; corrections are always made by the user. */
export function validateScorecard(result: ScorecardResult): ScorecardValidation {
  const issues: ValidationIssue[] = [];

  if (result.vendor === 'unknown') {
    issues.push({ severity: 'warning', code: 'vendor_unknown', message: 'Leverandør er ikke identifisert.' });
  }

  const computations = result.series.map((s) => computeSeries(s, issues));
  const counting = result.series
    .map((s, i) => ({ series: s, calc: computations[i] }))
    .filter(({ series }) => series.kind === 'counting');

  counting.forEach(({ series, calc }) => checkCountingSeries(series, calc, issues));

  const countingTotal = counting.reduce((acc, { calc }) => acc + calc.computedSum, 0);
  const countingInnerTens = counting.reduce((acc, { calc }) => acc + calc.computedInnerTens, 0);
  const countingInnerTensKnown = counting.every(({ calc }) => calc.innerTensKnown);
  const countingShotCount = counting.reduce((acc, { calc }) => acc + calc.shotCount, 0);
  const countingDecimalTotal =
    counting.length > 0 && counting.every(({ calc }) => calc.decimalSum !== null)
      ? round1(counting.reduce((acc, { calc }) => acc + (calc.decimalSum ?? 0), 0))
      : null;
  const anyInvalid = counting.some(({ calc }) => calc.hasInvalidShots);
  const aggregates = counting.filter(({ calc }) => calc.aggregateOnly);
  const aggregateShotCount = aggregates.every(({ series }) => series.expectedShotCount !== null)
    ? aggregates.reduce((acc, { series }) => acc + (series.expectedShotCount ?? 0), 0)
    : null;

  if (counting.length === 0) {
    issues.push({ severity: 'error', code: 'no_counting_series', message: 'Ingen tellende serier er registrert.' });
  }

  if (result.reportedTotal === null) {
    issues.push({ severity: 'warning', code: 'total_missing', message: 'Totalresultat fra kilden mangler.' });
  } else {
    if (!anyInvalid && result.reportedTotal !== countingTotal) {
      issues.push({
        severity: 'error',
        code: 'total_mismatch',
        message: `Tellende serier gir ${countingTotal}, kilden viser total ${result.reportedTotal}.`,
      });
    }

    const reportedSums = counting.map(({ series }) => series.reportedSum);
    if (counting.length > 0 && reportedSums.every((v): v is number => v !== null)) {
      const reportedSeriesTotal = reportedSums.reduce((a, b) => a + b, 0);
      if (reportedSeriesTotal !== result.reportedTotal) {
        issues.push({
          severity: 'error',
          code: 'reported_series_vs_total',
          message: `Seriesummene i kilden gir ${reportedSeriesTotal}, men totalen i kilden er ${result.reportedTotal}.`,
        });
      }
    }
  }

  if (result.reportedInnerTens !== null && !anyInvalid && aggregates.every(({ series }) => series.reportedInnerTens !== null) && result.reportedInnerTens !== countingInnerTens) {
    issues.push({
      severity: 'error',
      code: 'total_inner_mismatch',
      message: `Tellende serier har ${countingInnerTens} innertiere, kilden viser ${result.reportedInnerTens}.`,
    });
  }

  const status = issues.some((i) => i.severity === 'error')
    ? 'errors'
    : issues.length > 0
      ? 'warnings'
      : 'ok';

  return {
    series: computations,
    countingTotal,
    countingInnerTens,
    countingInnerTensKnown,
    countingDecimalTotal,
    countingShotCount,
    aggregateSeriesCount: aggregates.length,
    aggregateShotCount,
    issues,
    status,
  };
}

/** Counting shots without a read direction. Documentation only; never affects the result. */
export function missingDirectionCount(result: ScorecardResult): number {
  return result.series.filter((s) => s.kind === 'counting').reduce((n, s) => n + s.shots.filter((sh) => sh.direction === null).length, 0);
}
