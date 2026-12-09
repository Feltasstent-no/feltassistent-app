import { renderToStaticMarkup } from 'react-dom/server';
import { SessionSourceImages } from '../../components/scorecard-import/SessionSourceImages';
import { SessionImportTechnical } from '../../components/scorecard-import/SessionImportTechnical';
import { ScorecardSeriesGrid } from '../../components/scorecard-lab/ScorecardSeriesGrid';
import type { SessionImport } from './import-service';
import type { HistoryView } from './history-view';
import { createEmptyScorecard, createSeries, createShot } from './factory';
import { classifyScorecard, type ClassificationInput } from './program';
import {
  correctionsStatus,
  exactSourceLabel,
  fixedTimeRows,
  groupSourceImages,
  programNameMap,
  programSeriesName,
  sessionTypeDisplay,
  type SessionImportSummary,
} from './history-sources';
import { currentVersionInfo, formatBuildTime, versionInfo } from '../version-info';
import type { ScorecardResult } from './types';
import type { TrainingSeries, TrainingShotRow } from '../../types/database';

/*
 * History page details (P2-B.7). Logic tests call the functions directly. Page-text tests render to static
 * markup (react-dom/server) and only check what is in the page and what starts closed; clicks, layout and
 * mobile view are not exercised. No browser tests here.
 */

type TestCase = { name: string; run: () => void };
const cases: TestCase[] = [];
const test = (name: string, run: TestCase['run']) => cases.push({ name, run });

