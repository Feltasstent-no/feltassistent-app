import { consolidate, type ImageObservation } from './consolidation';
import { createEmptyScorecard, createSeries, createShot } from './factory';
import { buildFinalizePayload, payloadSourceOf } from './import-payload';
import { parseShotNotation } from './notation';
import { classifyScorecard, initialClassification, innerText, suggestSetups, type ClassificationInput } from './program';
import { saveProgramStatus, withProgramConfirmation } from './program-choice';
import { cropsFromResult } from './lab-session';
import { normalizeReading } from './source-normalization';
import { validateScorecard } from './validation';
import type { ResultPanelInfo, ScorecardResult, ScorecardSeries } from './types';

/*
 * Megalink monitor reference (target 2, 15 m, five photos). Values are TRANSCRIBED from the owner's
 * photos and shaped like the stored v3 readings; no AI calls, no network. This verifies normalization
 * and consolidation, not the AI's ability to read a real monitor.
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

function visible(label: string, n: number | null, sum: number | null, shots: string[]): ScorecardSeries {
  return {
    ...createSeries('counting', label),
    seriesNumber: n,
    expectedShotCount: shots.length,
    reportedSum: sum,
    reportedInnerTens: null,
    shots: shots.map((s, i) => ({ ...createShot(s), shotNumber: i + 1 })),
  };
}
function aggregate(label: string, n: number | null, sum: number, count: number | null): ScorecardSeries {
  return { ...createSeries('counting', label), seriesNumber: n, expectedShotCount: count, reportedSum: sum, reportedInnerTens: null, shots: [] };
}
function panel(accumulated: number | null, visibleTotal: number | null, label: string): ResultPanelInfo {
  return {
    index: 0, shooterName: 'Testar Fjøsbakk', club: null, shooterClass: null, lane: null, targetNumber: 2, seriesProgram: null,
    visibleSeriesLabel: label, visibleTotal, visibleInnerTens: null, accumulatedTotal: accumulated, accumulatedInnerTens: null, region: null, uncertain: false,
  };
}
function monitor(series: ScorecardSeries[], accumulated: number | null, visibleTotal: number | null, label: string): ScorecardResult {
  const base = createEmptyScorecard();
  return {
    ...base,
    vendor: 'megalink',
    metadata: { ...base.metadata, shooterName: 'Testar Fjøsbakk', date: '2026-12-03' },
    series,
    reportedTotal: null,
    reportedInnerTens: null,
    sourceDetection: { type: 'monitor', id: 'megalink_monitor', uncertain: false },
    panel: panel(accumulated, visibleTotal, label),
    completeness: 'partial',
  };
}

const S1 = ['9.9', 'X.0', 'X.0', 'X.4', 'X.3'];
const S2 = ['⊗.5', '⊗.5', 'X.0', 'X.0', 'X.3'];
const S3 = ['X.3', '9.8', 'X.3', 'X.2', '⊗.5'];
const S4 = ['X.3', '9.6', '9.9', 'X.3', '9.9', '9.4', 'X.4', '⊗.6', '⊗.9', '⊗.5'];
const S5 = ['X.1', 'X.1', 'X.3', 'X.3', 'X.1', '9.4', 'X.1', '9.8', 'X.4', '⊗.9'];

/** Same shapes as the stored readings: numbered and unnumbered sum rows, and a visible series named "1. …". */
const IMAGES: ScorecardResult[] = [
  monitor([visible('1. Liggende', 1, 49, S1)], 49, 49, '1. Liggende'),
  monitor([aggregate('Seriesum 1', 1, 49, 5), aggregate('Seriesum 2', 2, 50, 5), visible('1. Kne', 1, null, S2)], 99, null, '1. Kne'),
  monitor([aggregate('Seriesum', null, 49, 5), aggregate('Seriesum', null, 50, 5), aggregate('Seriesum', null, 49, 5), visible('1. Liggende', null, null, S3)], 148, null, '1. Liggende'),
  monitor([aggregate('Serie 1', 1, 49, 5), aggregate('Serie 2', 2, 50, 5), aggregate('Serie 3', 3, 49, 5), visible('1. 6K+4L', 1, 96, S4)], 244, 96, '1. 6K+4L'),
  monitor([aggregate('Serie 1', 1, 49, 5), aggregate('Serie 2', 2, 50, 5), aggregate('Serie 3', 3, 49, 5), aggregate('Serie 4', 4, 96, 10), visible('1. Liggende', 1, 98, S5)], 342, 98, '1. Liggende'),
];

