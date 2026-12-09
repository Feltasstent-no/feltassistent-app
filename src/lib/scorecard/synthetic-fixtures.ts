import { createShot, newId } from './factory';
import type { ScorecardResult, ScorecardSeries, ScorecardVendor, ShotDirection } from './types';

/**
 * SYNTETISKE testdata. Kun totalsum og antall innertiere er kjent fra de ekte
 * gravlappene (for Ørskog også serieoppsettet, bekreftet av prosjekteier).
 * Enkeltskudd, desimaler og retninger er konstruert og er IKKE avlest fra noen gravlapp.
 */

type NotationStyle = 'megalink' | 'kongsberg';

interface SeriesPlan {
  label: string;
  shots: number;
  sum: number;
  innerTens: number;
  positionText?: string;
}

const INNER_DIGITS = [7, 9, 5, 8, 6];
const TEN_DIGITS = [4, 1, 3, 0, 2];
const LOW_DIGITS = [9, 6, 3, 8, 5];
const DIRECTIONS: ShotDirection[] = ['N', 'E', 'SW', 'NW', 'S', 'NE', 'W', 'SE'];

function buildPoints(shots: number, sum: number): number[] {
  const points = Array.from({ length: shots }, () => 10);
  let deficit = shots * 10 - sum;
  let i = shots - 1;
  while (deficit > 0) {
    points[i] -= 1;
    deficit -= 1;
    i = i === 0 ? shots - 1 : i - 1;
  }
  return points;
}

function buildSeries(plan: SeriesPlan, style: NotationStyle, seed: number): ScorecardSeries {
  const points = buildPoints(plan.shots, plan.sum);
  const tens = points.filter((p) => p === 10).length;
  if (plan.innerTens > tens) throw new Error(`Syntetisk serie ${plan.label}: for mange innertiere.`);

  let innerLeft = plan.innerTens;
  const notations = points.map((p, i) => {
    const k = (i + seed) % 5;
    if (p === 10 && innerLeft > 0) {
      innerLeft -= 1;
      return style === 'megalink' ? `*.${INNER_DIGITS[k]}` : `*10.${INNER_DIGITS[k]}`;
    }
    if (p === 10) return style === 'megalink' ? `X.${TEN_DIGITS[k]}` : `10.${TEN_DIGITS[k]}`;
    return `${p}.${LOW_DIGITS[k]}`;
  });

  const offset = seed % notations.length;
  const ordered = [...notations.slice(offset), ...notations.slice(0, offset)];

  return {
    id: newId(),
    label: plan.label,
    kind: 'counting',
    expectedShotCount: plan.shots,
    reportedSum: plan.sum,
    reportedInnerTens: plan.innerTens,
    ...(plan.positionText ? { positionText: plan.positionText } : {}),
    shots: ordered.map((n, i) => ({
      ...createShot(n),
      direction: n.startsWith('*') ? 'C' : DIRECTIONS[(i + seed) % DIRECTIONS.length],
    })),
  };
}

function buildSighters(notations: string[]): ScorecardSeries {
  return {
    id: newId(),
    label: 'Prøveskudd',
    kind: 'sighter',
    expectedShotCount: null,
    reportedSum: null,
    reportedInnerTens: null,
    shots: notations.map((n) => createShot(n)),
  };
}

interface FixtureSpec {
  vendor: ScorecardVendor;
  style: NotationStyle;
  eventName: string;
  program: string;
  shooterClass: string;
  distanceMeters: number | null;
  sighters: string[];
  plans: SeriesPlan[];
  total: number;
  innerTens: number;
}

function buildFixture(spec: FixtureSpec, label: string): ScorecardResult {
  return {
    vendor: spec.vendor,
    metadata: {
      shooterName: '',
      date: '',
      eventType: 'competition',
      eventName: spec.eventName,
      organizer: '',
      shooterClass: spec.shooterClass,
      program: spec.program,
      distanceMeters: spec.distanceMeters,
      position: 'unknown',
    },
    series: [buildSighters(spec.sighters), ...spec.plans.map((p, i) => buildSeries(p, spec.style, i + 1))],
    reportedTotal: spec.total,
    reportedInnerTens: spec.innerTens,
    source: {
      kind: 'synthetic',
      label,
      note: 'Syntetiske testdata. Kun totalsum og innertiere stammer fra den ekte gravlappen. Serieoppsett og enkeltskudd er konstruert.',
      model: null,
    },
  };
}

