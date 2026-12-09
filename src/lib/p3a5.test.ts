import { changeLabels, CHANGE_TONE_CLASS, IDENTITY_CONFLICT_LABEL, labelsByRegistration, SYNCED_SOURCE_LABEL } from './dfs/change-labels';
import { computeCoverage } from './dfs/round-coverage';
import { DFS_RETRY_BACKOFF, isFailedDay, planDfsTasks, retryReadyAt, type PlanEvent } from './dfs/server/sync-plan';
import { countConsentingUsers, handleSchedulerHeartbeat } from './dfs/server/scheduler';
import { DFS_FETCH_LIMITS } from './dfs/server/fetch-policy';
import { DEFAULT_PREFERENCES } from '../components/stevneportal/beta/BetaPreferences';
import { setup } from './p3a4-fake-db';
import indexCss from '../index.css?raw';
import indexSource from '../../supabase/functions/dfs-sync/index.ts?raw';
import activationSource from '../components/stevneportal/beta/BetaActivation.tsx?raw';
import dfsBetaSource from '../pages/DfsBeta.tsx?raw';
import myRegsSource from '../components/stevneportal/MyRegistrations.tsx?raw';
import betaRegsSource from '../components/stevneportal/beta/BetaRegistrations.tsx?raw';
import betaAccessSource from '../components/AdminDfsBetaAccess.tsx?raw';
import syncJobSource from './dfs/server/sync-job.ts?raw';

