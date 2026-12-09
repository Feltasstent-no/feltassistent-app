import { renderToStaticMarkup } from 'react-dom/server';
import DigitalTarget from '../components/DigitalTarget';
import { EditSessionModal } from '../components/training/EditSessionModal';
import { createEmptyScorecard, createSeries, createShot } from './scorecard/factory';
import { dateSuggestion, defaultTitle, initialSaveDraft, isDefaultTitle, weaponPreselection } from './scorecard/import-metadata';
import { chosenSuggestion, choiceIsComplete, distanceDeviation, distanceOrigin, pickerSuggestions, saveProgramStatus, sourceNoun, suggestionNotes } from './scorecard/program-choice';
import { applySetupSuggestion, classifyScorecard, initialClassification } from './scorecard/program';
import { findCatalogProgram } from './scorecard/program-catalog';
import type { ClassificationInput, ClassifiedScorecard, SetupSuggestion } from './scorecard/program';
import type { ScorecardReadDetails, ScorecardResult } from './scorecard/types';
import { draftFromSession, focusPointPatch, planSessionEdit, typeChangeTotals } from './session-edit';
import {
  DETAIL_ZOOM_FACTOR,
  NORMAL_ZOOM_FACTOR,
  buildTargetView,
  ringLabels,
  viewerReducer,
  viewerStateFor,
  visibleExtent,
} from './target-display';
import { AI_CONTRACT, RELEASE, versionInfo } from './version-info';
import type { TrainingSession } from '../types/database';

/*
 * P2-B.7.1. Each test name starts with its kind: «logikk» calls functions directly, «statisk markup»
 * renders to static HTML without a browser. No live database or real browser is involved here.
 */

type TestCase = { name: string; run: () => void };
const cases: TestCase[] = [];
const test = (name: string, run: () => void) => cases.push({ name, run });

