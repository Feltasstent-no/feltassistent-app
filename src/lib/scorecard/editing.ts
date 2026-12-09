import { createSeries, createShot } from './factory';
import type { ScorecardResult, ScorecardSeries, ScorecardShot, SeriesKind } from './types';

function mapSeries(result: ScorecardResult, seriesId: string, fn: (s: ScorecardSeries) => ScorecardSeries): ScorecardResult {
  return { ...result, series: result.series.map((s) => (s.id === seriesId ? fn(s) : s)) };
}

export function updateSeries(result: ScorecardResult, seriesId: string, patch: Partial<Omit<ScorecardSeries, 'id' | 'shots'>>): ScorecardResult {
  return mapSeries(result, seriesId, (s) => ({ ...s, ...patch }));
}

export function updateShot(
  result: ScorecardResult,
  seriesId: string,
  shotId: string,
  patch: Partial<Omit<ScorecardShot, 'id'>>,
): ScorecardResult {
  return mapSeries(result, seriesId, (s) => ({
    ...s,
    shots: s.shots.map((shot) => (shot.id === shotId ? { ...shot, ...patch } : shot)),
  }));
}

export function addShot(result: ScorecardResult, seriesId: string): ScorecardResult {
  return mapSeries(result, seriesId, (s) => ({ ...s, shots: [...s.shots, createShot()] }));
}

export function removeShot(result: ScorecardResult, seriesId: string, shotId: string): ScorecardResult {
  return mapSeries(result, seriesId, (s) => ({ ...s, shots: s.shots.filter((shot) => shot.id !== shotId) }));
}

export function addSeries(result: ScorecardResult, kind: SeriesKind): ScorecardResult {
  const countingCount = result.series.filter((s) => s.kind === 'counting').length;
  const label = kind === 'sighter' ? 'Prøveskudd' : `Serie ${countingCount + 1}`;
  return { ...result, series: [...result.series, createSeries(kind, label, kind === 'counting' ? 5 : 2)] };
}

export function removeSeries(result: ScorecardResult, seriesId: string): ScorecardResult {
  return { ...result, series: result.series.filter((s) => s.id !== seriesId) };
}

/** Shots whose content differs from the originally loaded reading, including newly added shots. */
export function changedShotIds(original: ScorecardResult, current: ScorecardResult): Set<string> {
  const before = new Map<string, ScorecardShot>();
  original.series.forEach((s) => s.shots.forEach((shot) => before.set(shot.id, shot)));

  const changed = new Set<string>();
  current.series.forEach((s) =>
    s.shots.forEach((shot) => {
      const prev = before.get(shot.id);
      if (!prev || prev.notation !== shot.notation || prev.direction !== shot.direction || prev.uncertain !== shot.uncertain) {
        changed.add(shot.id);
      }
    }),
  );
  return changed;
}
