import { parseShotNotation } from './notation';
import type { ScorecardResult, ScorecardSeries } from './types';

/*
 * Source-specific normalization between the AI reading and consolidation. Pure; the stored reading is
 * never changed. Only the Megalink monitor needs it today: the monitor shows ONE visible series with
 * single shots, a list of earlier series sums and an accumulated total. The visible series' printed
 * name (e.g. "1. Liggende") and its local shot numbers (1–5) are not an identity, so its place in the
 * program is derived from the ordered sums and the accumulated total.
 * The Kongsberg monitor shows ONE series with local shot numbers, a generic name ("Serie 1", "S-10")
 * and an accumulated total (TOT) but no list of earlier sums. Its place follows from the chain of
 * accumulated totals across images: accumulated − series sum = the accumulated total of the series
 * before it. Views with global shot numbers (21–25) or extra sum rows pass through unchanged, as do
 * scorecards and other sources.
 */

export interface NormalizedReading {
  result: ScorecardResult;
  /** Program positions the visible series can have; more than one means the user must choose. */
  candidates: number[];
  /** Position used for `result`. */
  position: number | null;
  normalized: boolean;
  note: string | null;
}

const unchanged = (result: ScorecardResult): NormalizedReading => ({ result, candidates: [], position: null, normalized: false, note: null });

function shotsSum(s: ScorecardSeries): number | null {
  let sum = 0;
  for (const shot of s.shots) {
    const p = parseShotNotation(shot.notation);
    if (!p.ok) return null;
    sum += p.points;
  }
  return sum;
}

export function isMegalinkMonitor(result: ScorecardResult): boolean {
  return result.sourceDetection?.id === 'megalink_monitor';
}

/** Positions consistent with the sums shown. Empty when nothing fits. */
function consistentPositions(aggregates: number[], visibleSum: number | null, accumulated: number | null): number[] {
  const n = aggregates.length;
  const total = aggregates.reduce((a, b) => a + b, 0);
  const out: number[] = [];
  // The sum list already includes the visible series as its last entry.
  if (n >= 1 && (visibleSum === null || aggregates[n - 1] === visibleSum) && (accumulated === null || total === accumulated)) out.push(n);
  // The sum list holds only earlier series.
  if (accumulated === null || visibleSum === null || total + visibleSum === accumulated) out.push(n + 1);
  return out;
}

interface KongsbergStep {
  shown: ScorecardSeries;
  sum: number;
  accumulated: number;
  /** Accumulated total before this series. */
  before: number;
  /** The series sum could not be matched to a source field; the shots were used. */
  sumFromShots: boolean;
  content: string;
}

function kongsbergStep(result: ScorecardResult): KongsbergStep | null {
  if (result.sourceDetection?.id !== 'kongsberg_monitor') return null;
  const counting = result.series.filter((s) => s.kind === 'counting');
  if (counting.length !== 1 || counting[0].shots.length === 0) return null;
  const shown = counting[0];
  const numbers = shown.shots.map((x) => x.shotNumber).filter((n): n is number => typeof n === 'number');
  if (numbers.length > 0 && Math.min(...numbers) > 1) return null;
  const accumulated = result.panel?.accumulatedTotal ?? null;
  if (accumulated === null) return null;
  const fromShots = shotsSum(shown);
  const fields = [shown.reportedSum, result.panel?.visibleTotal ?? null].filter((v): v is number => v !== null);
  const matching = fromShots === null ? fields[0] : fields.find((v) => v === fromShots);
  const sum = matching ?? fromShots;
  if (sum === null || sum === undefined || sum > accumulated) return null;
  const content = `${accumulated}|${sum}|${shown.shots.map((x) => x.notation.trim()).join(' ')}`;
  return { shown, sum, accumulated, before: accumulated - sum, sumFromShots: matching === undefined, content };
}

/**
 * Program positions for each Kongsberg monitor reading in a set, from the chain of accumulated totals.
 * Null for readings that are not chain-placeable. An empty list means the predecessor is missing; more
 * than one means the chain is ambiguous (e.g. a repeated total after a zero series) and the user must choose.
 */
