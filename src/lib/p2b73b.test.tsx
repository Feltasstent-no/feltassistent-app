import { renderToStaticMarkup } from 'react-dom/server';
import { ScorecardSeriesGrid } from '../components/scorecard-lab/ScorecardSeriesGrid';
import { ScorecardSeriesViewer } from '../components/scorecard-lab/ScorecardSeriesViewer';
import { consolidate, type ImageObservation } from './scorecard/consolidation';
import { createEmptyScorecard, createSeries, createShot } from './scorecard/factory';
import { buildHistoryView } from './scorecard/history-view';
import { loadStoredImage, resolveSeriesImages, seriesImageOption, type StoredImageState } from './scorecard/history-sources';
import { cropsFromResult } from './scorecard/lab-session';
import { classifyScorecard, positionLabel, type ClassificationInput, type ProgramConfirmation } from './scorecard/program';
import type { ScorecardReadDetails, ScorecardResult, ScorecardSeries } from './scorecard/types';
import { editTargetId } from './target-display';

/*
 * P2-B.7.3 avslutning. «logikk» kaller funksjoner direkte, «statisk markup» rendrer til statisk HTML.
 * Ingen nettleser, database, lagring eller AI. Bildene er falske objekter, ikke ekte originalbilder.
 */

type TestCase = { name: string; run: () => void | Promise<void> };
const cases: TestCase[] = [];
const test = (name: string, run: () => void | Promise<void>) => cases.push({ name, run });
function eq(actual: unknown, expected: unknown, label = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label} forventet ${e}, fikk ${a}`);
}
function ok(cond: boolean, label: string) {
  if (!cond) throw new Error(label);
}

const shots = (list: string[], imageId: string) => list.map((n, i) => ({ ...createShot(n), shotNumber: i + 1, sourceImageId: imageId }));
function ser(label: string, n: number, list: string[], imageId: string, extra: Partial<ScorecardSeries> = {}): ScorecardSeries {
  return { ...createSeries('counting', label), seriesNumber: n, expectedShotCount: list.length, sourceImageId: imageId, shots: shots(list, imageId), ...extra };
}
const result = (series: ScorecardSeries[]): ScorecardResult => ({ ...createEmptyScorecard(), vendor: 'kongsberg', series });

/* Referanse B: fem Kongsberg-monitorbilder, én serie per bilde (verdier fra lagret økt). */
const REF_B: [string, string[]][] = [
  ['1. serie', ['*.6', 'X.1', '9.6', '*.6', 'X.4']],
  ['Serie 2', ['*.6', 'X.4', '9.9', 'X.4', '*.7']],
  ['Serie 3', ['*.5', '9.7', '*.7', '*.5', '*.6']],
  ['10-skudd', ['X.3', '*.5', '*.9', 'X.3', 'X.3', 'X.1', '*.6', 'X.3', 'X.4', 'X.1']],
  ['Omgang', ['X.2', 'X.0', '9.9', '*.7', 'X.0', '*.8', '*.8', 'X.3', 'X.3', '*.8']],
];
const IMG = ['img-1', 'img-2', 'img-3', 'img-4', 'img-5'];
const refB = () => result(REF_B.map(([label, list], i) => ser(label, i + 1, list, IMG[i])));
const ready = (id: string): StoredImageState<string> => ({ state: 'ready', image: `bilde:${id}` });
const allReady = () => Object.fromEntries(IMG.map((id) => [id, ready(id)]));

/* ---------- Originalbilder og utsnitt ---------- */

test('logikk: referanse B – alle fem originalbilder hentes, og hver serie kobles til sitt eget bilde', () => {
  const r = refB();
  const states = allReady();
  eq(r.series.map((s) => resolveSeriesImages(s, states, IMG).image), IMG.map((id) => `bilde:${id}`));
  eq(r.series.map((s) => resolveSeriesImages(s, states, IMG).status), ['ready', 'ready', 'ready', 'ready', 'ready']);
});

test('logikk: referanse B – 35 skudd, 346/15 og lagret desimalsum 362,9 per serie', () => {
  const c = classifyScorecard(refB(), { programId: 'free', overrides: {} });
  eq(c.series.map((s) => s.decimalSum), [51.3, 52, 52, 103.8, 103.8], 'desimal per serie');
  eq([c.main.sum, c.main.innerTens, c.main.shots, c.main.decimalSum], [346, 15, 35, 362.9]);
});

test('logikk: flere kildebilder for én serie kan åpnes som «Bilde N»', () => {
  const s = ser('Serie 4', 4, REF_B[3][1], 'img-4');
  const withDir = { ...s, shots: s.shots.map((x, i) => (i === 2 ? { ...x, directionSourceImageId: 'img-5' } : x)) };
  const r = resolveSeriesImages(withDir, allReady(), IMG);
  eq([r.image, r.extras], ['bilde:img-4', [{ label: 'Bilde 5', image: 'bilde:img-5' }]]);
});

test('logikk: bildeknappen beholdes mens bildet lastes eller feilet, skjules bare uten lagret bilde', () => {
  const s = refB().series[0];
  eq(resolveSeriesImages(s, { 'img-1': { state: 'loading' } }, IMG), { image: null, imageId: null, extras: [], documented: true, status: 'loading' });
  eq(resolveSeriesImages(s, { 'img-1': { state: 'failed' } }, IMG).documented, true, 'feilet');
  eq(resolveSeriesImages({ ...s, sourceImageId: null, shots: s.shots.map((x) => ({ ...x, sourceImageId: null })) }, allReady(), IMG), { image: null, imageId: null, extras: [], documented: false, status: 'none' });
});

test('logikk: utløpt bildelenke fornyes – nytt forsøk ber om ny signert lenke', async () => {
  const asked: string[] = [];
  let n = 0;
  const sign = async (path: string) => {
    n += 1;
    asked.push(`${path}?t=${n}`);
    return `${path}?t=${n}`;
  };
  const load = async (url: string) => (url.endsWith('t=1') ? null : `lastet:${url}`);
  eq(await loadStoredImage('u/a.jpg', sign, load), { state: 'ready', image: 'lastet:u/a.jpg?t=2' });
  eq(asked, ['u/a.jpg?t=1', 'u/a.jpg?t=2'], 'to ulike lenker');
  eq(await loadStoredImage('u/b.jpg', async () => null, load), { state: 'failed' }, 'uten lenke');
});

test('logikk: originalutsnitt beholdes i historikken; helt bilde vises når utsnitt mangler', () => {
  const region = { x: 0.1, y: 0.2, w: 0.4, h: 0.3, uncertain: false };
  const r = refB();
  r.series[0] = { ...r.series[0], targetRegion: region };
  const view = buildHistoryView({ program_id: 'free', program_snapshot: null, confirmed_result: r, classification: { programId: 'free', overrides: {} } });
  const crops = view.targets!.crops;
  eq(crops[r.series[0].id], { x: 0.1, y: 0.2, w: 0.4, h: 0.3, source: 'ai', uncertain: false });
  eq(crops[r.series[1].id], undefined, 'serie 2 uten utsnitt');
  eq([seriesImageOption(true, !!crops[r.series[0].id]), seriesImageOption(true, !!crops[r.series[1].id])], ['crop', 'whole']);
  eq(Object.keys(cropsFromResult(r)).length, 1);
});

test('statisk markup: historikkens seriekort viser bildevalg for dokumentert serie under lasting', () => {
  const r = refB();
  const c = classifyScorecard(r, { programId: 'free', overrides: {} });
  const html = (documented: boolean) =>
    renderToStaticMarkup(<ScorecardSeriesGrid series={r.series.slice(0, 1)} classified={{ ...c, series: c.series.slice(0, 1) }} image={null} imageFor={() => null} crops={{}} onOpen={() => undefined} documented={() => documented} />);
  ok(html(true).includes('Original'), 'bildevalg vises når serien er dokumentert');
  ok(!html(false).includes('Original'), 'bildevalg skjules uten dokumentasjon');
});

/* ---------- Skytestilling i historikken ---------- */

test('logikk: skytestilling i gjenoppbygd historikk – avlest, bekreftet, iht. program og ukjent', () => {
  const r = result([
    ser('Serie 1', 1, ['X.1', '9.5', '9.5', '9.5', '9.5'], 'img-1', { positionText: 'Liggende' }),
    ser('Serie 2', 2, ['X.1', '9.5', '9.5', '9.5', '9.5'], 'img-2', { positionText: 'Liggende' }),
    ser('Serie 3', 3, ['X.1', '9.5', '9.5', '9.5', '9.5'], 'img-3'),
  ]);
  const classification: ClassificationInput = { programId: 'free', overrides: { [r.series[1].id]: { positionNotation: 'Kne' } } };
  const view = buildHistoryView({ program_id: 'free', program_snapshot: null, confirmed_result: r, classification });
  eq(view.targets!.classified.series.map(positionLabel), ['Liggende', 'Kne – bekreftet', null]);
  eq(r.series.map((s) => s.positionText ?? null), ['Liggende', 'Liggende', null], 'kildeteksten er uendret');
  eq(positionLabel({ position: null, positionSource: null, expectedPosition: '10L' }), 'Liggende – iht. program');
  eq(positionLabel({ position: null, positionSource: null, expectedPosition: '6K+4L' }), '6K+4L – iht. program');
});

test('statisk markup: stor serievisning viser «Stilling ukjent» som «Ukjent», og bekreftet stilling', () => {
  const r = result([ser('Serie 1', 1, ['X.1', '9.5'], 'img-1')]);
  const render = (classification: ClassificationInput) =>
    renderToStaticMarkup(<ScorecardSeriesViewer series={r.series} classified={classifyScorecard(r, classification)} image={null} crops={{}} initialSeriesId={r.series[0].id} suspended={false} onClose={() => undefined} />);
  ok(render({ programId: 'free', overrides: {} }).includes('>Ukjent<'), 'ukjent stilling');
  ok(render({ programId: 'free', overrides: { [r.series[0].id]: { positionNotation: 'Stående' } } }).includes('Stående – bekreftet'), 'bekreftet stilling');
});

/* ---------- Rediger skudd ---------- */

test('logikk: «Rediger skudd» peker på valgt skudd, ellers på serien', () => {
  eq([editTargetId('s1', 3), editTargetId('s1', null)], ['shot-s1-3', 'series-s1']);
});

test('statisk markup: stor visning før lagring lenker til serien; lagret resultat er kun visning', () => {
  const r = result([ser('Serie 1', 1, ['X.1', '9.5'], 'img-1')]);
  const c = classifyScorecard(r, { programId: 'free', overrides: {} });
  const props = { series: r.series, classified: c, image: null, crops: {}, initialSeriesId: r.series[0].id, suspended: false, onClose: () => undefined };
  ok(renderToStaticMarkup(<ScorecardSeriesViewer {...props} editable />).includes(`href="#series-${r.series[0].id}"`), 'lenke til serien');
  ok(renderToStaticMarkup(<ScorecardSeriesViewer {...props} />).includes('Lagret resultat – kun visning.'), 'historikk er kun visning');
});

/* ---------- Metadata og programadvarsler ---------- */

const DETAILS: ScorecardReadDetails = { eventDate: null, eventNameDate: null, printedAt: null, classField: null, relayOrLane: null, targetDefinition: null, suggestedEventType: null, suggestionReason: null };
const withDetails = (r: ScorecardResult, d: Partial<ScorecardReadDetails>): ScorecardResult => ({ ...r, details: { ...DETAILS, ...d } });
const obs = (order: number, r: ScorecardResult): ImageObservation => ({ imageId: `img-${order}`, imageOrder: order, result: r });

test('logikk: motstridende stevnedato velges ikke automatisk; samme dag med ulik tid er ikke konflikt', () => {
  const a = result([ser('Serie 1', 1, REF_B[0][1], 'img-1')]);
  const b = result([ser('Serie 2', 2, REF_B[1][1], 'img-2')]);
  const conflict = consolidate([obs(1, withDetails(a, { eventDate: '2026-05-01' })), obs(2, withDetails(b, { eventDate: '2026-05-02' }))]);
  eq(conflict.result.details?.eventDate, null);
  ok(conflict.warnings.some((w) => w.includes('ulik stevnedato') && w.includes('ikke valgt automatisk')), 'merknad om datoen');
  const same = consolidate([obs(1, withDetails(a, { printedAt: '2026-05-01 10:12' })), obs(2, withDetails(b, { printedAt: '2026-05-01 10:40' }))]);
  eq([same.result.details?.printedAt, same.warnings.length], ['2026-05-01 10:12', 0]);
  const filled = consolidate([obs(1, withDetails(a, {})), obs(2, withDetails(b, { eventDate: '2026-05-03' }))]);
  eq(filled.result.details?.eventDate, '2026-05-03', 'tomt felt fylles fra senere bilde');
});

const CONFIRMED: ProgramConfirmation = { by: 'user', via: 'program_button', official: false };
const five = (n: number) => ser(`Liggende ${n}`, n, ['X.1', '9.5', '9.5', '9.5', '9.5'], `img-${n}`);
const ten = (label: string, n: number) => ser(label, n, ['X.1', '9.5', '9.5', '9.5', '9.5', '9.5', '9.5', '9.5', '9.5', '9.5'], `img-${n}`);

test('logikk: programbekreftelse avklarer omgang foreslått ut fra rekkefølge og antall skudd', () => {
  const r = result([five(1), five(2), five(3), ten('Grunnlag', 4), ten('Liggende', 5)]);
  const before = classifyScorecard(r, { programId: '15m-35', overrides: {} }).series[4];
  eq([before.role, before.uncertain, before.placementInferred, before.notes.length > 0], ['omgang', true, true, true], 'før bekreftelse');
  const after = classifyScorecard(r, { programId: '15m-35', overrides: {}, programConfirmation: CONFIRMED }).series[4];
  eq([after.role, after.uncertain, after.notes], ['omgang', false, []], 'etter bekreftelse');
});

test('logikk: programbekreftelse fjerner ikke reelle konflikter i serieidentitet', () => {
  const r = result([five(1), five(2), five(3), ten('Grunnlag', 4), ten('Omgang', 5), ten('Omgang', 6)]);
  const c = classifyScorecard(r, { programId: '15m-35', overrides: {}, programConfirmation: CONFIRMED }).series[5];
  eq([c.role, c.uncertain, c.placementInferred], ['unclassified', true, false]);
  ok(c.notes.some((n) => n.includes('ingen (ledig) omgang')), 'merknaden beholdes');
});

test('statisk markup: bekreftet program skjuler bare avklart plassering i seriekortet', () => {
  const inferred = result([five(1), five(2), five(3), ten('Grunnlag', 4), ten('Liggende', 5)]);
  const conflict = result([five(1), five(2), five(3), ten('Grunnlag', 4), ten('Omgang', 5), ten('Omgang', 6)]);
  const tile = (r: ScorecardResult, i: number) => {
    const c = classifyScorecard(r, { programId: '15m-35', overrides: {} });
    return renderToStaticMarkup(
      <ScorecardSeriesGrid series={[r.series[i]]} classified={{ ...c, series: [c.series[i]] }} image={null} crops={{}} onOpen={() => undefined} programConfirmed />,
    );
  };
  ok(!tile(inferred, 4).includes('border-amber-300'), 'avklart omgang uten advarsel');
  ok(tile(conflict, 5).includes('border-amber-300'), 'reell konflikt er fortsatt markert');
});

void (async () => {
  let failed = 0;
  for (const c of cases) {
    try {
      await c.run();
      console.log(`[PASS] ${c.name}`);
    } catch (e) {
      failed += 1;
      console.log(`[FAIL] ${c.name}: ${(e as Error).message}`);
    }
  }
  console.log(`Total: ${cases.length} | Passed: ${cases.length - failed} | Failed: ${failed}`);
  if (failed > 0) process.exitCode = 1;
})();
