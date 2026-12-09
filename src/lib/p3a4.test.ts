import { parseCalendarDates, parseDfsCalendar } from './dfs/calendar-parser';
import { buildDfsCalendarUrl } from './dfs/geography';
import { futureDfsApiAdapter, localHtmlAdapter } from './dfs/local-html-adapter';
import { listScope, findOwnRegistrations } from './dfs/profile-match';
import { buildSyntheticCalendarHtml } from './dfs/synthetic-calendar';
import { buildSyntheticEntryListHtml, SYNTHETIC_PROFILE } from './dfs/synthetic-fixture';
import { parseDfsEntryList } from './dfs/entry-list-parser';
import { buildDfsEntryListUrl, checkDfsDocument, classifyDfsResponse, DFS_USER_AGENT, isPrivateAddress, parseRetryAfter, validateDfsFetchUrl } from './dfs/server/fetch-policy';
import { createLegacyDfsHtmlAdapter, fetchDfsDocument, type DfsFetchOutcome } from './dfs/server/legacy-dfs-adapter';
import { applyDayObservation, type StoredDfsRegistration } from './dfs/server/observation';
import { planDfsTasks, type PlanEvent } from './dfs/server/sync-plan';
import { runDfsSync, type DfsBetaUser, type DfsControl, type DfsSyncStore, type StoredEventState } from './dfs/server/sync-job';
import { SYNTHETIC_STRANDA_DAY1_HTML as strandaHtml } from './dfs/synthetic-stranda';
import fetchPolicySource from './dfs/server/fetch-policy.ts?raw';
import adapterSource from './dfs/server/legacy-dfs-adapter.ts?raw';
import jobSource from './dfs/server/sync-job.ts?raw';
import observationSource from './dfs/server/observation.ts?raw';
import planSource from './dfs/server/sync-plan.ts?raw';

/*
 * P3-A.4 DFS Beta. Kategorier i testnavnet: «syntetisk» (oppdiktede dokumenter), «ekte dokument» (opplastet Stranda-side),
 * «serverfunksjon (simulert nettverk)» (jobb/adapter mot falsk DFS og minnelager – ingen ekte forespørsler),
 * «kildekode». Database-, scheduler-, nettleser- og live-tester kjøres ikke her.
 */