export function placeKongsbergChain(results: ScorecardResult[]): (number[] | null)[] {
  const steps = results.map(kongsbergStep);
  const found: (number[] | null)[] = steps.map((s) => (s === null ? null : s.before === 0 ? [1] : []));
  for (let round = 0; round < results.length; round += 1) {
    let changed = false;
    steps.forEach((s, i) => {
      if (!s || found[i]!.length > 0) return;
      const before = new Set<number>();
      steps.forEach((p, j) => {
        if (!p || j === i || p.content === s.content || p.accumulated !== s.before) return;
        const pos = found[j]!;
        if (pos.length === 1) before.add(pos[0] + 1);
      });
      if (before.size > 0) {
        found[i] = [...before].sort((a, b) => a - b);
        changed = true;
      }
    });
    if (!changed) break;
  }
  return found;
}

function normalizeKongsberg(result: ScorecardResult, step: KongsbergStep, candidates: number[], chosen: number | null): NormalizedReading {
  const original = step.shown.label.trim() || 'monitor';
  const position = chosen !== null && candidates.includes(chosen) ? chosen : candidates.length === 1 ? candidates[0] : null;
  const fromShots = shotsSum(step.shown);
  const visible = result.panel?.visibleTotal ?? null;
  const current: ScorecardSeries = {
    ...step.shown,
    label: position !== null ? `Serie ${position} · ${original}` : `${original} (plassering ukjent, akkumulert ${step.accumulated})`,
    seriesNumber: position,
    reportedSum: step.shown.reportedSum ?? (visible !== null && visible === fromShots ? visible : null),
  };
  const fieldNote = step.sumFromShots ? ' Seriesummen på monitoren kunne ikke knyttes sikkert til et felt; summen av skuddene er brukt til plasseringen.' : '';
  const note = position !== null
    ? `«${original}» er serie ${position} i programmet (bestemt av akkumulert ${step.accumulated} og seriesum ${step.sum}).${fieldNote}`
    : candidates.length > 1
      ? `«${original}» kan være serie ${candidates.join(' eller ')}. Velg plassering.`
      : `«${original}» kan ikke plasseres i programmet: serien før (akkumulert ${step.before}) finnes ikke i bildene. Akkumulert ${step.accumulated} er beholdt; tidligere serier konstrueres ikke.`;
  return {
    result: {
      ...result,
      series: [...result.series.filter((s) => s !== step.shown), current],
      reportedTotal: result.reportedTotal ?? (position !== null ? step.accumulated : null),
      reportedInnerTens: result.reportedTotal !== null ? result.reportedInnerTens : position !== null ? (result.panel?.accumulatedInnerTens ?? null) : null,
      completeness: 'partial',
    },
    candidates,
    position,
    normalized: true,
    note,
  };
}

/** Accumulated total after a program position and the sum of that series, as documented by other images. */
export interface LadderStep {
  accumulated: number;
  sum: number;
}

export const seriesSumOf = (s: ScorecardSeries): number | null => s.reportedSum ?? (s.shots.length > 0 ? shotsSum(s) : null);

const explicitNumber = (s: ScorecardSeries): number | null => {
  if (typeof s.seriesNumber === 'number' && s.seriesNumber > 0) return s.seriesNumber;
  const m = s.label.match(/^\s*(\d{1,2})\s*\.\s*serie\b|\bserie\s*(\d{1,2})\s*$/i);
  return m ? Number(m[1] ?? m[2]) : null;
};

/**
 * Places the counting series of a scorecard (gravlapp) in the program from documented facts only: the
 * card's own total walked back through its series sums gives the accumulated total after each series,
 * and at least one series must match both accumulated total and series sum of a position documented by
 * other images. Every overlapping position must agree, and printed series numbers must fit. Names such
 * as «10-skudd» or an equal sum alone never place a series. Unplaceable cards pass through unchanged.
 */
