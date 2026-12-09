import { renderToStaticMarkup } from 'react-dom/server';
import { ScorecardProgramPicker } from '../components/scorecard-lab/ScorecardProgramPicker';
import type { ShooterClassSetup } from './dfs-class-config';
import { consolidate, type Consolidation, type ImageObservation } from './scorecard/consolidation';
import { createEmptyScorecard, createSeries, createShot } from './scorecard/factory';
import { mixedSourceLabel } from './scorecard/history-sources';
import { classifyScorecard, initialClassification, innerText, suggestSetups, unambiguousSuggestion, type ClassificationInput } from './scorecard/program';
import { presetClass, presetClassFor, type ClassPreset } from './scorecard/program-choice';
import type { ScorecardResult, ScorecardSeries, ShotDirection } from './scorecard/types';

/*
 * P2-B.7.2 regression A–S. Fixtures are the five stored readings of the failing import, copied by hand.
 * «logikk» calls functions directly; «statisk markup» renders to static HTML. No browser, database or AI.
 */

type Shot = [string, number, ShotDirection | null];
type Region = { x: number; y: number; w: number; h: number; uncertain: boolean };
const R = (x: number, y: number, w: number, h: number, uncertain = false): Region => ({ x, y, w, h, uncertain });

function ser(label: string, o: { n?: number | null; sum: number; inner?: number | null; exp?: number | null; region: Region; shots: Shot[] }): ScorecardSeries {
  return {
    ...createSeries('counting', label),
    seriesNumber: o.n ?? null,
    reportedSum: o.sum,
    reportedInnerTens: o.inner ?? null,
    expectedShotCount: o.exp ?? null,
    targetRegion: o.region,
    shots: o.shots.map(([notation, num, dir]) => ({ ...createShot(notation), shotNumber: num, direction: dir })),
  };
}
const shots = (list: string[], last: ShotDirection | null, dirs?: ShotDirection[]): Shot[] =>
  list.map((v, i) => [v, i + 1, dirs ? dirs[i] : i === list.length - 1 ? last : null]);

function monitor(name: string, s: ScorecardSeries, visible: number, tot: number, target: number | null): ScorecardResult {
  const base = createEmptyScorecard();
  return {
    ...base,
    vendor: 'kongsberg',
    metadata: { ...base.metadata, shooterName: name },
    series: [s],
    reportedTotal: null,
    reportedInnerTens: null,
    sourceDetection: { type: 'monitor', id: 'kongsberg_monitor', uncertain: false },
    panel: {
      index: 0, shooterName: name, club: null, shooterClass: null, lane: null, targetNumber: target, seriesProgram: null,
      visibleSeriesLabel: null, visibleTotal: visible, visibleInnerTens: null, accumulatedTotal: tot, accumulatedInnerTens: null, region: null, uncertain: false,
    },
    completeness: 'in_progress',
  };
}

const G4 = ['9.7', '*.6', 'X.2', '9.7', '9.9', '*.5', '*.6', 'X.2', 'X.0', 'X.4'];
const IMG1 = monitor('Testar Fjosbakk', ser('S-10', { sum: 50, region: R(0.12, 0.168, 0.583, 0.425), shots: shots(['X.4', '*.7', '*.7', 'X.3', '*.6'], 'E') }), 50, 50, null);
const IMG2 = monitor('Testar Fjøsbakk', ser('Serie 1', { sum: 47, region: R(0, 0.192, 0.683, 0.595, true), shots: shots(['X.1', 'X.3', '9.8', '9.6', '9.3'], 'SE') }), 47, 97, null);
const IMG3 = monitor('Testar Fjøsbakk', ser('Serie 1', { sum: 50, region: R(0.131, 0.265, 0.566, 0.4), shots: shots(['X.3', '*.8', 'X.4', '*.5', '*.7'], 'E') }), 50, 147, 2);
const IMG4 = monitor('Testar Fjøsbakk', ser('S-10', { sum: 97, exp: 10, region: R(0, 0.012, 0.65, 0.625), shots: shots(G4, 'S') }), 97, 244, null);

