import { createEmptyScorecard, createSeries, createShot } from './factory';
import { classifyScorecard, initialClassification, suggestSetups, type ClassificationInput } from './program';
import {
  ACTIVE_RULE_VERSION,
  baneProgramFor,
  classDisplayName,
  EXTRA_CATALOG,
  extrasFor,
  findCatalogProgram,
  findExtra,
  matchClassKey,
  PROGRAM_CATALOG,
  programsFor,
  QUICK_PICKS,
  quickPicksFor,
  rankExtra,
  RULE_VERSIONS,
  ruleVersionForDate,
  verificationFor,
} from './program-catalog';
import { segmentShots, TABLES_2027, type ProgramTable } from './program-tables-2027';
import type { ScorecardResult, ScorecardSeries, SeriesKind } from './types';

/*
 * Reference values are the owner's confirmed readings of the Ørskog card; shots are constructed to give them.
 * Corrected expectations from P2-A.3 (Skytterboka 2027 rev. 1) are marked "Korrigert" where they replace 2026 ones.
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

function series(label: string, kind: SeriesKind, count: number, sum: number, inner: number): ScorecardSeries {
  return {
    ...createSeries(kind, label),
    expectedShotCount: count,
    reportedSum: kind === 'sighter' ? null : sum,
    reportedInnerTens: kind === 'sighter' ? null : inner,
    shots: shotsFor(count, sum, inner).map((n) => createShot(n)),
  };
}

const card = (list: ScorecardSeries[], total: number | null = null, inner: number | null = null): ScorecardResult => ({
  ...createEmptyScorecard(),
  vendor: 'megalink',
  series: list,
  reportedTotal: total,
  reportedInnerTens: inner,
});

function orskog(extra: ScorecardSeries[] = [series('Liggende', 'counting', 5, 50, 2)]): ScorecardResult {
  const base = createEmptyScorecard();
  return {
    ...base,
    vendor: 'megalink',
    metadata: { ...base.metadata, date: '2026-11-13', shooterClass: 'Klasse 2' },
    series: [
      series('Prøveskudd', 'sighter', 3, 29, 1),
      series('Liggende', 'counting', 5, 49, 0),
      series('Kne', 'counting', 5, 50, 2),
      series('Liggende', 'counting', 5, 50, 4),
      series('6K+4L', 'counting', 10, 96, 3),
      series('Omgang', 'counting', 10, 99, 6),
      ...extra,
    ],
    reportedTotal: 394,
    reportedInnerTens: 17,
  };
}

const sumOf = (s: { sum: number; innerTens: number }) => [s.sum, s.innerTens];
const input = (programId: string, rest: Partial<ClassificationInput> = {}): ClassificationInput => ({ programId, overrides: {}, ...rest });
const pick = (id: string) => QUICK_PICKS.find((q) => q.id === id)!;
const ALT1 = '15m-alt1@2027';
const ALT2 = '15m-alt2@2027';
const programOf = (t: ProgramTable) => PROGRAM_CATALOG.find((p) => p.table?.title === t.title && p.level === 'official')!;

test('katalog: unike id-er, kilder, versjon og gyldighet; 2027 verifisert, 2026 historisk', () => {
  const ids = PROGRAM_CATALOG.map((p) => p.id);
  eq(new Set(ids).size, ids.length, 'unike');
  for (const p of PROGRAM_CATALOG.filter((x) => x.level === 'official' || x.level === 'subprogram')) {
    if (!p.ruleVersion || !p.validFrom || p.sources.length === 0) throw new Error(`${p.id} mangler versjon/kilde`);
    // Korrigert: 2027-tabellene er lest og kan være verifisert; 2026 er fortsatt aldri verifisert.
    if (p.ruleVersion === '2026' && (p.verification === 'verified' || p.selectable)) throw new Error(`${p.id}: 2026 er historisk`);
  }
  eq(['15m-15', '15m-25', '15m-35', 'bane-15', 'bane-25', 'bane-35'].every((id) => findCatalogProgram(id)?.ruleVersion === '2026'), true, 'gamle id-er løses');
});
test('regelversjoner: 2026 og 2027 adskilt, 2027 rev. 1 gjelder fra 2026-10-01', () => {
  const v26 = findCatalogProgram('15m-35')!;
  const v27 = findCatalogProgram(ALT1)!;
  eq([v26.ruleVersion, v27.ruleVersion, v27.validFrom, v27.table?.revision, ACTIVE_RULE_VERSION], ['2026', '2027', '2026-10-01', 1, '2027']);
  eq([RULE_VERSIONS.find((r) => r.version === '2027')!.revision, v26.validTo! < v27.validFrom!], [1, true], 'rev. 1, ikke overlappende');
  eq([ruleVersionForDate('2026-03-01'), ruleVersionForDate('2026-11-13 18:00'), ruleVersionForDate('')], ['2026', '2027', null]);
});
test('filter: avstand, klasse og bare 2027 i velgeren', () => {
  // Korrigert: 15 m gir alternativ 1/2 (2027) i stedet for 2026-utgavene 35/25/15.
  // Korrigert (P2-B.6): Ørskog Haustminiatyr er lokal og historisk og tilbys ikke for nye valg.
  eq(programsFor({ distanceM: 15, classKey: null }).map((p) => p.id), [ALT1, ALT2], '15 m');
  eq(programsFor({ distanceM: 300, classKey: 'klasse_3' }).map((p) => p.id), ['bane-200-300@2027'], '300 m');
  eq(programsFor({ distanceM: 100, classKey: 'klasse_3' }).map((p) => p.id), [], 'klasse 3 ikke på 100 m');
  eq([extrasFor('nybegynner_ung').length, extrasFor('klasse_2').map((x) => x.id)], [0, ['ola-five']], 'Ola Five ikke for NU');
});
test('klasse endrer skuddantall og finale (2027)', () => {
  const c = orskog([]);
  // Korrigert: Klasse 1 har 10L finale i 2027 (2026: «ingen omgang, 25-skudd»).
  const kl1 = classifyScorecard(c, input(ALT1, { classKey: 'klasse_1' }));
  eq([kl1.variant?.label, kl1.program.omgang?.shots, kl1.main.label, sumOf(kl1.main)], ['Klasse 1', 10, '35-skudd', [344, 15]]);
  // Korrigert (P2-B): V75 har 180 s finale i 2027; fast tid kommer fra programmet, ikke fra lappen.
  const v75 = classifyScorecard(c, input(ALT1, { classKey: 'veteran_73' }));
  eq([v75.variant?.label, v75.series[5].fixedTimeSeconds, v75.series[5].timeSource, v75.series[5].actualTimeSeconds, sumOf(v75.main)], ['V75', 180, 'program', null, [344, 15]], 'V75');
  eq(classifyScorecard(c, input(ALT1, { classKey: 'klasse_2' })).variant?.series?.map((s) => s.position), ['5L', '5K', '5L', '6K+4L'], 'serier kl. 2');
});
test('Ørskog: alt. 1 kl. 2 + Ola Five – alle delresultater og lappens kontrollsum', () => {
  const q = pick('alt1-complete-ola');
  const c = classifyScorecard(orskog(), input(q.programId, { scope: q.scope, extras: q.extras, classKey: 'klasse_2' }));
  eq(c.milestones.map((m) => [m.label, ...sumOf(m)]), [['15-skudd', 149, 6], ['10-skudd (grunnlag)', 96, 3], ['25-skudd', 245, 9]], 'delsummer');
  eq([c.main.label, ...sumOf(c.main), c.main.complete], ['35-skudd', 344, 15, true], 'hoved');
  eq([c.omgang?.label, ...sumOf(c.omgang!)], ['Omgang', 99, 6], 'omgang');
  eq(c.extras.map((e) => [e.name, e.extraId, ...sumOf(e), e.maxShots, e.maxTimeSeconds]), [['Ola Five', 'ola-five', 50, 2, 5, 60]], 'Ola Five');
  eq([...sumOf(c.card.computed), c.card.computed.shots, c.card.totalMatches, c.card.innerMatches], [394, 17, 40, true, true], 'lappen');
  eq([c.series[6].role, c.series[6].uncertain, c.issues, sumOf(c.sighters)], ['extra', false, [], [29, 1]], 'ingen avvik');
  eq(c.main.seriesIds.includes(c.series[6].seriesId) || c.main.seriesIds.includes(c.series[0].seriesId), false, 'Ola Five og prøveskudd utenfor');
  const old = classifyScorecard(orskog(), input('15m-35', { extras: ['ola-five'], classKey: 'klasse_2' }));
  eq([old.milestones.map((m) => m.label), sumOf(old.main)], [['15-skudd', '25-skudd'], [344, 15]], 'historisk 2026-id virker');
});
test('Ola Five: makstid er aldri brukt tid; faktisk tid bare fra brukeren', () => {
  const c0 = orskog();
  const base = input('15m-35', { extras: ['ola-five'] });
  const c = classifyScorecard(c0, base);
  eq([c.series[6].maxTimeSeconds, c.series[6].actualTimeSeconds, c.series[6].fixedTimeSeconds, c.series[6].timeSource, c.extras[0].actualTimeSeconds], [60, null, null, null, null]);
  eq(classifyScorecard(c0, { ...base, overrides: { [c0.series[6].id]: { actualTimeSeconds: 42 } } }).extras[0].actualTimeSeconds, 42, 'brukt tid');
  const over = classifyScorecard(c0, { ...base, overrides: { [c0.series[6].id]: { actualTimeSeconds: 75 } } });
  eq(over.series[6].notes.some((n) => n.includes('over makstiden')), true, 'over makstid');
});
test('Ola Five: rangering på poeng, deretter faktisk tid', () => {
  const r = rankExtra(findExtra('ola-five')!, [
    { id: 'a', sum: 49, innerTens: 3, actualTimeSeconds: 15 },
    { id: 'b', sum: 50, innerTens: 0, actualTimeSeconds: 35 },
    { id: 'c', sum: 50, innerTens: 1, actualTimeSeconds: 20 },
    { id: 'd', sum: 48, innerTens: 0, actualTimeSeconds: null },
    { id: 'e', sum: 48, innerTens: 0, actualTimeSeconds: 30 },
  ]);
  eq(r.map((x) => [x.id, x.rank, x.timeMissing]), [['c', 1, false], ['b', 2, false], ['a', 3, false], ['d', 4, true], ['e', 4, false]]);
});
test('tillegg: for mange skudd, lokal tilpasning og manglende serie', () => {
  const six = orskog([series('Liggende', 'counting', 6, 58, 1)]);
  eq(classifyScorecard(six, input('15m-35', { extras: ['ola-five'] })).series[6].role, 'unclassified', '6 skudd er ikke Ola Five');
  const adapted = classifyScorecard(six, input('15m-35', { extras: ['ola-five'], extraAdjustments: { 'ola-five': { maxShots: 6, note: 'Lokalt: 6 skudd' } } }));
  eq([adapted.series[6].role, adapted.extras[0].maxShots, adapted.extras[0].adjustment?.note, adapted.issues], ['extra', 6, 'Lokalt: 6 skudd', []]);
  eq(classifyScorecard(orskog([]), input('15m-35', { extras: ['ola-five'] })).issues, ['Valgt tilleggskonkurranse Ola Five ble ikke funnet i kilden.']);
  eq([EXTRA_CATALOG.find((x) => x.id === 'ola-five')!.sighters, findExtra('ola-five')!.verification], [false, 'partially_verified'], 'Ola Five ikke verifisert');
});
test('brukeren kan fortsatt overstyre automatisk tilleggsplassering', () => {
  const c0 = orskog();
  const c = classifyScorecard(c0, input(ALT1, { classKey: 'klasse_2', extras: ['ola-five'], overrides: { [c0.series[6].id]: { role: 'unclassified' } } }));
  eq([c.series[6].role, c.extras.length, c.unclassified.shots, sumOf(c.card.computed), sumOf(c.main)], ['unclassified', 0, 5, [394, 17], [344, 15]]);
  const renamed = classifyScorecard(c0, input('15m-35', { extras: ['ola-five'], overrides: { [c0.series[6].id]: { extraName: 'Ola Five finale' } } }));
  eq(renamed.extras.map((e) => e.name), ['Ola Five finale'], 'eget navn');
});
test('andre navngitte tillegg og flere tillegg i rekkefølge', () => {
  const c0 = orskog([series('Liggende', 'counting', 5, 50, 2), series('Klubbmester', 'counting', 3, 29, 1)]);
  const c = classifyScorecard(c0, input(ALT1, {
    classKey: 'klasse_2',
    extras: ['ola-five', 'egen-km'],
    customExtras: [{ id: 'egen-km', name: 'Klubbmester', maxShots: 3, maxTimeSeconds: null }],
  }));
  eq(c.extras.map((e) => [e.name, ...sumOf(e), e.shots]), [['Ola Five', 50, 2, 5], ['Klubbmester', 29, 1, 3]]);
  eq([sumOf(c.main), c.issues], [[344, 15], []]);
});
test('lokal tilpasning: Ørskog Haustminiatyr tar med Ola Five av seg selv', () => {
  const local = findCatalogProgram('orskog-haustminiatyr-2026')!;
  // Korrigert: bygger nå på 15 m alt. 1 (2027) og krever klasse, som alle 2027-tabellprogram.
  eq([local.level, local.basedOn, local.defaultExtras, local.sources[0].url?.includes('haustminiatyr-orskog')], ['local', ALT1, ['ola-five'], true]);
  const c = classifyScorecard(orskog(), input(local.id, { classKey: 'klasse_2' }));
  eq([sumOf(c.main), c.extras.map((e) => [e.name, ...sumOf(e)]), c.issues], [[344, 15], [['Ola Five', 50, 2]], []]);
  eq(classifyScorecard(orskog(), input(local.id, { classKey: 'klasse_2', extras: [] })).extras.length, 0, 'kan velges bort');
});
test('egendefinert program', () => {
  const c = classifyScorecard(orskog([]), input('custom', { custom: { name: 'Klubbstevne', programShots: 15, milestones: [10], omgangShots: 10, omgangTimeSeconds: 90 } }));
  eq([c.program.name, c.program.level, c.program.verification], ['Klubbstevne', 'custom', 'needs_confirmation']);
  eq(c.milestones.map((m) => [m.label, ...sumOf(m)]), [['10-skudd', 99, 2], ['15-skudd', 149, 6]]);
  eq([c.series[4].role, c.series[4].fixedTimeSeconds, c.series[5].role, c.main.label], ['omgang', 90, 'unclassified', '25-skudd']);
});
test('forslag fra lappen: flere alternativer, Ola Five og klasse – aldri brukt automatisk', () => {
  const classes = [{ class_key: 'klasse_2', class_name: 'Klasse 2' }, { class_key: 'veteran_55', class_name: 'Veteran 55' }];
  // Korrigert: suggestSetup (ett forslag med regelversjon) er erstattet av suggestSetups (sortert liste).
  const s = suggestSetups(orskog(), classes);
  eq([s[0].programId, s[0].scope, s[0].extras, s[0].classKey, s.length > 1], [ALT1, 'complete', ['ola-five'], 'klasse_2', true]);
  eq(s[0].reasons.some((r) => r.includes('Ola Five')), true, 'Ola Five må bekreftes');
  eq(suggestSetups(orskog([]), classes)[0].extras, [], 'uten femte serie');
  eq([matchClassKey('V55', classes), matchClassKey('kl. 2', classes), matchClassKey('Ukjent', classes)], ['veteran_55', 'klasse_2', null]);
  eq(classifyScorecard(orskog(), initialClassification).program.id, 'free', 'ikke brukt');
});

/* ---------- Skytterboka 2027 rev. 1: matrise for alle 55 tabelloppføringer ---------- */

