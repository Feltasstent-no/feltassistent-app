import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { MyRegistrations } from '../components/stevneportal/MyRegistrations';
import { NextEventPreview } from '../components/stevneportal/NextEventPreview';
import { StevneportalTile } from '../components/stevneportal/StevneportalTile';
import { resolveLabAccess } from './scorecard/access';
import { entryListCounts, parseDfsEntryList } from './dfs/entry-list-parser';
import { localHtmlAdapter } from './dfs/local-html-adapter';
import { nameTokensKey, normalizeClub, splitClubAndClass } from './dfs/normalize';
import { findOwnRegistrations, listScope, matchKind } from './dfs/profile-match';
import { confirmRegistration, documentFingerprint, EMPTY_REGISTRATIONS, isUpcoming, mergeObservation, nextUpcoming, sortChronologically, type RegistrationState } from './dfs/registrations';
import { buildSyntheticEntryListHtml, SYNTHETIC_PROFILE, SYNTHETIC_SOURCE_URL, type SyntheticOptions } from './dfs/synthetic-fixture';
import type { DfsEntryList, DfsRegistration } from './dfs/types';
import appSource from '../App.tsx?raw';
import stevneportalSource from '../pages/Stevneportal.tsx?raw';
import labSource from '../pages/DfsIntegrationLab.tsx?raw';
import parserSource from './dfs/entry-list-parser.ts?raw';
import normalizeSource from './dfs/normalize.ts?raw';
import matchSource from './dfs/profile-match.ts?raw';
import registrationsSource from './dfs/registrations.ts?raw';
import adapterSource from './dfs/local-html-adapter.ts?raw';

