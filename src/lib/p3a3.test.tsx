import { renderToStaticMarkup } from 'react-dom/server';
import { MyRegistrations } from '../components/stevneportal/MyRegistrations';
import { entryListCounts, parseDfsEntryList } from './dfs/entry-list-parser';
import { isKnownDfsClass, resolveDfsUrl, splitClubAndClass } from './dfs/normalize';
import { findOwnRegistrations } from './dfs/profile-match';
import { buildSyntheticEntryListHtml, SYNTHETIC_PROFILE, SYNTHETIC_SOURCE_URL } from './dfs/synthetic-fixture';
import { SYNTHETIC_STRANDA_DAY1_HTML as strandaHtml } from './dfs/synthetic-stranda';

/*
 * P3-A.3 del 1: parserfeil (klasse, relative lenker, stevne-ID, treffgrunn).
 * «syntetisk» bruker oppdiktede data, «ekte dokument» leser den opplastede Stranda-siden og sjekker bare tall og ID-er
 * (ingen navn i kildekoden), «statisk markup» rendrer til HTML. Ingen nettleser, ingen nettverk, ingen DFS.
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
const T0 = '2026-12-05T08:00:00.000Z';

// ---------- Klasse ----------

test('syntetisk: «Klubb - 2 (M)» gir klasse 2, kjønn lagres aldri', () => {
  eq(splitClubAndClass('Testbygd Skyttarlag - 2 (M)'), { club: 'Testbygd Skyttarlag', className: '2' });
  eq(splitClubAndClass('Testbygd Skyttarlag - V55 (K)'), { club: 'Testbygd Skyttarlag', className: 'V55' });
  eq(splitClubAndClass('Testbygd Skyttarlag (M)'), { club: 'Testbygd Skyttarlag', className: null });
  ok(!JSON.stringify(splitClubAndClass('Testbygd Skyttarlag - 3 (K)')).includes('"K"'), 'K lagres ikke');
});

test('syntetisk: alle kjente klasser tolkes', () => {
  for (const c of ['1', '2', '3', '4', '5', 'R', 'ER', 'J', 'EJ', 'NU', 'NV', 'SK1', 'SK2', 'V55', 'V65', 'V75']) {
    eq(splitClubAndClass(`Testbygd Skyttarlag - ${c} (M)`).className, c, c);
    ok(isKnownDfsClass(c), `kjent ${c}`);
  }
});

test('syntetisk: ukjent klasse beholdes rå og rapporteres', () => {
  eq(splitClubAndClass('Testbygd Skyttarlag - X9 (M)').className, 'X9');
  ok(!isKnownDfsClass('X9'), 'ukjent');
  const html = buildSyntheticEntryListHtml({ overrides: { '0-0': { name: 'Testskyttar Ukjent', info: 'Testbygd Skyttarlag - X9 (M)' } } });
  ok(parseDfsEntryList(html, SYNTHETIC_SOURCE_URL).issues.some((i) => i.code === 'unknown_class'), 'unknown_class');
});

test('syntetisk: klubbnavn med bindestrek og skråstrek overlever', () => {
  eq(splitClubAndClass('Ørsta-Volda Skyttarlag - 2 (M)'), { club: 'Ørsta-Volda Skyttarlag', className: '2' });
  eq(splitClubAndClass('Hareid/Ulstein Skyttarlag - 3 (K)'), { club: 'Hareid/Ulstein Skyttarlag', className: '3' });
  eq(splitClubAndClass('Nord - Sør Skyttarlag'), { club: 'Nord - Sør Skyttarlag', className: null });
  eq(splitClubAndClass('Testlag - Nord'), { club: 'Testlag - Nord', className: null }, 'ord er ikke klasse');
});

// ---------- Lenker ----------

test('syntetisk: relativ stevneinfo-lenke løses mot godkjent DFS-adresse også uten kildeadresse', () => {
  eq(resolveDfsUrl('/hovedside/x/?eventId=1'), 'https://www.mittdfs.no/hovedside/x/?eventId=1');
  eq(resolveDfsUrl('/a', SYNTHETIC_SOURCE_URL), 'https://mittdfs.no/a');
  eq(resolveDfsUrl('/a', 'https://evil.example/x'), 'https://www.mittdfs.no/a', 'fremmed base ignoreres');
  eq(parseDfsEntryList(buildSyntheticEntryListHtml(), null).list?.eventInfoUrl, 'https://www.mittdfs.no/hovedside/aktuelt-na/arrangementskalender/stevneinformasjon/?eventId=262976');
});

test('syntetisk: usikre og fremmede lenker avvises', () => {
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'http://www.mittdfs.no/a', 'https://evil.example/a', 'https://u:p@mittdfs.no/a', 'https://mittdfs.no.evil.example/a', 'vbscript:x']) {
    eq(resolveDfsUrl(bad), null, bad);
  }
});

// ---------- Stevne-ID ----------

const withAction = (action: string, extra = '') => buildSyntheticEntryListHtml().replace(/action="[^"]*"/, `action="${action}"`).replace('</form>', `${extra}</form>`);

test('syntetisk: stevne-ID fra skjema og ReturnUrl med kilde', () => {
  const l = parseDfsEntryList(buildSyntheticEntryListHtml(), null).list!;
  eq([l.externalEventId, l.eventIdSources], ['262976', ['form_action']]);
  const r = parseDfsEntryList(withAction('', '<a href="/logg-inn/?ReturnUrl=%2fpamelding%2f%3feventId%3d262976%26amp%3btype%3d3">x</a>'), null).list!;
  eq([r.externalEventId, r.eventIdSources], ['262976', ['return_url']]);
  const all = parseDfsEntryList(buildSyntheticEntryListHtml(), SYNTHETIC_SOURCE_URL).list!;
  eq(all.eventIdSources, ['source_url', 'form_action']);
});

test('syntetisk: ulike stevne-ID-er rapporteres som konflikt og velges aldri', () => {
  const r = parseDfsEntryList(withAction('./?eventId=111&amp;type=3'), SYNTHETIC_SOURCE_URL);
  eq(r.list?.externalEventId, null);
  ok(r.issues.some((i) => i.code === 'event_id_conflict'), 'konflikt');
  ok(!r.issues.some((i) => i.code === 'missing_event_id'), 'ikke rapportert som manglende');
  eq(r.list?.eventIdCandidates.map((c) => c.id), ['262976', '111']);
});

// ---------- Treffgrunn ----------

test('syntetisk: treff uten DFS-ID godtas på navn + klubb, med grunn; ulik klasse blokkerer ikke', () => {
  const html = buildSyntheticEntryListHtml({ overrides: { '3-1': { name: SYNTHETIC_PROFILE.fullName, info: `${SYNTHETIC_PROFILE.club} - 2 (M)` } } });
  const regs = findOwnRegistrations(parseDfsEntryList(html, SYNTHETIC_SOURCE_URL).list!, SYNTHETIC_PROFILE, T0);
  eq([regs.length, regs[0].match, regs[0].className, regs[0].classMismatch], [1, 'name_club', '2', true]);
  ok(regs[0].matchReason.includes('Navn og skytterlag'), 'grunn');
  const md = renderToStaticMarkup(<MyRegistrations registrations={regs} sourceLabel="x" />);
  ok(md.includes('Treffgrunn:') && md.includes('Klasse avviker fra profilen'), 'statisk markup viser grunn og klasseavvik');
});

test('syntetisk: tvetydige treff har konkret grunn', () => {
  const other = findOwnRegistrations(parseDfsEntryList(buildSyntheticEntryListHtml(), SYNTHETIC_SOURCE_URL).list!, { ...SYNTHETIC_PROFILE, club: 'Annet Skyttarlag' }, T0);
  ok(other[0].match === 'ambiguous' && other[0].matchReason.includes('skytterlaget er ulikt'), 'ulik klubb');
  const kari = { name: SYNTHETIC_PROFILE.fullName, info: `${SYNTHETIC_PROFILE.club}, 3` };
  const two = findOwnRegistrations(parseDfsEntryList(buildSyntheticEntryListHtml({ overrides: { '5-0': kari } }), SYNTHETIC_SOURCE_URL).list!, SYNTHETIC_PROFILE, T0);
  ok(two.length === 2 && two.every((r) => r.matchReason.includes('flere ganger')), 'like navn');
});

// ---------- Syntetisk dokument med Stranda-form (erstatter ekte startliste) ----------

test('syntetisk Stranda-form: Romjulscup Stranda – stevne-ID, dag, lag og telling', () => {
  const r = parseDfsEntryList(strandaHtml, null);
  const l = r.list!;
  eq(l.externalEventId, '263877');
  ok(l.eventIdSources.includes('form_action'), 'ID fra skjema');
  ok(!r.issues.some((i) => i.code === 'missing_event_id' || i.code === 'event_id_conflict'), 'ingen ID-feil');
  eq(l.organizer, 'Sykkylven og Stranda Skyttarlag');
  ok(!!l.eventInfoUrl?.startsWith('https://www.mittdfs.no/'), 'relativ stevneinfo-lenke godtatt');
  eq([l.selectedDay?.date, l.selectedDay?.exercise], ['2026-12-28', 'Innendørs']);
  eq(l.days.map((d) => d.date).sort(), ['2026-12-28', '2026-12-29']);
  eq(l.relays.map((x) => x.time), ['13:00', '13:35', '14:10', '14:45', '15:20']);
  eq(l.relays.map((x) => x.slots.filter((s) => s.shooterName).length), [9, 9, 3, 1, 0]);
  eq(entryListCounts(l), { relays: 5, slots: 45, entered: 22, empty: 23 });
});

test('syntetisk Stranda-form: klasse er aldri M/K, og påmeldingen kl. 14:45 står på skive 4 i klasse 2', () => {
  const l = parseDfsEntryList(strandaHtml, null).list!;
  const classes = l.relays.flatMap((x) => x.slots).filter((s) => s.shooterName).map((s) => s.className);
  ok(classes.every((c) => c !== 'M' && c !== 'K'), 'ingen kjønn som klasse');
  const at1445 = l.relays[3].slots.filter((s) => s.shooterName);
  eq([at1445.length, at1445[0].targetNumber, at1445[0].className, at1445[0].club], [1, 4, '2', 'Sykkylven og Stranda Skyttarlag']);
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
