import type { ClassifiedScorecard } from './program';
import type { ResultCompleteness, ScorecardResult, ScorecardValidation } from './types';

/*
 * Describes how much of a result is actually known. Never fills gaps: missing shots stay
 * unknown, and a total on the source does not make the result complete.
 */

export interface CompletenessSummary {
  /** Individual shots plus shots behind aggregate-only series; null when a count is unknown. */
  competitionShots: number | null;
  individualShots: number;
  aggregateSeries: number;
  /** Shot numbers start above 1, e.g. 21–25 on a Kongsberg monitor. */
  startsMidway: boolean;
  accumulatedTotal: number | null;
  lines: string[];
}

/**
 * Completeness to store with a confirmed result. Identified series alone never make it complete: an official
 * program must be fully documented (all program series and the omgang), and a monitor set without a program
 * that defines its length stays partial. Never raises a weaker status.
 */
export function programCompleteness(result: ScorecardResult, classified: ClassifiedScorecard): ResultCompleteness | null {
  const current = result.completeness ?? null;
  if (current !== 'complete') return current;
  if (classified.program.programShots !== null) return classified.main.complete ? 'complete' : 'partial';
  return result.sourceDetection?.type === 'monitor' ? 'partial' : current;
}

export function summarizeCompleteness(result: ScorecardResult, validation: ScorecardValidation): CompletenessSummary {
  const individualShots = validation.countingShotCount;
  const competitionShots = validation.aggregateShotCount === null ? null : individualShots + validation.aggregateShotCount;
  const numbers = result.series
    .filter((s) => s.kind === 'counting')
    .flatMap((s) => s.shots.map((x) => x.shotNumber ?? null))
    .filter((n): n is number => n !== null);
  const startsMidway = numbers.length > 0 && Math.min(...numbers) > 1;
  const accumulatedTotal = result.panel?.accumulatedTotal ?? null;

  const lines: string[] = [];
  if (competitionShots !== null) {
    lines.push(
      individualShots === competitionShots
        ? `${competitionShots} konkurranseskudd registrert med enkeltskudd.`
        : `${competitionShots} konkurranseskudd registrert. Individuelle skudd tilgjengelig for ${individualShots} av ${competitionShots}.`,
    );
  } else {
    lines.push(`${individualShots} enkeltskudd registrert. Antall skudd i serier med bare sum er ukjent.`);
  }
  if (startsMidway) {
    lines.push(`Skuddene starter på nummer ${Math.min(...numbers)}. Tidligere skudd vises ikke i bildet og er ikke registrert.`);
  }
  if (accumulatedTotal !== null && accumulatedTotal !== validation.countingTotal) {
    lines.push(`Kilden viser akkumulert sum ${accumulatedTotal}. Registrerte serier gir ${validation.countingTotal}.`);
  }
  if (result.completeness === 'in_progress') lines.push('Resultatet ser ut til å være under skyting. Senere serier mangler.');

  return { competitionShots, individualShots, aggregateSeries: validation.aggregateSeriesCount, startsMidway, accumulatedTotal, lines };
}