/*
 * P3-A.2 DFS-POC. «logikk» kaller funksjoner direkte, «statisk markup» rendrer til statisk HTML.
 * Ingen nettleser, ingen nettverk, ingen DFS, ingen database og ingen AI. Alle navn er syntetiske.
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

const urlForDay = (type: number) => SYNTHETIC_SOURCE_URL.replace('type=3', `type=${type}`);
const parse = (opts: SyntheticOptions = {}, url = SYNTHETIC_SOURCE_URL) => parseDfsEntryList(buildSyntheticEntryListHtml(opts), url);
const list = (opts: SyntheticOptions = {}, url = SYNTHETIC_SOURCE_URL): DfsEntryList => {
  const l = parse(opts, url).list;
  if (!l) throw new Error('ingen liste');
  return l;
};
const codes = (r: ReturnType<typeof parseDfsEntryList>) => r.issues.map((i) => i.code);
const T0 = '2026-11-01T08:00:00.000Z';
const T1 = '2026-11-03T08:00:00.000Z';
const KARI = { name: SYNTHETIC_PROFILE.fullName, info: `${SYNTHETIC_PROFILE.club}, ${SYNTHETIC_PROFILE.className}` };

function observe(state: RegistrationState, html: string, url: string, at: string) {
  const l = parseDfsEntryList(html, url).list!;
  return mergeObservation(state, { fingerprint: documentFingerprint(html), scope: listScope(l), registrations: findOwnRegistrations(l, SYNTHETIC_PROFILE, at), observedAt: at });
}

// ---------- Parser ----------

test('logikk: stevnenavn, arrangør, stevne-ID og stevneinfo-lenke', () => {
  const l = list();
  eq([l.eventName, l.organizer, l.externalEventId], ['Haustminiatyr 2026 Ikornnes', 'Sykkylven og Stranda Skyttarlag', '262976']);
  eq(l.eventInfoUrl, 'https://mittdfs.no/hovedside/aktuelt-na/arrangementskalender/stevneinformasjon/?eventId=262976');
  eq(l.sourceUrl, SYNTHETIC_SOURCE_URL);
});

test('logikk: fire stevnedager med ISO-dato, øvelse og valgt dag 07.11.2026', () => {
  const l = list();
  eq(l.days.map((d) => d.date), ['2026-11-02', '2026-11-04', '2026-11-05', '2026-11-07']);
  eq(l.days.map((d) => d.exercise), ['Innendørs', 'Innendørs', 'Innendørs', 'Innendørs']);
  eq([l.selectedDay?.date, l.selectedDay?.index, l.selectedDay?.exerciseId], ['2026-11-07', 3, '1']);
  eq(l.days.filter((d) => d.selected).length, 1);
});

test('logikk: åtte skytetider med riktig antall påmeldte', () => {
  const l = list();
  eq(l.relays.map((r) => r.time), ['10:00', '10:45', '11:30', '12:15', '13:00', '13:45', '14:30', '15:15']);
  eq(l.relays.map((r) => r.slots.filter((s) => s.shooterName).length), [6, 0, 0, 4, 0, 6, 2, 6]);
  eq(l.relays.map((r) => r.order), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test('logikk: 48 skiveplasser, 24 påmeldte og 24 tomme', () => {
  eq(entryListCounts(list()), { relays: 8, slots: 48, entered: 24, empty: 24 });
});

test('logikk: skivenummer, klubb og klasse leses fra td.tight og p.attendantInfo', () => {
  const kari = list().relays[3].slots[1];
  eq([kari.targetNumber, kari.shooterName, kari.club, kari.className], [2, 'Kari Testdal', 'Sykkylven og Stranda Skyttarlag', '3']);
  eq(splitClubAndClass('Lag uten klasse'), { club: 'Lag uten klasse', className: null });
});

test('logikk: norske tegn beholdes (Åse Ørnes-Bø, Øvre Ærbygd)', () => {
  const s = list().relays[0].slots[2];
  eq([s.shooterName, s.club, s.className], ['Åse Ørnes-Bø', 'Øvre Ærbygd Skyttarlag', 'V55']);
  eq(nameTokensKey('åse  ØRNES–bø'), nameTokensKey('Åse Ørnes-Bø'));
  eq(nameTokensKey('A\u030Ase Ørnes-Bø'), nameTokensKey('Åse Ørnes-Bø'), 'dekomponert Å');
});

test('logikk: tomme skiveplasser er ikke påmeldinger', () => {
  const empty = list().relays[1].slots;
  eq(empty.length, 6);
  ok(empty.every((s) => s.shooterName === null && s.club === null && s.className === null), 'tomme plasser uten data');
  ok(empty.every((s) => s.targetNumber !== null), 'skivenummer finnes fortsatt');
});

test('logikk: offisielt lagnummer bare når kilden oppgir «Lag N»', () => {
  eq(list().relays.map((r) => r.officialNumber), [null, null, null, null, null, null, null, null]);
  eq(list({ headerPrefix: (r) => `Lag ${r + 1} – Kl.` }).relays.map((r) => r.officialNumber), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test('logikk: type-parameteren sjekkes mot valgt dag uten å bli antatt universell', () => {
  ok(!codes(parse()).includes('type_index_mismatch'), 'type=3 stemmer med dag 4');
  ok(codes(parse({}, urlForDay(1))).includes('type_index_mismatch'), 'avvik rapporteres');
  eq(list({}, urlForDay(1)).selectedDay?.date, '2026-11-07', 'valgt dag kommer fra dokumentet, ikke URL');
});

test('logikk: manglende elementer rapporteres og fylles aldri inn', () => {
  const html = buildSyntheticEntryListHtml().replace(/<h1>.*?<\/h1>/, '').replace(/<h2>.*?<\/h2>/, '').replace(/action="[^"]*"/, '');
  const r = parseDfsEntryList(html, null);
  eq([r.list?.eventName, r.list?.organizer, r.list?.eventInfoUrl, r.list?.externalEventId], [null, null, null, null]);
  for (const c of ['missing_event_name', 'missing_organizer', 'missing_event_info', 'missing_event_id']) ok(codes(r).includes(c as never), c);
  const noTable = parseDfsEntryList(buildSyntheticEntryListHtml().replace('class="attendants"', 'class="annet"'), SYNTHETIC_SOURCE_URL);
  ok(codes(noTable).includes('no_entry_table'), 'manglende tabell');
  eq(noTable.list?.relays, []);
});

test('logikk: endret struktur gir feilmelding i stedet for gjetting', () => {
  const html = buildSyntheticEntryListHtml().replace(/class="header"/g, 'class="rad"').replace(/class="dayExercise"/, 'class="x"');
  const r = parseDfsEntryList(html, SYNTHETIC_SOURCE_URL);
  ok(codes(r).includes('no_relays') && codes(r).includes('no_days'), 'no_relays + no_days');
  eq([r.list?.relays.length, r.list?.selectedDay], [0, null]);
});

test('logikk: ugyldig eller tom HTML og ugyldige adresser', () => {
  for (const bad of ['', '   ', 'bare tekst uten tagger', '{"json":true}']) eq(parseDfsEntryList(bad, null).list, null, bad);
  const broken = parseDfsEntryList('<h1>Uferdig <table class="attendants"><tr class="header"><th>Kl. 09:00', null);
  eq(broken.list?.eventName?.startsWith('Uferdig'), true);
  ok(codes(parseDfsEntryList('<h1>x</h1>', 'javascript:alert(1)')).includes('invalid_source_url'), 'javascript-URL avvist');
  const evil = parseDfsEntryList(buildSyntheticEntryListHtml().replace(/href="[^"]*stevneinformasjon[^"]*"/, 'href="javascript:alert(1)"'), SYNTHETIC_SOURCE_URL);
  eq(evil.list?.eventInfoUrl, null);
  ok(codes(evil).includes('unsafe_link'), 'unsafe_link');
});

test('logikk: skript kjøres aldri, VIEWSTATE og skjemafelt leses ikke', () => {
  const g = globalThis as { __dfsScriptRan?: boolean };
  delete g.__dfsScriptRan;
  const r = parse();
  eq(g.__dfsScriptRan, undefined);
  const json = JSON.stringify(r);
  ok(!json.includes('VIEWSTATE') && !json.includes('SYNTETISK-VIEWSTATE') && !json.includes('__dfsScriptRan') && !json.includes('onerror'), 'ingen skjult data i resultat');
  ok(!/\bfetch\(|XMLHttpRequest|innerHTML|DOMParser|eval\(|new Function/.test(parserSource + normalizeSource), 'parseren bruker ikke nettverk eller DOM-innsetting');
});

test('logikk: adapteren er lokal og følger felles kontrakt', () => {
  eq([localHtmlAdapter.id, localHtmlAdapter.kind, localHtmlAdapter.usesNetwork], ['dfs-local-html', 'local_html', false]);
  ok(typeof localHtmlAdapter.load === 'function', 'load');
  for (const src of [adapterSource, parserSource, normalizeSource, matchSource, registrationsSource]) {
    ok(!/fetch\(|supabase|openai|anthropic|gemini|XMLHttpRequest/i.test(src), 'ingen nettverk, database eller AI i DFS-modulen');
  }
});

// ---------- Matching ----------

test('logikk: matching på verifisert ID, navn + klubb og tvetydig', () => {
  const p = { fullName: 'Kari Testdal', club: 'Sykkylven og Stranda Skyttarlag', className: null, dfsShooterId: null };
  eq(matchKind(p, { shooterName: 'Kari Testdal', club: 'Sykkylven og Stranda skyttarlag' }), 'name_club');
  eq(matchKind(p, { shooterName: 'Kari Testdal', club: 'Annet Skytterlag' }), 'ambiguous');
  eq(matchKind(p, { shooterName: 'Kari Testdal', club: null }), 'ambiguous');
  eq(matchKind(p, { shooterName: 'Kari Testesen', club: p.club }), null);
  eq(matchKind({ ...p, dfsShooterId: '123' }, { shooterName: 'Helt Annet', club: null, externalShooterId: '123' }), 'verified_id');
  eq(matchKind({ ...p, dfsShooterId: '123' }, { shooterName: 'Kari Testdal', club: p.club, externalShooterId: '999' }), 'conflicting', 'ulik ID slås aldri sammen (P3-A.3: vises som motstridende)');
  eq(matchKind({ ...p, fullName: null }, { shooterName: 'Kari Testdal', club: p.club }), null);
});

test('logikk: store/små bokstaver, mellomrom, navnerekkefølge og klubbsuffiks', () => {
  const p = { fullName: '  kari   TESTDAL ', club: 'Sykkylven og Stranda Skytterlag', className: null, dfsShooterId: null };
  eq(matchKind(p, { shooterName: 'Testdal Kari', club: 'Sykkylven og Stranda Skyttarlag' }), 'name_club');
  eq(normalizeClub('Sykkylven og Stranda SKL'), normalizeClub('Sykkylven og Stranda skyttarlag'));
});

test('logikk: klasse er ikke et identitetskrav', () => {
  const regs = findOwnRegistrations(list(), { ...SYNTHETIC_PROFILE, className: 'V73' }, T0);
  eq(regs.length, 1);
  eq([regs[0].match, regs[0].className, regs[0].time, regs[0].targetNumber], ['name_club', '3', '12:15', 2]);
});

test('logikk: bare egne påmeldinger returneres, aldri andre skyttere', () => {
  const regs = findOwnRegistrations(list(), SYNTHETIC_PROFILE, T0);
  ok(regs.every((r) => r.shooterName === 'Kari Testdal'), 'bare egen');
  eq(findOwnRegistrations(list(), { fullName: 'Finst Ikkje', club: null, className: null, dfsShooterId: null }, T0), []);
});

test('logikk: to like navnetreff i samme liste blir tvetydige og slås aldri sammen automatisk', () => {
  const two = findOwnRegistrations(list({ overrides: { '5-0': KARI } }), SYNTHETIC_PROFILE, T0);
  eq(two.length, 2);
  ok(two.every((r) => r.match === 'ambiguous'), 'nedgradert til tvetydig');
  eq(two.map((r) => r.time), ['12:15', '13:45']);
});

// ---------- Duplikater og endringer ----------

test('logikk: samme dokument importert to ganger registreres én gang', () => {
  const html = buildSyntheticEntryListHtml();
  const a = observe(EMPTY_REGISTRATIONS, html, SYNTHETIC_SOURCE_URL, T0);
  const b = observe(a.state, html, SYNTHETIC_SOURCE_URL, T1);
  eq(b.changes, [{ kind: 'duplicate_document' }]);
  eq(b.state.registrations.length, 1);
});

test('logikk: samme påmelding i nytt dokument er uendret, ikke dobbel', () => {
  const a = observe(EMPTY_REGISTRATIONS, buildSyntheticEntryListHtml(), SYNTHETIC_SOURCE_URL, T0);
  const b = observe(a.state, buildSyntheticEntryListHtml({ overrides: { '7-5': null } }), SYNTHETIC_SOURCE_URL, T1);
  eq(b.changes.map((c) => c.kind), ['unchanged']);
  eq(b.state.registrations.length, 1);
  eq(b.state.registrations[0].lastObservedAt, T1);
});

test('logikk: endret skytetid og skive er oppdatering og beholder bekreftelse', () => {
  const a = observe(EMPTY_REGISTRATIONS, buildSyntheticEntryListHtml(), SYNTHETIC_SOURCE_URL, T0);
  const confirmed = confirmRegistration(a.state, a.state.registrations[0].key, T0);
  const b = observe(confirmed, buildSyntheticEntryListHtml({ overrides: { '3-1': null, '5-4': KARI } }), SYNTHETIC_SOURCE_URL, T1);
  eq(b.changes, [{ kind: 'updated', key: a.state.registrations[0].key, fields: ['time', 'targetNumber', 'relayOrder'] }]);
  const r = b.state.registrations[0];
  eq([b.state.registrations.length, r.time, r.targetNumber, r.status, r.lastConfirmedAt], [1, '13:45', 5, 'confirmed', T0]);
});

test('logikk: flere øvelser/dager gir separate påmeldinger', () => {
  const a = observe(EMPTY_REGISTRATIONS, buildSyntheticEntryListHtml(), SYNTHETIC_SOURCE_URL, T0);
  const b = observe(a.state, buildSyntheticEntryListHtml({ selectedIndex: 1 }), urlForDay(1), T1);
  eq(b.changes.map((c) => c.kind), ['new', 'reconcile'], 'annen dag regnes ikke som manglende (P3-A.3: avstemmingskandidat)');
  eq(sortChronologically(b.state.registrations).map((r) => r.date), ['2026-11-04', '2026-11-07']);
});

test('logikk: manglende i senere dokument er ikke avmelding og slettes aldri', () => {
  const a = observe(EMPTY_REGISTRATIONS, buildSyntheticEntryListHtml(), SYNTHETIC_SOURCE_URL, T0);
  const confirmed = confirmRegistration(a.state, a.state.registrations[0].key, T0);
  const b = observe(confirmed, buildSyntheticEntryListHtml({ overrides: { '3-1': null } }), SYNTHETIC_SOURCE_URL, T1);
  eq(b.changes.map((c) => c.kind), ['missing']);
  eq([b.state.registrations.length, b.state.registrations[0].status, b.state.registrations[0].missingFromLatest], [1, 'confirmed', true]);
  const c = observe(b.state, buildSyntheticEntryListHtml({ overrides: { '7-0': null } }), SYNTHETIC_SOURCE_URL, T1);
  eq(c.state.registrations[0].missingFromLatest, false, 'gjenfunnet');
});

// ---------- Sortering og neste stevne ----------

const reg = (date: string | null, time: string | null, target: number | null, extra: Partial<DfsRegistration> = {}): DfsRegistration => ({
  ...findOwnRegistrations(list(), SYNTHETIC_PROFILE, T0)[0],
  key: `k-${date}-${time}-${target}`,
  date,
  time,
  targetNumber: target,
  ...extra,
});

test('logikk: kronologisk sortering på dato, tid og skive; ukjent dato sist', () => {
  const sorted = sortChronologically([reg('2026-11-07', '12:15', 2), reg(null, null, null), reg('2026-11-02', '15:15', 1), reg('2026-11-07', '10:00', 4), reg('2026-11-07', null, 1)]);
  eq(sorted.map((r) => `${r.date} ${r.time}`), ['2026-11-02 15:15', '2026-11-07 10:00', '2026-11-07 12:15', '2026-11-07 null', 'null null']);
});

test('logikk: isUpcoming og nextUpcoming bruker lokal dato og tid', () => {
  const now = new Date(2026, 10, 7, 11, 0);
  ok(!isUpcoming(reg('2026-11-07', '10:00', 1), now), 'passert i dag');
  ok(isUpcoming(reg('2026-11-07', '12:15', 1), now), 'senere i dag');
  ok(isUpcoming(reg('2026-11-07', null, 1), now), 'ukjent tid i dag teller');
  ok(!isUpcoming(reg(null, '12:00', 1), now), 'ukjent dato er ikke kommende');
  eq(nextUpcoming([reg('2026-11-20', '09:00', 1), reg('2026-11-07', '12:15', 2), reg('2026-11-06', '09:00', 3)], now)?.date, '2026-11-07');
  eq(nextUpcoming([reg('2026-11-06', '09:00', 3)], now), null);
});

// ---------- Visning ----------

test('statisk markup: Mine påmeldinger viser stevne, arrangør, dato, tid, skive, klasse, øvelse og kilde', () => {
  const regs = findOwnRegistrations(list(), SYNTHETIC_PROFILE, T0);
  const html = renderToStaticMarkup(<MyRegistrations registrations={regs} sourceLabel="Lokal test – ikke lagret" onConfirm={() => undefined} />);
  for (const s of ['Mine påmeldinger', 'Haustminiatyr 2026 Ikornnes', 'Sykkylven og Stranda Skyttarlag', 'kl. 12:15', 'Skive 2', 'Innendørs', 'Klasse: ', 'Lokal test – ikke lagret', 'Stevneinformasjon', 'Dette er meg', '07.11.2026']) ok(html.includes(s), s);
  ok(!html.includes('Lag: '), 'avledet lagrekkefølge vises ikke som offisielt lag');
  ok(html.includes('rel="noopener noreferrer"'), 'ekstern lenke');
});

test('statisk markup: Mine påmeldinger – status, tvetydig og tom liste', () => {
  const base = findOwnRegistrations(list(), SYNTHETIC_PROFILE, T0)[0];
  const html = renderToStaticMarkup(<MyRegistrations registrations={[{ ...base, match: 'ambiguous' }, { ...base, key: 'b', status: 'confirmed', missingFromLatest: true }]} sourceLabel="x" />);
  ok(html.includes('Usikker identitet') && html.includes('Bekreftet') && html.includes('Ikke funnet i siste dokument'), 'statuser');
  ok(!html.includes('Dette er meg'), 'ingen bekreftknapp uten handler');
  ok(renderToStaticMarkup(<MyRegistrations registrations={[]} sourceLabel="x" emptyText="Tomt her" />).includes('Tomt her'), 'tom tekst');
});

test('statisk markup: Mitt neste stevne viser dato, navn, tid og skive', () => {
  const r = findOwnRegistrations(list(), SYNTHETIC_PROFILE, T0)[0];
  const html = renderToStaticMarkup(<NextEventPreview registration={r} />);
  for (const s of ['Mitt neste stevne', '07.11.2026', 'Haustminiatyr 2026 Ikornnes', 'kl. 12:15', 'skive 2']) ok(html.includes(s), s);
});

test('statisk markup: Stevneportal-flisen er uendret uten neste stevne', () => {
  const plain = renderToStaticMarkup(<MemoryRouter><StevneportalTile /></MemoryRouter>);
  const nulled = renderToStaticMarkup(<MemoryRouter><StevneportalTile next={null} /></MemoryRouter>);
  eq(plain, nulled);
  ok(!plain.includes('Mitt neste stevne'), 'kompakt');
  for (const s of ['Stevneportal', 'Stevneinfo', 'Livevisning', 'Resultater']) ok(plain.includes(s), s);
  const withNext = renderToStaticMarkup(<MemoryRouter><StevneportalTile next={findOwnRegistrations(list(), SYNTHETIC_PROFILE, T0)[0]} /></MemoryRouter>);
  ok(withNext.includes('Mitt neste stevne') && withNext.includes('Livevisning'), 'med neste stevne');
});

// ---------- Tilgang og Stevneportal ----------

test('logikk: DFS-laben er bare for administratorer', () => {
  eq(resolveLabAccess({ loading: true, hasUser: false, isAdmin: false }), 'loading');
  eq(resolveLabAccess({ loading: false, hasUser: true, isAdmin: false }), 'denied');
  eq(resolveLabAccess({ loading: false, hasUser: false, isAdmin: false }), 'denied');
  eq(resolveLabAccess({ loading: false, hasUser: true, isAdmin: true }), 'allowed');
  ok(/path="\/admin\/dfs-integration-lab"[\s\S]{0,120}<ProtectedRoute>[\s\S]{0,60}<DfsIntegrationLab \/>/.test(appSource), 'rute bak ProtectedRoute');
  ok(labSource.includes('resolveLabAccess') && labSource.includes("access === 'denied'"), 'laben sjekker admin');
  ok(!/\.insert\(|\.update\(|\.upsert\(|\.delete\(|localStorage|sessionStorage|fetch\(/.test(labSource), 'laben lagrer ingenting og henter ingenting');
  ok(!labSource.includes('dangerouslySetInnerHTML'), 'ingen rå HTML');
});

test('logikk: Stevneportal beholder alle eksisterende snarveier; Mine påmeldinger bare som admin-lenke', () => {
  for (const s of ['<LinkCard link={STEVNEINFO}', '<LinkCard link={RESULTATER}', '<LinkCard link={MITT_DFS}', 'Livevisning', 'LiveProviderDialog']) ok(stevneportalSource.includes(s), s);
  ok(/\{isAdmin && \(\s*<RouterLink\s+to="\/admin\/dfs-integration-lab"/.test(stevneportalSource), 'bare admin ser lab-lenken');
  ok(!stevneportalSource.includes('<MyRegistrations'), 'ikke aktivert for vanlige brukere');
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