type TestCase = { name: string; run: () => void | Promise<void> };
const cases: TestCase[] = [];
const test = (name: string, run: TestCase['run']) => cases.push({ name, run });
function eq(actual: unknown, expected: unknown, label = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label} forventet ${e}, fikk ${a}`);
}
function ok(cond: boolean, label: string) {
  if (!cond) throw new Error(label);
}

// ---------- §8 / §9 kalender ----------

test('syntetisk: kalenderadressen er nøyaktig den dokumenterte, aldri ubegrenset som standard', () => {
  eq(buildDfsCalendarUrl({ samlagIds: ['10042', '10041', '10043', '10040'] }), 'https://mittdfs.no/hovedside/aktuelt-na/arrangementskalender/?time=NextThirtyDays&includeLocal=False&a=False&region=10042%2c10041%2c10043%2c10040');
  for (const t of ['NextSevenDays', 'NextThirtyDays', 'NextSix', 'PrevThree', 'Alle'] as const) ok(buildDfsCalendarUrl({ samlagIds: ['10043'], time: t })!.includes(`time=${t}&`), t);
  eq(buildDfsCalendarUrl({ samlagIds: [] }), null, 'ingen region');
  ok(validateDfsFetchUrl(buildDfsCalendarUrl({ samlagIds: ['10042', '10041'] })!).ok, 'egen adresse godtas av allowlist');
});

test('syntetisk: flerdagsdatoer i ulike formater gir start og slutt', () => {
  const c = { month: 12, year: 2026 };
  const cases: [string, string, string][] = [
    ['28 - 29.12', '2026-12-28', '2026-12-29'],
    ['28.-29.12', '2026-12-28', '2026-12-29'],
    ['28. og 29.12', '2026-12-28', '2026-12-29'],
    ['ma 28.12 – ti 29.12', '2026-12-28', '2026-12-29'],
    ['28/12 - 29/12', '2026-12-28', '2026-12-29'],
    ['28.12.2026 - 29.12.2026', '2026-12-28', '2026-12-29'],
    ['28.12 29.12', '2026-12-28', '2026-12-29'],
    ['30.12 - 02.01', '2026-12-30', '2027-01-02'],
  ];
  for (const [text, s, e] of cases) eq(parseCalendarDates(text, c), { start: s, end: e }, text);
  eq(parseCalendarDates('lø 02.01 – sø 03.01', { month: 1, year: 2027 }), { start: '2027-01-02', end: '2027-01-03' });
});

test('syntetisk: Stranda, Sykkylven, Ertvågøy og Årvågsfjord får hele datointervallet (også datoer i separate elementer)', () => {
  const { events } = parseDfsCalendar(buildSyntheticCalendarHtml());
  const by = Object.fromEntries(events.map((e) => [e.externalEventId, [e.startDate, e.endDate]]));
  eq([by['263877'], by['263876'], by['263944'], by['263945']], [['2026-12-28', '2026-12-29'], ['2026-12-28', '2026-12-29'], ['2027-01-02', '2027-01-03'], ['2027-01-02', '2027-01-03']]);
});

test('syntetisk: samme stevne på to rader slås sammen til ett intervall; avviste lenker får årsak uten adresse', () => {
  const html = buildSyntheticCalendarHtml({ extraRows: [{ id: '263877', date: '29.12', name: 'Romjulscup 2026 Stranda', organizer: 'Sykkylven og Stranda Skyttarlag', type: 'Miniatyr', deadline: '24.12', count: 58, live: 'http://live.example.no/x' }] })
    .replace('/hovedside/pamelding/?eventId=263629&amp;type=0', 'javascript:__doPostBack(1)');
  const r = parseDfsCalendar(html);
  const s = r.events.filter((e) => e.externalEventId === '263877');
  eq(s.length, 1, 'én rad');
  eq([s[0].startDate, s[0].endDate, s[0].registrationCount], ['2026-12-28', '2026-12-29', 58]);
  ok(r.issues.some((i) => i.code === 'merged_rows'), 'merged_rows rapportert');
  eq(r.rejectedLinks.map((l) => [l.eventId, l.column, l.reason, l.host]), [['263629', 'registration', 'script_link', null], ['263877', 'live', 'not_https', 'live.example.no']]);
  ok(!JSON.stringify(r.rejectedLinks).includes('__doPostBack'), 'adressen lagres ikke');
});

// ---------- §10 adapter / innhenting ----------

test('syntetisk: allowlist for vert, sti og parametere; SSRF-forsøk avvises', () => {
  ok(validateDfsFetchUrl(buildDfsEntryListUrl('263877', 1)!).ok, 'lagoppsett');
  const bad: [string, string][] = [
    ['http://mittdfs.no/hovedside/aktuelt-na/arrangementskalender/?time=NextSix&region=1', 'not_https'],
    ['https://evil.example/hovedside/aktuelt-na/arrangementskalender/?time=NextSix&region=1', 'host_not_allowed'],
    ['https://mittdfs.no.evil.example/hovedside/aktuelt-na/arrangementskalender/?time=NextSix&region=1', 'host_not_allowed'],
    ['https://u:p@mittdfs.no/hovedside/aktuelt-na/arrangementskalender/?time=NextSix&region=1', 'credentials'],
    ['https://mittdfs.no:8443/hovedside/aktuelt-na/arrangementskalender/?time=NextSix&region=1', 'port'],
    ['https://mittdfs.no/login/?ReturnUrl=x', 'path_not_allowed'],
    ['https://mittdfs.no/hovedside/aktuelt-na/arrangementskalender/?time=NextSix', 'query_not_allowed'],
    ['https://mittdfs.no/hovedside/aktuelt-na/arrangementskalender/?time=NextSix&region=1&extra=1', 'query_not_allowed'],
    ['https://mittdfs.no/hovedside/aktuelt-na/arrangementskalender/pamelding/?eventId=1;drop&type=0', 'query_not_allowed'],
    ['https://169.254.169.254/latest/meta-data/', 'host_not_allowed'],
    ['javascript:alert(1)', 'not_https'],
  ];
  for (const [u, reason] of bad) {
    const v = validateDfsFetchUrl(u);
    eq(v.ok ? 'ok' : v.reason, reason, u);
  }
  eq([buildDfsEntryListUrl('x', 0), buildDfsEntryListUrl('1', -1)], [null, null]);
});

test('syntetisk: private, lokale og reserverte IP-adresser avvises', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1', 'ikke-ip']) ok(isPrivateAddress(ip), ip);
  for (const ip of ['185.1.2.3', '2a01:4f8::1']) ok(!isPrivateAddress(ip), ip);
});

test('syntetisk: 403/429 stopper med Retry-After, 5xx kan prøves igjen', () => {
  const now = new Date('2026-12-05T10:00:00Z');
  eq(classifyDfsResponse(429, '120', now), { kind: 'blocked', status: 429, retryAfterMs: 120000 });
  eq(classifyDfsResponse(403, null, now), { kind: 'blocked', status: 403, retryAfterMs: null });
  eq(classifyDfsResponse(503, null, now).kind, 'retryable');
  eq(parseRetryAfter('Sat, 05 Dec 2026 10:05:00 GMT', now), 300000);
});

test('ekte dokument + syntetisk: dokumenttype kontrolleres før tolking; innlogging og feilside er aldri tom liste', () => {
  eq(checkDfsDocument(strandaHtml, 'entry_list'), { ok: true, kind: 'entry_list', empty: false });
  eq(checkDfsDocument(strandaHtml, 'calendar'), { ok: false, reason: 'wrong_document' });
  const login = '<html><head><title>Logg inn - Mitt DFS</title></head><body><form><input type="text" name="u"><input type="password" name="p"></form></body></html>';
  eq(checkDfsDocument(login, 'entry_list'), { ok: false, reason: 'login_page' });
  eq(checkDfsDocument('<html><head><title>Feil på serveren</title></head><body><p>Prøv igjen senere.</p></body></html>', 'calendar'), { ok: false, reason: 'error_page' });
  eq(checkDfsDocument('<html><head><title>Kalender</title></head><body><select id="uxGunRegion"><option>x</option></select><p>Ingen stevner</p></body></html>', 'calendar'), { ok: true, kind: 'calendar', empty: true });
  eq(checkDfsDocument('<html><head><title>Kalender</title></head><body><div class="nyDesign">helt ny struktur</div></body></html>', 'calendar'), { ok: false, reason: 'structure_changed' });
});

type Route = { status: number; headers?: Record<string, string>; body?: string };
function fakeFetch(routes: Record<string, Route | (() => Route)>, log: { url: string; init: RequestInit }[] = []): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    log.push({ url, init: init ?? {} });
    const r = routes[url];
    if (!r) throw new TypeError('network');
    const route = typeof r === 'function' ? r() : r;
    return new Response(route.body ?? null, { status: route.status, headers: { 'content-type': 'text/html; charset=utf-8', ...(route.headers ?? {}) } });
  }) as typeof fetch;
}

test('serverfunksjon (simulert nettverk): identifiserbar User-Agent, ingen cookies, omdirigering utenfor allowlist stoppes', async () => {
  const url = buildDfsEntryListUrl('263877', 0)!;
  const log: { url: string; init: RequestInit }[] = [];
  const env = { now: () => new Date(), fetch: fakeFetch({ [url]: { status: 200, body: strandaHtml } }, log) };
  const okRes = await fetchDfsDocument(env, url, 'entry_list');
  ok(okRes.ok, 'ok');
  const h = log[0].init.headers as Record<string, string>;
  eq([h['User-Agent'], log[0].init.credentials, log[0].init.redirect], [DFS_USER_AGENT, 'omit', 'manual']);
  ok(!('Cookie' in h) && !('cookie' in h), 'ingen cookie');

  const redir = await fetchDfsDocument({ now: () => new Date(), fetch: fakeFetch({ [url]: { status: 302, headers: { location: 'https://mittdfs.no/login/?ReturnUrl=x' } } }) }, url, 'entry_list');
  eq(redir.ok ? 'ok' : redir.failure, 'redirect_blocked', 'innlogging via omdirigering');
  const meta = await fetchDfsDocument({ now: () => new Date(), fetch: fakeFetch({ [url]: { status: 302, headers: { location: 'http://169.254.169.254/' } } }) }, url, 'entry_list');
  eq(meta.ok ? 'ok' : meta.failure, 'redirect_blocked', 'metadata-IP');
  const loop = await fetchDfsDocument({ now: () => new Date(), fetch: fakeFetch({ [url]: { status: 302, headers: { location: url } } }) }, url, 'entry_list');
  eq(loop.ok ? 'ok' : loop.failure, 'too_many_redirects');
});

test('serverfunksjon (simulert nettverk): innholdstype, størrelse, privat DNS-svar og 429 håndteres', async () => {
  const url = buildDfsEntryListUrl('263877', 0)!;
  const run = (route: Route, resolveHost?: (h: string) => Promise<string[]>) => fetchDfsDocument({ now: () => new Date(), resolveHost, fetch: fakeFetch({ [url]: route }) }, url, 'entry_list');
  const f = (o: DfsFetchOutcome) => (o.ok ? 'ok' : o.failure);
  eq(f(await run({ status: 200, headers: { 'content-type': 'application/json' }, body: '{}' })), 'content_type');
  eq(f(await run({ status: 200, body: 'x'.repeat(3_000_001) })), 'too_large');
  eq(f(await run({ status: 200, body: strandaHtml }, async () => ['10.0.0.5'])), 'private_address');
  eq(f(await run({ status: 200, body: strandaHtml }, async () => ['185.1.2.3'])), 'ok');
  const blocked = await run({ status: 429, headers: { 'retry-after': '60' } });
  eq(blocked.ok ? null : [blocked.failure, blocked.retryAfterMs], ['blocked', 60000]);
});

test('syntetisk: adaptere deler ett grensesnitt; fremtidig API er bare plassholder; lab bruker lokal HTML', async () => {
  const legacy = createLegacyDfsHtmlAdapter({ now: () => new Date(), fetch: fakeFetch({}) });
  eq([localHtmlAdapter.kind, localHtmlAdapter.usesNetwork, legacy.kind, legacy.usesNetwork, futureDfsApiAdapter.available], ['local_html', false, 'legacy_html', true, false]);
  eq((await futureDfsApiAdapter.loadCalendar(undefined as never)).failure, 'not_available');
  eq((await legacy.loadCalendar({ url: 'https://evil.example/' })).failure, 'url_rejected');
});

// ---------- §14 prioritering ----------

test('syntetisk: prioritering – egne påmeldinger, nye, endrede, kommende, ikke undersøkte, gamle; ingen sulter', () => {
  const now = new Date('2026-11-01T12:00:00Z');
  const ago = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
  const base = { endDate: null, canceled: false, isNew: false, countChanged: false, hasOwnRegistrations: false, firstSeenAt: ago(10) };
  const day = (lastCheckedAt: string | null, date = '2026-12-20') => [{ dayIndex: 0, date, lastCheckedAt }];
  const events: PlanEvent[] = [
    { ...base, externalEventId: 'stale', startDate: '2026-12-20', days: day(ago(10)) },
    { ...base, externalEventId: 'own', startDate: '2026-12-30', hasOwnRegistrations: true, days: day(ago(1), '2026-12-30') },
    { ...base, externalEventId: 'new', startDate: '2026-12-25', isNew: true, days: [] },
    { ...base, externalEventId: 'changed', startDate: '2026-12-26', countChanged: true, days: day(ago(1)) },
    { ...base, externalEventId: 'soon', startDate: '2026-11-05', days: day(ago(6), '2026-11-05') },
    { ...base, externalEventId: 'fresh', startDate: '2026-12-01', days: day(ago(1)) },
    { ...base, externalEventId: 'starving', startDate: '2027-03-01', days: day(ago(60), '2027-03-01') },
    { ...base, externalEventId: 'past', startDate: '2026-10-01', days: day(null, '2026-10-01') },
    { ...base, externalEventId: 'canceled', startDate: '2026-12-01', canceled: true, days: [] },
  ];
  const plan = planDfsTasks(events, now);
  eq(plan.map((t) => t.externalEventId), ['own', 'starving', 'new', 'changed', 'soon', 'stale']);
  ok(plan.find((t) => t.externalEventId === 'new')!.discover, 'nye stevner oppdager dager via type=0');
});

// ---------- §17 / §18 endringer ----------

const T0 = '2026-11-01T08:00:00.000Z';
const listOf = (i: number, extra = {}) => parseDfsEntryList(buildSyntheticEntryListHtml({ selectedIndex: i, ...extra }), null).list!;
const toStored = (rows: ReturnType<typeof findOwnRegistrations>, id = 'r1'): StoredDfsRegistration[] => rows.map((r) => ({ ...r, id, observationState: 'present', userStatus: 'unconfirmed' }));

test('syntetisk: eldre observasjon overskriver aldri nyere; ufullstendig dokument gir aldri «mulig avmeldt»', () => {
  const l = listOf(3);
  const stored = toStored(findOwnRegistrations(l, SYNTHETIC_PROFILE, '2026-11-01T10:00:00.000Z'));
  eq(applyDayObservation({ existing: stored, observed: [], scope: listScope(l), observedAt: T0, complete: true }).stale, true, 'eldre');
  const incomplete = applyDayObservation({ existing: stored, observed: [], scope: listScope(l), observedAt: '2026-11-02T00:00:00.000Z', complete: false });
  eq([incomplete.rows.length, incomplete.changes.length], [0, 0]);
  const complete = applyDayObservation({ existing: stored, observed: [], scope: listScope(l), observedAt: '2026-11-02T00:00:00.000Z', complete: true });
  eq([complete.rows[0].observationState, complete.rows[0].id, complete.changes[0].kind], ['possibly_missing', 'r1', 'possibly_missing']);
  const back = applyDayObservation({ existing: complete.rows, observed: findOwnRegistrations(l, SYNTHETIC_PROFILE, '2026-11-03T00:00:00.000Z'), scope: listScope(l), observedAt: '2026-11-03T00:00:00.000Z', complete: true });
  eq(back.changes.map((c) => c.kind), ['reappeared']);
});

test('syntetisk: flytting samme dag er endring; annen dag blir avstemming; meldinger har ingen andres navn', () => {
  const a = listOf(3);
  const stored = toStored(findOwnRegistrations(a, SYNTHETIC_PROFILE, T0));
  const moved = listOf(3, { overrides: { '3-1': null, '5-4': { name: SYNTHETIC_PROFILE.fullName, info: `${SYNTHETIC_PROFILE.club}, 3` } } });
  const r = applyDayObservation({ existing: stored, observed: findOwnRegistrations(moved, SYNTHETIC_PROFILE, '2026-11-02T00:00:00.000Z'), scope: listScope(moved), observedAt: '2026-11-02T00:00:00.000Z', complete: true });
  eq(r.changes.map((c) => [c.kind, c.fields]), [['updated', ['time', 'targetNumber', 'relayOrder']]]);
  const other = listOf(1);
  const r2 = applyDayObservation({ existing: stored, observed: findOwnRegistrations(other, SYNTHETIC_PROFILE, '2026-11-02T00:00:00.000Z'), scope: listScope(other), observedAt: '2026-11-02T00:00:00.000Z', complete: true });
  eq(r2.changes.map((c) => c.kind), ['new', 'reconcile']);
  ok(!JSON.stringify([r.changes, r2.changes]).includes('Testskyttar'), 'ingen andre skyttere');
});

// ---------- §11–13 sentral jobb (simulert) ----------

const CAL_URL = buildDfsCalendarUrl({ samlagIds: ['10042', '10041', '10043', '10040'] })!;
const CALENDAR = `<html><head><title>Arrangementskalender</title></head><body><select id="uxGunRegion"><option value="10042,10041,10043,10040">Mørekretsen</option></select>
<table class="dfsTable"><caption>November 2026</caption>
<tr class="dfsTableHeader"><th>Dato</th><th>Stevne</th><th>Skytterlag</th><th>Påmelding</th><th>Ant.</th></tr>
<tr><td>02.11 - 07.11</td><td><a href="/hovedside/aktuelt-na/stevneinformasjon/?eventId=262976">Syntetisk innendørs</a></td><td>Sykkylven og Stranda Skyttarlag</td><td class="commandControls"><a href="/hovedside/aktuelt-na/arrangementskalender/pamelding/?eventId=262976&amp;type=0">P</a></td><td><span data-eventId="262976">24</span></td></tr>
</table></body></html>`;

function harness(opts: { control?: Partial<DfsControl>; users?: DfsBetaUser[]; routes?: Record<string, Route | (() => Route)>; maxPer24h?: number; onRequest?: (n: number, control: DfsControl) => void } = {}) {
  let clock = new Date('2026-11-01T12:00:00Z').getTime();
  const control: DfsControl = { integrationEnabled: true, backgroundEnabled: true, pausedUntil: null, blockedUntil: null, samlagIds: ['10042', '10041', '10043', '10040'], time: 'NextThirtyDays', maxRequestsPerRun: 20, maxSeriousErrors: 3, ...opts.control };
  const routes: Record<string, Route | (() => Route)> = opts.routes ?? Object.fromEntries([[CAL_URL, { status: 200, body: CALENDAR }], ...[0, 1, 2, 3].map((i) => [buildDfsEntryListUrl('262976', i)!, { status: 200, body: buildSyntheticEntryListHtml({ selectedIndex: i }) }])]);
  const db = {
    requests: [] as { at: number; kind: string; outcome?: string }[],
    events: new Map<string, StoredEventState>(),
    regs: new Map<string, StoredDfsRegistration[]>(),
    changes: [] as { userId: string; kind: string; summary: string }[],
    dayStatus: new Map<string, string>(),
    blockedCause: null as string | null,
    serious: 0,
    progress: null as unknown,
  };
  const fetchLog: string[] = [];
  const store: DfsSyncStore = {
    loadControl: async () => ({ ...control }),
    loadBetaUsers: async () => opts.users ?? [{ userId: 'u1', profile: SYNTHETIC_PROFILE, samlagIds: [], organizerFilter: [], autoSync: true }],
    loadEventStates: async (ids) => ids.map((id) => db.events.get(id)).filter((e): e is StoredEventState => !!e),
    ownEventIds: async () => [...new Set([...db.regs.values()].flat().map((r) => r.externalEventId!))],
    reserveRequest: async (kind) => {
      const recent = db.requests.filter((r) => r.at > clock - 86_400_000);
      if (recent.length >= (opts.maxPer24h ?? 100)) return { ok: false, reason: 'budget', waitMs: 0 };
      const last = db.requests[db.requests.length - 1];
      if (last && clock - last.at < 5000) return { ok: false, reason: 'interval', waitMs: 5000 - (clock - last.at) };
      db.requests.push({ at: clock, kind });
      opts.onRequest?.(db.requests.length, control);
      return { ok: true, requestId: String(db.requests.length) };
    },
    completeRequest: async (id, r) => {
      db.requests[Number(id) - 1].outcome = r.outcome;
    },
    saveCalendar: async (events) => {
      for (const e of events) {
        const prev = db.events.get(e.externalEventId!);
        db.events.set(e.externalEventId!, { externalEventId: e.externalEventId!, registrationCount: e.registrationCount, firstSeenAt: prev?.firstSeenAt ?? new Date(clock).toISOString(), days: prev?.days ?? [] });
      }
    },
    markCanceled: async () => 0,
    saveDays: async (id, days) => {
      const e = db.events.get(id)!;
      e.days = days.map((d) => {
        const prev = e.days.find((x) => x.dayIndex === d.index);
        return { dayIndex: d.index, date: d.date, lastCheckedAt: prev?.lastCheckedAt ?? null, status: prev?.status ?? null, lastAttemptAt: prev?.lastAttemptAt ?? null };
      });
    },
    saveDayStatus: async (id, idx, status) => {
      db.dayStatus.set(`${id}#${idx}`, status);
      const e = db.events.get(id);
      if (!e) return;
      let d = e.days.find((x) => x.dayIndex === idx);
      if (!d) e.days.push((d = { dayIndex: idx, date: null, lastCheckedAt: null }));
      d.status = status;
      d.lastAttemptAt = new Date(clock).toISOString();
      if (status === 'examined') d.lastCheckedAt = d.lastAttemptAt;
    },
    loadRegistrations: async (u, id) => (db.regs.get(u) ?? []).filter((r) => r.externalEventId === id),
    saveRegistrations: async (u, rows, changes) => {
      const list = db.regs.get(u) ?? [];
      for (const r of rows) {
        const i = list.findIndex((x) => x.key === r.key);
        if (i >= 0) list[i] = r;
        else list.push({ ...r, id: `id-${list.length}` });
      }
      db.regs.set(u, list);
      changes.forEach((c) => db.changes.push({ userId: u, kind: c.kind, summary: c.summary }));
    },
    setBlocked: async (until, cause) => {
      control.blockedUntil = until;
      db.blockedCause = cause;
    },
    recordSeriousError: async () => {
      db.serious++;
      if (db.serious >= control.maxSeriousErrors) control.pausedUntil = new Date(clock + 86_400_000).toISOString();
      return { paused: db.serious >= control.maxSeriousErrors };
    },
    clearSeriousErrors: async () => {
      db.serious = 0;
    },
    progress: async (p) => {
      db.progress = p;
    },
  };
  const f = fakeFetch(routes);
  const deps = {
    store,
    now: () => new Date(clock),
    sleep: async (ms: number) => {
      clock += ms;
    },
    maxRunMs: 120_000,
    fetchDocument: async (url: string, kind: 'calendar' | 'entry_list') => {
      fetchLog.push(url);
      clock += 1000;
      return fetchDfsDocument({ now: () => new Date(clock), fetch: f }, url, kind);
    },
  };
  return { deps, db, fetchLog, control, advance: (ms: number) => (clock += ms) };
}