test('matrise: 55 klasse-/programoppføringer gir riktig oppsett, skuddantall og finale', () => {
  let entries = 0;
  for (const t of TABLES_2027) {
    const p = programOf(t);
    for (const row of t.rows) {
      for (const classKey of row.classes) {
        entries += 1;
        const list = [series('Prøveskudd', 'sighter', 2, 19, 0), ...row.series.map((n) => series(n, 'counting', segmentShots(n), segmentShots(n) * 10, 0))];
        if (row.final) list.push(series('Omgang', 'counting', segmentShots(row.final), segmentShots(row.final) * 10, 0));
        const mainShots = row.series.reduce((a, n) => a + segmentShots(n), 0);
        const total = mainShots + (row.final ? segmentShots(row.final) : 0);
        const c = classifyScorecard(card(list, total * 10, 0), input(p.id, { classKey, distanceM: t.distances[0] }));
        const tag = `${t.key}/${row.label}`;
        eq([c.variant?.label, c.variant?.finalNotation, c.main.label, c.main.shots, c.main.sum, c.main.complete], [row.label, row.final, `${total}-skudd`, total, total * 10, true], tag);
        eq([c.omgang === null, c.sighters.shots, c.card.totalMatches, c.issues], [!row.final, 2, true, []], `${tag} lag`);
        const initial = row.series.slice(0, 3).reduce((a, n) => a + segmentShots(n), 0);
        eq(c.milestones.slice(0, 2).map((m) => [m.label, m.shots]), [[`${initial}-skudd`, initial], [`${mainShots - initial}-skudd (grunnlag)`, mainShots - initial]], `${tag} delresultater`);
      }
    }
  }
  eq([entries, TABLES_2027.map((t) => t.rows.length)], [55, [18, 18, 10, 9]], 'antall oppføringer');
});
test('matrise: kl. 1 har finale, SK1/SK2/NU/Jeger ikke; Jeger 15 skudd; V75; HK416 bare ute', () => {
  const row = (key: ProgramTable['key'], label: string) => TABLES_2027.find((t) => t.key === key)!.rows.find((r) => r.label === label)!;
  eq([row('innendors-alt1', 'Klasse 1').final, row('innendors-alt1', 'SK1').final, row('innendors-alt1', 'SK2').final, row('innendors-alt1', 'NU').final], ['10L', null, null, null]);
  eq([row('bane-200-300', 'Klasse 1').final, row('bane-100', 'SK1').final, row('bane-100', 'SK2').final, row('innendors-alt1', 'Åpen').final], ['10L', null, null, null]);
  const jeger = classifyScorecard(card([5, 5, 5].map(() => series('L', 'counting', 3, 30, 0)).concat(series('L', 'counting', 6, 60, 0))), input(ALT1, { classKey: 'jegerklassen' }));
  eq([jeger.main.label, jeger.main.shots, jeger.milestones.map((m) => m.label), jeger.issues], ['15-skudd', 15, ['9-skudd', '6-skudd (grunnlag)'], []], 'Jeger');
  eq([jeger.milestones, [jeger.main]].flat().some((m) => m.label === '25-skudd'), false, 'Jeger får aldri 25-skudd');
  const hk = TABLES_2027.filter((t) => t.rows.some((r) => r.classes.includes('hk416_alle'))).map((t) => t.key);
  eq(hk, ['bane-200-300'], 'HK416');
  eq(TABLES_2027.flatMap((t) => t.rows.map((r) => r.label)).includes('V73'), false, 'ingen V73');
  eq([classDisplayName({ class_key: 'veteran_73', class_name: 'Veteran 73' }), matchClassKey('V75', [{ class_key: 'veteran_73', class_name: 'Veteran 73' }])], ['V75', 'veteran_73']);
  eq([matchClassKey('SK1', [{ class_key: 'skytterklasse_1', class_name: 'Skytterklasse 1' }]), matchClassKey('2', [{ class_key: 'klasse_2', class_name: 'Klasse 2' }])], ['skytterklasse_1', 'klasse_2']);
});
test('matrise: 100 m har egen klassefordeling, 200 og 300 m deler én definisjon', () => {
  const b100 = baneProgramFor(100)!;
  eq([b100.id, b100.classes?.includes('klasse_1'), b100.classes?.includes('skytterklasse_1'), b100.table?.printedPage, b100.table?.pdfPage], ['bane-100@2027', false, true, 118, 123]);
  eq([baneProgramFor(200)!.id, baneProgramFor(200) === baneProgramFor(300), baneProgramFor(300)!.table?.printedPage], ['bane-200-300@2027', true, 117]);
  eq([findCatalogProgram(ALT1)!.table?.printedPage, findCatalogProgram(ALT2)!.table?.printedPage, findCatalogProgram(ALT1)!.table?.pdfPage], [122, 123, 127], 'sider');
});
test('alt. 2: serie 4 samlet eller delt i to (5+5) gir samme delresultat, råserier urørt', () => {
  const head = [series('5L', 'counting', 5, 50, 1), series('5K', 'counting', 5, 49, 0), series('5L', 'counting', 5, 48, 0)];
  const whole = classifyScorecard(card([...head, series('5K+5L', 'counting', 10, 97, 2), series('Omgang', 'counting', 10, 99, 3)]), input(ALT2, { classKey: 'klasse_2', distanceM: 15 }));
  const splitCard = card([...head, series('5K', 'counting', 5, 48, 1), series('5L', 'counting', 5, 49, 1), series('Omgang', 'counting', 10, 99, 3)]);
  const split = classifyScorecard(splitCard, input(ALT2, { classKey: 'klasse_2', distanceM: 15 }));
  for (const c of [whole, split]) {
    eq([c.milestones.map((m) => [m.label, ...sumOf(m), m.complete]), sumOf(c.main), c.issues], [[['15-skudd', 147, 1, true], ['10-skudd (grunnlag)', 97, 2, true], ['25-skudd', 244, 3, true]], [343, 6], []]);
  }
  eq([split.series.length, split.series[3].normalizedName, split.series[4].normalizedName, split.series[3].originalName, split.milestones[1].seriesIds.length], [6, 'Serie 4, del 1', 'Serie 4, del 2', '5K', 2]);
  eq(splitCard.series.map((s) => s.shots.length), [5, 5, 5, 5, 5, 10], 'råserier ikke slått sammen');
  const asAlt1 = classifyScorecard(splitCard, input(ALT1, { classKey: 'klasse_2', distanceM: 15 }));
  eq(asAlt1.issues.some((i) => i.includes('delt i kilden')), true, 'alt. 1 varsler delt serie');
  const s = suggestSetups(splitCard, [{ class_key: 'klasse_2', class_name: 'Klasse 2' }]);
  eq([s[0].programId, s[0].reasons.some((r) => r.includes('delt i to'))], [ALT2, true], 'forslag alt. 2');
});
test('ukjent klasse gir ingen standardoppsett', () => {
  const c0 = orskog([]);
  const none = classifyScorecard(c0, input(ALT1));
  eq([none.program.programShots, none.variant, none.milestones.length, none.issues[0].startsWith('Velg DFS-klasse')], [null, null, 0, true], 'uten klasse');
  const hk = classifyScorecard(c0, input(ALT1, { classKey: 'hk416_alle' }));
  eq([hk.program.programShots, hk.main.label, hk.issues[0].includes('står ikke i')], [null, 'Resultat uten programoppsett', true], 'HK416 inne');
  eq([sumOf(hk.card.computed), hk.series.every((s) => s.role !== 'omgang')], [[344, 15], true], 'lappen beholdes');
  eq(quickPicksFor('hk416_alle', null).some((q) => q.programId === ALT1 || q.programId === ALT2), false, 'ingen innendørs hurtigvalg');
  eq(classifyScorecard(c0, input('bane-100@2027', { classKey: 'klasse_1' })).program.programShots, null, 'kl. 1 ikke på 100 m');
});
test('prøveskudd mellom tellende serier telles aldri og diktes ikke opp', () => {
  const c0 = card([
    series('Prøveskudd', 'sighter', 3, 28, 0),
    series('5L', 'counting', 5, 50, 1),
    series('5L', 'counting', 5, 49, 0),
    series('Prøveskudd', 'sighter', 2, 20, 1),
    series('5L', 'counting', 5, 48, 0),
    series('10L', 'counting', 10, 97, 2),
  ]);
  const c = classifyScorecard(c0, input('bane-100@2027', { classKey: 'skytterklasse_1', distanceM: 100 }));
  eq([c.series.map((s) => s.normalizedName), sumOf(c.main), c.main.label, c.sighters.shots, c.issues], [['Prøveskudd 1', 'Serie 1', 'Serie 2', 'Prøveskudd 2', 'Serie 3', 'Serie 4'], [244, 3], '25-skudd', 5, []]);
  eq([c.series[3].notes.some((n) => n.includes('mellom tellende')), c.card.computed.shots, c.omgang], [true, 25, null], 'mellomliggende prøveskudd');
  const without = classifyScorecard(card(c0.series.filter((s) => s.kind === 'counting')), input('bane-100@2027', { classKey: 'skytterklasse_1' }));
  eq([without.sighters.shots, without.series.length], [0, 4], 'ingen oppdiktede prøveskudd');
});
test('Åpen klasse 200/300 m: omgang som eget tillegg påvirker ikke 25-skuddsresultatet', () => {
  const c0 = card([...[1, 2, 3].map(() => series('5V', 'counting', 5, 50, 0)), series('10V', 'counting', 10, 95, 1), series('Omgang', 'counting', 10, 98, 2)]);
  const base = input('bane-200-300@2027', { classKey: 'aapen_klasse', distanceM: 300 });
  const c = classifyScorecard(c0, { ...base, extras: ['aapen-omgang'] });
  eq([c.main.label, sumOf(c.main), c.omgang, c.extras.map((e) => [e.name, ...sumOf(e)]), c.issues], ['25-skudd', [245, 1], null, [['Omgang – Åpen klasse', 98, 2]], []]);
  const plain = classifyScorecard(c0, base);
  eq([plain.series[4].role, sumOf(plain.main)], ['unclassified', [245, 1]], 'uten tillegg');
  eq([extrasFor('aapen_klasse', 300).map((x) => x.id), extrasFor('aapen_klasse', 15).map((x) => x.id), extrasFor('klasse_2', 300).map((x) => x.id)], [['ola-five', 'aapen-omgang'], ['ola-five'], ['ola-five']]);
});
test('omfang: innledende, hovedskyting og komplett for samme klasse', () => {
  const c0 = orskog([]);
  const at = (scope: 'initial' | 'main' | 'complete') => classifyScorecard(c0, input(ALT1, { classKey: 'klasse_2', scope }));
  eq([at('initial').main.label, ...sumOf(at('initial').main)], ['15-skudd', 149, 6], 'innledende');
  eq([at('main').main.label, ...sumOf(at('main').main), at('main').omgang, at('main').series[5].role], ['25-skudd', 245, 9, null, 'unclassified'], 'hovedskyting');
  eq([at('complete').main.label, ...sumOf(at('complete').main)], ['35-skudd', 344, 15], 'komplett');
});
test('programvelger: 2027 er eneste aktive regelverk; hurtigvalg er relevante for klassen', () => {
  for (const d of [15, 100, 200, 300]) {
    const ps = programsFor({ distanceM: d, classKey: null });
    eq(ps.length > 0 && ps.every((p) => p.ruleVersion === '2027'), true, `${d} m`);
  }
  eq(PROGRAM_CATALOG.filter((p) => p.selectable && p.ruleVersion === '2026').length, 0, 'ingen 2026 valgbar');
  const all = [null, 'klasse_2', 'skytterklasse_1', 'jegerklassen', 'nybegynner_ung'].flatMap((k) => quickPicksFor(k, null));
  eq(all.every((q) => q.programId === 'free' || findCatalogProgram(q.programId)?.ruleVersion === '2027'), true, 'hurtigvalg 2027');
  eq(quickPicksFor('skytterklasse_1', null).some((q) => q.pick.scope === 'main'), false, 'SK1 uten finale har ikke eget hovedskyting-valg');
  eq(quickPicksFor('nybegynner_ung', null).some((q) => q.pick.extras.includes('ola-five')), false, 'NU uten Ola Five');
  eq(quickPicksFor('klasse_2', 300).find((q) => q.pick.id === 'bane-complete')?.programId, 'bane-200-300@2027', 'bane per avstand');
});
test('verifikasjonsstatus: oppsett og ordinære tider verifisert, særregler og lokale tider separat', () => {
  for (const p of PROGRAM_CATALOG.filter((x) => x.ruleVersion === '2027' && x.level === 'official')) {
    eq([p.verification, p.timeVerification, p.omgang?.fixedTimeSeconds, p.classVariants.every((v) => v.series!.every((s) => s.timeSeconds !== null && s.timeVerification === 'verified'))], ['verified', 'verified', null, true], p.id);
    eq([p.sighterTimeSeconds, (p.specialTimeRules ?? []).length > 0, (p.specialTimeRules ?? []).every((r) => r.verification !== 'verified')], [180, true, true], `${p.id} prøveskudd/særregler`);
  }
  const local = findCatalogProgram('orskog-haustminiatyr-2026')!;
  eq([local.verification, local.timeVerification, verificationFor(local, 'klasse_2', 0).time, verificationFor(local, 'klasse_2', 'omgang').time, findExtra('aapen-omgang')!.verification], ['partially_verified', 'partially_verified', 'partially_verified', 'partially_verified', 'partially_verified']);
  eq([findExtra('ola-five')!.verification, findExtra('ola-five')!.maxTimeSeconds], ['partially_verified', 60], 'Ola Five uendret');
  eq(findCatalogProgram('bane-200-300@2027')!.uncertainty.some((u) => u.includes('Landsskytterstevnet')), true, 'LS-prøveskudd ikke dekket');
});
test('programtider 2027: serietider per tabell', () => {
  const times = (id: string) => findCatalogProgram(id)!.classVariants.map((cv) => cv.series!.map((s) => s.timeSeconds).join(','));
  for (const id of [ALT1, 'bane-100@2027', 'bane-200-300@2027']) eq(new Set(times(id)), new Set(['120,180,120,180']), id);
  eq(new Set(times(ALT2)), new Set(['120,180,120,240']), 'alt. 2 serie 4 240 s');
  eq(findCatalogProgram(ALT2)!.specialTimeRules!.some((r) => r.key === 'alt2-s4-delt'), true, 'alt. 2 180+120 bare som særregel');
  eq([findCatalogProgram(ALT1)!.specialTimeRules!.map((r) => r.key), findCatalogProgram('bane-200-300@2027')!.specialTimeRules!.some((r) => r.key === 'enkeltskudd')], [['enkeltskudd', 'manuelle-skiver'], false], 'enkeltskudd bare 15/100 m');
  eq(findCatalogProgram('bane-100@2027')!.sighterNote!.includes('før serie 4'), true, 'ute: prøveskudd før S4 og finale');
});
test('programtider 2027: finaletid per klasse og avstand', () => {
  const finals = (id: string) => Object.fromEntries(findCatalogProgram(id)!.classVariants.map((cv) => [cv.label, cv.omgang?.fixedTimeSeconds ?? null]));
  const kl = { 'Klasse 1': 75, 'Klasse 2': 75, 'Klasse 3': 75, 'Klasse 4': 75, 'Klasse 5': 75, V55: 75 };
  const indoor = { ...kl, 'Åpen': null, Kikkert: 75, NU: null, R: 120, ER: 120, J: 120, EJ: 75, SK1: null, SK2: null, Jeger: null, V65: 120, V75: 180 };
  eq(finals(ALT1), indoor, 'alt. 1');
  eq(finals(ALT2), indoor, 'alt. 2');
  eq(finals('bane-100@2027'), { NU: null, R: 120, ER: 120, J: 120, EJ: 75, SK1: null, SK2: null, Jeger: null, V65: 120, V75: 180 }, '100 m');
  eq(finals('bane-200-300@2027'), { ...kl, 'Åpen': null, HK416: 75, Kikkert: 75 }, '200/300 m');
});
test('programtider 2027: kilder og PDF-sider', () => {
  const ref = (id: string) => { const t = findCatalogProgram(id)!.table!; return [t.tableId, t.printedPage, t.pdfPage]; };
  eq([ref('bane-200-300@2027'), ref('bane-100@2027'), ref(ALT1), ref(ALT2)], [['11.110.a', 117, 122], ['11.110.b', 118, 123], ['11.130', 122, 127], ['11.130', 123, 128]]);
  eq(findCatalogProgram(ALT1)!.source.includes('ordinære tider verifisert'), true, 'kildelinje');
});
test('verifikasjonsstatus per klasse og serie; manglende tid er aldri verifisert', () => {
  const v = (layout: string, time: string) => ({ layout, time });
  const ok = v('verified', 'verified');
  for (const p of PROGRAM_CATALOG.filter((x) => x.ruleVersion === '2027' && x.level === 'official')) {
    for (const cv of p.classVariants) {
      const k = cv.classes[0];
      eq([verificationFor(p, k), cv.series!.map((_, i) => verificationFor(p, k, i)), verificationFor(p, k, 'omgang')], [ok, cv.series!.map(() => ok), cv.omgang ? ok : v('needs_confirmation', 'needs_confirmation')], `${p.id}/${cv.label}`);
    }
  }
  const alt1 = findCatalogProgram(ALT1)!;
  eq([verificationFor(alt1), verificationFor(alt1, 'ukjent', 0)], [ok, v('needs_confirmation', 'needs_confirmation')], 'program og ukjent klasse');
  const timed = { ...alt1, classVariants: alt1.classVariants.map((cv) => ({ ...cv, series: cv.series!.map((s, i) => (i === 1 ? { ...s, timeSeconds: null } : s)) })) };
  eq([verificationFor(timed, 'klasse_2', 0).time, verificationFor(timed, 'klasse_2', 1).time], ['verified', 'needs_confirmation'], 'hver serie vurderes alene');
  const unset = { ...alt1, classVariants: alt1.classVariants.map((cv) => ({ ...cv, series: cv.series!.map((s) => ({ ...s, timeSeconds: null })) })) };
  eq(verificationFor(unset, 'klasse_2', 0).time, 'needs_confirmation', 'tid uten verdi');
  eq(verificationFor(findCatalogProgram('15m-35')!, null, 'omgang').layout, findCatalogProgram('15m-35')!.verification, 'historisk arver programstatus');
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
if (failed > 0) throw new Error(`${failed} katalogtester feilet`);
