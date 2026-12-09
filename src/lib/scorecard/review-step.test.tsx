import { renderToStaticMarkup } from 'react-dom/server';
import { ScorecardProgramPicker } from '../../components/scorecard-lab/ScorecardProgramPicker';
import { ScorecardSummary } from '../../components/scorecard-lab/ScorecardSummary';
import { ReviewDetails } from '../../components/scorecard-lab/ReviewDetails';
import { CollectionConflicts } from '../../components/scorecard-import/CollectionConflicts';
import { ProgramLine } from '../../components/scorecard-import/ImportSaveStep';
import type { ShooterClassSetup } from '../dfs-class-config';
import { consolidate } from './consolidation';
import { createEmptyScorecard, createSeries, createShot } from './factory';
import { applySetupSuggestion, classifyScorecard, initialClassification, suggestSetups, type ClassificationInput } from './program';
import { extrasFor, findCatalogProgram, programsFor, quickPicksFor } from './program-catalog';
import {
  choiceNotes,
  choiceSummaryParts,
  documentedShotsText,
  pickerSuggestions,
  saveProgramStatus,
  withProgramConfirmation,
} from './program-choice';
import { validateScorecard } from './validation';
import type { ScorecardResult, ScorecardSeries, SeriesKind } from './types';

/*
 * Review step and program choice (P2-B.6). Logic is tested directly; the review pieces are rendered to static
 * markup (react-dom/server) to check what is in the page and what is closed. This is not visual or browser
 * testing: layout, clicks and real <details> toggling are not exercised.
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

function series(label: string, kind: SeriesKind, count: number, sum: number, inner: number): ScorecardSeries {
  return {
    ...createSeries(kind, label),
    expectedShotCount: count,
    reportedSum: kind === 'sighter' ? null : sum,
    reportedInnerTens: kind === 'sighter' ? null : inner,
    shots: shotsFor(count, sum, inner).map((n) => createShot(n)),
  };
}

/** The owner's Ørskog card: 344/15 main result, Ola Five 50/2, card control 394/17. */
function orskog(reportedTotal = 394): ScorecardResult {
  const base = createEmptyScorecard();
  return {
    ...base,
    vendor: 'megalink',
    metadata: { ...base.metadata, date: '2026-11-13', shooterClass: 'Klasse 2', distanceMeters: 15 },
    series: [
      series('Prøveskudd', 'sighter', 3, 29, 1),
      series('Liggende', 'counting', 5, 49, 0),
      series('Kne', 'counting', 5, 50, 2),
      series('Liggende', 'counting', 5, 50, 4),
      series('6K+4L', 'counting', 10, 96, 3),
      series('Omgang', 'counting', 10, 99, 6),
      series('Liggende', 'counting', 5, 50, 2),
    ],
    reportedTotal,
    reportedInnerTens: 17,
  };
}

const CLASSES = [
  { class_key: 'klasse_2', class_name: 'Klasse 2' },
  { class_key: 'hk416_alle', class_name: 'HK416' },
] as ShooterClassSetup[];
const ALT1 = '15m-alt1@2027';
const KL2: ClassificationInput = { programId: ALT1, classKey: 'klasse_2', scope: 'complete', distanceM: 15, extras: ['ola-five'], overrides: {} };
const noop = () => undefined;

function picker(result: ScorecardResult, classification: ClassificationInput, confirmed: boolean) {
  return renderToStaticMarkup(
    <ScorecardProgramPicker
      result={result}
      classified={classifyScorecard(result, classification)}
      classification={classification}
      dfsClasses={CLASSES}
      onChange={noop}
      confirmed={confirmed}
      onConfirmedChange={noop}
    />,
  );
}

const SUGGESTION_TEXT = /Flere program kan passe det avleste resultatet|Programforslag fra avlest resultat|Programforslaget er tatt i bruk/;

/* 1 */
test('forslag vises før bekreftelse og skjules etter', () => {
  const card = orskog();
  const s = suggestSetups(card, CLASSES);
  assert(s.length > 0, 'lappen gir forslag');
  eq([pickerSuggestions(s, false).length, pickerSuggestions(s, true).length], [Math.min(3, s.length), 0]);
  assert(SUGGESTION_TEXT.test(picker(card, KL2, false)), 'forslag vises i siden før bekreftelse');
  assert(!SUGGESTION_TEXT.test(picker(card, KL2, true)), 'forslag er borte fra siden etter bekreftelse');
  const incomplete = { ...KL2, classKey: null };
  assert(SUGGESTION_TEXT.test(picker(card, incomplete, true)), 'ufullstendig valg kan ikke regnes som bekreftet');
});