test('serverfunksjon (simulert nettverk): brytere av, bakgrunn av eller ingen beta-brukere gir null forespørsler', async () => {
  for (const [label, h, trigger, reason] of [
    ['global av', harness({ control: { integrationEnabled: false } }), 'manual', 'integration_disabled'],
    ['bakgrunn av', harness({ control: { backgroundEnabled: false } }), 'scheduled', 'background_disabled'],
    ['ingen brukere', harness({ users: [] }), 'manual', 'no_active_beta_users'],
    ['auto-synk av', harness({ users: [{ userId: 'u1', profile: SYNTHETIC_PROFILE, samlagIds: [], organizerFilter: [], autoSync: false }] }), 'scheduled', 'no_active_beta_users'],
    ['pauset', harness({ control: { pausedUntil: '2099-01-01T00:00:00Z' } }), 'manual', 'auto_paused'],
  ] as const) {
    const r = await runDfsSync(h.deps, trigger);
    eq([r.status, r.stopReason, h.fetchLog.length], ['skipped', reason, 0], label);
  }
  const bg = harness({ control: { backgroundEnabled: false } });
  eq((await runDfsSync(bg.deps, 'manual')).status, 'completed', 'manuell synk når bare bakgrunn er av');
});

test('serverfunksjon (simulert nettverk): full runde – kalender, dager fra påmeldingssiden, egen påmelding, minst 5 s mellom forespørsler', async () => {
  const h = harness();
  const r = await runDfsSync(h.deps, 'manual');
  eq([r.status, r.requestsMade, r.eventsIdentified, r.daysExamined, r.daysPending, r.ownFound], ['completed', 5, 1, 4, 0, 4], 'profilen står på alle fire dager');
  eq(h.fetchLog.slice(0, 2), [CAL_URL, buildDfsEntryListUrl('262976', 0)], 'kalender, så type=0');
  ok(h.db.requests.every((x, i) => i === 0 || x.at - h.db.requests[i - 1].at >= 5000), 'intervall');
  eq(h.db.changes.filter((c) => c.kind === 'new').length, 4, 'fire nye');
  const regs = h.db.regs.get('u1')!;
  eq(regs.map((x) => x.date).sort(), ['2026-11-02', '2026-11-04', '2026-11-05', '2026-11-07']);
  const reg = regs.find((x) => x.date === '2026-11-07')!;
  eq([reg.time, reg.targetNumber, reg.shooterName], ['12:15', 2, '']);
  const before = h.db.changes.length;
  h.advance(6 * 3_600_000);
  const again = await runDfsSync(h.deps, 'scheduled');
  eq([again.status, h.db.changes.length, h.db.regs.get('u1')!.length], ['completed', before, 4], 'ingen dupliserte varsler eller rader');
});