function eq(actual: unknown, expected: unknown, label = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label} forventet ${e}, fikk ${a}`);
}

const imp = (o: Partial<SessionImportSummary> = {}): SessionImportSummary => ({
  id: 'a', storage_path: 'u/a.jpg', original_filename: 'a.jpg', confirmed_at: null, import_kind: 'single', import_mode: 'new_session', source_type: null, source_id: null, source_system: 'unknown', ...o,
});
const row = (id: string, order: number, o: Partial<TrainingSeries> = {}): TrainingSeries =>
  ({ id, order_index: order, original_label: null, program_series_ref: null, source_image_id: null, scorecard_import_id: 'a', series_role: 'program', shooting_time_seconds: null, ...o }) as TrainingSeries;
const shot = (seriesId: string, n: number) => ({ training_series_id: seriesId, original_shot_number: n }) as TrainingShotRow;

function kongsbergResult(): ScorecardResult {
  const base = createEmptyScorecard();
  const mk = (label: string, n: number, notes: string[]) => ({ ...createSeries('counting', label), id: `s${n}`, seriesNumber: n, shots: notes.map((x, i) => ({ ...createShot(x), shotNumber: i + 1 })) });
  return {
    ...base,
    vendor: 'kongsberg',
    series: [mk('Serie 1', 1, Array(5).fill('X.1')), mk('Serie 2 · S-10', 2, Array(5).fill('9.8')), mk('Serie 3', 3, Array(5).fill('10.2')), mk('Serie 4', 4, Array(10).fill('10.0')), mk('Serie 5 · S-10', 5, Array(10).fill('X.0'))],
  };
}
const PROGRAM: ClassificationInput = { programId: '15m-alt1@2027', classKey: 'klasse_2', scope: 'complete', distanceM: 15, extras: [], overrides: {} };

// Logic tests

test('logikk: eksakt kildetype fra lagret id, deteksjon i bekreftet resultat, eller anlegg + type', () => {
  eq(exactSourceLabel({ source_id: 'megalink_monitor' }), 'Megalink-monitor', 'lagret id');
  eq(exactSourceLabel({ confirmed_result: { sourceDetection: { id: 'kongsberg_monitor' } } }), 'Kongsberg-monitor', 'deteksjon');
  eq(exactSourceLabel({ source_system: 'megalink', source_type: 'scorecard' }), 'Megalink-gravlapp', 'anlegg + type');
  eq(exactSourceLabel({ source_id: 'kongsberg_w5_live' }), 'Kongsberg W5 Live');
});

test('logikk: eldre import uten kildetype gjettes aldri; generell type eller ingen etikett', () => {
  eq(exactSourceLabel({ source_system: 'unknown', source_type: 'monitor' }), null, 'ukjent anlegg');
  eq(exactSourceLabel({}), null, 'ingenting lagret');
  eq(groupSourceImages([imp({ source_type: 'monitor' })], [], [])[0].sourceLabel, 'Elektronisk monitor', 'generell type');
  eq(groupSourceImages([imp()], [], [])[0].sourceLabel, null, 'ingen etikett');
  eq(groupSourceImages([imp({ source_id: 'kongsberg_monitor', source_type: 'monitor' })], [], [])[0].sourceLabel, 'Kongsberg-monitor', 'eksakt foran generell');
});

test('logikk: lesbare programnavn under «Serier og kilder»; originalnavn beholdes separat', () => {
  const result = kongsbergResult();
  const names = programNameMap(classifyScorecard(result, PROGRAM));
  eq(programSeriesName(row('x', 0, { program_series_ref: 'Serie 1', original_label: 'Serie 1' }), names), '1. serie');
  eq(programSeriesName(row('x', 3, { program_series_ref: 'Serie 4', original_label: 'Serie 1' }), names), 'Grunnlag');
  eq(programSeriesName(row('x', 4, { program_series_ref: 'Omgang', original_label: 'S-10', series_role: 'omgang' })), 'Omgang', 'omgang uten klassifisering');
  eq(programSeriesName(row('x', 1, { program_series_ref: 'Serie 2', original_label: 'S-10' })), '2. serie', 'uten klassifisering');
  eq(programSeriesName(row('x', 6, { original_label: 'Egen serie' })), 'Egen serie', 'ukjent navn beholdes');
});

test('logikk: økttype vises én gang', () => {
  eq(sessionTypeDisplay('Banestevne Ørsta', true), { badge: false, metaWord: null }, 'i tittel');
  eq(sessionTypeDisplay('Ørsta', true), { badge: true, metaWord: null }, 'merke');
  eq(sessionTypeDisplay('Kveldstrening', false), { badge: false, metaWord: null }, 'trening i tittel');
  eq(sessionTypeDisplay('Hallen', false), { badge: false, metaWord: 'Trening' }, 'trening i metalinjen');
});

test('logikk: rettelser – ingen, dokumentert antall, ukjent med årsak', () => {
  const a = kongsbergResult();
  const b = { ...a, series: a.series.map((s, i) => (i === 0 ? { ...s, shots: s.shots.map((x, j) => (j === 0 ? { ...x, notation: '9.9' } : x)) } : s)) };
  eq(correctionsStatus({ original_reading: a, confirmed_result: a }), { kind: 'none', text: 'Ingen' });
  eq(correctionsStatus({ original_reading: a, confirmed_result: b }), { kind: 'documented', text: '1 skudd rettet før lagring' });
  eq(correctionsStatus({ original_reading: null, confirmed_result: b, import_kind: 'collection' }).text, 'Ukjent – registreres ikke for import fra flere bilder');
  eq(correctionsStatus({ original_reading: null, confirmed_result: b, import_kind: 'single' }).text, 'Ukjent – opprinnelig avlesning ble ikke lagret');
});

test('logikk: faste serietider – maks fra regelverket, brukt tid bare når den er lagret', () => {
  const result = kongsbergResult();
  const classified = classifyScorecard(result, PROGRAM);
  const rows = fixedTimeRows({ result, classified }, [row('r5', 4, { original_label: 'Serie 5 · S-10', shooting_time_seconds: 61 })]);
  const timed = classified.series.filter((c) => c.fixedTimeSeconds !== null).length;
  eq(rows.length, timed, 'én rad per serie med fast tid');
  if (timed === 0) throw new Error('programmet skal ha faste tider');
  eq(rows, [{ name: 'Omgang', max: '1:15', used: '1:01' }], 'maks og lagret brukt tid');
  const none = fixedTimeRows({ result, classified }, [row('r1', 0, { original_label: 'Serie 1', shooting_time_seconds: 61 })]);
  eq(none[0].used, 'Ukjent', 'tid på en annen serie brukes aldri, og maks blir aldri brukt tid');
  eq(fixedTimeRows(null, []), [], 'uten klassifisering');
});

test('logikk: versjonsinfo – miljø, ekte byggetid og bygg-id; ugyldige verdier blir ukjent', () => {
  const dev = versionInfo('dev', '2026-05-04T10:20:00.000Z', ' 202605041020 ');
  eq([dev.env, dev.builtAt, dev.buildId, dev.aiContract], ['DEV', '2026-05-04T10:20:00.000Z', '202605041020', 'v3']);
  eq(versionInfo(undefined, null, null).env, 'PROD', 'PROD som standard');
  eq(versionInfo('prod', 'ikke-dato', '  ').builtAt, null, 'ugyldig tid');
  eq(versionInfo('prod', 'ikke-dato', '  ').buildId, null, 'tom id');
  eq(formatBuildTime(null), 'Ukjent');
  eq(formatBuildTime('2026-05-04T10:20:00.000Z').includes('2026'), true);
});

test('logikk: utenfor vanlig bygg finnes ingen byggetid – den finnes aldri på', () => {
  const v = currentVersionInfo();
  eq([v.builtAt, v.buildId], [null, null]);
});

test('logikk: versjonsseksjonen i Innstillinger vises bare for DEV (vaktbetingelsen; siden er ikke gjengitt)', () => {
  eq(versionInfo('dev', null, null).env === 'DEV', true);
  eq(versionInfo('prod', null, null).env === 'DEV', false);
  eq(versionInfo('PROD ', null, null).env === 'DEV', false);
});

// Page-text tests (static markup)

test('sidetekst: «Serier og kilder» er lukket som standard; detaljer vises ikke før åpning', () => {
  const series = [row('r1', 0, { original_label: 'Serie 1', program_series_ref: 'Serie 1' }), row('r2', 1, { original_label: 'S-10', program_series_ref: 'Serie 2' })];
  const shots = [1, 2, 3, 4, 5].map((n) => shot('r2', n));
  const html = renderToStaticMarkup(<SessionSourceImages sources={{ imports: [imp({ source_id: 'kongsberg_monitor' })], images: [] }} series={series} shots={shots} />);
  eq(html.includes('Serier og kilder (2)'), true, 'overskrift');
  eq(html.includes('aria-expanded="false"'), true, 'lukket');
  eq(html.includes('Navn på kilden'), false, 'detaljer skjult');
});

test('sidetekst: import- og regelverksinformasjon er lukket som standard', () => {
  const record = { source_id: 'megalink_monitor', source_system: 'megalink', import_kind: 'collection', original_reading: null, confirmed_result: null, program_snapshot: null, ai_model: 'x', imported_at: null, confirmed_at: null, rule_version: null, rule_revision: null } as unknown as SessionImport;
  const view: HistoryView = { programName: null, classLabel: null, distanceM: null, main: null, subresults: [], extras: [], targets: null, warnings: [], ruleNotes: [], verification: null, programConfirmed: false };
  const html = renderToStaticMarkup(<SessionImportTechnical record={record} view={view} shots={[]} />);
  eq(html.includes('Import- og regelverksinformasjon'), true);
  eq(html.includes('aria-expanded="false"'), true, 'lukket');
  eq(html.includes('Rettelser'), false, 'innhold skjult');
});

test('sidetekst: skivetekst er kildenøytral og sier at plasseringen er illustrativ', () => {
  const result = kongsbergResult();
  const html = renderToStaticMarkup(<ScorecardSeriesGrid series={result.series} classified={classifyScorecard(result, PROGRAM)} image={null} crops={{}} onOpen={() => {}} />);
  eq(html.includes('kilden oppgir'), true, 'kildenøytral');
  eq(html.includes('ikke en målriktig gjengivelse av en bestemt DFS-skive'), true, 'normalisert skive');
  eq(/gravlapp/i.test(html), false, 'nevner ikke gravlapp');
  eq(html.includes('ikke et målt treffpunkt'), true, 'illustrativ');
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