/*
 * P3-A.5 DFS Beta Polish & Reliability. Kategorier: «logikk» (rene funksjoner), «serverfunksjon (simulert database +
 * simulert nettverk)» og «kildekode» (statisk kontroll). Ingen ekte database, ingen DFS-forespørsler, ingen nettleser.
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

const HOUR = 3_600_000;
const NOW = new Date('2026-12-06T12:00:00Z');
const ago = (h: number) => new Date(NOW.getTime() - h * HOUR).toISOString();
const sched = () => setup({ lockedBy: null });
const beat = (h: ReturnType<typeof sched>) => handleSchedulerHeartbeat(h.runner());
const texts = (kind: string, fields?: unknown) => changeLabels(kind, fields).map((l) => l.text);

test('logikk: endringsbetegnelser for alle typer – ny vs endret, flere felt, ukjente typer nøytrale', () => {
  eq(texts('new'), ['Ny påmelding']);
  eq(texts('updated', ['time']), ['Endret skytetid']);
  eq(texts('updated', ['time', 'targetNumber', 'className', 'time']), ['Endret skytetid', 'Endret skive', 'Endret klasse']);
  eq(texts('updated', ['relayOrder']), ['Endret lag']);
  eq(texts('updated', []), ['Endret påmelding'], 'uten felt: generell endring, ikke gjettet');
  eq(texts('updated', 'tull'), ['Endret påmelding']);
  eq(texts('reconcile'), ['Mulig endret stevnedag']);
  eq(texts('possibly_missing'), ['Mulig tilbaketrekking']);
  eq(texts('event_canceled'), ['Avlyst stevne']);
  eq(texts('reappeared'), ['Funnet igjen']);
  eq(texts('noe_nytt'), ['Endring']);
  eq(changeLabels('new', null)[0].tone, 'new');
  ok(changeLabels('updated', ['time'])[0].tone !== changeLabels('new', null)[0].tone, 'ny og endret har ulik markering');
});

test('logikk: betegnelser per påmelding – duplikater slås sammen, identitetskonflikt legges til, varsler uten påmelding ignoreres', () => {
  const map = labelsByRegistration(
    [
      { registration_id: 'a', kind: 'new' },
      { registration_id: 'a', kind: 'new' },
      { registration_id: 'b', kind: 'updated', fields: ['targetNumber'] },
      { registration_id: 'b', kind: 'updated', fields: ['targetNumber', 'time'] },
      { registration_id: null, kind: 'event_canceled' },
    ],
    (id) => id === 'b',
  );
  eq([...map.keys()], ['a', 'b']);
  eq(map.get('a')!.map((l) => l.text), ['Ny påmelding']);
  eq(map.get('b')!.map((l) => l.text), ['Endret skive', 'Endret skytetid', IDENTITY_CONFLICT_LABEL.text]);
  eq(SYNCED_SOURCE_LABEL, 'Synkronisert fra DFS');
});

test('kildekode: tema – alle fargeklasser i endringsbetegnelsene har mørk og grå variant', () => {
  const classes = Object.values(CHANGE_TONE_CLASS).flatMap((c) => c.split(' '));
  for (const c of classes) {
    const sel = c.replace(/\//g, '\\\\/');
    ok(indexCss.includes(`.dark .${sel}`) || indexCss.includes(`.dark .${c}`), `mørk variant mangler for ${c}`);
    ok(indexCss.includes(`.grey .${sel}`) || indexCss.includes(`.grey .${c}`), `grå variant mangler for ${c}`);
  }
  for (const c of ['bg-blue-50\\/60', 'text-blue-950', 'ring-blue-200', 'divide-slate-100']) {
    ok(indexCss.includes(`.dark .${c}`) && indexCss.includes(`.grey .${c}`), `tema-overstyring ${c}`);
  }
});

test('kildekode: etiketter – gamle tekster er borte, ny kildetekst brukes', () => {
  for (const src of [myRegsSource, betaRegsSource]) {
    ok(!src.includes('Endret siden sist') && !src.includes('Fra automatisk synk'), 'gamle etiketter er fjernet');
  }
  ok(betaRegsSource.includes('sourceLabel={SYNCED_SOURCE_LABEL}'), 'påmeldingskort viser «Synkronisert fra DFS»');
  ok(myRegsSource.includes('break-words'), 'lange stevnenavn brytes i stedet for å gi horisontal rulling');
});

test('kildekode: mobil – faner i tre like kolonner med korte etiketter under sm', () => {
  ok(dfsBetaSource.includes('grid grid-cols-3'), 'faner deler bredden likt');
  ok(/sm:hidden">\{short\}/.test(dfsBetaSource) && /hidden sm:inline">\{label\}/.test(dfsBetaSource), 'korte etiketter på smal skjerm');
  ok(dfsBetaSource.includes('aria-label={label}'), 'full etikett for skjermleser');
});

test('logikk: backoff – minst 1 t, øker med varighet, maks 6 t; bare mislykkede dager', () => {
  eq(DFS_RETRY_BACKOFF, { minHours: 1, maxHours: 6 });
  ok(isFailedDay({ status: 'failed' }) && isFailedDay({ status: 'structure_changed' }) && !isFailedDay({ status: 'examined' }) && !isFailedDay({ status: 'not_examined' }), 'mislykket-status');
  const base = { dayIndex: 0, date: '2026-12-20', status: 'failed' };
  eq(retryReadyAt({ ...base, lastCheckedAt: ago(1), lastAttemptAt: ago(0.5) }, null), ago(-0.5), 'kort feilperiode: 1 t');
  eq(retryReadyAt({ ...base, lastCheckedAt: ago(4), lastAttemptAt: ago(1) }, null), ago(-2), '3 t feil: 3 t');
  eq(retryReadyAt({ ...base, lastCheckedAt: ago(30), lastAttemptAt: ago(1) }, null), ago(-5), 'lang feilperiode: maks 6 t');
  eq(retryReadyAt({ ...base, lastCheckedAt: null, lastAttemptAt: ago(2) }, ago(3)), ago(1), 'aldri undersøkt: fra først sett');
  eq(retryReadyAt({ ...base, status: 'examined', lastCheckedAt: ago(1), lastAttemptAt: ago(1) }, null), null);
  eq(retryReadyAt({ ...base, lastCheckedAt: null, lastAttemptAt: null }, null), null, 'uten registrert forsøk: ingenting å vente på');
});

const ev = (id: string, days: PlanEvent['days'], extra: Partial<PlanEvent> = {}): PlanEvent => ({
  externalEventId: id, startDate: '2026-12-28', endDate: '2026-12-28', canceled: false, isNew: false, countChanged: false, hasOwnRegistrations: false, days, firstSeenAt: ago(100), ...extra,
});

test('logikk: planlegging – utsatt dag hoppes over, klar dag prøves igjen, egne påmeldinger først', () => {
  const failedNow = { dayIndex: 0, date: '2026-12-28', status: 'failed', lastCheckedAt: ago(2), lastAttemptAt: ago(0.25) };
  const failedOld = { dayIndex: 0, date: '2026-12-28', status: 'failed', lastCheckedAt: ago(10), lastAttemptAt: ago(7) };
  const stale = { dayIndex: 0, date: '2026-12-28', status: 'examined', lastCheckedAt: ago(8) };
  const tasks = planDfsTasks([ev('A', [failedNow]), ev('B', [failedOld]), ev('C', [stale], { startDate: '2027-02-01', endDate: '2027-02-01' })], NOW);
  eq(tasks.map((t) => [t.externalEventId, t.reason]), [['B', 'retry_ready'], ['C', 'stale']], 'A er i backoff');
  const own = planDfsTasks([ev('O', [failedNow], { hasOwnRegistrations: true }), ev('P', [failedOld], { hasOwnRegistrations: true })], NOW);
  eq(own.map((t) => [t.externalEventId, t.reason]), [['P', 'own_registration']], 'også dager med egne påmeldinger respekterer backoff');
});

test('logikk: planlegging uten utsulting – gammel dag løftes etter 48 t, ingen dag blir varig nedprioritert', () => {
  const fresh = Array.from({ length: 30 }, (_, i) => ev(`N${i}`, [{ dayIndex: 0, date: '2026-12-10', lastCheckedAt: null }], { isNew: true }));
  const starving = ev('S', [{ dayIndex: 0, date: '2027-03-01', status: 'examined', lastCheckedAt: ago(50) }], { startDate: '2027-03-01', endDate: '2027-03-01' });
  const tasks = planDfsTasks([...fresh, starving], NOW);
  eq([tasks[0].externalEventId, tasks[0].reason], ['S', 'starving'], 'foran 30 nye stevner');
  const notYet = planDfsTasks([...fresh, ev('S', [{ dayIndex: 0, date: '2027-03-01', status: 'examined', lastCheckedAt: ago(20) }], { startDate: '2027-03-01', endDate: '2027-03-01' })], NOW);
  eq(notYet[notYet.length - 1].externalEventId, 'S', 'før 48 t: vanlig rekkefølge');
});

test('logikk: dekningstall – passerte, ukjente dager, utsatt vs klar, foreldet; fullført jobb er ikke full dekning', () => {
  const events = [
    { id: 'e1', start_date: '2026-12-28', end_date: '2026-12-28', canceled: false, first_seen_at: ago(100) },
    { id: 'e2', start_date: '2026-12-20', end_date: '2026-12-21', canceled: false, first_seen_at: ago(100) },
    { id: 'e3', start_date: '2026-12-30', end_date: '2026-12-30', canceled: false, first_seen_at: ago(1) },
    { id: 'e4', start_date: '2026-11-01', end_date: '2026-11-01', canceled: false, first_seen_at: ago(900) },
    { id: 'e5', start_date: '2026-12-29', end_date: '2026-12-29', canceled: true, first_seen_at: ago(100) },
  ];
  const day = (event_id: string, day_date: string, status: string, last_checked_at: string | null, last_attempt_at: string | null = null) => ({ event_id, day_date, status, last_checked_at, last_attempt_at });
  const c = computeCoverage(events, [
    day('e1', '2026-12-28', 'examined', ago(2)),
    day('e2', '2026-12-20', 'examined', ago(30)),
    day('e2', '2026-12-21', 'failed', ago(3), ago(0.5)),
    day('e1', '2026-12-28', 'structure_changed', ago(20), ago(8)),
    day('e2', '2026-12-05', 'examined', ago(30)),
    day('e4', '2026-11-01', 'examined', ago(800)),
    day('e5', '2026-12-29', 'examined', ago(2)),
    day('e1', '2026-12-28', 'not_examined', null),
  ], NOW);
  eq(c, { upcomingEvents: 3, eventsWithoutKnownDays: 1, knownUpcomingDays: 5, examined: 2, examinedStale: 1, neverExamined: 1, deferred: 1, retryReady: 1, pastDays: 3 });
});

test('serverfunksjon (simulert database): samtykke – betatilgang uten lagret valg gir ingen jobb og null DFS-forespørsler', async () => {
  const h = sched();
  h.db.tables.dfs_user_preferences.length = 0;
  eq(await countConsentingUsers(h.db.client), 0, 'tilgang alene er ikke samtykke');
  const r = await beat(h);
  eq([r.body.status, r.body.reason, r.body.dfsRequests, r.body.nextSyncAt], ['idle', 'no_active_beta_users', 0, null]);
  eq([h.fetchLog.length, h.db.tables.dfs_request_log.length, h.db.tables.dfs_sync_jobs.length], [0, 0, 1], 'ingen jobb, ingen trafikk');
  eq(h.db.tables.dfs_scheduler_heartbeats[0].decision, 'no_active_beta_users');
  h.db.tables.dfs_user_preferences.push({ user_id: 'u2', auto_sync: true });
  eq(await countConsentingUsers(h.db.client), 0, 'deaktivert betabruker teller ikke selv med lagret valg');
  h.db.tables.dfs_user_preferences.push({ user_id: 'u1', auto_sync: true });
  eq(await countConsentingUsers(h.db.client), 1, 'etter egen aktivering');
  eq((await beat(h)).body.status, 'completed');
});

test('serverfunksjon (simulert database): deaktivering stopper personlig synk; påmeldinger, bekreftelser og profil beholdes', async () => {
  const h = sched();
  await beat(h);
  const regs = h.db.tables.dfs_registrations;
  ok(regs.length > 0, 'påmeldinger funnet');
  regs[0].user_status = 'confirmed';
  const before = JSON.stringify([regs, h.db.tables.profiles]);
  const fetched = h.fetchLog.length;
  h.db.tables.dfs_user_preferences[0].auto_sync = false;
  h.advance(6 * HOUR);
  eq([(await beat(h)).body.reason, h.fetchLog.length], ['no_active_beta_users', fetched], 'auto-søk av');
  h.db.tables.dfs_user_preferences[0].auto_sync = true;
  h.db.tables.dfs_beta_users[0].enabled = false;
  h.advance(6 * HOUR);
  eq([(await beat(h)).body.reason, h.fetchLog.length], ['no_active_beta_users', fetched], 'betatilgang av');
  eq(JSON.stringify([regs, h.db.tables.profiles]), before, 'ingenting slettet eller endret');
});

test('serverfunksjon (simulert database): ny observasjon uten endring gir ingen nye varsler og ingen duplikater', async () => {
  const h = sched();
  await beat(h);
  const regs = h.db.tables.dfs_registrations;
  const ids = regs.map((r) => r.id);
  const changes = h.db.tables.dfs_registration_changes.length;
  ok(changes > 0 && h.db.tables.dfs_registration_changes.some((c) => c.kind === 'new'), 'første runde gir «Ny påmelding»');
  for (let i = 0; i < 3; i++) {
    h.advance(6 * HOUR);
    eq((await beat(h)).body.status, 'completed', `runde ${i + 2}`);
  }
  eq([regs.map((r) => r.id), h.db.tables.dfs_registration_changes.length], [ids, changes], 'stabile ID-er, ingen nye varsler');
  eq(new Set(regs.map((r) => `${r.user_id}|${r.registration_key}`)).size, regs.length, 'ingen duplikater');
});

test('logikk og kildekode: standardvalg og aktivering – automatisk søk er av til brukeren selv velger', () => {
  eq(DEFAULT_PREFERENCES.auto_sync, false);
  ok(activationSource.includes("from('dfs_user_preferences').upsert") && activationSource.includes('auto_sync: true'), 'aktivering lagrer brukerens eget valg');
  ok(!/from\('(?!dfs_user_preferences)/.test(activationSource) && !activationSource.includes('profiles'), 'aktivering rører verken profil eller andre tabeller');
  ok(dfsBetaSource.includes('prefsSaved === false') && dfsBetaSource.includes('<BetaActivation'), 'aktiveringskort vises bare uten lagret valg');
  ok(betaAccessSource.includes('Tilgang er ikke samtykke'), 'adminsiden forklarer at tilgang ikke er samtykke');
  ok(/u\.consented !== false/.test(syncJobSource), 'jobben matcher bare brukere med samtykke');
});

test('kildekode: trafikk og scheduler uendret – ingen waitUntil/202, samme grenser', () => {
  const code = indexSource.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  ok(!/waitUntil|EdgeRuntime|\b202\b/.test(code), 'ingen bakgrunnskjøring eller 202');
  ok(/MAX_RUN_MS = 120_000/.test(code) && /LOCK_TTL_SECONDS = 300/.test(code), 'samme kjøretid og lås');
  ok(/await handleSchedulerHeartbeat\(/.test(code), 'heartbeat behandles synkront som før');
  eq([DFS_FETCH_LIMITS.maxConcurrency, DFS_FETCH_LIMITS.timeoutMs], [1, 15_000]);
  ok(!/await (deps\.)?sleep\(backoffFor/.test(syncJobSource), 'ingen lang pause inne i kjøringen');
  const s = setup().db.settings;
  eq([s.sync_interval_hours, s.max_requests_per_24h], [6, 100], 'testoppsettet bruker fortsatt 6 t og 100/døgn');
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