const SUNNYLVEN: FixtureSpec = {
  vendor: 'megalink',
  style: 'megalink',
  eventName: 'Sunnylven (syntetisk)',
  program: 'DFS 15 m',
  shooterClass: '',
  distanceMeters: 15,
  // 10 separate sighter shots as on the real card; their values are constructed.
  sighters: ['9.7', 'X.2', '9.4', '*.6', 'X.1', '9.8', 'X.5', '*.3', '9.9', 'X.0'],
  plans: [
    { label: 'Serie 1', shots: 5, sum: 49, innerTens: 2 },
    { label: 'Serie 2', shots: 5, sum: 48, innerTens: 1 },
    { label: 'Serie 3', shots: 5, sum: 50, innerTens: 3 },
    { label: 'Serie 4', shots: 10, sum: 97, innerTens: 1 },
    { label: 'Serie 5', shots: 10, sum: 97, innerTens: 2 },
  ],
  total: 341,
  innerTens: 9,
};

const ORSKOG: FixtureSpec = {
  vendor: 'megalink',
  style: 'megalink',
  eventName: 'Ørskog (syntetisk)',
  program: 'DFS 15 m',
  shooterClass: '',
  distanceMeters: 15,
  sighters: ['X.1', '*.6', '9.8'],
  // Series layout as confirmed by the owner from the real card; the individual shots are constructed.
  plans: [
    { label: 'Liggende', positionText: 'Liggende', shots: 5, sum: 49, innerTens: 0 },
    { label: 'Kne', positionText: 'Kne', shots: 5, sum: 50, innerTens: 2 },
    { label: 'Liggende', positionText: 'Liggende', shots: 5, sum: 50, innerTens: 4 },
    { label: '6K+4L', positionText: '6K+4L', shots: 10, sum: 96, innerTens: 3 },
    { label: 'Omgang', positionText: 'Liggende', shots: 10, sum: 99, innerTens: 6 },
    { label: 'Liggende', positionText: 'Liggende', shots: 5, sum: 50, innerTens: 2 },
  ],
  total: 394,
  innerTens: 17,
};

const HAUSTTREFFEN: FixtureSpec = {
  vendor: 'kongsberg',
  style: 'kongsberg',
  eventName: 'Hausttreffen (syntetisk)',
  program: 'DFS',
  shooterClass: '2',
  distanceMeters: null,
  sighters: ['9.4', '10.3'],
  plans: [
    { label: 'Serie 1', shots: 5, sum: 50, innerTens: 2 },
    { label: 'Serie 2', shots: 5, sum: 49, innerTens: 2 },
    { label: 'Serie 3', shots: 5, sum: 48, innerTens: 1 },
    { label: 'Serie 4', shots: 10, sum: 97, innerTens: 2 },
    { label: 'Omgang', shots: 10, sum: 99, innerTens: 3 },
  ],
  total: 343,
  innerTens: 10,
};

function buildErrorFixture(): ScorecardResult {
  const base = buildFixture(SUNNYLVEN, 'Syntetisk feiltest');
  const [sighters, s1, s2, ...rest] = base.series;
  return {
    ...base,
    metadata: { ...base.metadata, eventName: 'Feiltest (syntetisk)' },
    series: [sighters, { ...s1, shots: s1.shots.slice(0, 4) }, { ...s2, reportedSum: 47 }, ...rest],
    source: {
      ...base.source,
      note: 'Syntetiske testdata med bevisste feil: ett manglende skudd i serie 1 og feil seriesum i serie 2.',
    },
  };
}

export interface SyntheticFixture {
  key: string;
  title: string;
  description: string;
  knownTotal: number;
  knownInnerTens: number;
  build: () => ScorecardResult;
}

export const SYNTHETIC_FIXTURES: SyntheticFixture[] = [
  {
    key: 'megalink-sunnylven',
    title: 'Megalink Sunnylven',
    description: '341 poeng / 9 innertiere',
    knownTotal: 341,
    knownInnerTens: 9,
    build: () => buildFixture(SUNNYLVEN, 'Syntetisk: Megalink Sunnylven'),
  },
  {
    key: 'megalink-orskog',
    title: 'Megalink Ørskog',
    description: '394 poeng / 17 innertiere',
    knownTotal: 394,
    knownInnerTens: 17,
    build: () => buildFixture(ORSKOG, 'Syntetisk: Megalink Ørskog'),
  },
  {
    key: 'kongsberg-hausttreffen',
    title: 'Kongsberg Hausttreffen',
    description: '343 poeng / 10 innertiere',
    knownTotal: 343,
    knownInnerTens: 10,
    build: () => buildFixture(HAUSTTREFFEN, 'Syntetisk: Kongsberg Hausttreffen'),
  },
  {
    key: 'error-case',
    title: 'Feiltest',
    description: 'Manglende skudd og feil seriesum',
    knownTotal: 341,
    knownInnerTens: 9,
    build: buildErrorFixture,
  },
];
