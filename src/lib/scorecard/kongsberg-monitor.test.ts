import { consolidate, type ImageObservation } from './consolidation';
import { createEmptyScorecard, createSeries, createShot } from './factory';
import { compareShooterNames } from './name-match';
import { classifyScorecard, innerText, type ClassificationInput } from './program';
import { cropsFromResult } from './lab-session';
import { programCompleteness, summarizeCompleteness } from './result-completeness';
import { normalizeReading, placeKongsbergChain } from './source-normalization';
import { validateScorecard } from './validation';
import type { ScorecardResult, ScorecardSeries } from './types';

/*
 * Kongsberg monitor reference (five photos, IMG_4172–4177). Shaped exactly like the stored v3
 * readings of the owner's import: one visible series per image with local shot numbers 1–n, generic
 * names ("Serie 1", "S-10"), S-10/SUM as visibleTotal, TOT as accumulatedTotal, status in_progress.
 * No AI calls, no network.
 */

type TestCase = { name: string; run: () => void };
const cases: TestCase[] = [];
const test = (name: string, run: TestCase['run']) => cases.push({ name, run });

function eq(actual: unknown, expected: unknown, label = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label} forventet ${e}, fikk ${a}`);
}
function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

const REGION = (k: number) => ({ x: 0.05 * k, y: 0.2, w: 0.5, h: 0.4, uncertain: false });

function image(k: number, label: string, reportedSum: number | null, visible: number, tot: number, shots: string[], name = 'Testar Fjøsbakk'): ScorecardResult {
  const base = createEmptyScorecard();
  const series: ScorecardSeries = {
    ...createSeries('counting', label),
    reportedSum,
    reportedInnerTens: null,
    expectedShotCount: null,
    targetRegion: REGION(k),
    shots: shots.map((s, i) => ({ ...createShot(s), shotNumber: i + 1 })),
  };
  return {
    ...base,
    vendor: 'kongsberg',
    metadata: { ...base.metadata, shooterName: name },
    series: [series],
    reportedTotal: null,
    reportedInnerTens: null,
    sourceDetection: { type: 'monitor', id: 'kongsberg_monitor', uncertain: false },
    panel: {
      index: 0, shooterName: name, club: null, shooterClass: null, lane: null, targetNumber: k % 2 === 1 && k > 1 ? 3 : null, seriesProgram: null,
      visibleSeriesLabel: null, visibleTotal: visible, visibleInnerTens: null, accumulatedTotal: tot, accumulatedInnerTens: null, region: null, uncertain: false,
    },
    completeness: 'in_progress',
  };
}

const S1 = ['*.7', '*.6', 'X.3', 'X.4', '*.5'];
const S2 = ['X.1', 'X.1', 'X.1', 'X.3', '9.7'];
const S3 = ['*.8', '9.9', 'X.3', 'X.2', '9.9'];
const S4 = ['X.2', '9.7', '9.9', '9.0', '*.7', 'X.3', '*.5', '*.5', '*.5', 'X.2'];
const S5 = ['*.6', 'X.0', 'X.3', 'X.0', 'X.0', 'X.1', 'X.1', 'X.3', '*.5', '9.9'];

const IMAGES = [
  image(1, 'Serie 1', null, 50, 50, S1),
  image(2, 'S-10', 49, 49, 99, S2),
  image(3, 'Serie 1', 48, 48, 147, S3, 'Testar Fjosbakk'),
  image(4, 'Serie 1', 97, 97, 244, S4),
  image(5, 'S-10', 99, 99, 343, S5, 'Testar Fjosbakk'),
];

const obs = (order: number, result: ScorecardResult): ImageObservation => ({ imageId: `img-${order}`, imageOrder: order, result });
const all = IMAGES.map((r, i) => obs(i + 1, r));
const PROGRAM: ClassificationInput = { programId: '15m-alt1@2027', classKey: 'klasse_2', scope: 'complete', distanceM: 15, extras: [], overrides: {} };

function run(observations: ImageObservation[]) {
  const c = consolidate(observations);
  return { c, classified: classifyScorecard(c.result, PROGRAM) };
}
const fingerprint = (observations: ImageObservation[]) => {
  const { c, classified } = run(observations);
  return JSON.stringify({
    series: c.result.series.map((s) => [s.seriesNumber, s.reportedSum, s.shots.map((x) => x.notation).join(' ')]),
    main: [classified.main.sum, innerText(classified.main), classified.main.shots],
    conflicts: c.conflicts.length,
  });
};

test('kjede: bildene plasseres entydig som serie 1–5 ut fra TOT og seriesum', () => {
  eq(placeKongsbergChain(IMAGES), [[1], [2], [3], [4], [5]]);
  eq(placeKongsbergChain([...IMAGES].reverse()), [[5], [4], [3], [2], [1]]);
});

test('normalisering: originalnavn, lokale skuddnummer og notasjon bevares', () => {
  const n = normalizeReading(IMAGES[1], null, [2]).result;
  const s = n.series[0];
  eq([s.label, s.seriesNumber, s.reportedSum], ['Serie 2 · S-10', 2, 49]);
  eq(s.shots.map((x) => [x.notation, x.shotNumber]), S2.map((v, i) => [v, i + 1]));
  eq([n.reportedTotal, n.panel?.accumulatedTotal, n.panel?.visibleTotal], [99, 99, 49], 'TOT er akkumulert, S-10 er serien');
  eq(IMAGES[1].series[0].label, 'S-10', 'lagret avlesning endres ikke');
});

const PREFIX: [number, number, string, number][] = [
  [1, 50, '3', 5],
  [2, 99, '3', 10],
  [3, 147, '4', 15],
  [4, 244, '8', 25],
  [5, 343, '10', 35],
];
for (const [k, sum, inner, shots] of PREFIX) {
  test(`bilde 1–${k}: ${sum}/${inner} med ${shots} skudd`, () => {
    const { c, classified } = run(all.slice(0, k));
    eq([classified.main.sum, innerText(classified.main), classified.main.documentedShots], [sum, inner, shots]);
    eq([c.result.series.length, c.conflicts.length, c.unresolved], [k, 0, 0]);
    eq(c.result.series.map((s) => s.seriesNumber), Array.from({ length: k }, (_, i) => i + 1));
  });
}

test('fem bilder: delresultater 147/4, grunnlag 97/4, 244/8, omgang 99/2; 343/10 = 98,0 %', () => {
  const { c, classified } = run(all);
  eq(classified.milestones.map((m) => `${m.label} ${m.sum}/${innerText(m)}`), ['15-skudd 147/4', '10-skudd (grunnlag) 97/4', '25-skudd 244/8']);
  eq(classified.omgang && `${classified.omgang.sum}/${innerText(classified.omgang)}`, '99/2');
  eq([classified.main.label, classified.main.sum, innerText(classified.main), classified.main.shots, classified.main.decimalSum], ['35-skudd', 343, '10', 35, 357.2]);
  eq([c.result.reportedTotal, classified.card.totalMatches], [343, true]);
  eq((Math.round((343 / 350) * 1000) / 10).toFixed(1), '98.0');
});

test('fem bilder: ikke «under skyting», ingen kunstige konflikter, 12 → 0', () => {
  const { c } = run(all);
  eq([c.result.completeness, c.conflicts.length], ['complete', 0]);
  const lines = summarizeCompleteness(c.result, validateScorecard(c.result)).lines;
  assert(!lines.some((l) => l.includes('under skyting')), lines.join('|'));
  eq(validateScorecard(c.result).issues.filter((i) => i.severity === 'error').length, 0);
});

test('rekkefølge: omvendt, tilfeldig, duplikat og byttet opplastingsnummer gir samme resultat', () => {
  const ref = fingerprint(all);
  eq(fingerprint([...all].reverse()), ref, 'omvendt');
  eq(fingerprint([all[3], all[0], all[4], all[2], all[1]]), ref, 'tilfeldig');
  eq(fingerprint([...all, obs(6, IMAGES[2])]), ref, 'duplikat');
  eq(fingerprint(all.map((o, i) => ({ ...o, imageOrder: [4, 2, 5, 1, 3][i] }))), ref, 'opplastingsnummer');
  const { classified } = run([...all, obs(6, IMAGES[4])]);
  eq([classified.main.sum, innerText(classified.main), classified.main.documentedShots], [343, '10', 35]);
});

test('samme generiske navn og lokale nummer: «Serie 1» (bilde 1, 3, 4) og «S-10» (bilde 2, 5) slås aldri sammen', () => {
  const { c } = run([all[0], all[2], all[3]].concat([all[1]]));
  eq(c.result.series.map((s) => [s.seriesNumber, s.shots.length]), [[1, 5], [2, 5], [3, 5], [4, 10]]);
  eq(c.conflicts.length, 0);
});

test('samme seriesum på ulike serier: to 49-serier med ulik TOT holdes adskilt', () => {
  const a = image(1, 'Serie 1', 49, 49, 49, S2);
  const b = image(2, 'Serie 1', 49, 49, 98, S2);
  const { c } = run([obs(1, b), obs(2, a)]);
  eq(c.result.series.map((s) => [s.seriesNumber, s.reportedSum]), [[1, 49], [2, 49]]);
  eq(c.conflicts.length, 0);
});

test('bare bilde 5: akkumulert 343 beholdes, 10 skudd, 99/2 i serien, ingen konstruerte serier', () => {
  const { c, classified } = run([obs(1, IMAGES[4])]);
  eq(c.result.series.map((s) => [s.seriesNumber, s.shots.length, s.reportedSum]), [[null, 10, 99]]);
  eq([c.result.panel?.accumulatedTotal, c.result.reportedTotal, c.result.reportedInnerTens], [343, null, null]);
  const v = validateScorecard(c.result);
  eq([v.countingTotal, v.countingInnerTens, v.countingShotCount], [99, 2, 10]);
  eq([classified.main.documentedShots, c.result.completeness], [10, 'partial']);
  const lines = summarizeCompleteness(c.result, v).lines;
  assert(lines.some((l) => l.includes('akkumulert sum 343')), lines.join('|'));
  assert(c.notes.some((n) => n.includes('kan ikke plasseres') && n.includes('244')), c.notes.join('|'));
});

test('manglende bilde: 1, 2 og 4 gir serie 1, 2 og en uplassert serie, ingen konstruert serie 3', () => {
  const { c } = run([all[0], all[1], all[3]]);
  eq(c.result.series.map((s) => [s.seriesNumber, s.shots.length]), [[1, 5], [2, 5], [null, 10]]);
  eq(c.conflicts.length, 0);
});

test('reell skuddkonflikt: samme serie (samme TOT og sum) lest ulikt gir skuddkonflikt', () => {
  const misread = image(6, 'S-10', 49, 49, 99, ['X.1', 'X.1', 'X.2', 'X.3', '9.7']);
  const { c } = run([all[0], all[1], obs(6, misread)]);
  eq(c.conflicts.map((x) => x.id), ['shot:counting:2:3']);
});

test('usikker serieidentitet: gjentatt TOT etter nullserie gir plasseringsvalg før skuddkonflikter', () => {
  const zero = image(2, 'Serie 1', 0, 0, 50, ['0', '0', '0', '0', '0']);
  const next = image(3, 'S-10', 49, 49, 99, S2);
  const c = consolidate([obs(1, all[0].result), obs(2, zero), obs(3, next)]);
  const placement = c.conflicts.filter((x) => x.id.startsWith('placement:'));
  assert(placement.length > 0 && c.unresolved > 0, JSON.stringify(c.conflicts.map((x) => x.id)));
  assert(!c.conflicts.some((x) => x.id.startsWith('shot:')), 'ingen skuddkonflikter før plassering');
});

test('usikker feltbetydning: S-10 som ikke stemmer med skuddene brukes ikke som seriesum', () => {
  const r = image(1, 'S-10', null, 77, 50, S1);
  const n = normalizeReading(r);
  eq([n.position, n.result.series[0].reportedSum], [1, null]);
  assert(n.note?.includes('kunne ikke knyttes sikkert'), String(n.note));
});

test('eldre Kongsberg-visning: skudd 21–25, SUM 246, TOT 0 går uendret gjennom', () => {
  const r = image(1, 'Serie 5', 49, 49, 246, ['9.9', 'X.2', 'X.4', '*.7', 'X.3']);
  const global = { ...r, series: r.series.map((s) => ({ ...s, seriesNumber: 5, shots: s.shots.map((x, i) => ({ ...x, shotNumber: 21 + i })) })) };
  const n = normalizeReading(global);
  eq([n.normalized, n.result === global], [false, true]);
  const c = consolidate([obs(1, global)]);
  eq([c.result.series[0].seriesNumber, c.result.series[0].shots.map((x) => x.shotNumber), c.result.reportedTotal], [5, [21, 22, 23, 24, 25], null]);
  const v = validateScorecard(c.result);
  eq([v.countingTotal, v.countingInnerTens], [49, 1]);
  assert(summarizeCompleteness(c.result, v).startsMidway, 'starter midt i');
});

test('TOT 0 er aldri bevis for null skudd: serien plasseres ikke og summen beholdes', () => {
  const r = image(1, 'Serie 5', 49, 49, 0, ['9.9', 'X.2', 'X.4', '*.7', 'X.3']);
  const c = consolidate([obs(1, r)]);
  eq([c.result.series[0].shots.length, validateScorecard(c.result).countingTotal, c.result.reportedTotal], [5, 49, null]);
});

test('navn: Fjøsbakk/Fjosbakk er mulig samme navn (merknad, ikke konflikt); originalnavn beholdes', () => {
  eq([compareShooterNames('Testar Fjøsbakk', 'Testar Fjosbakk'), compareShooterNames(' testar  FJØSBAKK ', 'Testar Fjøsbakk'), compareShooterNames('Testar Fjøsbakk', 'Testar Fjoesbakk')], ['transliterated', 'same', 'transliterated']);
  const { c } = run(all);
  eq([c.result.metadata.shooterName, c.warnings.filter((w) => w.includes('skytter')).length], ['Testar Fjøsbakk', 0]);
  assert(c.notes.some((n) => n.includes('Testar Fjøsbakk / Testar Fjosbakk')), c.notes.join('|'));
});

test('navn: reell identitetskonflikt vises fortsatt', () => {
  eq(compareShooterNames('Testar Fjøsbakk', 'Tester Fjesbakk'), 'different');
  const other = image(6, 'S-10', 49, 49, 99, S2, 'Kari Nordmann');
  const { c } = run([all[0], obs(6, other)]);
  assert(c.warnings.some((w) => w.includes('ulik skytter')), c.warnings.join('|'));
});

test('utsnitt: hver av de fem seriene peker på sitt kildebilde, utsnitt beholdes', () => {
  const { c } = run([...all].reverse());
  const crops = cropsFromResult(c.result);
  eq(c.result.series.map((s) => s.sourceImageId), ['img-1', 'img-2', 'img-3', 'img-4', 'img-5']);
  eq(c.result.series.map((s) => crops[s.id] && [crops[s.id].x, crops[s.id].w]), [1, 2, 3, 4, 5].map((k) => [REGION(k).x, REGION(k).w]));
});

const stored = (observations: ImageObservation[], input: ClassificationInput = PROGRAM) => {
  const c = consolidate(observations);
  return programCompleteness(c.result, classifyScorecard(c.result, input));
};

test('fullstendighet: identifiserte serier 1..n gjør ikke resultatet komplett; 5/10/15/25 av 35 er delvis, 35 av 35 komplett', () => {
  const expected: [number, number][] = [[1, 5], [2, 10], [3, 15], [4, 25], [5, 35]];
  for (const [n, shots] of expected) {
    const c = consolidate(all.slice(0, n));
    eq(c.result.series.map((s) => s.seriesNumber), Array.from({ length: n }, (_, i) => i + 1), `${n} bilder identifisert`);
    eq(validateScorecard(c.result).countingShotCount, shots, `${n} bilder skudd`);
    eq(stored(all.slice(0, n)), n === 5 ? 'complete' : 'partial', `${shots} av 35`);
  }
});

test('fullstendighet: komplett 25-skuddsprogram er komplett; samme 25 skudd mot 35-skuddsprogram er delvis', () => {
  eq(stored(all.slice(0, 4), { ...PROGRAM, scope: 'main' }), 'complete', '25-skudd');
  eq(stored(all.slice(0, 4)), 'partial', '25 av 35');
});

test('fullstendighet: fritt oppsett, bare siste bilde og manglende klasse gir aldri komplett monitorresultat', () => {
  eq(stored(all, { ...PROGRAM, programId: 'free' }), 'partial', 'fritt oppsett');
  eq(stored([obs(1, IMAGES[4])]), 'partial', 'bare siste bilde');
  eq(stored(all, { ...PROGRAM, classKey: null }), 'partial', 'manglende klasse');
  const c = consolidate([obs(1, IMAGES[4])]);
  eq(c.result.series.length, 1, 'ingen konstruerte serier');
});

test('fullstendighet: svakere status heves aldri, og gravlapp med fritt oppsett beholder sin egen status', () => {
  const c = consolidate(all);
  const classified = classifyScorecard(c.result, PROGRAM);
  for (const s of ['partial', 'in_progress', 'aggregates_only'] as const) eq(programCompleteness({ ...c.result, completeness: s }, classified), s, s);
  const card: ScorecardResult = { ...c.result, sourceDetection: { type: 'scorecard', id: 'kongsberg_scorecard', uncertain: false } };
  eq(programCompleteness(card, classifyScorecard(card, { ...PROGRAM, programId: 'free' })), 'complete', 'gravlapp fritt');
});

function main() {
  let failed = 0;
  for (const c of cases) {
    try {
      c.run();
      console.log(`[PASS] ${c.name}`);
    } catch (e) {
      failed += 1;
      console.log(`[FAIL] ${c.name}: ${(e as Error).message}`);
    }
  }
  console.log(`Total: ${cases.length} | Passed: ${cases.length - failed} | Failed: ${failed}`);
  if (failed > 0) process.exitCode = 1;
}
main();