function gravlapp(lastOfThird: ShotDirection = 'SE'): ScorecardResult {
  const base = createEmptyScorecard();
  return {
    ...base,
    vendor: 'kongsberg',
    metadata: { ...base.metadata, shooterName: '' },
    series: [
      ser('3. serie', { n: 3, sum: 50, inner: 3, region: R(0, 0, 0.283, 0.124, true), shots: [['X.4', 3, 'E'], ['*.5', 4, 'E'], ['*.7', 5, lastOfThird]] }),
      ser('10-skudd', { sum: 97, inner: 3, exp: 10, region: R(0, 0.124, 0.283, 0.216), shots: shots(G4, null, ['S', 'W', 'NE', 'E', 'SE', 'SE', 'SW', 'SW', 'S', 'S']) }),
      ser('Omgang', {
        sum: 96,
        inner: 4,
        region: R(0, 0.34, 0.283, 0.218),
        shots: shots(['9.5', '*.7', '9.7', 'X.3', '*.5', '9.7', '*.5', '*.5', 'X.3', '9.8'], null, ['SE', 'S', 'SW', 'S', 'SW', 'S', 'E', 'W', 'S', 'S']),
      }),
    ],
    reportedTotal: 340,
    reportedInnerTens: 13,
    sourceDetection: { type: 'scorecard', id: 'kongsberg_scorecard', uncertain: false },
    panel: {
      index: 0, shooterName: null, club: null, shooterClass: null, lane: null, targetNumber: null, seriesProgram: null,
      visibleSeriesLabel: 'Omgang', visibleTotal: 96, visibleInnerTens: 4, accumulatedTotal: 340, accumulatedInnerTens: 13, region: null, uncertain: false,
    },
    completeness: 'partial',
  };
}

const obs = (order: number, result: ScorecardResult): ImageObservation => ({ imageId: `img-${order}`, imageOrder: order, result });
const MONITORS = [IMG1, IMG2, IMG3, IMG4].map((r, i) => obs(i + 1, r));
const FIVE = [...MONITORS, obs(5, gravlapp())];
const PROGRAM: ClassificationInput = { programId: '15m-alt1@2027', classKey: 'klasse_2', scope: 'complete', distanceM: 15, extras: [], overrides: {} };
const CLASSES = [
  { class_key: 'klasse_2', class_name: 'Klasse 2' },
  { class_key: 'klasse_3', class_name: 'Klasse 3' },
] as ShooterClassSetup[];