const obs = (order: number, result: ScorecardResult): ImageObservation => ({ imageId: `img-${order}`, imageOrder: order, result });
const all = IMAGES.map((r, i) => obs(i + 1, r));
const KL2: ClassificationInput = { programId: '15m-alt1@2027', classKey: 'klasse_2', scope: 'complete', distanceM: 15, extras: [], overrides: {} };

function run(observations: ImageObservation[]) {
  const c = consolidate(observations);
  const classified = classifyScorecard(c.result, KL2);
  return { c, classified };
}
const fingerprint = (observations: ImageObservation[]) => {
  const { c, classified } = run(observations);
  return JSON.stringify({
    series: c.result.series.map((s) => [s.seriesNumber, s.reportedSum, s.shots.map((x) => x.notation).join(' ')]),
    main: [classified.main.sum, innerText(classified.main), classified.main.shots],
    conflicts: c.conflicts.length,
  });
};

/* ---------- parser ---------- */

test('parser: ⊗ og * er innertier, X.4 er vanlig 10, andre kryss er ugyldige', () => {
  for (const n of ['⊗.5', '⊗.6', '⊗.9', '*.5', '*10.5']) {
    const p = parseShotNotation(n);
    assert(p.ok && p.points === 10 && p.isInnerTen, `${n} skal være innertier`);
  }
  const x = parseShotNotation('X.4');
  assert(x.ok && x.points === 10 && !x.isInnerTen && x.decimal === 10.4, 'X.4 er 10.4 uten innertier');
  const nine = parseShotNotation('9.9');
  assert(nine.ok && nine.points === 9 && !nine.isInnerTen, '9.9');
  for (const n of ['×.5', '⊕.5', '✕.5']) eq(parseShotNotation(n).ok, false, n);
});

test('parser: innertier kommer aldri fra desimalen alene', () => {
  const p = parseShotNotation('10.9');
  assert(p.ok && !p.isInnerTen, '10.9 uten symbol er ikke innertier');
});

/* ---------- normalization ---------- */

test('normalisering: hvert bilde plasseres entydig som serie 1–5', () => {
  eq(IMAGES.map((r) => normalizeReading(r).candidates), [[1], [2], [3], [4], [5]]);
  const n2 = normalizeReading(IMAGES[1]).result;
  eq(n2.series.map((s) => [s.label, s.seriesNumber, s.reportedSum]), [['Serie 1', 1, 49], ['Serie 2 · 1. Kne', 2, 50]]);
  eq(n2.reportedTotal, 99, 'akkumulert som korttotal');
});

test('normalisering: originalnotasjon og lokale skuddnummer bevares', () => {
  const series = normalizeReading(IMAGES[1]).result.series;
  const s = series[series.length - 1];
  eq(s.shots.map((x) => [x.notation, x.shotNumber]), S2.map((n, i) => [n, i + 1]));
});

test('normalisering: gravlapp og andre kilder går uendret gjennom', () => {
  for (const id of ['megalink_scorecard', 'kongsberg_scorecard', 'kongsberg_monitor', 'megalink_live', 'kongsberg_w5_live'] as const) {
    const r = { ...IMAGES[4], sourceDetection: { type: 'scorecard' as const, id, uncertain: false } };
    const n = normalizeReading(r);
    eq([n.normalized, n.result === r], [false, true], id);
  }
});

test('normalisering: summer som ikke stemmer gir to kandidater og et notat', () => {
  const r = monitor([aggregate('Serie 1', 1, 49, 5), visible('1. Liggende', 1, 50, S2)], 300, 50, '1. Liggende');
  const n = normalizeReading(r);
  eq(n.candidates, [1, 2]);
  assert(n.note?.includes('stemmer ikke'), String(n.note));
});

/* ---------- five-image reference ---------- */

const PREFIX: [number, number, string, number][] = [
  [1, 49, '0', 5],
  [2, 99, '2', 10],
  [3, 148, '3', 15],
  [4, 244, '6', 25],
  [5, 342, '7', 35],
];
for (const [k, sum, inner, shots] of PREFIX) {
  test(`bilde 1–${k}: ${sum}/${inner} med ${shots} skudd`, () => {
    const { c, classified } = run(all.slice(0, k));
    eq([classified.main.sum, innerText(classified.main), classified.main.shots, classified.main.documentedShots], [sum, inner, shots, shots]);
    eq([c.result.series.length, c.conflicts.length], [k, 0]);
  });
}