test('serverfunksjon (simulert nettverk): global bryter slås av midt i jobben – stopper før neste forespørsel og forkaster svaret', async () => {
  const h = harness({ onRequest: (n, c) => n === 3 && (c.integrationEnabled = false) });
  const r = await runDfsSync(h.deps, 'manual');
  eq([r.status, r.stopReason, h.fetchLog.length], ['partial', 'integration_disabled', 3]);
  ok(r.daysPending > 0, 'resten ikke markert ferdig');
  eq([...h.db.dayStatus.keys()].length, 1, 'bare første dag lagret');
});

test('serverfunksjon (simulert nettverk): 429 med Retry-After stopper; 5xx på kalenderen prøves én gang til uten lang pause', async () => {
  const blocked = harness({ routes: { [CAL_URL]: { status: 429, headers: { 'retry-after': '3600' } } } });
  const r = await runDfsSync(blocked.deps, 'manual');
  eq([r.stopReason, blocked.db.blockedCause, blocked.fetchLog.length], ['blocked_by_dfs', 'HTTP 429', 1]);
  eq((await runDfsSync(blocked.deps, 'manual')).stopReason, 'blocked_retry_after', 'respekterer Retry-After');
  let n = 0;
  const routes = { [CAL_URL]: () => (++n === 1 ? { status: 503 } : { status: 200, body: CALENDAR }) };
  const h2 = harness({ routes: { ...Object.fromEntries([0, 1, 2, 3].map((i) => [buildDfsEntryListUrl('262976', i)!, { status: 200, body: buildSyntheticEntryListHtml({ selectedIndex: i }) }])), ...routes } });
  const r2 = await runDfsSync(h2.deps, 'manual');
  eq([r2.status, r2.requestsMade, r2.errors], ['completed', 6, 1]);
  const gap = h2.db.requests[1].at - h2.db.requests[0].at;
  ok(gap >= 5_000 && gap < 10_000, `minst 5 s, ingen lang pause (${gap} ms)`);
});

