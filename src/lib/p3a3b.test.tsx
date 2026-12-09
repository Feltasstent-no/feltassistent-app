import { renderToStaticMarkup } from 'react-dom/server';
import { MyRegistrations } from '../components/stevneportal/MyRegistrations';
import { NextEventPreview } from '../components/stevneportal/NextEventPreview';
import { calendarTotals, parseCalendarDates, parseDeadline, parseDfsCalendar, safeExternalUrl } from './dfs/calendar-parser';
import { filterCalendarEvents, linkCalendar } from './dfs/calendar-filter';
import { absenceText, classifyDuplicates, datesInText, detectDfsDocumentType, eventCoverage, layoutFingerprint, secondaryDayConflict, type CoverageDocument } from './dfs/coverage';
import { entryListCounts, parseDfsEntryList } from './dfs/entry-list-parser';
import { buildDfsCalendarUrl, parseDfsGeography, samlagIdsFor } from './dfs/geography';
import { findOwnRegistrations, listScope, matchKind } from './dfs/profile-match';
import { EMPTY_REGISTRATIONS, mergeObservation, nextUpcoming, resolveReconciliation, upcomingRegistrations, type RegistrationState } from './dfs/registrations';
import { buildSyntheticCalendarHtml, SYNTHETIC_CALENDAR_ROWS } from './dfs/synthetic-calendar';
import { buildSyntheticEntryListHtml, SYNTHETIC_PROFILE, SYNTHETIC_SOURCE_URL } from './dfs/synthetic-fixture';
import type { DfsEntryList } from './dfs/types';
import { SYNTHETIC_STRANDA_DAY1_HTML as strandaHtml, SYNTHETIC_STRANDA_DAY2_HTML as strandaCopyHtml } from './dfs/synthetic-stranda';
import calendarSource from './dfs/calendar-parser.ts?raw';
import geographySource from './dfs/geography.ts?raw';
import coverageSource from './dfs/coverage.ts?raw';
import filterSource from './dfs/calendar-filter.ts?raw';
import finderSource from '../components/dfs-lab/CalendarFinder.tsx?raw';
import coverageViewSource from '../components/dfs-lab/CoverageReport.tsx?raw';
import labSource from '../pages/DfsIntegrationLab.tsx?raw';

/*
 * P3-A.3 del 2: kalender, geografi, dekning, duplikater, identitet, Finn stevner, Mine påmeldinger, Mitt neste stevne.
 * «syntetisk» = oppdiktet dokument bygget etter strukturen i spesifikasjonen (IKKE det ekte kalenderdokumentet, som
 * ikke var tilgjengelig), «ekte dokument» = de opplastede Stranda-sidene, «statisk markup» = rendret HTML uten nettleser.
 */