test('fem bilder: delresultater 15-skudd 148/3, grunnlag 96/3, 25-skudd 244/6, omgang 98/1', () => {
  const { classified } = run(all);
  eq(classified.milestones.map((m) => `${m.label} ${m.sum}/${innerText(m)}`), ['15-skudd 148/3', '10-skudd (grunnlag) 96/3', '25-skudd 244/6']);
  eq(classified.omgang && `${classified.omgang.sum}/${innerText(classified.omgang)}`, '98/1');
  eq([classified.main.label, classified.card.reportedTotal, classified.card.totalMatches], ['35-skudd', 342, true]);
});

test('fem bilder: ingen konstruerte skudd og ingen dobbelttelling', () => {
  const { c } = run(all);
  eq(c.result.series.map((s) => s.shots.length), [5, 5, 5, 10, 10]);
  eq(c.result.series.map((s) => s.shots[0].sourceImageId ?? s.sourceImageId), ['img-1', 'img-2', 'img-3', 'img-4', 'img-5']);
  eq(c.result.reportedTotal, 342, 'akkumulert summeres ikke');
});

test('rekkefølge: omvendt, tilfeldig og duplikat av bilde 3 gir samme resultat', () => {
  const ref = fingerprint(all);
  eq(fingerprint([...all].reverse()), ref, 'omvendt');
  eq(fingerprint([all[2], all[4], all[0], all[3], all[1]]), ref, 'tilfeldig');
  eq(fingerprint([...all, obs(6, IMAGES[2])]), ref, 'duplikat');
  const shuffledOrders = all.map((o, i) => ({ ...o, imageOrder: [5, 3, 1, 4, 2][i] }));
  eq(fingerprint(shuffledOrders), ref, 'opplastingsrekkefølge');
});

test('bare bilde 5: 342 poeng, 10 dokumenterte skudd, innertiere ukjent', () => {
  const { c, classified } = run([obs(1, IMAGES[4])]);
  eq([classified.main.sum, classified.main.shots, classified.main.documentedShots, classified.main.innerTensKnown, innerText(classified.main)], [342, 35, 10, false, '?']);
  eq(c.result.series.map((s) => [s.seriesNumber, s.shots.length, s.reportedSum]), [[1, 0, 49], [2, 0, 50], [3, 0, 49], [4, 0, 96], [5, 10, 98]]);
  const v = validateScorecard(c.result);
  eq([v.countingTotal, v.countingInnerTensKnown, v.countingShotCount], [342, false, 10]);
  assert(v.issues.some((i) => i.message.includes('49 poeng – individuelle skudd ikke tilgjengelige')), v.issues.map((i) => i.message).join('|'));
});

test('bare bilde 5 uten oppgitt skuddantall: seriestørrelse fra programmet, aldri 0 skudd', () => {
  const bare = monitor([aggregate('Serie 1', null, 49, null), aggregate('Serie 2', null, 50, null), aggregate('Serie 3', null, 49, null), aggregate('Serie 4', null, 96, null), visible('1. Liggende', 1, 98, S5)], 342, 98, '1. Liggende');
  const { classified } = run([obs(1, bare)]);
  eq([classified.main.sum, classified.main.shots, classified.main.documentedShots, innerText(classified.main)], [342, 35, 10, '?']);
  eq(classified.milestones.map((m) => `${m.label} ${m.sum}/${innerText(m)}`), ['15-skudd 148/?', '10-skudd (grunnlag) 96/?', '25-skudd 244/?']);
  eq(classified.omgang && `${classified.omgang.sum}/${innerText(classified.omgang)}`, '98/1');
  assert(classified.series[0].notes.some((n) => n.includes('hentet fra programmet')), classified.series[0].notes.join('|'));
});

test('bare bilde 5: lagring gir ukjent innertier for seriesummer, aldri 0', () => {
  const { c, classified } = run([obs(1, IMAGES[4])]);
  const built = buildFinalizePayload(c.result, classified, KL2, { sessionType: 'range_match', title: 'Test', sessionDate: '2026-12-03', weaponId: null, notes: null }, 'f'.repeat(64), { source: payloadSourceOf(c.result, false) });
  assert(built.ok, built.ok ? '' : built.errors.join('|'));
  if (!built.ok) return;
  eq(built.payload.series.map((s) => [s.score, s.inner_hits, s.shots.length]), [[49, null, 0], [50, null, 0], [49, null, 0], [96, null, 0], [98, 1, 10]]);
  eq([built.counts.mainInnerKnown, built.payload.totals.main_score], [false, 342]);
});