test('serverfunksjon (simulert nettverk): strukturendring eller innloggingsside oppdaterer ingen påmeldinger; gjentatt feil gir auto-pause', async () => {
  const h = harness();
  await runDfsSync(h.deps, 'manual');
  const before = JSON.stringify(h.db.regs.get('u1'));
  h.advance(6 * 3_600_000);
  const login = '<html><head><title>Logg inn</title></head><body><input type="password"></body></html>';
  const h2routes = { [CAL_URL]: { status: 200, body: CALENDAR }, [buildDfsEntryListUrl('262976', 3)!]: { status: 200, body: login }, [buildDfsEntryListUrl('262976', 0)!]: { status: 200, body: login } };
  const h2 = harness({ routes: h2routes });
  h2.db.regs.set('u1', JSON.parse(before));
  const r = await runDfsSync(h2.deps, 'manual');
  eq([r.stopReason, JSON.stringify(h2.db.regs.get('u1')) === before, h2.db.changes.length], ['serious_login_page', true, 0]);
  h2.advance(6 * 3_600_000);
  await runDfsSync(h2.deps, 'manual');
  h2.advance(6 * 3_600_000);
  const third = await runDfsSync(h2.deps, 'manual');
  eq([third.stopReason, h2.control.pausedUntil !== null], ['auto_paused', true]);
  eq((await runDfsSync(h2.deps, 'manual')).stopReason, 'auto_paused', 'forblir pauset');
});