/* 2 */
test('automatisk forhåndsvalg holdes adskilt fra brukerens bekreftelse', () => {
  const card = orskog();
  const pre = applySetupSuggestion(initialClassification, suggestSetups(card, CLASSES)[0]);
  eq([pre.programId, pre.classKey, 'programConfirmation' in pre], [ALT1, 'klasse_2', false], 'forhåndsvalg uten bekreftelse');
  const summary = renderToStaticMarkup(
    <ScorecardSummary result={card} classified={classifyScorecard(card, pre)} classification={pre} dfsClasses={CLASSES} onClassificationChange={noop} programConfirmed={false} />,
  );
  assert(summary.includes('Foreløpig – program ikke bekreftet') && !summary.includes('Program bekreftet'), 'merket som foreløpig');

  const classified = classifyScorecard(card, pre);
  const bySave = saveProgramStatus(classified, false);
  const byButton = saveProgramStatus(classified, true);
  eq([bySave.ok && bySave.confirmation, byButton.ok && byButton.confirmation], [
    { by: 'user', via: 'save_button', official: true },
    { by: 'user', via: 'program_button', official: true },
  ]);
  eq(withProgramConfirmation(pre, bySave).programConfirmation, { by: 'user', via: 'save_button', official: true }, 'én bekreftelse ved lagring');

  const noClass = { ...pre, classKey: null };
  const blocked = saveProgramStatus(classifyScorecard(card, noClass), false);
  eq([blocked.ok, 'programConfirmation' in withProgramConfirmation(noClass, blocked)], [false, false], 'uavklart klasse lagres aldri som bekreftet DFS-program');

  const free = saveProgramStatus(classifyScorecard(card, initialClassification), false);
  eq(free.ok && free.confirmation, { by: 'user', via: 'save_button', official: false }, 'fritt oppsett kan lagres, ikke offisielt');
  const local = saveProgramStatus(classifyScorecard(card, { ...KL2, programId: 'orskog-haustminiatyr-2026' }), true);
  eq(local.ok && local.confirmation.official, false, 'lokal tilpasning er ikke offisiell');
});

/* 3 */
test('endring av bekreftet program beholder reelle avvik', () => {
  const card = orskog(395);
  const before = validateScorecard(card);
  for (const c of [KL2, { ...KL2, programId: '15m-alt2@2027' }, initialClassification]) {
    const cl = classifyScorecard(card, c);
    eq([cl.card.totalMatches, cl.card.reportedTotal], [false, 395], `lappavvik under ${c.programId}`);
    eq(validateScorecard(card), before, 'validering avhenger ikke av programvalget');
  }
  const markup = renderToStaticMarkup(
    <ScorecardSummary result={card} classified={classifyScorecard(card, initialClassification)} classification={initialClassification} dfsClasses={CLASSES} onClassificationChange={noop} programConfirmed />,
  );
  assert(markup.includes('lapp 395/17'), 'avviket vises fortsatt');
});

/* 4 */
test('kompakt programlinje', () => {
  const card = orskog();
  const classified = classifyScorecard(card, KL2);
  const parts = choiceSummaryParts(classified, KL2, CLASSES);
  eq(parts, ['15 m', 'Klasse 2', 'Alternativ 1', 'Komplett mesterskapsprogram', 'Ola Five']);
  const line = renderToStaticMarkup(<ProgramLine status={saveProgramStatus(classified, false)} parts={parts} />);
  assert(line.includes('Program · 15 m · Klasse 2 · Alternativ 1 · Komplett mesterskapsprogram · Ola Five'), line);
  assert(line.includes('bekreftes når du trykker «Bekreft og lagre»'), 'sier hva lagreknappen bekrefter');
  eq(choiceSummaryParts(classifyScorecard(card, initialClassification), initialClassification, CLASSES), ['Fritt oppsett / trening']);
});

/* 5 */
test('HK416-merknad skjules for Klasse 2 og vises når relevant', () => {
  const card = orskog();
  const hk = { ...KL2, classKey: 'hk416_alle' };
  const has = (notes: string[]) => notes.some((n) => /HK416/.test(n));
  eq([has(choiceNotes(classifyScorecard(card, KL2), 'klasse_2')), has(choiceNotes(classifyScorecard(card, hk), 'hk416_alle'))], [false, true]);
  const details = (c: ClassificationInput) =>
    renderToStaticMarkup(<ReviewDetails result={card} classified={classifyScorecard(card, c)} classification={c} dfsClasses={CLASSES} />);
  assert(!details(KL2).includes('HK416 står ikke'), 'ikke i detaljene for Klasse 2');
  assert(details(hk).includes('HK416 står ikke'), 'vises for HK416');
});

