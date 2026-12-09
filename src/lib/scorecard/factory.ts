import type { ScorecardResult, ScorecardSeries, ScorecardShot, SeriesKind } from './types';

let fallbackCounter = 0;

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  fallbackCounter += 1;
  return `id-${Date.now()}-${fallbackCounter}`;
}

export function createShot(notation = ''): ScorecardShot {
  return { id: newId(), notation, direction: null, confidence: null, uncertain: false, estimatedCoordinates: null };
}

export function createSeries(kind: SeriesKind, label: string, shotCount = 0): ScorecardSeries {
  return {
    id: newId(),
    label,
    kind,
    expectedShotCount: kind === 'counting' && shotCount > 0 ? shotCount : null,
    reportedSum: null,
    reportedInnerTens: null,
    shots: Array.from({ length: shotCount }, () => createShot()),
  };
}

export function createEmptyScorecard(): ScorecardResult {
  return {
    vendor: 'unknown',
    metadata: {
      shooterName: '',
      date: '',
      eventType: 'unknown',
      eventName: '',
      organizer: '',
      shooterClass: '',
      program: '',
      distanceMeters: null,
      position: 'unknown',
    },
    series: [createSeries('counting', 'Serie 1', 5)],
    reportedTotal: null,
    reportedInnerTens: null,
    source: { kind: 'manual', label: 'Manuell registrering', note: '', model: null },
  };
}
