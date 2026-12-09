/*
 * Session totals from stored series. Only main-result series count: manual series (no role),
 * program and omgang. Sighters, extra competitions and unclassified imported series never do.
 * A series with an unknown shot count makes the maximum unknown rather than wrong.
 */

export interface TotalsSeries {
  shot_count: number | null;
  score: number | null;
  inner_hits: number | null;
  series_role?: string | null;
  shot_count_known?: boolean | null;
}

export interface SessionTotals {
  totalShots: number;
  totalScore: number;
  totalInnerHits: number;
  maxScorePossible: number | null;
  scorePercentage: number | null;
}

const COUNTS_IN_MAIN = new Set([null, 'program', 'omgang']);

export function sessionTotals(series: TotalsSeries[], withMax: boolean): SessionTotals {
  const main = series.filter((s) => COUNTS_IN_MAIN.has(s.series_role ?? null));
  const totalShots = main.reduce((sum, s) => sum + (s.shot_count || 0), 0);
  const totalScore = main.reduce((sum, s) => sum + (s.score || 0), 0);
  const totalInnerHits = main.reduce((sum, s) => sum + (s.inner_hits || 0), 0);
  const countsKnown = main.every((s) => s.shot_count_known !== false);
  const maxScorePossible = withMax && countsKnown && totalShots > 0 ? totalShots * 10 : null;
  const scorePercentage = maxScorePossible ? (totalScore / maxScorePossible) * 100 : null;
  return { totalShots, totalScore, totalInnerHits, maxScorePossible, scorePercentage };
}