test('serverfunksjon (simulert nettverk): felles døgnbudsjett stopper jobben; uundersøkte dager forblir uundersøkt', async () => {
  const h = harness({ maxPer24h: 3 });
  const r = await runDfsSync(h.deps, 'manual');
  eq([r.status, r.stopReason, r.requestsMade, r.daysExamined], ['partial', 'budget_exhausted', 3, 2]);
  ok(r.daysPending >= 2, 'resten venter');
  eq([...h.db.dayStatus.values()].filter((s) => s === 'examined').length, 2);
  const cap = harness({ control: { maxRequestsPerRun: 2 } });
  eq((await runDfsSync(cap.deps, 'manual')).stopReason, 'run_request_cap');
});

test('serverfunksjon (simulert nettverk): kalender som ikke kan tolkes er feil, ikke «ingen stevner»', async () => {
  const h = harness({ routes: { [CAL_URL]: { status: 200, body: '<html><head><title>Kalender</title></head><body><div>ny layout</div></body></html>' } } });
  const r = await runDfsSync(h.deps, 'manual');
  eq([r.status, r.stopReason, h.db.events.size], ['failed', 'serious_structure_changed', 0]);
});

// ---------- P3-A.5 retry, backoff og samtykke ----------

test('serverfunksjon (simulert nettverk): P3-A.5 – utilgjengelig stevnedag blokkerer ikke resten, utsettes mellom kjøringer og hentes igjen etter backoff', async () => {
  let failDay2 = false;
  const day = (i: number) => buildDfsEntryListUrl('262976', i)!;
  const routes: Record<string, Route | (() => Route)> = { [CAL_URL]: { status: 200, body: CALENDAR } };
  for (const i of [0, 1, 2, 3]) routes[day(i)] = () => (i === 2 && failDay2 ? { status: 503 } : { status: 200, body: buildSyntheticEntryListHtml({ selectedIndex: i }) });
  const h = harness({ routes });
  eq((await runDfsSync(h.deps, 'manual')).daysExamined, 4, 'første runde');
  const regView = () => JSON.stringify((h.db.regs.get('u1') ?? []).map((x) => [x.id, x.key, x.date, x.time, x.targetNumber, x.className, x.observationState, x.userStatus]));
  const regsBefore = regView();
  const changesBefore = h.db.changes.length;
  const day2Checked = h.db.events.get('262976')!.days.find((d) => d.dayIndex === 2)!.lastCheckedAt;

  failDay2 = true;
  h.advance(6 * 3_600_000);
  h.fetchLog.length = 0;
  const r = await runDfsSync(h.deps, 'scheduled');
  eq([r.status, r.daysExamined, r.errors], ['completed', 3, 1], 'tre andre dager undersøkt');
  ok(h.fetchLog.indexOf(day(2)) < h.fetchLog.indexOf(day(3)), 'dag 3 hentet etter at dag 2 feilet');
  const d2 = h.db.events.get('262976')!.days.find((d) => d.dayIndex === 2)!;
  eq([d2.status, d2.lastCheckedAt === day2Checked], ['failed', true], 'feilet dag er ikke ferdig undersøkt');
  eq([regView() === regsBefore, h.db.changes.length], [true, changesBefore], 'påmeldinger beholdt, ingen varsler');

  h.advance(30 * 60_000);
  h.fetchLog.length = 0;
  await runDfsSync(h.deps, 'scheduled');
  ok(!h.fetchLog.includes(day(2)), 'utsatt dag hoppes over i backoff (ny kjøring, lagret tidspunkt)');
  ok(h.fetchLog.includes(day(3)), 'resten hentes fortsatt');

  failDay2 = false;
  h.advance(6 * 3_600_000);
  h.fetchLog.length = 0;
  await runDfsSync(h.deps, 'scheduled');
  ok(h.fetchLog.includes(day(2)), 'hentes igjen når backoff er utløpt');
  eq([h.db.events.get('262976')!.days.find((d) => d.dayIndex === 2)!.status, h.db.changes.length], ['examined', changesBefore], 'undersøkt igjen uten nye varsler');
});