function eq(actual: unknown, expected: unknown, label = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label} forventet ${e}, fikk ${a}`);
}

const near = (a: number, b: number, label = '') => {
  if (Math.abs(a - b) > 1e-9) throw new Error(`${label} forventet ${b}, fikk ${a}`);
};

const DETAILS: ScorecardReadDetails = {
  eventDate: null,
  eventNameDate: null,
  printedAt: null,
  classField: null,
  relayOrLane: null,
  targetDefinition: null,
  suggestedEventType: null,
  suggestionReason: null,
};

function result(o: { date?: string; event?: string; eventDate?: string; nameDate?: string; printed?: string; type?: 'scorecard' | 'monitor' | 'live' } = {}): ScorecardResult {
  const base = createEmptyScorecard();
  return {
    ...base,
    metadata: { ...base.metadata, date: o.date ?? '', eventName: o.event ?? '' },
    details: { ...DETAILS, eventDate: o.eventDate ?? null, eventNameDate: o.nameDate ?? null, printedAt: o.printed ?? null },
    sourceDetection: o.type ? { type: o.type, id: 'unknown', uncertain: false } : null,
    series: [{ ...createSeries('counting', 'S1'), shots: ['X', '9'].map((n) => createShot(n)) }],
  };
}

const suggestion = (o: Partial<SetupSuggestion>): SetupSuggestion =>
  ({ programId: '15m-alt1@2027', scope: 'complete', extras: [], classKey: null, distanceM: null, reasons: [], warnings: [], missing: [], score: 1, ...o }) as SetupSuggestion;

/* ---------- program choice and distance notes ---------- */

test('logikk: felles mangler vises én gang, ikke per forslag', () => {
  const a = suggestion({ programId: 'a', missing: ['class', 'distance'] });
  const b = suggestion({ programId: 'b', missing: ['class', 'distance', 'positions'] });
  const notes = suggestionNotes([a, b], { programId: 'a', overrides: {} }, 'kilden');
  eq(notes.common.length, 2, 'felles');
  eq(notes.own['a-complete'], [], 'ingen egne på a');
  eq(notes.own['b-complete'].length, 1, 'stillinger bare på b');
  eq(notes.common.every((t) => t.includes('i kilden')), true, 'kildenøytralt');
});

test('logikk: kildeord – «gravlappen» bare for papir, ellers «kilden»', () => {
  eq([sourceNoun(result({ type: 'scorecard' })), sourceNoun(result({ type: 'monitor' })), sourceNoun(result({ type: 'live' })), sourceNoun(result())], ['gravlappen', 'kilden', 'kilden', 'kilden']);
});

test('logikk: avstand fra programforslag vises aldri som avlest; avvik beholdes', () => {
  const card = result();
  eq(distanceOrigin(card, { programId: '15m-alt1@2027', overrides: {} }).origin, 'program');
  const read = { ...card, metadata: { ...card.metadata, distanceMeters: 15 } };
  eq(distanceOrigin(read, { programId: '15m-alt1@2027', overrides: {} }).origin, 'read');
  eq(distanceDeviation(read, { programId: '15m-alt1@2027', distanceM: 25, overrides: {} }), 'Avlest avstand er 15 m, valgt avstand er 25 m.');
});

test('logikk: valgt forslag skilles fra bekreftet program; forslag skjules først etter bekreftelse', () => {
  const s = suggestion({ classKey: 'klasse_2' });
  const classified = { scope: 'complete', program: { defaultExtras: [] } } as unknown as ClassifiedScorecard;
  const chosen: ClassificationInput = { programId: s.programId, classKey: 'klasse_2', overrides: {} };
  eq(chosenSuggestion([s], chosen, classified) === s, true, 'tatt i bruk');
  eq(chosenSuggestion([s], { ...chosen, programId: 'annet' }, classified), null, 'annet valg');
  eq([pickerSuggestions([s], false).length, pickerSuggestions([s], true).length], [1, 0], 'kan velge på nytt til bekreftet');
});

const TABLE_ID = '15m-alt1@2027';
const tableClass = () => (findCatalogProgram(TABLE_ID)?.classes ?? [])[0];

test('logikk: «Bruk» uten avlest klasse – forslaget blir valgt for alle omfang, også hovedskyting og grunnlag', () => {
  const card = result({ type: 'monitor' });
  eq(findCatalogProgram(TABLE_ID)!.requiresClass, true, 'tabellprogram krever klasse');
  for (const scope of ['main', 'initial', 'complete'] as const) {
    const s = suggestion({ programId: TABLE_ID, scope, classKey: null, missing: ['class'] });
    const c = applySetupSuggestion(initialClassification, s);
    const classified = classifyScorecard(card, c);
    eq([c.classKey ?? null, classified.variant], [null, null], `${scope}: klasse fortsatt ikke valgt`);
    eq(chosenSuggestion([s, suggestion({ programId: 'annet' })], c, classified) === s, true, `${scope}: forslaget er tatt i bruk og de andre kollapses`);
    eq(choiceIsComplete(classified), false, `${scope}: bekreftelse venter på klasse`);
    eq(saveProgramStatus(classified, false).ok, false, `${scope}: lagring krever fortsatt klasse`);
  }
});

test('logikk: klasse valgt etter forslaget beholder program og omfang og kan bekreftes', () => {
  const card = result({ type: 'monitor' });
  const s = suggestion({ programId: TABLE_ID, scope: 'main', classKey: null, missing: ['class'] });
  const c = { ...applySetupSuggestion(initialClassification, s), classKey: tableClass() };
  const classified = classifyScorecard(card, c);
  eq([c.programId, c.scope, classified.scope], [TABLE_ID, 'main', 'main'], 'valget beholdes');
  eq(chosenSuggestion([s], c, classified) === s, true, 'fortsatt valgt etter klassevalg');
  eq([choiceIsComplete(classified), saveProgramStatus(classified, false).ok], [true, true], 'kan bekreftes og lagres');
});

test('logikk: manuelt programvalg virker uten AI-forslag og uten klasse', () => {
  const card = result({ type: 'monitor' });
  const c: ClassificationInput = { ...initialClassification, programId: TABLE_ID, distanceM: 15 };
  const classified = classifyScorecard(card, c);
  eq(classified.program.id.startsWith('15m-alt1'), true, 'valgt program brukes');
  eq(chosenSuggestion([], c, classified), null, 'ingen forslag kreves');
  eq(classifyScorecard(card, { ...c, classKey: tableClass() }).variant !== null, true, 'klasserad etter klassevalg');
  eq(saveProgramStatus(classifyScorecard(card, { ...c, programId: 'free' }), false).ok, true, 'fritt oppsett kan lagres uten klasse');
});

/* ---------- date and title ---------- */

test('logikk: dato – resultat før stevne før utskrift; konflikt krever valg; monitor uten dato er manuell', () => {
  eq(dateSuggestion(result({ date: '2026-10-12', printed: '2026-10-13' })).value, '2026-10-12', 'resultatdato');
  eq(dateSuggestion(result({ eventDate: '11.10.2026' })).value, '2026-10-11', 'stevnedato');
  const printed = dateSuggestion(result({ printed: '2026-10-13T19:00' }));
  eq([printed.value, printed.origin, !!printed.note], ['2026-10-13', 'printed', true], 'utskrift som forslag');
  const conflict = dateSuggestion(result({ eventDate: '2026-10-11', nameDate: '2026-10-12' }));
  eq([conflict.value, conflict.conflict, conflict.options.length], ['', true, 2], 'konflikt');
  const monitor = dateSuggestion(result({ type: 'monitor' }));
  eq([monitor.value, monitor.origin], ['', 'manual'], 'aldri dagens dato');
});

test('logikk: tittel – dokumentert navn, ellers nøytral standard; supplement beholder øktens tittel', () => {
  eq(defaultTitle(result({ event: 'Haustminiatyr' }), 'training'), 'Haustminiatyr');
  eq([defaultTitle(result(), 'training'), defaultTitle(result(), 'range_match')], ['Importert trening', 'Importert banestevne']);
  eq(defaultTitle(result(), 'training', 'Min økt'), 'Min økt', 'supplement');
  eq([isDefaultTitle('Importert trening'), isDefaultTitle('Min økt')], [true, false]);
});

/* ---------- weapon ---------- */

test('logikk: aktivt oppsett forhåndsvelger våpen; økt og pågående økt går foran; fremmed våpen velges aldri', () => {
  const weapons = [{ id: 'w1' }, { id: 'w2' }];
  eq(weaponPreselection(weapons, { activeWeaponId: 'w2' }), { weaponId: 'w2', origin: 'active_setup', activeUnavailable: false });
  eq(weaponPreselection(weapons, { sessionWeaponId: 'w1', activeWeaponId: 'w2' }).origin, 'session');
  eq(weaponPreselection(weapons, { ongoingWeaponId: 'w1', activeWeaponId: 'w2' }).origin, 'ongoing');
  eq(weaponPreselection(weapons, { activeWeaponId: 'fremmed' }), { weaponId: '', origin: 'none', activeUnavailable: true });
});

test('logikk: lagreutkastet starter med forhåndsvalgt våpen og avlest dato', () => {
  const draft = initialSaveDraft(result({ date: '2026-10-12' }), 'training', weaponPreselection([{ id: 'w1' }], { activeWeaponId: 'w1' }));
  eq([draft.weaponId, draft.weaponOrigin, draft.sessionDate, draft.title], ['w1', 'active_setup', '2026-10-12', 'Importert trening']);
  const manual = { ...draft, weaponId: '', weaponOrigin: 'none' as const };
  eq([manual.weaponId, manual.sessionDate], ['', '2026-10-12'], 'manuelt valg er bare et nytt utkast');
});

/* ---------- editing saved sessions ---------- */

const SESSION: TrainingSession = {
  id: 's1', user_id: 'u1', title: 'Importert trening', session_date: '2026-10-12', discipline_id: null, location: null,
  weapon_id: 'w1', barrel_id: 'b1', ammo_inventory_id: 'a1', class_code: null, weather: null, wind_notes: null, notes: null,
  status: 'completed', session_type: 'training', total_shots: 35, total_score: 344, total_inner_hits: 15,
  max_score_possible: null, score_percentage: null, completed_at: null, created_at: '', updated_at: '',
};
const OWN = [{ id: 'w1' }, { id: 'w2' }];

test('logikk: uendret skjema gir ingen oppdatering', () => {
  const plan = planSessionEdit(SESSION, draftFromSession(SESSION), OWN);
  eq([plan.ok, plan.update, plan.typeChanged], [true, {}, false]);
});

test('logikk: redigering endrer bare tittel, dato, type, våpen og notater – aldri serier, skudd, totaler eller id', () => {
  const plan = planSessionEdit(SESSION, { title: ' Haustminiatyr ', sessionDate: '2026-10-11', sessionType: 'range_match', weaponId: 'w2', notes: 'Bra' }, OWN);
  eq(plan.ok, true);
  eq(Object.keys(plan.update).sort(), ['barrel_id', 'notes', 'session_date', 'session_type', 'title', 'weapon_id'], 'kolonner');
  eq([plan.update.title, plan.update.barrel_id, plan.typeChanged, plan.weaponChanged], ['Haustminiatyr', null, true, true]);
  eq(['id', 'user_id', 'total_score', 'total_shots', 'ammo_inventory_id', 'status'].some((k) => k in plan.update), false, 'urørt');
});

test('logikk: tom tittel, ugyldig dato og andres våpen stoppes', () => {
  const base = draftFromSession(SESSION);
  eq(planSessionEdit(SESSION, { ...base, title: '  ' }, OWN).ok, false, 'tittel');
  eq(planSessionEdit(SESSION, { ...base, sessionDate: '2026-02-30' }, OWN).ok, false, 'dato');
  eq(planSessionEdit(SESSION, { ...base, weaponId: 'fremmed' }, OWN).ok, false, 'våpen');
  eq(planSessionEdit(SESSION, { ...base, weaponId: null }, OWN).update, { weapon_id: null, barrel_id: null }, 'fjerne våpen');
});

test('logikk: typebytte – banestevne får maks og prosent fra hovedseriene, trening mister dem', () => {
  const series = [
    { shot_count: 3, score: 29, inner_hits: 1, series_role: 'sighter' },
    { shot_count: 25, score: 245, inner_hits: 9, series_role: 'program' },
    { shot_count: 10, score: 99, inner_hits: 6, series_role: 'omgang' },
    { shot_count: 5, score: 50, inner_hits: 2, series_role: 'extra' },
  ];
  const toRange = typeChangeTotals({ ...SESSION, total_score: 344 }, series, 'range_match')!;
  eq(toRange.max_score_possible, 350, 'maks bare tellende');
  near(toRange.score_percentage!, (344 / 350) * 100, 'prosent');
  eq(typeChangeTotals(SESSION, series, 'training'), { max_score_possible: null, score_percentage: null }, 'trening');
  eq(typeChangeTotals({ ...SESSION, status: 'active' }, series, 'range_match'), null, 'aktiv økt regnes ved fullføring');
  eq(typeChangeTotals(SESSION, [{ ...series[1], shot_count_known: false }], 'range_match')!.max_score_possible, null, 'ukjent antall');
});

test('logikk: typebytte – 25/35 skudd, delvis dokumentert, bare seriesum, ukjent antall, prøve og ekstra', () => {
  const s = (shot_count: number | null, score: number, series_role: string | null, shot_count_known?: boolean) => ({ shot_count, score, inner_hits: 0, series_role, shot_count_known });
  const at = (score: number, list: ReturnType<typeof s>[]) => typeChangeTotals({ ...SESSION, total_score: score }, list, 'range_match')!;
  const p25 = [s(5, 49, 'program'), s(5, 50, 'program'), s(5, 50, 'program'), s(10, 96, 'program')];
  eq(at(245, p25).max_score_possible, 250, '25 skudd komplett');
  eq(at(344, [...p25, s(10, 99, 'omgang')]).max_score_possible, 350, '35 skudd komplett');
  const partial = at(149, p25.slice(0, 3));
  eq(partial.max_score_possible, 150, 'delvis 35-skudd: maks bare for dokumenterte skudd, aldri 350');
  near(partial.score_percentage!, (149 / 150) * 100, 'delvis prosent');
  eq(at(95, [s(5, 48, 'program'), s(5, 47, 'program')]).max_score_possible, 100, 'bare seriesum med kjent antall');
  eq(at(95, [s(5, 48, 'program'), s(null, 47, 'program', false)]), { max_score_possible: null, score_percentage: null }, 'ukjent antall gir ukjent maks');
  const withSide = [s(10, 95, 'sighter'), ...p25, s(5, 50, 'extra'), s(5, 49, 'unclassified')];
  eq(at(245, withSide).max_score_possible, 250, 'prøveskudd, Ola Five og uklassifisert teller ikke');
  eq(at(0, [s(10, 95, 'sighter'), s(5, 50, 'extra')]), { max_score_possible: null, score_percentage: null }, 'ingen tellende serier');
  eq(typeChangeTotals({ ...SESSION, total_score: 245 }, withSide, 'training'), { max_score_possible: null, score_percentage: null }, 'tilbake til trening');
});

test('logikk: fokuspunkt følger type og tittel', () => {
  const plan = planSessionEdit(SESSION, { ...draftFromSession(SESSION), sessionType: 'range_match', title: 'Ny' }, OWN);
  eq(focusPointPatch(plan), { source_type: 'bane', source_name: 'Ny' });
  eq(focusPointPatch(planSessionEdit(SESSION, draftFromSession(SESSION), OWN)), null);
});

test('statisk markup: redigeringsdialogen har tittel, dato, type, våpen og notater', () => {
  const html = renderToStaticMarkup(<EditSessionModal session={SESSION} onSaved={() => {}} onClose={() => {}} />);
  for (const t of ['Rediger treningsøkt', 'Tittel', 'Dato', 'Trening', 'Banestevne', 'Våpen', 'Notater']) eq(html.includes(t), true, t);
  eq(html.includes('value="2026-10-12"'), true, 'dato fylt inn');
  eq(/aria-checked="true"[^>]*>Trening</.test(html), true, 'nåværende type valgt');
});

/* ---------- zoom and ring numbers ---------- */

const view = buildTargetView(['*.5', 'X.1', '9.4', '7.0'].map((notation, i) => ({ notation, direction: (['N', 'E', 'S', 'W'] as const)[i], uncertain: false, confidence: null })));

test('logikk: fire zoommoduser – Hel 1×, Normal 2,27×, Detalj 4,5×, Auto', () => {
  eq(visibleExtent(view, 'full'), 1);
  near(visibleExtent(view, 'normal'), 1 / NORMAL_ZOOM_FACTOR, 'normal');
  near(visibleExtent(view, 'detail'), 1 / DETAIL_ZOOM_FACTOR, 'detalj');
  eq(visibleExtent(view, 'auto') < 1, true, 'auto zoomer etter serien');
  eq(NORMAL_ZOOM_FACTOR, 2.27);
});

test('logikk: zoommodus beholdes i stor visning, ved seriebytte og ved bytte til originalbilde', () => {
  let s = viewerStateFor('normal');
  s = viewerReducer(s, { type: 'reset_series' });
  s = viewerReducer(s, { type: 'mode', mode: 'original' });
  s = viewerReducer(s, { type: 'mode', mode: 'digital' });
  eq(s.zoom, 'normal');
});

test('logikk: ringnummer 9 er synlig i riktig ring ved 4,5×; ytre ringer bare når de er innenfor', () => {
  const R = 94;
  const W = 99;
  const detail = ringLabels(1 / DETAIL_ZOOM_FACTOR, R, W);
  eq(detail.map((l) => l.value), [9], 'bare 9 får plass');
  const nine = detail[0];
  eq(nine.offset > 0.1 * DETAIL_ZOOM_FACTOR * R && nine.offset < 0.2 * DETAIL_ZOOM_FACTOR * R, true, 'mellom 10- og 9-ringen');
  eq(nine.fontSize >= 6.5, true, 'tydelig størrelse');
  const normal = ringLabels(1 / NORMAL_ZOOM_FACTOR, R, W).map((l) => l.value);
  eq(normal.includes(9) && normal.includes(7) && !normal.includes(1), true, `normal ${normal}`);
  const full = ringLabels(1, R, W);
  eq(full.map((l) => l.value), [1, 2, 3, 4, 5, 6, 7, 8, 9], 'hel skive');
  eq(full[0].fontSize < nine.fontSize, true, 'tekst vokser med zoom');
  eq(ringLabels(1, R, W, true), [], 'små kort uten zoom: ingen ringtall');
  eq(ringLabels(1 / DETAIL_ZOOM_FACTOR, R, W, true).map((l) => l.value), [9], 'små kort med zoom: 9 vises');
});

test('statisk markup: Detalj 4,5× viser ringtall 9, skuddmarkører og estimert-merking', () => {
  const html = renderToStaticMarkup(<DigitalTarget view={view} zoom="detail" />);
  eq(html.includes('data-ring="9"'), true, 'ring 9');
  eq(html.includes('data-ring="5"'), false, 'ring 5 utenfor');
  eq(html.includes('Estimert treffplassering basert på registrerte retnings- og poengdata.'), true);
  eq(html.includes('Zoom 4,5×'), true);
  eq(html.lastIndexOf('data-ring') < html.indexOf('>1<'), true, 'markører tegnes over ringtall');
  const normal = renderToStaticMarkup(<DigitalTarget view={view} zoom="normal" />);
  eq(normal.includes('Zoom 2,27×'), true, 'normal');
});

/* ---------- version ---------- */

test('logikk: versjon P3-A.5 – DFS Beta Polish med byggetid, bygg-id, miljø og AI-kontrakt v3', () => {
  const v = versionInfo('dev', '2026-05-04T10:20:00.000Z', 'abc');
  eq([RELEASE, AI_CONTRACT, v.release, v.env, v.builtAt, v.buildId, v.aiContract], ['P3-A.5 – DFS Beta Polish', 'v3', 'P3-A.5 – DFS Beta Polish', 'DEV', '2026-05-04T10:20:00.000Z', 'abc', 'v3']);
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
