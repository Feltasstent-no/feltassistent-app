import { normalizeAiResponse, parseAnalyzeEnvelope } from './ai-contract';
import { summarizeCompleteness } from './result-completeness';
import type { ScorecardResult } from './types';
import { validateScorecard } from './validation';

/*
 * AI-Resultatimport (instruction v3). All fixtures are SYNTHETIC reference readings built
 * from the project owner's description; they are not real results and contain no real people.
 * No AI calls are made.
 */

type TestCase = { name: string; run: () => void };
const cases: TestCase[] = [];
const test = (name: string, run: () => void) => cases.push({ name, run });

function eq(actual: unknown, expected: unknown, label = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label} forventet ${e}, fikk ${a}`);
}
function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

type RawShot = { notation: string; shotNumber?: number | null };
const shot = (s: string | RawShot) => {
  const x = typeof s === 'string' ? { notation: s } : s;
  return { notation: x.notation, direction: null, directionUncertain: false, confidence: 0.95, uncertain: false, shotNumber: x.shotNumber ?? null };
};
const series = (label: string, o: { sum: number | null; inner?: number | null; count?: number | null; shots?: (string | RawShot)[]; n?: number }) => ({
  label,
  kind: 'counting',
  expectedShotCount: o.count ?? (o.shots ? o.shots.length : null),
  reportedSum: o.sum,
  reportedInnerTens: o.inner ?? null,
  positionText: null,
  targetBox: null,
  seriesNumber: o.n ?? null,
  aggregateOnly: !o.shots,
  shots: (o.shots ?? []).map(shot),
});
const panel = (p: Record<string, unknown>) => ({
  shooterName: null, club: null, shooterClass: null, lane: null, targetNumber: null, seriesProgram: null,
  visibleSeriesLabel: null, visibleTotal: null, visibleInnerTens: null, accumulatedTotal: null,
  accumulatedInnerTens: null, completeness: 'unknown', panelBox: null, uncertain: false,
  series: [], reportedTotal: null, reportedInnerTens: null,
  ...p,
});
const reading = (sourceType: string, sourceId: string, vendor: string, panels: unknown[], over: Record<string, unknown> = {}) => ({
  schemaVersion: 3,
  vendor,
  sourceType,
  sourceId,
  sourceUncertain: false,
  metadata: { shooterName: null, date: null, eventType: null, eventName: null, organizer: null, shooterClass: null, program: null, distanceMeters: 15, position: null },
  details: { eventDate: null, eventNameDate: null, printedAt: null, classField: null, relayOrLane: null, targetDefinition: 'NO-DFS 15m Rifle', suggestedEventType: null, suggestionReason: null },
  panels,
  warnings: [],
  ...over,
});

/** Ten shots with the given sum and inner tens, as a W5 panel could show them. */
function tenShots(sum: number, inner: number): string[] {
  const out: string[] = [];
  let nines = 100 - sum;
  for (let i = 0; i < 10; i++) {
    if (nines > 0) {
      out.push('9.6');
      nines--;
    } else if (out.filter((s) => s.startsWith('*')).length < inner) out.push('*10.6');
    else out.push('10.2');
  }
  return out;
}

// --- A: Megalink monitor ---
const FIXTURE_A = reading('monitor', 'megalink_monitor', 'megalink', [
  panel({
    targetNumber: 2, shooterClass: 'Klasse 2', completeness: 'partial_shots', reportedTotal: 341,
    accumulatedTotal: 341, visibleTotal: 97,
    series: [
      series('Serie 1', { sum: 50, count: 5, n: 1 }),
      series('Serie 2', { sum: 48, count: 5, n: 2 }),
      series('Serie 3', { sum: 50, count: 5, n: 3 }),
      series('Serie 4', { sum: 96, count: 10, n: 4 }),
      series('Serie 5', { sum: 97, inner: 0, n: 5, shots: ['X.4', 'X.1', 'X.1', 'X.3', '9.8', '9.1', '9.7', 'X.2', 'X.4', 'X.3'] }),
    ],
  }),
], { warnings: ['15-skudd 148 og 25-skudd 244 vises som delsummer.'] });

// --- B: Megalink Live, two panels ---
const FIXTURE_B = reading('live', 'megalink_live', 'megalink', [
  panel({
    targetNumber: 3, shooterClass: 'J', seriesProgram: '6K+4L', completeness: 'in_progress',
    visibleTotal: 95, visibleInnerTens: 2, accumulatedTotal: 242, accumulatedInnerTens: 8, reportedTotal: 242, reportedInnerTens: 8,
    panelBox: { x: 0, y: 0, width: 0.5, height: 1, uncertain: false },
    series: [
      series('Serie 1', { sum: 49, count: 5 }), series('Serie 2', { sum: 49, count: 5 }), series('Serie 3', { sum: 49, count: 5 }),
      series('Serie 4', { sum: 95, inner: 2, shots: ['10.4', '9.4', '*10.5', '9.9', '*10.6', '9.4', '9.2', '10.3', '9.9', '10.4'] }),
      series('Serie 5', { sum: 0 }), series('Serie 6', { sum: 0 }),
    ],
  }),
  panel({
    targetNumber: 5, shooterClass: '4', seriesProgram: '3S+3K+4L', completeness: 'in_progress',
    visibleTotal: 97, visibleInnerTens: 4, accumulatedTotal: 242, accumulatedInnerTens: 8, reportedTotal: 242, reportedInnerTens: 8,
    panelBox: { x: 0.5, y: 0, width: 0.5, height: 1, uncertain: false },
    series: [
      series('Serie 1', { sum: 50, count: 5 }), series('Serie 2', { sum: 46, count: 5 }), series('Serie 3', { sum: 49, count: 5 }),
      series('Serie 4', { sum: 97, inner: 4, shots: ['8.7', '9.6', '*10.5', '*10.5', '10.4', '*10.5', '10.2', '*10.5', '10.3', '10.4'] }),
      series('Serie 5', { sum: 0 }), series('Serie 6', { sum: 0 }),
    ],
  }),
]);

// --- C: Kongsberg monitor, shots 21–25 ---
const FIXTURE_C = reading('monitor', 'kongsberg_monitor', 'kongsberg', [
  panel({
    targetNumber: 3, completeness: 'partial_shots', accumulatedTotal: 246, visibleTotal: 49, visibleInnerTens: 1,
    series: [
      series('Serie 5', {
        sum: 49, inner: 1, n: 5,
        shots: [
          { notation: '9.9', shotNumber: 21 }, { notation: 'X.2', shotNumber: 22 }, { notation: 'X.4', shotNumber: 23 },
          { notation: '*.7', shotNumber: 24 }, { notation: 'X.3', shotNumber: 25 },
        ],
      }),
    ],
  }),
], { warnings: ['SUM 246 er feltet SUM; TOT og S-10 er egne felt.'] });

// --- D: W5, eight panels ---
const W5: [number, string, number, number, number, number][] = [
  [1, 'V55', 98, 3, 339, 11], [2, '4', 98, 5, 334, 9], [3, '4', 99, 3, 330, 10], [4, 'SK1', 98, 3, 344, 11],
  [5, 'V75', 98, 3, 346, 13], [6, 'J', 99, 4, 334, 10], [7, 'EJ', 99, 5, 339, 11], [8, 'EJ', 100, 3, 325, 6],
];
const FIXTURE_D = reading('live', 'kongsberg_w5_live', 'kongsberg', W5.map(([skive, klasse, sum, inner, acc, accInner], i) =>
  panel({
    targetNumber: skive, shooterClass: klasse, completeness: 'in_progress', visibleSeriesLabel: 'Omgang',
    visibleTotal: sum, visibleInnerTens: inner, accumulatedTotal: acc, accumulatedInnerTens: accInner,
    panelBox: { x: (i % 4) * 0.25, y: i < 4 ? 0 : 0.5, width: 0.25, height: 0.5, uncertain: false },
    series: [series('Omgang', { sum, inner, shots: tenShots(sum, inner) })],
  }),
));

function load(raw: unknown): { panels: ScorecardResult[]; warnings: string[] } {
  const n = normalizeAiResponse(raw, 'test-model');
  if (!n.ok) throw new Error(n.errors.join('; '));
  return { panels: n.panels, warnings: n.readerWarnings };
}

// --- 15.1 Source detection ---
test('15.1 kilde: type og id leses fra samme svar; ukjent kilde markeres usikker', () => {
  eq(load(FIXTURE_A).panels[0].sourceDetection, { type: 'monitor', id: 'megalink_monitor', uncertain: false });
  eq(load(FIXTURE_D).panels[0].sourceDetection?.id, 'kongsberg_w5_live');
  const unknown = load(reading('weird', 'nope', 'acme', [panel({ series: [series('S', { sum: 10, shots: ['10'] })] })])).panels[0];
  eq([unknown.vendor, unknown.sourceDetection], ['unknown', { type: 'unknown', id: 'unknown', uncertain: true }]);
});
test('15.1 eldre avlesninger (v1/v2) gir ett panel uten kildeinfo', () => {
  const v1 = normalizeAiResponse({
    schemaVersion: 1, vendor: 'megalink', metadata: {}, reportedTotal: 10, reportedInnerTens: 0, warnings: [],
    series: [{ label: 'S', kind: 'counting', expectedShotCount: 1, reportedSum: 10, reportedInnerTens: 0, shots: [{ notation: 'X.4' }] }],
  }, null);
  assert(v1.ok && v1.panels.length === 1 && v1.result.sourceDetection === undefined, JSON.stringify(v1));
});
test('15.1 notasjon: X.4 er vanlig tier, *.7 og *10.5 er innertier (aldri fra desimal)', () => {
  const v = validateScorecard(load(FIXTURE_C).panels[0]);
  eq([v.countingTotal, v.countingInnerTens], [49, 1]);
  const b = validateScorecard(load(FIXTURE_B).panels[0]);
  eq([b.series[3].computedSum, b.series[3].computedInnerTens], [95, 2]);
});

// --- 15.2 Panels ---
test('15.2 B: to paneler beholdes som kandidater med skive, klasse, utsnitt og akkumulert sum', () => {
  const { panels } = load(FIXTURE_B);
  eq(panels.map((p) => [p.panel?.targetNumber, p.metadata.shooterClass, p.panel?.seriesProgram, p.panel?.accumulatedTotal]), [
    [3, 'J', '6K+4L', 242], [5, '4', '3S+3K+4L', 242],
  ]);
  assert(panels.every((p) => p.panel?.region !== null), 'utsnitt');
  eq(panels.map((p) => p.panel?.index), [0, 1]);
});
test('15.2 D: åtte W5-paneler med omgang og total; SK1 vises uten korrigering', () => {
  const { panels } = load(FIXTURE_D);
  eq(panels.length, 8);
  eq(panels.map((p) => `${p.panel?.targetNumber}:${p.metadata.shooterClass}:${p.panel?.visibleTotal}/${p.panel?.visibleInnerTens}:${p.panel?.accumulatedTotal}/${p.panel?.accumulatedInnerTens}`), [
    '1:V55:98/3:339/11', '2:4:98/5:334/9', '3:4:99/3:330/10', '4:SK1:98/3:344/11',
    '5:V75:98/3:346/13', '6:J:99/4:334/10', '7:EJ:99/5:339/11', '8:EJ:100/3:325/6',
  ]);
  for (const p of panels) {
    const v = validateScorecard(p);
    eq([v.countingTotal, v.countingInnerTens, v.status === 'errors'], [p.panel?.visibleTotal, p.panel?.visibleInnerTens, false], `skive ${p.panel?.targetNumber}`);
  }
});
test('15.2 for mange paneler avkortes med advarsel', () => {
  const many = Array.from({ length: 30 }, () => panel({ series: [series('S', { sum: 10, shots: ['10'] })] }));
  const r = load(reading('live', 'megalink_live', 'megalink', many));
  assert(r.panels.length === 24 && r.warnings.some((w) => w.includes('24')), 'tak');
});
test('15.2 ingen paneler eller ødelagt panel avvises', () => {
  assert(!normalizeAiResponse(reading('live', 'megalink_live', 'megalink', []), null).ok, 'tom');
  assert(!normalizeAiResponse(reading('live', 'megalink_live', 'megalink', ['x']), null).ok, 'ugyldig');
});

// --- 15.3 Partial results ---
test('15.3 A: 35 konkurranseskudd, enkeltskudd for 10 av 35; total 341 uten konstruerte skudd', () => {
  const p = load(FIXTURE_A).panels[0];
  const v = validateScorecard(p);
  eq([v.countingTotal, v.countingShotCount, v.aggregateSeriesCount, v.aggregateShotCount], [341, 10, 4, 25]);
  eq(p.series.map((s) => s.shots.length), [0, 0, 0, 0, 10]);
  assert(!v.issues.some((i) => i.severity === 'error'), JSON.stringify(v.issues));
  assert(v.issues.filter((i) => i.code === 'series_aggregate_only').length === 4, 'fire sumserier');
  eq(summarizeCompleteness(p, v).lines[0], '35 konkurranseskudd registrert. Individuelle skudd tilgjengelig for 10 av 35.');
  eq([p.metadata.date, p.metadata.eventName], ['', ''], 'ingen oppdiktet dato/stevne');
});
test('15.3 B: fremtidige 0-serier er ikke bom og utelates; sum 242/8 stemmer', () => {
  const { panels, warnings } = load(FIXTURE_B);
  eq(panels[0].series.map((s) => s.label), ['Serie 1', 'Serie 2', 'Serie 3', 'Serie 4']);
  assert(warnings.some((w) => w.includes('ikke bom')), 'advarsel');
  const v = validateScorecard(panels[0]);
  eq([v.countingTotal, v.status === 'errors'], [242, false]);
  eq(summarizeCompleteness(panels[0], v).lines, [
    '25 konkurranseskudd registrert. Individuelle skudd tilgjengelig for 10 av 25.',
    'Resultatet ser ut til å være under skyting. Senere serier mangler.',
  ]);
});
test('15.3 C: skudd 21–25 beholdes; SUM 246 er akkumulert og blandes ikke med serien', () => {
  const p = load(FIXTURE_C).panels[0];
  eq(p.series[0].shots.map((s) => s.shotNumber), [21, 22, 23, 24, 25]);
  eq([p.reportedTotal, p.panel?.accumulatedTotal], [null, 246]);
  const v = validateScorecard(p);
  eq([v.countingShotCount, v.countingTotal, v.countingInnerTens], [5, 49, 1]);
  const s = summarizeCompleteness(p, v);
  assert(s.startsMidway && s.lines.some((l) => l.includes('nummer 21')) && s.lines.some((l) => l.includes('246')), JSON.stringify(s.lines));
});
test('15.3 sumserie uten antall skudd gir ukjent antall, ikke 0', () => {
  const p = load(reading('monitor', 'megalink_monitor', 'megalink', [panel({ series: [series('S1', { sum: 48 }), series('S2', { sum: 10, shots: ['10'] })] })])).panels[0];
  const v = validateScorecard(p);
  eq([v.aggregateShotCount, summarizeCompleteness(p, v).competitionShots], [null, null]);
});
test('15.3 tom serie uten sum er fortsatt en feil', () => {
  const p = load(reading('monitor', 'megalink_monitor', 'megalink', [panel({ series: [series('S1', { sum: null })] })])).panels[0];
  assert(validateScorecard(p).issues.some((i) => i.code === 'series_empty' && i.severity === 'error'), 'feil');
});

// --- Envelope ---
test('konvolutt: v3 gir paneler, result er første panel', () => {
  const env = parseAnalyzeEnvelope({ result: FIXTURE_B, usage: { model: 'm' }, promptVersion: 'v3' });
  assert(env.ok && env.panels.length === 2 && env.result === env.panels[0] && env.promptVersion === 'v3', JSON.stringify(env));
});

let failed = 0;
for (const c of cases) {
  try {
    c.run();
    console.log(`PASS ${c.name}`);
  } catch (e) {
    failed += 1;
    console.log(`FAIL ${c.name}: ${(e as Error).message}`);
  }
}
console.log(`${cases.length - failed}/${cases.length} bestått`);
if (failed > 0) process.exit(1);