export function placeScorecard(result: ScorecardResult, ladder: Map<number, LadderStep>): NormalizedReading {
  if (result.sourceDetection?.type !== 'scorecard' || ladder.size === 0) return unchanged(result);
  const counting = result.series.filter((s) => s.kind === 'counting');
  const total = result.reportedTotal ?? result.panel?.accumulatedTotal ?? null;
  const sums = counting.map(seriesSumOf);
  if (counting.length === 0 || total === null || sums.some((v) => v === null)) return unchanged(result);
  const after: number[] = [];
  let acc = total;
  for (let k = counting.length - 1; k >= 0; k -= 1) {
    after[k] = acc;
    acc -= sums[k] as number;
  }
  const offsets = new Set<number>();
  counting.forEach((_, k) => {
    ladder.forEach((step, p) => {
      if (step.accumulated === after[k] && step.sum === sums[k]) offsets.add(p - (k + 1));
    });
  });
  if (offsets.size !== 1) return unchanged(result);
  const offset = [...offsets][0];
  const fits = counting.every((s, k) => {
    const pos = k + 1 + offset;
    const step = ladder.get(pos);
    const printed = explicitNumber(s);
    return pos >= 1 && (printed === null || printed === pos) && (!step || (step.accumulated === after[k] && step.sum === sums[k]));
  });
  if (!fits) return unchanged(result);
  const positions = counting.map((_, k) => k + 1 + offset);
  const series = result.series.map((s) => {
    const k = counting.indexOf(s);
    return k < 0 ? s : { ...s, seriesNumber: positions[k] };
  });
  const names = counting.map((s, k) => `«${s.label.trim() || 'serie'}» = serie ${positions[k]}`).join(', ');
  return {
    result: { ...result, series },
    candidates: [],
    position: positions[positions.length - 1],
    normalized: true,
    note: `Gravlappen er knyttet til programmet med akkumulert sum og seriesum fra de andre bildene: ${names}.`,
  };
}

/**
 * `kongsbergCandidates` comes from `placeKongsbergChain` over the whole image set; without it a
 * Kongsberg reading is placed from itself alone (only the first series is certain).
 */
export function normalizeReading(result: ScorecardResult, chosenPosition: number | null = null, kongsbergCandidates: number[] | null = null): NormalizedReading {
  const step = kongsbergStep(result);
  if (step) return normalizeKongsberg(result, step, kongsbergCandidates ?? placeKongsbergChain([result])[0] ?? [], chosenPosition);
  if (!isMegalinkMonitor(result)) return unchanged(result);
  const counting = result.series.filter((s) => s.kind === 'counting');
  const visible = counting.filter((s) => s.shots.length > 0);
  if (visible.length !== 1) return unchanged(result);
  const shown = visible[0];
  const aggregates = counting.filter((s) => s.shots.length === 0 && s.reportedSum !== null);
  const sums = aggregates.map((s) => s.reportedSum as number);
  const visibleSum = shown.reportedSum ?? shotsSum(shown);
  const accumulated = result.panel?.accumulatedTotal ?? null;

  const fits = consistentPositions(sums, visibleSum, accumulated);
  const candidates = fits.length > 0 ? fits : [...(sums.length > 0 ? [sums.length] : []), sums.length + 1];
  const position = chosenPosition !== null && candidates.includes(chosenPosition) ? chosenPosition : candidates[0];
  const includesVisible = sums.length >= 1 && position === sums.length;

  const earlier = (includesVisible ? aggregates.slice(0, -1) : aggregates).map((s, i): ScorecardSeries => ({
    ...s,
    label: `Serie ${i + 1}`,
    seriesNumber: i + 1,
  }));
  const fromList = includesVisible ? aggregates[aggregates.length - 1] : null;
  const current: ScorecardSeries = {
    ...shown,
    label: `Serie ${position} · ${shown.label.trim() || 'monitor'}`,
    seriesNumber: position,
    reportedSum: shown.reportedSum ?? fromList?.reportedSum ?? null,
    reportedInnerTens: shown.reportedInnerTens ?? fromList?.reportedInnerTens ?? null,
  };
  const rest = result.series.filter((s) => s.kind !== 'counting' || (s.shots.length === 0 && s.reportedSum === null));

  const takeTotal = result.reportedTotal === null && accumulated !== null;
  const normalized: ScorecardResult = {
    ...result,
    series: [...rest, ...earlier, current],
    reportedTotal: takeTotal ? accumulated : result.reportedTotal,
    reportedInnerTens: takeTotal ? (result.panel?.accumulatedInnerTens ?? null) : result.reportedInnerTens,
  };
  const label = shown.label.trim() || 'synlig serie';
  const note =
    fits.length === 0
      ? `Monitorens summer stemmer ikke med hverandre. «${label}» er foreløpig plassert som serie ${position}.`
      : `«${label}» er serie ${position} i programmet (bestemt av seriesummene${accumulated !== null ? ` og akkumulert ${accumulated}` : ''}).`;
  return { result: normalized, candidates, position, normalized: true, note };
}