type TestCase = { name: string; run: () => void };
const cases: TestCase[] = [];
const test = (name: string, run: () => void) => cases.push({ name, run });
function eq(actual: unknown, expected: unknown, label = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label} forventet ${e}, fikk ${a}`);
}
function ok(cond: boolean, label: string) {
  if (!cond) throw new Error(label);
}
const T0 = '2026-11-01T08:00:00.000Z';
const REFERENCE = [
  ['254547', 47], ['254548', 5], ['263875', 101], ['263629', 118], ['262329', 81], ['263876', 59], ['263877', 58], ['263944', 60], ['263945', 60],
] as const;

// ---------- Kalender ----------

test('syntetisk: kalender gir 9 stevner, 9 unike ID-er og 589 påmeldte', () => {
  const { events, issues } = parseDfsCalendar(buildSyntheticCalendarHtml());
  eq(calendarTotals(events), { events: 9, uniqueEventIds: 9, registrations: 589, canceled: 0 });
  eq(events.map((e) => [e.externalEventId, e.registrationCount]), REFERENCE.map(([id, n]) => [id, n]));
  eq(issues, []);
});

test('syntetisk: årsskifte desember 2026 / januar 2027 og flerdagsstevner', () => {
  const { events } = parseDfsCalendar(buildSyntheticCalendarHtml());
  const byId = Object.fromEntries(events.map((e) => [e.externalEventId, e]));
  eq([byId['263877'].startDate, byId['263877'].endDate], ['2026-12-28', '2026-12-29']);
  eq([byId['263876'].startDate, byId['263876'].endDate], ['2026-12-28', '2026-12-29'], 'Sykkylven 28.–29.12');
  eq([byId['263944'].startDate, byId['263944'].endDate, byId['263945'].startDate, byId['263945'].endDate], ['2027-01-02', '2027-01-03', '2027-01-02', '2027-01-03']);
  eq([byId['263944'].deadlineDate, byId['263944'].deadlineTime], ['2026-12-29', '23:59'], 'frist før nyttår hører til 2026');
  eq(byId['263875'].deadlineTime, '20:00');
  eq(byId['254548'].deadlineTime, null, 'frist uten klokkeslett');
  eq(parseCalendarDates('30.12 - 02.01', { month: 12, year: 2026 }), { start: '2026-12-30', end: '2027-01-02' });
  eq(parseCalendarDates('28.-29.12', { month: 12, year: 2026 }), { start: '2026-12-28', end: '2026-12-29' });
  eq(parseDeadline('15.12', '2027-01-02', null).date, '2026-12-15');
  eq(parseCalendarDates('31.02', { month: 2, year: 2027 }).start, null, 'ugyldig dato blir ukjent');
});

test('syntetisk: relative lenker løses mot DFS, live/kart er https eller mangler', () => {
  const { events } = parseDfsCalendar(buildSyntheticCalendarHtml());
  const s = events.find((e) => e.externalEventId === '263877')!;
  eq(s.registrationUrl, 'https://www.mittdfs.no/hovedside/pamelding/?eventId=263877&type=0');
  eq(s.infoUrl, 'https://www.mittdfs.no/hovedside/aktuelt-na/stevneinformasjon/?eventId=263877');
  eq([s.liveUrl, s.mapUrl, s.coordinates], ['https://live.example.no/stranda', 'https://maps.google.com/?q=62.3087,6.9455', { lat: 62.3087, lng: 6.9455 }]);
  const h = events.find((e) => e.externalEventId === '262329')!;
  eq([h.liveUrl, h.mapUrl, h.coordinates], [null, null, null], 'manglende lenker er null');
  for (const bad of ['javascript:alert(1)', 'http://live.example.no', 'data:text/html,x']) eq(safeExternalUrl(bad), null, bad);
});

test('syntetisk: avlyst stevne, skript fjernes, ID-konflikt og manglende ID rapporteres', () => {
  const html = buildSyntheticCalendarHtml({
    withCanceled: true,
    script: true,
    extraRows: [{ id: '777', date: '20.12', name: 'Uten ID', organizer: 'Testlag', type: 'Bane', deadline: '', count: 1 }],
  })
    .replace('stevneinformasjon/?eventId=777', 'stevneinformasjon/')
    .replace('pamelding/?eventId=777&amp;type=0', 'pamelding/')
    .replace('data-eventId="777"', '')
    .replace('stevneinformasjon/?eventId=263629', 'stevneinformasjon/?eventId=111');
  const { events, issues } = parseDfsCalendar(html);
  eq(calendarTotals(events).canceled, 1);
  ok(events.find((e) => e.name === 'Avlyst teststevne')!.canceled, 'avlyst');
  eq(events.find((e) => e.name === 'Uten ID')!.externalEventId, null);
  const conflict = events.find((e) => e.name === 'Desemberstevne 2026')!;
  eq([conflict.externalEventId, conflict.eventIdConflict], [null, true]);
  ok(issues.some((i) => i.code === 'missing_event_id') && issues.some((i) => i.code === 'event_id_conflict'), 'rapportert');
  ok(!JSON.stringify(events).includes('cookie'), 'skript lest');
});

test('syntetisk: kalender uten tabell eller uten caption gir feil, ikke gjettede datoer', () => {
  eq(parseDfsCalendar('<html><body><p>x</p></body></html>').issues.map((i) => i.code), ['no_calendar_table']);
  const noCaption = parseDfsCalendar(buildSyntheticCalendarHtml().replace(/<caption>[^<]*<\/caption>/g, ''));
  ok(noCaption.issues.some((i) => i.code === 'missing_caption'), 'caption');
  ok(noCaption.events.every((e) => e.startDate === null), 'ingen datoer uten år');
  eq(parseDfsCalendar('').issues[0].code, 'empty_document');
});

// ---------- Geografi ----------

test('syntetisk: Mørekretsen har fire samlag, skytterlag får aldri gjettet samlag', () => {
  const geo = parseDfsGeography(buildSyntheticCalendarHtml());
  eq(geo.kretser, [{ name: 'Mørekretsen', samlagIds: ['10042', '10041', '10043', '10040'] }]);
  eq(geo.samlag.map((s) => [s.id, s.name, s.kretsName]), [['10042', 'Nordmør', 'Mørekretsen'], ['10041', 'Romsdal', 'Mørekretsen'], ['10043', 'Sunnmør', 'Mørekretsen'], ['10040', 'Søre Sunnmøre', 'Mørekretsen']]);
  eq(geo.teams.find((t) => t.id === '10701'), { id: '10701', name: 'Sykkylven og Stranda', samlagId: null });
  eq(samlagIdsFor(geo, { samlagIds: ['10043', '10040'] }), ['10043', '10040'], 'flere samlag');
  eq(samlagIdsFor(geo, { kretsNames: ['Mørekretsen'] }).length, 4);
});

test('syntetisk: kalenderadresse bygges uten nettverk og avviser ugyldige verdier', () => {
  eq(buildDfsCalendarUrl({ samlagIds: ['10043', '10040'], time: 'NextSix' }), 'https://mittdfs.no/hovedside/aktuelt-na/arrangementskalender/?time=NextSix&includeLocal=False&a=False&region=10043%2c10040');
  eq(buildDfsCalendarUrl({ samlagIds: ['1;drop', 'x'], time: 'Hack' as never }), null, 'uten gyldig samlag ingen adresse');
});

// ---------- Finn stevner og kobling ----------

test('syntetisk: Finn stevner filtrerer på dato, type, arrangør, navn, frist og skytterlag, kronologisk', () => {
  const { events } = parseDfsCalendar(buildSyntheticCalendarHtml({ withCanceled: true }));
  const ids = (f: Parameters<typeof filterCalendarEvents>[1]) => filterCalendarEvents(events, f).map((e) => e.externalEventId);
  eq(ids({ fromDate: '2026-12-28', toDate: '2027-01-02' }), ['263877', '263876', '263944', '263945']);
  eq(ids({ teamNames: ['Sykkylven og Stranda'] }), ['263877', '263876'], 'skytterlag matcher arrangør');
  eq(ids({ name: 'romjul' }), ['262329', '263877', '263876'], 'samme dag sorteres på navn');
  eq(ids({ type: 'Bane' }), ['254547']);
  eq(ids({ type: 'Bane', includeCanceled: true }), ['254547', '900001']);
  eq(ids({ openOn: '2026-12-25', fromDate: '2026-12-25' }), ['263944', '263945'], 'frist passert');
  const all = filterCalendarEvents(events, { includeCanceled: true });
  ok(all.every((e, i) => i === 0 || (all[i - 1].startDate ?? '') <= (e.startDate ?? '')), 'kronologisk');
});

// ---------- Dokumenttype ----------

test('syntetisk + ekte dokument: dokumenttype gjenkjennes automatisk', () => {
  eq(detectDfsDocumentType(buildSyntheticCalendarHtml()), 'calendar');
  eq(detectDfsDocumentType(buildSyntheticEntryListHtml()), 'entry_list');
  eq(detectDfsDocumentType(strandaHtml), 'entry_list');
  eq(detectDfsDocumentType('<html><body>Hei</body></html>'), 'unknown');
  eq(detectDfsDocumentType('tekst uten html'), 'unknown');
});

// ---------- Dekning ----------

const list = (selectedIndex: number, extra: Partial<Parameters<typeof buildSyntheticEntryListHtml>[0]> = {}) => buildSyntheticEntryListHtml({ selectedIndex, ...extra });
const doc = (id: string, html: string, fileName = `${id}.html`): CoverageDocument => ({ id, fileName, html, list: parseDfsEntryList(html, null).list! });

test('syntetisk: dekning skiller importerte og ikke undersøkte dager, fravær gjelder bare undersøkte dager', () => {
  const partial = eventCoverage([doc('a', list(0)), doc('b', list(2))]);
  eq(partial.length, 1);
  eq(partial[0].days.map((d) => [d.date, d.imported]), [['2026-11-02', true], ['2026-11-04', false], ['2026-11-05', true], ['2026-11-07', false]]);
  eq(partial[0].status, 'partial');
  ok(absenceText(partial[0]).includes('2 dag(er) er ikke undersøkt'), 'delvis fravær');
  const full = eventCoverage([0, 1, 2, 3].map((i) => doc(`d${i}`, list(i))));
  eq(full[0].status, 'full');
});

test('syntetisk: dokumenter uten eller med motstridende ID slås aldri sammen', () => {
  const noId = list(0).replace(/action="[^"]*"/, 'action=""');
  const cov = eventCoverage([doc('a', list(0)), doc('b', noId), doc('c', list(1).replace(/action="[^"]*"/, 'action=""'))]);
  eq(cov.length, 3);
  eq(cov.map((c) => c.externalEventId), ['262976', null, null]);
  const dup = classifyDuplicates([doc('a', noId), doc('b', `${noId} `)]);
  eq(dup.map((d) => d.kind), ['unique', 'unique'], 'samme lagoppsett uten ID er ikke duplikat');
});

test('syntetisk: valgt dag er primær, filnavn og tittel gir bare advarsel', () => {
  const l = parseDfsEntryList(list(0), null).list!;
  eq(secondaryDayConflict(l, 'Pamelding_(07._november_2026).html')?.startsWith('Filnavnet'), true);
  eq(secondaryDayConflict(l, 'Pamelding_(02_-_mandag_07._november_2026).html'), null, 'område dekker dagen');
  eq(secondaryDayConflict(l, 'lagoppsett.html'), null);
  eq(l.selectedDay?.date, '2026-11-02', 'dag endres ikke av filnavnet');
  eq(datesInText('Romjulscup (28 - tirsdag 29. desember 2026)'), [{ start: '2026-12-28', end: '2026-12-29' }]);
});

test('syntetisk: reservert / fullt arrangement kan fortsatt importeres', () => {
  const html = list(0).replace('Måndag 02.11.2026 - Innendørs', 'Måndag 02.11.2026 - Innendørs (Fullt / Reservert arr.)');
  const l = parseDfsEntryList(html, null).list!;
  eq([l.selectedDay?.date, l.relays.length > 0], ['2026-11-02', true]);
});

// ---------- Duplikater ----------

test('syntetisk: identisk innhold, identisk lagoppsett og endret samme dag; filnavn er aldri identitet', () => {
  const base = list(3);
  const resaved = base.replace('<title>Påmelding</title>', '<title>Påmelding – lagret på nytt</title>');
  const changed = list(3, { times: ['10:00', '10:45', '11:30', '12:30', '13:00', '13:45', '14:30', '15:15'] });
  const dup = classifyDuplicates([doc('a', base, 'x.html'), doc('b', base, 'y.html'), doc('c', resaved, 'x.html'), doc('d', changed, 'x.html'), doc('e', list(2), 'x.html')]);
  eq(dup.map((d) => [d.kind, d.ofId]), [['unique', null], ['identical_content', 'a'], ['identical_layout', 'a'], ['same_day_changed', 'c'], ['unique', null]]);
  ok(layoutFingerprint(parseDfsEntryList(base, null).list!) !== layoutFingerprint(parseDfsEntryList(changed, null).list!), 'endring gir nytt fingeravtrykk');
});

test('syntetisk Stranda-form: de to Stranda-dokumentene er to ulike stevnedager (28.12 og 29.12) med full dekning', () => {
  const a = doc('a', strandaHtml, 'DFS_Stevne_stranda.html');
  const b = doc('b', strandaCopyHtml, 'Pamelding_til_Romjulscup_2026_Stranda_(28_-_tirsdag_29._desember_2026)-2.html');
  eq(classifyDuplicates([a, b]).map((d) => d.kind), ['unique', 'unique'], 'ulike dager er ikke duplikater');
  eq(classifyDuplicates([a, b, doc('c', strandaHtml, 'annet-navn.html')]).map((d) => d.kind), ['unique', 'unique', 'identical_content'], 'samme fil med annet navn');
  eq([a.list.externalEventId, b.list.externalEventId, b.list.selectedDay?.date, b.list.selectedDay?.index], ['263877', '263877', '2026-12-29', 1]);
  const parsedB = parseDfsEntryList(strandaCopyHtml, null);
  ok(!parsedB.issues.some((i) => i.code === 'type_index_mismatch' || i.code === 'event_id_conflict'), 'type=1 stemmer med valgt dag');
  const cov = eventCoverage([a, b]);
  eq(cov.map((c) => [c.externalEventId, c.status, c.days.map((d) => [d.date, d.imported])]), [['263877', 'full', [['2026-12-28', true], ['2026-12-29', true]]]]);
  eq(eventCoverage([a])[0].status, 'partial', 'bare 28.12 er delvis');
  eq(secondaryDayConflict(a.list, b.fileName), null, 'tittel og filnavn dekker 28.12');
  eq(secondaryDayConflict(b.list, b.fileName), null, 'tittel og filnavn dekker 29.12');
  const c = entryListCounts(b.list);
  console.log(`  info: 29.12 – lag ${c.relays}, skiver ${c.slots}, påmeldt ${c.entered}, tider ${b.list.relays.map((r) => r.time).join(' ')}`);
});

// ---------- Matching og identitet ----------

const regsFor = (html: string, profile = SYNTHETIC_PROFILE, at = T0) => {
  const l = parseDfsEntryList(html, null).list!;
  return { l, regs: findOwnRegistrations(l, profile, at) };
};
const observe = (state: RegistrationState, html: string, at = T0) => {
  const { l, regs } = regsFor(html, SYNTHETIC_PROFILE, at);
  return mergeObservation(state, { fingerprint: `${html.length}-${at}-${Math.random()}`, scope: listScope(l), registrations: regs, observedAt: at });
};

test('syntetisk: motstridende DFS-ID blir «conflicting», aldri treff', () => {
  const p = { ...SYNTHETIC_PROFILE, dfsShooterId: '123' };
  eq(matchKind(p, { shooterName: p.fullName, club: p.club, externalShooterId: '999' }), 'conflicting');
  eq(matchKind(p, { shooterName: 'Annen Person', club: p.club, externalShooterId: '999' }), null);
  eq(matchKind(p, { shooterName: 'Annen Person', club: p.club, externalShooterId: '123' }), 'verified_id');
});

test('syntetisk: identisk navn + klubb to ganger i samme liste forblir to separate kandidater', () => {
  const kari = { name: SYNTHETIC_PROFILE.fullName, info: `${SYNTHETIC_PROFILE.club}, 3` };
  const { regs } = regsFor(buildSyntheticEntryListHtml({ overrides: { '5-0': kari } }));
  eq(regs.length, 2);
  ok(regs[0].key !== regs[1].key, 'ulike nøkler');
  const { state } = mergeObservation(EMPTY_REGISTRATIONS, { fingerprint: 'f', scope: listScope(parseDfsEntryList(buildSyntheticEntryListHtml(), null).list!), registrations: regs, observedAt: T0 });
  eq(state.registrations.length, 2, 'ikke slått sammen');
  ok(state.registrations.every((r) => r.match === 'ambiguous'), 'begge krever bekreftelse');
});

test('syntetisk: flytting av skive og tid samme dag er oppdatering, ikke ny påmelding', () => {
  const first = observe(EMPTY_REGISTRATIONS, list(3));
  const moved = list(3, { overrides: { '3-1': null, '5-4': { name: SYNTHETIC_PROFILE.fullName, info: `${SYNTHETIC_PROFILE.club}, 3` } } });
  const second = observe(first.state, moved, '2026-11-02T08:00:00.000Z');
  eq(second.state.registrations.length, 1);
  const c = second.changes.find((x) => x.kind === 'updated');
  eq(c && c.kind === 'updated' ? c.fields : null, ['time', 'targetNumber', 'relayOrder']);
  eq(second.state.reconciliation, []);
});

test('syntetisk: samme person på annen dag blir avstemmingskandidat, aldri sammenslått eller slettet', () => {
  const a = observe(EMPTY_REGISTRATIONS, list(3));
  const b = observe(a.state, list(1));
  eq(b.state.registrations.length, 2, 'begge beholdes');
  eq(b.state.reconciliation.length, 1);
  ok(b.changes.some((c) => c.kind === 'reconcile'), 'endring rapportert');
  eq(b.state.reconciliation[0].decision, 'open');
  const moved = resolveReconciliation(b.state, b.state.reconciliation[0].id, 'moved');
  eq(moved.registrations.length, 2, 'ingenting slettet');
  const old = moved.registrations.find((r) => r.key === b.state.reconciliation[0].fromKey)!;
  eq(old.supersededBy, b.state.reconciliation[0].toKey);
  eq(upcomingRegistrations(moved.registrations, new Date('2026-11-01T00:00:00')).length, 1, 'erstattet vises ikke som kommende');
  const separate = resolveReconciliation(b.state, b.state.reconciliation[0].id, 'separate');
  eq(upcomingRegistrations(separate.registrations, new Date('2026-11-01T00:00:00')).map((r) => r.date), ['2026-11-04', '2026-11-07'], 'flere kommende i rekkefølge');
});

test('syntetisk: uten stevne-ID lages ingen avstemmingskandidat på tvers', () => {
  const strip = (h: string) => h.replace(/action="[^"]*"/, 'action=""');
  const a = observe(EMPTY_REGISTRATIONS, strip(list(3)));
  const b = observe(a.state, strip(list(1)));
  eq(b.state.reconciliation, []);
});

test('syntetisk: manglende observasjon markeres, aldri slettet', () => {
  const a = observe(EMPTY_REGISTRATIONS, list(3));
  const b = observe(a.state, list(3, { overrides: { '3-1': null } }));
  eq([b.state.registrations.length, b.state.registrations[0].missingFromLatest], [1, true]);
});

// ---------- Mine påmeldinger / Mitt neste stevne ----------

test('statisk markup: Mine påmeldinger viser kilde, status og konflikt uten «Dette er meg»', () => {
  const { regs } = regsFor(list(3));
  const conflicting = { ...regs[0], key: 'k2', match: 'conflicting' as const, matchReason: 'x' };
  const md = renderToStaticMarkup(<MyRegistrations registrations={[regs[0]]} sourceLabel="Lokal test" onConfirm={() => {}} />);
  ok(md.includes('Kilde: lagoppsett fra Mitt DFS') && md.includes('Ikke bekreftet') && md.includes('Dette er meg'), 'kilde og status');
  const mc = renderToStaticMarkup(<MyRegistrations registrations={[conflicting]} sourceLabel="Lokal test" onConfirm={() => {}} />);
  ok(mc.includes('Motstridende DFS-ID') && !mc.includes('Dette er meg'), 'konflikt kan ikke bekreftes');
});

test('statisk markup: Mitt neste stevne viser aldri historisk stevne og merker ubekreftet', () => {
  const { regs } = regsFor(list(3));
  eq(nextUpcoming(regs, new Date('2026-11-08T00:00:00')), null, 'historisk');
  const conflicting = regs.map((r) => ({ ...r, match: 'conflicting' as const }));
  eq(nextUpcoming(conflicting, new Date('2026-11-01T00:00:00')), null, 'konflikt vises ikke');
  const md = renderToStaticMarkup(<NextEventPreview registration={regs[0]} moreCount={2} />);
  ok(md.includes('Ikke bekreftet') && md.includes('2 flere kommende'), 'ubekreftet og antall');
  const confirmed = renderToStaticMarkup(<NextEventPreview registration={{ ...regs[0], status: 'confirmed' }} />);
  ok(confirmed.includes('Bekreftet av deg') && !confirmed.includes('flere kommende'), 'bekreftet');
});

test('syntetisk: kalender kobles til lagoppsett bare via verifisert stevne-ID', () => {
  const { events } = parseDfsCalendar(buildSyntheticCalendarHtml());
  const strandaList: DfsEntryList = parseDfsEntryList(strandaHtml, null).list!;
  const links = linkCalendar(events, eventCoverage([{ id: 's', fileName: 'x', html: strandaHtml, list: strandaList }]));
  eq(links.filter((l) => l.status !== 'not_examined').map((l) => [l.event.externalEventId, l.status]), [['263877', 'partial']]);
  const conflicted = linkCalendar([{ ...events[6], eventIdConflict: true, externalEventId: null }], eventCoverage([{ id: 's', fileName: 'x', html: strandaHtml, list: strandaList }]));
  eq(conflicted[0].status, 'not_examined');
});

// ---------- Kildekode ----------

test('kildekode: nye DFS-moduler og labvisninger har ingen nettverk, AI, lagring eller rå HTML', () => {
  for (const [name, src] of Object.entries({ calendarSource, geographySource, coverageSource, filterSource, finderSource, coverageViewSource, labSource })) {
    ok(!/fetch\(|xmlhttprequest|supabase\.from|openai|anthropic|gemini|localStorage|sessionStorage|dangerouslySetInnerHTML|\.insert\(|\.upsert\(|GetRegistrationsForEvent/i.test(src), name);
  }
  ok(SYNTHETIC_CALENDAR_ROWS.flatMap((m) => m.rows).length === 9, '9 referanserader');
  ok(SYNTHETIC_SOURCE_URL.includes('262976'), 'fixture');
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
