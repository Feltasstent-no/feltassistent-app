import { readFileSync } from 'node:fs';
import { createEmptyScorecard, createSeries, createShot } from './factory';
import { buildHistoryView, classLabel, relevantNotes } from './history-view';
import { programSnapshot } from './import-payload';
import { applySetupSuggestion, classifyScorecard, displayName, initialClassification, overviewSections, unambiguousSuggestion, type ClassificationInput, type SetupSuggestion } from './program';
import type { ScorecardResult, ScorecardSeries } from './types';

/*
 * Saved results in history: rebuilt from stored data only (no reading, no AI), with
 * program names, class labels, relevant notes and the import preselection rules.
 */

type TestCase = { name: string; run: () => void };
const cases: TestCase[] = [];
const test = (name: string, run: () => void) => cases.push({ name, run });

function eq(actual: unknown, expected: unknown, label = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label} forventet ${e}, fikk ${a}`);
}

function shotsFor(count: number, sum: number, inner: number): string[] {
  const points = Array.from({ length: count }, () => 10);
  let deficit = count * 10 - sum;
  for (let i = count - 1; deficit > 0; i = i === 0 ? count - 1 : i - 1) {
    points[i] -= 1;
    deficit -= 1;
  }
  let left = inner;
  return points.map((p) => {
    if (p === 10 && left > 0) {
      left -= 1;
      return '*.5';
    }
    return p === 10 ? 'X.2' : `${p}.5`;
  });
}

function series(label: string, count: number, sum: number, inner: number, crop = true): ScorecardSeries {
  return {
    ...createSeries('counting', label),
    expectedShotCount: count,
    reportedSum: sum,
    reportedInnerTens: inner,
    targetRegion: crop ? { x: 0.1, y: 0.2, w: 0.2, h: 0.2, uncertain: false } : null,
    shots: shotsFor(count, sum, inner).map((n) => createShot(n)),
  };
}

/** Same shape as the Ørsta import in DEV: 3 × 5, grunnlag 10, omgang 10 = 348/17. */
function orsta(): ScorecardResult {
  const base = createEmptyScorecard();
  return {
    ...base,
    vendor: 'kongsberg',
    metadata: { ...base.metadata, date: '2026-11-20', distanceMeters: 15, shooterClass: 'Klasse 2' },
    series: [series('1. serie', 5, 50, 3), series('2. serie', 5, 50, 3), series('3. serie', 5, 49, 2), series('10-skudd', 10, 99, 4, false), series('Omgang', 10, 100, 5)],
    reportedTotal: 348,
    reportedInnerTens: 17,
  };
}

const KL2: ClassificationInput = { programId: '15m-alt1@2027', classKey: 'klasse_2', scope: 'complete', distanceM: 15, extras: [], overrides: {} };

/** What the database returns: JSON written at import time, read back as plain data. */
function stored(card: ScorecardResult, classification: ClassificationInput, issues: string[] = []) {
  const snap = programSnapshot(classifyScorecard(card, classification), classification, 15);
  const json = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
  return { program_id: classification.programId, program_snapshot: json({ ...snap, issues: [...snap.issues, ...issues] }), confirmed_result: json(card), classification: json(classification) };
}

test('lagret Ørsta-resultat gir 348/17 og delresultater med omgang', () => {
  const v = buildHistoryView(stored(orsta(), KL2));
  eq(v.main, { label: '35-skudd', sum: 348, innerTens: 17, shots: 35 }, 'hoved');
  eq(v.subresults.map((s) => `${s.label} ${s.sum}/${s.innerTens}`), ['15-skudd 149/8', '10-skudd (grunnlag) 99/4', '25-skudd 248/12', 'Omgang 100/5'], 'delresultater');
});

test('skivene bygges fra lagrede skudd, uten ny avlesning', () => {
  const card = orsta();
  const v = buildHistoryView(stored(card, KL2));
  if (!v.targets) throw new Error('mangler skiver');
  eq(v.targets.result.series.map((s) => s.shots.map((x) => x.notation)), card.series.map((s) => s.shots.map((x) => x.notation)), 'skudd');
  eq(v.targets.classified.main.sum, 348, 'sum');
});

test('serienavn følger programmet', () => {
  const v = buildHistoryView(stored(orsta(), KL2));
  const c = v.targets!.classified;
  eq(c.series.map((s) => displayName(s, c)), ['1. serie', '2. serie', '3. serie', 'Grunnlag', 'Omgang']);
});

test('navigasjon mellom serier går i skyterekkefølge og rundt', () => {
  const c = buildHistoryView(stored(orsta(), KL2)).targets!.classified;
  const order = overviewSections(c).flatMap((s) => s.items.map((i) => i.seriesId));
  eq(order, c.series.map((s) => s.seriesId), 'rekkefølge');
  eq(order[(order.length - 1 + 1) % order.length], order[0], 'neste etter siste');
  eq(order[(0 - 1 + order.length) % order.length], order[order.length - 1], 'forrige før første');
});

test('klassenavn vises lesbart', () => {
  eq(buildHistoryView(stored(orsta(), KL2)).classLabel, 'Klasse 2');
  eq(classLabel('veteran_55', null), 'Veteran 55');
  eq(classLabel(null, null), null);
});

test('HK416-merknad skjules for Klasse 2 og vises for HK416', () => {
  const note = 'HK416 står ikke i innendørstabellen og har ingen offisiell innendørsvariant.';
  const v = buildHistoryView(stored(orsta(), KL2));
  eq(v.ruleNotes.some((n) => n.includes('HK416')), false, 'klasse 2');
  eq(relevantNotes([note, 'Generell'], 'hk416_alle'), [note, 'Generell'], 'hk416');
  eq(relevantNotes([note, 'Generell'], 'klasse_2'), ['Generell'], 'filtrert');
});

test('ekte valideringsadvarsler beholdes synlige', () => {
  const v = buildHistoryView(stored(orsta(), KL2, ['Summen på lappen stemmer ikke med skuddene.']));
  eq(v.warnings, ['Summen på lappen stemmer ikke med skuddene.']);
});

test('originalutsnitt brukes bare der det er lagret', () => {
  const card = orsta();
  const v = buildHistoryView(stored(card, KL2));
  eq(Object.keys(v.targets!.crops), [0, 1, 2, 4].map((i) => card.series[i].id), 'utsnitt');
  eq(v.targets!.crops[card.series[3].id], undefined, 'ingen konstruert');
});

test('uten lagret klassifisering vises hovedresultatet, men ingen gjettede skiver', () => {
  const s = stored(orsta(), KL2);
  const v = buildHistoryView({ ...s, classification: null });
  eq([v.targets, v.main?.sum], [null, 348]);
  eq(buildHistoryView({ program_id: null, program_snapshot: null, confirmed_result: null, classification: null }).main, null, 'tom');
});

test('historikkvisningen gjør ingen AI-kall', () => {
  const files = [
    'src/lib/scorecard/history-view.ts',
    'src/components/scorecard-import/useSessionImport.ts',
    'src/components/scorecard-import/SessionImportResult.tsx',
    'src/components/scorecard-import/SessionImportTargets.tsx',
    'src/components/scorecard-import/SessionImportTechnical.tsx',
  ];
  for (const f of files) {
    const src = readFileSync(f, 'utf8');
    for (const banned of ['ai-client', 'scorecard-ai', 'functions.invoke', 'readScorecard', '/functions/v1']) {
      if (src.includes(banned)) throw new Error(`${f} inneholder ${banned}`);
    }
  }
});

const suggestion = (over: Partial<SetupSuggestion> = {}): SetupSuggestion => ({
  programId: '15m-alt1@2027',
  scope: 'complete',
  extras: [],
  classKey: 'klasse_2',
  distanceM: 15,
  reasons: ['seriestørrelser', 'klassefeltet i kilden', 'avstand 15 m avlest'],
  warnings: [],
  missing: [],
  score: 0,
  ...over,
});

test('importflyt: entydig forslag forhåndsvelges, usikre gjør det ikke', () => {
  eq(unambiguousSuggestion([suggestion()])?.programId, '15m-alt1@2027', 'entydig');
  eq(unambiguousSuggestion([suggestion(), suggestion({ programId: '15m-alt2@2027' })]), null, 'flere');
  eq(unambiguousSuggestion([suggestion({ warnings: ['Serie 1: stillingen avviker'] })]), null, 'advarsel');
  eq(unambiguousSuggestion([suggestion({ missing: ['positions'] })]), null, 'manglende stillinger');
  eq(unambiguousSuggestion([suggestion({ classKey: null })]), null, 'uten klasse');
  eq(unambiguousSuggestion([suggestion({ reasons: ['mulig Ola Five – bekreft'] })]), null, 'må bekreftes');
  eq(unambiguousSuggestion([]), null, 'ingen');
});

test('importflyt: forhåndsvalg setter program, klasse og avstand, men beholder rollene', () => {
  const c = applySetupSuggestion({ ...initialClassification, overrides: { a: { role: 'sighter' } } }, suggestion());
  eq([c.programId, c.classKey, c.distanceM, c.scope, c.overrides], ['15m-alt1@2027', 'klasse_2', 15, 'complete', { a: { role: 'sighter' } }]);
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