type TestCase = { name: string; run: () => void };
const cases: TestCase[] = [];
const test = (name: string, run: () => void) => cases.push({ name, run });
function eq(actual: unknown, expected: unknown, label = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label} forventet ${e}, fikk ${a}`);
}

const shotCount = (r: ScorecardResult) => r.series.filter((s) => s.kind === 'counting').reduce((n, s) => n + s.shots.length, 0);
function main(c: Consolidation) {
  const k = classifyScorecard(c.result, PROGRAM);
  return { k, main: [k.main.sum, innerText(k.main), k.main.shots, Math.round(k.main.decimalSum! * 10) / 10] };
}
/** Order-independent content of a consolidation: series, shots with direction, conflicts, totals. */
function fingerprint(c: Consolidation) {
  return {
    series: c.result.series.map((s) => [s.seriesNumber, s.reportedSum, s.reportedInnerTens, s.shots.map((x) => `${x.shotNumber}:${x.notation}${x.direction ?? '-'}`).join(' ')]),
    conflicts: c.conflicts.map((x) => x.id).sort(),
    total: [c.result.reportedTotal, c.result.reportedInnerTens],
    main: main(c).main,
  };
}
const reorder = (list: ImageObservation[], order: number[]) => order.map((i, pos) => ({ ...list[i], imageOrder: pos + 1 }));

/* ---------- A–K: sources and consolidation ---------- */

test('logikk A: fire monitorbilder gir 244/9, 25 skudd, 256,3, fire serier, ingen konflikter', () => {
  const c = consolidate(MONITORS);
  eq([c.result.series.length, shotCount(c.result), c.conflicts.length, c.warnings], [4, 25, 0, []]);
  eq(main(c).main, [244, '9', 25, 256.3], 'hovedresultat');
  eq(c.result.series.map((s) => s.seriesNumber), [1, 2, 3, 4]);
});

test('logikk B: fem bilder gir 340/13, 35 unike skudd, fem serier og bare reelt retningsavvik', () => {
  const c = consolidate(FIVE);
  const { k, main: m } = main(c);
  eq([c.result.series.length, shotCount(c.result)], [5, 35]);
  eq(m, [340, '13', 35, 357.8], 'hovedresultat');
  eq(k.milestones.map((x) => `${x.label} ${x.sum}/${innerText(x)}`), ['15-skudd 147/6', '10-skudd (grunnlag) 97/3', '25-skudd 244/9']);
  eq(k.omgang && `${k.omgang.sum}/${innerText(k.omgang)}`, '96/4', 'omgang');
  eq(c.conflicts.map((x) => x.id), ['direction:counting:3:5'], 'bare E/SE på serie 3 skudd 5');
  eq(c.warnings, [], 'ingen varsler');
  const same = consolidate([...MONITORS, obs(5, gravlapp('E'))]);
  eq([same.conflicts.length, same.unresolved], [0, 0], 'samme retning gir ingen konflikt');
});

test('logikk C: motsatt rekkefølge gir samme resultat', () => {
  eq(fingerprint(consolidate(reorder(FIVE, [4, 3, 2, 1, 0]))), fingerprint(consolidate(FIVE)));
});

test('logikk D: tilfeldig rekkefølge gir samme resultat', () => {
  const ref = fingerprint(consolidate(FIVE));
  for (const order of [[2, 4, 0, 3, 1], [4, 0, 2, 1, 3], [1, 3, 4, 0, 2]]) eq(fingerprint(consolidate(reorder(FIVE, order))), ref, order.join(','));
});

test('logikk E: duplikat av gravlapp og monitor dobbelttelles ikke', () => {
  const dup = [...FIVE, obs(6, gravlapp()), obs(7, IMG2)];
  eq(fingerprint(consolidate(dup)), fingerprint(consolidate(FIVE)));
});

test('logikk F: gravlapp lagt til etter at monitorbildene er lest og bekreftet', () => {
  const confirmed = consolidate(MONITORS).result;
  const c = consolidate([...MONITORS, obs(5, gravlapp('E'))], {}, confirmed);
  eq([c.result.series.length, shotCount(c.result), c.unresolved], [5, 35, 0]);
  eq(main(c).main, [340, '13', 35, 357.8]);
});

test('logikk G: lagret 25-skuddsresultat suppleres med gravlappen alene', () => {
  const saved = consolidate(MONITORS).result;
  const c = consolidate([obs(5, gravlapp('E'))], {}, saved);
  eq([c.result.series.length, shotCount(c.result), c.unresolved, c.conflicts.length], [5, 35, 0, 0]);
  eq(main(c).main, [340, '13', 35, 357.8]);
  eq(c.result.series.slice(0, 4).map((s) => s.id), saved.series.map((s) => s.id), 'bekreftede serier beholdes');
  const conflict = consolidate([obs(5, gravlapp('SE'))], {}, saved);
  eq([conflict.conflicts.map((x) => x.id), conflict.unresolved], [['confirmed:counting:3'], 0], 'avvik vises, bekreftet beholdes som standard');
  eq(main(conflict).main, [340, '13', 35, 357.8], 'ingen dobbelttelling ved avvik');
});

test('logikk H: manglende retning suppleres fra gravlappen med sporbar kilde; ukjent forblir ukjent', () => {
  const s = consolidate(FIVE).result.series;
  const third = s[2].shots;
  eq(third.map((x) => x.direction), [null, null, 'E', 'E', 'E'], 'serie 3: skudd 1–2 ukjent, ikke konstruert');
  eq([third[2].directionSourceImageId, third[3].directionSourceImageId], ['img-5', 'img-5']);
  eq(s[3].shots.map((x) => x.direction), ['S', 'W', 'NE', 'E', 'SE', 'SE', 'SW', 'SW', 'S', 'S'], 'grunnlag');
  eq(s[3].shots.slice(0, 9).every((x) => x.directionSourceImageId === 'img-5'), true);
  eq(s[0].shots.map((x) => x.direction), [null, null, null, null, 'E'], 'siste skudds retning brukes ikke på andre');
  eq(s[1].shots.map((x) => x.direction), [null, null, null, null, 'SE']);
});

test('logikk I: reelt motstridende skuddverdi blir konflikt', () => {
  const card = gravlapp('E');
  const misread = { ...card, series: card.series.map((s) => (s.label === '10-skudd' ? { ...s, shots: s.shots.map((x) => (x.shotNumber === 3 ? { ...x, notation: 'X.1' } : x)) } : s)) };
  const c = consolidate([...MONITORS, obs(5, misread)]);
  eq(c.conflicts.map((x) => x.id), ['shot:counting:4:3']);
  eq(c.unresolved, 1, 'må avklares før lagring');
  eq(shotCount(c.result), 35, 'ingen ekstra skudd');
});

test('logikk J: blandede kjente kilder merkes ikke «Ukjent kilde»', () => {
  const d = consolidate(FIVE).result.sourceDetection!;
  eq([d.id, d.type], ['mixed', 'unknown']);
  eq(mixedSourceLabel(d.parts, 'kongsberg'), { title: 'Kongsberg · Blandede kilder', detail: '4 monitorbilder · 1 gravlapp' });
  eq(mixedSourceLabel([{ id: 'megalink_monitor', imageIds: ['a'] }, { id: 'kongsberg_scorecard', imageIds: ['b'] }]).title, 'Blandede resultatkilder', 'flere leverandører');
});

test('logikk K: kildetype og utsnitt beholdes per bilde', () => {
  const c = consolidate(FIVE).result;
  eq(c.sourceDetection!.parts, [{ id: 'kongsberg_monitor', imageIds: ['img-1', 'img-2', 'img-3', 'img-4'] }, { id: 'kongsberg_scorecard', imageIds: ['img-5'] }]);
  eq(c.series.map((s) => s.sourceImageId), ['img-1', 'img-2', 'img-3', 'img-4', 'img-5']);
  eq(c.series[0].targetRegion, IMG1.series[0].targetRegion, 'monitorutsnitt');
  eq(c.series[4].targetRegion, gravlapp().series[2].targetRegion, 'gravlapputsnitt');
});

/* ---------- L–R: class from «Min profil» and program picker ---------- */

const ctx = (o: Partial<{ sessionClass: string | null; profileClass: string | null; profileName: string | null }> = {}) => ({
  sessionClass: null, profileClass: 'klasse_2', profileName: 'Testar Fjøsbakk', classes: CLASSES, ...o,
});
const withReadClass = (r: ScorecardResult, cls: string) => ({ ...r, metadata: { ...r.metadata, shooterClass: cls } });

test('logikk L: profilklasse forhåndsvelges når avlest klasse mangler', () => {
  const p = presetClassFor(consolidate(FIVE).result, initialClassification, ctx());
  eq(p, { classKey: 'klasse_2', origin: 'profile', note: null });
  eq(presetClassFor(IMG1, initialClassification, ctx({ profileClass: 'ukjent_klasse' })), null, 'må finnes i klassetabellen');
  eq(presetClassFor(withReadClass(IMG1, '') as ScorecardResult, initialClassification, ctx({ profileName: 'Kari Nordmann' })), null, 'annen skytter');
});

test('logikk M: avlest klasse går foran profilklasse, avviket vises', () => {
  const p = presetClassFor(withReadClass(IMG1, 'Klasse 3'), initialClassification, ctx());
  eq([p?.classKey, p?.origin, !!p?.note], ['klasse_3', 'read', true]);
});

test('logikk N: eksisterende øktklasse går foran avlest og profil ved supplering', () => {
  const p = presetClassFor(withReadClass(IMG1, 'Klasse 3'), initialClassification, ctx({ sessionClass: 'klasse_2' }));
  eq([p?.classKey, p?.origin], ['klasse_2', 'session']);
});

test('logikk O: manuelt klassevalg beholdes', () => {
  eq(presetClassFor(IMG1, { ...initialClassification, classKey: 'klasse_3' }, ctx()), null);
  eq(presetClass({ chosen: 'klasse_3', session: 'klasse_2', read: 'klasse_2', profile: 'klasse_2', otherShooter: false, classes: CLASSES }), null);
});

test('logikk P: profilklasse bekrefter ikke program automatisk', () => {
  const r = consolidate(FIVE).result;
  const s = suggestSetups(r, CLASSES, 'klasse_2');
  eq(s.length > 0, true, 'forslag finnes');
  eq(unambiguousSuggestion(s), null, 'ingen automatisk valg');
  eq(s.every((x) => x.classKey === null && x.missing.includes('class')), true, 'profilklasse fremstilles ikke som avlest');
});

const picker = (r: ScorecardResult, c: ClassificationInput, preset: ClassPreset | null) =>
  renderToStaticMarkup(
    <ScorecardProgramPicker result={r} classified={classifyScorecard(r, c)} classification={c} dfsClasses={CLASSES} onChange={() => undefined} confirmed={false} onConfirmedChange={() => undefined} classPreset={preset} />,
  );

test('statisk markup Q: programvelger med og uten profilklasse', () => {
  const r = consolidate(FIVE).result;
  const preset: ClassPreset = { classKey: 'klasse_2', origin: 'profile', note: null };
  const withProfile = picker(r, { ...initialClassification, programId: PROGRAM.programId, classKey: 'klasse_2' }, preset);
  eq([withProfile.includes('Fra Min profil'), withProfile.includes('er ikke avlest')], [true, true], 'med profil');
  const without = picker(r, { ...initialClassification, programId: PROGRAM.programId }, null);
  eq(without.includes('Fra Min profil'), false, 'uten profil');
  const changed = picker(r, { ...initialClassification, programId: PROGRAM.programId, classKey: 'klasse_3' }, preset);
  eq(changed.includes('Fra Min profil'), false, 'etikett forsvinner når klassen endres');
});

test('logikk R: manglende klasse hindrer ikke programforslag', () => {
  const r = consolidate(FIVE).result;
  const none = suggestSetups(r, CLASSES);
  eq(none.length > 0 && none.some((x) => x.programId === PROGRAM.programId), true);
  const ranked = suggestSetups(r, CLASSES, 'klasse_2');
  eq(ranked.map((x) => x.programId).sort(), none.map((x) => x.programId).sort(), 'profil endrer bare rekkefølge');
});

/* ---------- S: homogeneous imports ---------- */

test('logikk S: homogene importer er uendret', () => {
  const m = consolidate(MONITORS).result.sourceDetection!;
  eq([m.id, m.type], ['kongsberg_monitor', 'monitor']);
  const card = consolidate([obs(1, gravlapp())]);
  eq([card.result.sourceDetection!.id, card.result.series.map((s) => s.label), card.warnings, card.conflicts.length], ['kongsberg_scorecard', ['3. serie', '10-skudd', 'Omgang'], [], 0]);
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