/* 6 */
test('tekniske detaljer er lukket som standard, mens konflikter fortsatt vises', () => {
  const a = orskog();
  const b: ScorecardResult = { ...a, series: a.series.map((s, i) => (i === 2 ? { ...s, shots: s.shots.map((x, k) => (k === 0 ? createShot('9.5') : x)) } : s)) };
  const consolidation = consolidate([
    { imageId: 'a', imageOrder: 1, result: a },
    { imageId: 'b', imageOrder: 2, result: b },
  ]);
  assert(consolidation.conflicts.length > 0, 'ulik avlesning gir avvik');
  const markup = renderToStaticMarkup(
    <>
      <CollectionConflicts consolidation={consolidation} resolutions={{}} onResolve={noop} />
      <ReviewDetails result={consolidation.result} classified={classifyScorecard(consolidation.result, KL2)} classification={KL2} dfsClasses={CLASSES} readingNotes={consolidation.notes} />
    </>,
  );
  const detailsAt = markup.indexOf('<details');
  assert(detailsAt > 0 && !/<details[^>]*\sopen/.test(markup), 'detaljene er lukket');
  const conflictAt = markup.indexOf('Avvik mellom bildene');
  assert(conflictAt >= 0 && conflictAt < detailsAt, 'avvikene står utenfor de lukkede detaljene');
  assert(!markup.slice(detailsAt).includes(consolidation.conflicts[0].title), 'avvik flyttes ikke inn i detaljene');
});

/* 7 */
test('kompakt Ola Five', () => {
  const card = orskog();
  eq(extrasFor('klasse_2', 15).find((x) => x.id === 'ola-five')?.maxShots, 5);
  const on = picker(card, KL2, false);
  assert(/Ola Five<\/span>[^<]*<span[^>]*>[^<]*tilleggskonkurranse<\/span>[^<]*<span[^>]*>5 ekstra skudd/.test(on), 'én linje med navn og skuddantall');
  assert(!/<details[^>]*\sopen/.test(on), 'detaljer og lokal tilpasning er lukket');
  assert(!picker(card, { ...KL2, extras: [] }, false).includes('Detaljer og lokal tilpasning'), 'ingen detaljer når Ola Five ikke er valgt');
  const confirmed = picker(card, KL2, true);
  assert(confirmed.includes(' · Ola Five') && !confirmed.includes('Detaljer og lokal tilpasning'), 'bekreftet valg viser Ola Five bare i programlinjen');
  const cl = classifyScorecard(card, KL2);
  eq([cl.main.sum, cl.main.innerTens, cl.extras.map((x) => [x.name, x.sum, x.innerTens]), cl.card.computed.sum, cl.card.totalMatches], [344, 15, [['Ola Five', 50, 2]], 394, true]);
});

/* 8 */
test('riktige tekster for dokumentert og ukjent skuddantall', () => {
  eq(documentedShotsText({ competitionShots: 35, individualShots: 35 }), '35 av 35 skudd dokumentert');
  eq(documentedShotsText({ competitionShots: 35, individualShots: 10 }), '10 av 35 skudd dokumentert enkeltvis.');
  eq(documentedShotsText({ competitionShots: null, individualShots: 10 }), '10 individuelle skudd dokumentert. Totalt skuddantall ukjent.');
});

/* 9 */
test('Ørskog skjules fra nye hurtigvalg og forslag, men gamle valg virker', () => {
  const id = 'orskog-haustminiatyr-2026';
  const card = orskog();
  eq(programsFor({ distanceM: 15, classKey: 'klasse_2' }).some((p) => p.id === id), false, 'programliste');
  eq(quickPicksFor('klasse_2', null).some((q) => q.programId === id), false, 'hurtigvalg');
  eq(suggestSetups(card, CLASSES).some((s) => s.programId === id), false, 'forslag');
  assert(!picker(card, KL2, false).includes('Ørskog'), 'ikke i siden for nytt valg');
  const local = findCatalogProgram(id)!;
  eq([local.level, local.selectable], ['local', false]);
  const old = classifyScorecard(card, { ...KL2, programId: id, extras: undefined });
  eq([old.program.id, old.main.sum, old.main.innerTens, old.extras.map((x) => x.name)], [id, 344, 15, ['Ola Five']], 'lagret Ørskog-valg');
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