test('samme navn og samme sum: serie 1 og 3 («1. Liggende», 49) slås aldri sammen', () => {
  const { c } = run([obs(1, IMAGES[0]), obs(2, IMAGES[2])]);
  eq(c.result.series.map((s) => [s.seriesNumber, s.reportedSum, s.shots.length]), [[1, 49, 5], [2, 50, 0], [3, 49, 5]]);
  eq(c.conflicts.length, 0);
});

test('reell konflikt: samme serie og skudd lest ulikt gir skuddkonflikt', () => {
  const misread = monitor([aggregate('Serie 1', 1, 49, 5), visible('1. Kne', 1, 50, ['⊗.5', 'X.5', 'X.0', 'X.0', 'X.3'])], 99, 50, '1. Kne');
  const { c } = run([all[1], obs(7, misread)]);
  eq(c.conflicts.map((x) => x.id), ['shot:counting:2:2']);
});

test('usikker plassering blir seriekonflikt før skuddkonflikter', () => {
  const r = monitor([aggregate('Serie 1', 1, 49, 5), visible('1. Liggende', 1, 50, S2)], 300, 50, '1. Liggende');
  const c = consolidate([obs(1, r)]);
  eq([c.conflicts[0]?.id, c.unresolved, c.conflicts[0]?.options.map((o) => o.label)], ['placement:img-1', 1, ['Serie 1', 'Serie 2']]);
  const chosen = consolidate([obs(1, r)], { 'placement:img-1': 1 });
  eq([chosen.unresolved, chosen.result.series.map((s) => s.seriesNumber)], [0, [1, 2]]);
});

test('delvis serie med ukjent verdi: ugyldig notasjon konstrueres ikke', () => {
  const r = monitor([visible('1. Liggende', 1, 49, ['9.9', 'X.0', '?', 'X.4', 'X.3'])], 49, 49, '1. Liggende');
  const { c } = run([obs(1, r)]);
  eq(c.result.series[0].shots.map((s) => s.notation), ['9.9', 'X.0', '?', 'X.4', 'X.3']);
  const v = validateScorecard(c.result);
  assert(v.status === 'errors', 'ukjent verdi må avklares');
});

/* ---------- P2-B.6: programforslag, omgangsplassering og utsnitt ---------- */

const POSITIONS = ['Liggende', 'Kne', 'Liggende', '6K+4L', 'Liggende'];
const withPositions = (r: ScorecardResult): ScorecardResult => ({
  ...r,
  metadata: { ...r.metadata, distanceMeters: 15 },
  series: r.series.map((s, i) => ({ ...s, positionText: POSITIONS[i] ?? null })),
});
const KL2_CLASSES = [{ class_key: 'klasse_2', class_name: 'Klasse 2' }];

test('rangering: 5L/5K/5L/6K+4L/10L rangerer alt. 1 over alt. 2', () => {
  const r = withPositions(consolidate(all).result);
  const read = { ...r, metadata: { ...r.metadata, shooterClass: 'Klasse 2' } };
  for (const [card, classKey] of [[r, null], [read, 'klasse_2']] as const) {
    const s = suggestSetups(card, KL2_CLASSES);
    const i1 = s.findIndex((x) => x.programId === '15m-alt1@2027');
    const i2 = s.findIndex((x) => x.programId === '15m-alt2@2027');
    eq([i1, s[0].classKey, s[0].scope], [0, classKey, 'complete'], String(classKey));
    assert(i2 === -1 || i2 > i1, `alt. 2 på plass ${i2}`);
  }
});

test('rangering: klasse konstrueres aldri når den ikke er lest', () => {
  const r = withPositions(consolidate(all).result);
  for (const classes of [[], KL2_CLASSES]) {
    const s = suggestSetups(r, classes);
    eq([s.length > 0, s.every((x) => x.classKey === null)], [true, true]);
  }
});