test('serverfunksjon (simulert nettverk): P3-A.5 – 403 på påmeldingsside stopper med Retry-After som før', async () => {
  const routes = { [CAL_URL]: { status: 200, body: CALENDAR }, [buildDfsEntryListUrl('262976', 0)!]: { status: 403, headers: { 'retry-after': '7200' } } };
  const h = harness({ routes });
  const r = await runDfsSync(h.deps, 'manual');
  eq([r.stopReason, h.db.blockedCause, h.fetchLog.length], ['blocked_by_dfs', 'HTTP 403', 2]);
  eq((await runDfsSync(h.deps, 'manual')).stopReason, 'blocked_retry_after');
  eq(h.fetchLog.length, 2, 'ingen nye forespørsler under blokkering');
});

test('serverfunksjon (simulert nettverk): P3-A.5 – bare brukere som selv har aktivert, inngår i matching', async () => {
  const off = { userId: 'u2', profile: SYNTHETIC_PROFILE, samlagIds: [], organizerFilter: [], autoSync: false, consented: false };
  for (const trigger of ['manual', 'scheduled'] as const) {
    const h = harness({ users: [off] });
    eq([(await runDfsSync(h.deps, trigger)).stopReason, h.fetchLog.length], ['no_active_beta_users', 0], trigger);
  }
  const mixed = harness({ users: [{ userId: 'u1', profile: SYNTHETIC_PROFILE, samlagIds: [], organizerFilter: [], autoSync: true, consented: true }, off] });
  await runDfsSync(mixed.deps, 'manual');
  eq([mixed.db.regs.get('u1')?.length, mixed.db.regs.has('u2'), mixed.db.changes.every((c) => c.userId === 'u1')], [4, false, true]);
});

// ---------- kildekode ----------

test('kildekode: servermoduler har ingen databaseklient, nøkler, AI, lagring av rå HTML eller innlogging', () => {
  for (const [name, raw] of Object.entries({ fetchPolicySource, adapterSource, jobSource, observationSource, planSource })) {
    const src = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    ok(!/supabase|service_role|SERVICE_ROLE|openai|anthropic|localStorage|cookie\s*:|Cookie'|password\s*=|captcha|proxy/i.test(src), name);
  }
  ok(!/html\s*:/.test(jobSource.replace(/outcome\.html|\.html,/g, '')), 'jobben lagrer ikke HTML');
});

(async () => {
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
