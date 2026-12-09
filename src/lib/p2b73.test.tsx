import { renderToStaticMarkup } from 'react-dom/server';
import { ScorecardValidationPanel } from '../components/scorecard-lab/ScorecardValidationPanel';
import { consolidate, UNKNOWN_DIRECTION_LABEL, type ImageObservation } from './scorecard/consolidation';
import { createEmptyScorecard, createSeries, createShot } from './scorecard/factory';
import { seriesImageOption, seriesSourceImageIds } from './scorecard/history-sources';
import { classifyScorecard, positionLabel, type ClassificationInput } from './scorecard/program';
import { missingDirectionCount, validateScorecard } from './scorecard/validation';
import type { ScorecardReadDetails, ScorecardResult, ScorecardSeries, ShotDirection } from './scorecard/types';
import { buildTargetView, documentationLevel, preferredViewMode } from './target-display';

/*
 * P2-B.7.3. Each test name starts with its kind: «logikk» calls functions directly, «statisk markup»
 * renders to static HTML. No browser, database or AI.
 */

type TestCase = { name: string; run: () => void };
const cases: TestCase[] = [];
const test = (name: string, run: () => void) => cases.push({ name, run });
function eq(actual: unknown, expected: unknown, label = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label} forventet ${e}, fikk ${a}`);
}

function ser(label: string, n: number | null, notations: string[], dirs: (ShotDirection | null)[], sum: number | null = null): ScorecardSeries {
  return {
    ...createSeries('counting', label),
    seriesNumber: n,
    reportedSum: sum,
    shots: notations.map((v, i) => ({ ...createShot(v), shotNumber: i + 1, direction: dirs[i] ?? null })),
  };
}
const DETAILS: ScorecardReadDetails = { eventDate: null, eventNameDate: null, printedAt: null, classField: null, relayOrLane: null, targetDefinition: null, suggestedEventType: null, suggestionReason: null };
function card(series: ScorecardSeries[], details: Partial<ScorecardReadDetails> | null = null, total: number | null = null): ScorecardResult {
  const base = createEmptyScorecard();
  return { ...base, vendor: 'kongsberg', series, reportedTotal: total, details: details ? { ...DETAILS, ...details } : null };
}
const obs = (order: number, result: ScorecardResult): ImageObservation => ({ imageId: `img-${order}`, imageOrder: order, result });
const FIVE = ['X.4', '*.7', '9.8', '9.6', 'X.3'];

/* ---------- Dokumentasjon ---------- */

test('logikk: en serie kan ha flere kildebilder (serie, skudd og retningskilde)', () => {
  const s = ser('Serie 1', 1, FIVE, []);
  const tagged = { ...s, sourceImageId: 'a', shots: s.shots.map((x, i) => ({ ...x, sourceImageId: 'a', directionSourceImageId: i === 4 ? 'b' : null })) };
  eq(seriesSourceImageIds(tagged), ['a', 'b']);
  eq(seriesSourceImageIds({ ...s, sourceImageId: null }), [], 'ingen bilder gir tom liste');
});

test('logikk: bildevalg – utsnitt, helt bilde som reserve, skjult uten bilde', () => {
  eq([seriesImageOption(true, true), seriesImageOption(true, false), seriesImageOption(false, true), seriesImageOption(false, false)], ['crop', 'whole', 'none', 'none']);
});

test('logikk: kildebilde og utsnitt beholdes gjennom sammenstillingen', () => {
  const region = { x: 0.1, y: 0.2, w: 0.5, h: 0.4, uncertain: false };
  const c = consolidate([obs(1, card([{ ...ser('Serie 1', 1, FIVE, []), targetRegion: region }])), obs(2, card([ser('Serie 2', 2, FIVE, [])]))]);
  eq(c.result.series.map((s) => [s.sourceImageId, s.targetRegion ?? null]), [['img-1', region], ['img-2', null]]);
});

/* ---------- Grafisk dokumentasjonsgrad ---------- */

test('logikk: telling med og uten retning; manglende retning konstrueres ikke', () => {
  const view = buildTargetView(ser('S', 1, FIVE, ['E', 'N', 'S', null, null]).shots);
  const level = documentationLevel(view);
  eq([level.registered, level.placed, level.withoutDirection], [5, 3, 2]);
  eq(level.text, '5 skudd registrert · 3 med estimert plassering · 2 uten retning');
  eq(view.shots.filter((s) => s.directionStatus === 'missing').length, 2, 'to skudd forblir uten retning');
  eq(documentationLevel(buildTargetView(ser('S', 1, FIVE, ['E', 'E', 'E', 'E', 'E']).shots)).text, null, 'full retning gir ingen linje');
});

test('logikk: standardvisning – utsnitt når grafikken er svak og utsnitt finnes', () => {
  const weak = buildTargetView(ser('S', 1, FIVE, ['E']).shots);
  const good = buildTargetView(ser('S', 1, FIVE, ['E', 'E', 'E', null, null]).shots);
  eq([preferredViewMode(weak, true), preferredViewMode(weak, false), preferredViewMode(good, true)], ['original', 'digital', 'digital']);
});

/* ---------- Konflikter ---------- */

test('logikk: retningskonflikt kan settes til «Retning ukjent»; poeng uendret, ikke blokkerende etter valg', () => {
  const a = obs(1, card([ser('Serie 3', 3, FIVE, [null, null, null, null, 'E'])]));
  const b = obs(2, card([ser('Serie 3', 3, FIVE, [null, null, null, null, 'SE'])]));
  const c = consolidate([a, b]);
  const conflict = c.conflicts.find((x) => x.id.startsWith('direction:'))!;
  eq([conflict.kind, conflict.options.length, conflict.options[2].label, conflict.defaultChoice, c.unresolved], ['documentation', 3, UNKNOWN_DIRECTION_LABEL, null, 1]);
  const unknown = conflict.options.length - 1;
  const r = consolidate([a, b], { [conflict.id]: unknown });
  const shot = r.result.series[0].shots[4];
  eq([shot.direction, shot.notation, r.unresolved], [null, 'X.3', 0]);
  eq(a.result.series[0].shots[4].direction, 'E', 'originalobservasjonen er uendret');
  const first = consolidate([a, b], { [conflict.id]: 0 });
  eq(first.result.series[0].shots[4].direction !== null, true, 'valgt retning beholdes');
});

test('logikk: poengkonflikt er resultatkonflikt og blokkerer', () => {
  const c = consolidate([obs(1, card([ser('Serie 1', 1, FIVE, [], 49)])), obs(2, card([ser('Serie 1', 1, FIVE, [], 48)]))]);
  eq([c.conflicts.some((x) => x.kind !== 'documentation'), c.unresolved > 0], [true, true]);
});

/* ---------- Metadata ---------- */

test('logikk: dato fra gravlapp fylles inn selv om monitorbildene kommer først', () => {
  const c = consolidate([obs(1, card([ser('Serie 1', 1, FIVE, [])], {})), obs(2, card([ser('Serie 2', 2, FIVE, [])], { printedAt: '28.11.2026 11:48:58' }))]);
  eq(c.result.details?.printedAt, '28.11.2026 11:48:58');
});

test('logikk: ukjent overskriver ikke kjent; ulike datoer gir merknad og velges ikke automatisk', () => {
  const known = consolidate([obs(1, card([ser('Serie 1', 1, FIVE, [])], { printedAt: '27.11.2026 10:00' })), obs(2, card([ser('Serie 2', 2, FIVE, [])], {}))]);
  eq(known.result.details?.printedAt, '27.11.2026 10:00');
  const diff = consolidate([obs(1, card([ser('Serie 1', 1, FIVE, [])], { printedAt: '27.11.2026 10:00' })), obs(2, card([ser('Serie 2', 2, FIVE, [])], { printedAt: '28.11.2026 11:48' }))]);
  eq([diff.result.details?.printedAt, diff.warnings.some((w) => w.includes('ulik utskriftsdato'))], [null, true]);
  const sameDay = consolidate([obs(1, card([ser('Serie 1', 1, FIVE, [])], { printedAt: '28.11.2026 10:00' })), obs(2, card([ser('Serie 2', 2, FIVE, [])], { printedAt: '28.11.2026 11:48' }))]);
  eq(sameDay.warnings.some((w) => w.includes('utskriftsdato')), false, 'samme dag er ikke avvik');
});

/* ---------- Program og stilling ---------- */

test('logikk: stilling – lest, bekreftet og forventet iht. program holdes adskilt', () => {
  eq(positionLabel({ position: { notation: 'Kne', parts: [] }, positionSource: 'card', expectedPosition: '10L' }), 'Kne');
  eq(positionLabel({ position: { notation: 'Kne', parts: [] }, positionSource: 'user', expectedPosition: null }), 'Kne – bekreftet');
  eq(positionLabel({ position: null, positionSource: null, expectedPosition: '6K+4L' }), '6K+4L – iht. program');
  eq(positionLabel({ position: null, positionSource: null, expectedPosition: null }), null, 'fri trening kan være ukjent');
  eq(/iht\. program$/.test(positionLabel({ position: null, positionSource: null, expectedPosition: '10L' }) ?? ''), true);
});

test('logikk: bekreftet program fjerner plasseringsusikkerhet', () => {
  const tens = (n: number) => Array.from({ length: n }, () => '9.5');
  const r = card([ser('Serie 1', 1, tens(5), []), ser('Serie 2', 2, tens(5), []), ser('Serie 3', 3, tens(5), []), ser('Serie 4', 4, tens(10), []), ser('Serie 5', 5, tens(10), [])]);
  const input: ClassificationInput = { programId: '15m-alt1@2027', classKey: 'klasse_2', scope: 'complete', distanceM: 15, extras: [], overrides: {} };
  const confirmed = classifyScorecard(r, { ...input, programConfirmation: { by: 'user', via: 'program_button', official: true } });
  eq(confirmed.series.some((s) => s.uncertain), false);
  eq(confirmed.main.sum, classifyScorecard(r, input).main.sum, 'resultatet endres ikke');
});

test('logikk: delvis gravlapp beholder trykt rekkefølge (3. serie, 10-skudd, Omgang)', () => {
  const r = card([ser('3. serie', 3, ['X.4', '*.5', '*.7'], []), ser('10-skudd', null, FIVE.concat(FIVE), []), ser('Omgang', null, FIVE.concat(FIVE), [])]);
  eq(consolidate([obs(1, r)]).result.series.map((s) => s.label), ['3. serie', '10-skudd', 'Omgang']);
});

/* ---------- Validering ---------- */

test('logikk: manglende seriesum skiller lest og beregnet', () => {
  const v = validateScorecard(card([ser('Serie 1', 1, FIVE, [])], null, 49));
  const issue = v.issues.find((i) => i.code === 'series_sum_missing')!;
  eq(issue.message.includes('ikke lest i kilden') && issue.message.includes('beregnet fra skuddene'), true);
});

test('statisk markup: «Resultatet stemmer» og diskret merknad om manglende retning', () => {
  const r = card([ser('Serie 1', 1, FIVE, ['E', null, null, null, null], 48)], null, 48);
  const html = renderToStaticMarkup(
    <ScorecardValidationPanel validation={validateScorecard(r)} reportedTotal={48} reportedInnerTens={null} onReportedChange={() => undefined} missingDirections={missingDirectionCount(r)} />,
  );
  eq([html.includes('Resultatet stemmer'), html.includes('Alt stemmer'), html.includes('Enkelte skudd mangler retningsinformasjon')], [true, false, true]);
  eq(missingDirectionCount(r), 4);
});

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