test('omgangsadvarsel: siste serie plasseres ut fra rekkefølge og antall, er usikker men ikke feil', () => {
  const r = withPositions(consolidate(all).result);
  const cl = classifyScorecard(r, KL2);
  const last = cl.series[4];
  eq([last.role, last.uncertain, last.valid], ['omgang', true, true]);
  assert(last.notes.some((n) => n.includes('Foreslått som omgang')), last.notes.join('|'));
  eq([cl.main.sum, innerText(cl.main)], [342, '7'], 'resultatet påvirkes ikke');
  const confirmed = classifyScorecard(r, { ...KL2, overrides: { [r.series[4].id]: { role: 'omgang' } } });
  eq([confirmed.series[4].role, confirmed.series[4].uncertain], ['omgang', false], 'bekreftet av brukeren');
});

test('omgangsadvarsel: bekreftelse fjerner bare plasseringsvarselet, reelle avvik står', () => {
  const r = { ...withPositions(consolidate(all).result), reportedTotal: 343 };
  const confirm = { ...KL2, overrides: { [r.series[4].id]: { role: 'omgang' as const } } };
  const before = classifyScorecard(r, KL2);
  const after = classifyScorecard(r, confirm);
  eq([before.series.filter((s) => s.uncertain).length, after.series.filter((s) => s.uncertain).length], [1, 0]);
  assert(!after.series[4].notes.some((n) => n.includes('Foreslått som omgang')), after.series[4].notes.join('|'));
  eq([after.card.totalMatches, after.issues, after.main.sum], [false, before.issues, 342], 'lappavvik og øvrige merknader beholdes');
});

test('fem bilder: 342/7, 35 skudd, 5 unike serier, 356,3 desimal, ingen kunstige avvik', () => {
  const { c, classified } = run(all);
  eq([classified.main.sum, innerText(classified.main), classified.main.shots, classified.main.documentedShots, classified.main.decimalSum], [342, '7', 35, 35, 356.3]);
  eq([new Set(c.result.series.map((s) => s.seriesNumber)).size, c.result.series.length, c.conflicts.length, c.unresolved], [5, 5, 0, 0]);
});

test('flerbildelagring: «Bekreft og lagre» dokumenterer brukerens bekreftelse i lagringen', () => {
  const { c, classified } = run(all);
  const opts = { sessionType: 'range_match' as const, title: 'Test', sessionDate: '2026-12-03', weaponId: null, notes: null };
  const status = saveProgramStatus(classified, false);
  const built = buildFinalizePayload(c.result, classified, withProgramConfirmation(KL2, status), opts, 'f'.repeat(64), { source: payloadSourceOf(c.result, false) });
  assert(built.ok, 'lagres');
  eq(built.ok && built.payload.classification.programConfirmation, { by: 'user', via: 'save_button', official: true });
  const noClass = { ...KL2, classKey: null };
  eq(saveProgramStatus(classifyScorecard(c.result, noClass), true).ok, false, 'uavklart klasse blokkerer lagring');
  const free = saveProgramStatus(classifyScorecard(c.result, initialClassification), false);
  eq(free.ok && free.confirmation.official, false, 'fritt oppsett kan lagres som ikke-offisielt');
});

const REGION = (k: number) => ({ x: 0.1 * k, y: 0.2, w: 0.3, h: 0.4, uncertain: k === 2 });
const withRegions = IMAGES.map((img, i) =>
  i < 4 ? { ...img, series: img.series.map((s) => (s.shots.length > 0 ? { ...s, targetRegion: REGION(i + 1) } : s)) } : img,
);

test('utsnitt: hver serie peker på riktig kildebilde, metadata beholdes', () => {
  const c = consolidate(withRegions.map((r, i) => obs(i + 1, r)));
  const crops = cropsFromResult(c.result);
  eq(c.result.series.map((s) => s.sourceImageId), ['img-1', 'img-2', 'img-3', 'img-4', 'img-5']);
  eq(c.result.series.slice(0, 4).map((s) => crops[s.id]), [1, 2, 3, 4].map((k) => ({ ...REGION(k), source: 'ai' })).map(({ x, y, w, h, source, uncertain }) => ({ x, y, w, h, source, uncertain })));
});

test('utsnitt: manglende utsnitt konstrueres ikke og er ingen resultatfeil', () => {
  const c = consolidate(withRegions.map((r, i) => obs(i + 1, r)));
  const crops = cropsFromResult(c.result);
  eq([Object.keys(crops).length, crops[c.result.series[4].id]], [4, undefined]);
  const v = validateScorecard(c.result);
  eq([v.status === 'errors', classifyScorecard(c.result, KL2).main.sum, c.conflicts.length], [false, 342, 0]);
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
