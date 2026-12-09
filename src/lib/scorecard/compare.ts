import { validateScorecard } from './validation';
import type { ScorecardResult } from './types';

export interface ResultComparison {
  /** Shots whose notation differs, compared by series and shot position. */
  differingShots: number;
  /** Series present in only one of the results. */
  unmatchedSeries: number;
  sumDifference: number;
  innerDifference: number;
}

const norm = (s: string) => s.trim().toUpperCase().replace(',', '.');

export function compareResults(a: ScorecardResult, b: ScorecardResult): ResultComparison {
  let differingShots = 0;
  const n = Math.max(a.series.length, b.series.length);
  for (let i = 0; i < n; i++) {
    const sa = a.series[i];
    const sb = b.series[i];
    if (!sa || !sb) continue;
    const m = Math.max(sa.shots.length, sb.shots.length);
    for (let j = 0; j < m; j++) {
      const x = sa.shots[j];
      const y = sb.shots[j];
      if (!x || !y || norm(x.notation) !== norm(y.notation)) differingShots += 1;
    }
  }
  const ta = validateScorecard(a);
  const tb = validateScorecard(b);
  return {
    differingShots,
    unmatchedSeries: Math.abs(a.series.length - b.series.length),
    sumDifference: ta.countingTotal - tb.countingTotal,
    innerDifference: ta.countingInnerTens - tb.countingInnerTens,
  };
}
