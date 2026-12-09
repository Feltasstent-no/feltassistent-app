import {
  classifyBackendError,
  describeSyncState,
  fetchMyBeta,
  filterEvents,
  nextEventSummary,
  parseAdminOverview,
  parseMyStatus,
  parseSchedulerMonitor,
  rowToRegistration,
  safeDfsUrl,
  validateSettingsDraft,
  type BetaClient,
  type DfsEventRow,
  type DfsMyStatus,
  type DfsRegistrationRow,
} from './dfs/beta-service';
import adminLicensesSource from '../components/AdminLicenses.tsx?raw';
import matchHomeSource from '../pages/MatchHome.tsx?raw';
import monitorSource from '../components/AdminDfsIntegration.tsx?raw';
import migrationSource from '../../docs/p3a4/p3a4_dfs_beta_migration.sql?raw';

/*
 * P3-A.4 DFS Beta – brukerlogikk og admin-tolkning. Kategori «logikk» (rene funksjoner, simulert klient) og «kildekode»
 * (statisk kontroll). Ingen database, ingen nettleser, ingen forespørsler til DFS.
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

const client = (result: { data: unknown; error: { code?: string; message?: string } | null } | Error): BetaClient => ({
  rpc: () => (result instanceof Error ? Promise.reject(result) : Promise.resolve(result)),
});

function reg(over: Partial<DfsRegistrationRow>): DfsRegistrationRow {
  return {
    id: 'r1', event_id: 'e1', external_event_id: '100', event_name: 'Ørsta Open', organizer: 'Ørsta Skyttarlag', exercise_id: null, exercise: 'Bane',
    day_date: '2026-12-10', start_time: '10:00', relay_order: 1, relay_official_number: 1, target_number: 5, class_name: '3', club: 'Ørsta',
    match_kind: 'verified_id', match_reason: 'DFS-ID', class_mismatch: false, observation_state: 'present', user_status: 'unconfirmed',
    user_status_at: null, superseded_by: null, last_observed_at: '2026-12-05T10:00:00.000Z', ...over,
  };
}

const baseStatus: DfsMyStatus = { integrationEnabled: true, lastJob: { status: 'completed', startedAt: '2026-12-05T09:00:00Z', finishedAt: '2026-12-05T09:05:00Z', stopReason: null }, lastSuccessAt: '2026-12-05T09:05:00Z', daysExamined: 4, daysPending: 0, daysStale: 0, unseenChanges: 0 };
const NOW = new Date('2026-12-05T12:00:00Z');

test('logikk: manglende databasefunksjon/tabell gjenkjennes som «ikke installert»', () => {
  eq([classifyBackendError({ code: 'PGRST202' }), classifyBackendError({ code: '42P01' }), classifyBackendError({ code: 'PGRST205' }), classifyBackendError({ message: 'Could not find the function public.dfs_my_beta' })], ['not_installed', 'not_installed', 'not_installed', 'not_installed']);
  eq([classifyBackendError({ code: '42501' }), classifyBackendError({ code: 'XX000' }), classifyBackendError(null)], ['not_allowed', 'failed', null]);
});

test('logikk: betatilgang feiler lukket (feil, kast, ugyldig svar, beta=false → ingen beta)', async () => {
  eq(await fetchMyBeta(client({ data: null, error: { code: 'PGRST202' } })), null, 'mangler');
  eq(await fetchMyBeta(client(new Error('nett'))), null, 'kast');
  eq(await fetchMyBeta(client({ data: 'tull', error: null })), null, 'ugyldig');
  eq(await fetchMyBeta(client({ data: { beta: false }, error: null })), null, 'ikke beta');
  const yes = await fetchMyBeta(client({ data: { beta: true, integration_enabled: false, pilot_krets: 'Mørekretsen', pilot_samlag_ids: ['10042', 7] }, error: null }));
  eq(yes, { beta: true, integrationEnabled: false, pilotKrets: 'Mørekretsen', pilotSamlagIds: ['10042'] });
});

test('logikk: synkstatus – av, aldri kjørt, pågår, feilet, utdatert, delvis, oppdatert', () => {
  const t = (s: Partial<DfsMyStatus>) => describeSyncState({ ...baseStatus, ...s }, NOW).title;
  eq(
    [
      t({ integrationEnabled: false }),
      t({ lastJob: null }),
      t({ lastJob: { ...baseStatus.lastJob!, status: 'running' } }),
      t({ lastJob: { ...baseStatus.lastJob!, status: 'failed' } }),
      t({ lastJob: { ...baseStatus.lastJob!, finishedAt: '2026-12-03T09:00:00Z' } }),
      t({ daysStale: 1 }),
      t({ daysPending: 2 }),
      t({}),
    ],
    ['Automatisk henting er ikke slått på', 'Ingen synkronisering gjennomført ennå', 'Synkronisering pågår', 'Siste synkronisering ble ikke fullført', 'Opplysningene kan være utdaterte', 'Opplysningene kan være utdaterte', 'Delvis undersøkt', 'Oppdatert'],
  );
});

test('logikk: dfs_my_status tolkes strengt; beta=false gir ingen status', () => {
  eq(parseMyStatus({ beta: false }), null);
  const s = parseMyStatus({ beta: true, integration_enabled: true, last_job: null, last_success_at: null, own_events_days: { examined: 2, pending: 1, stale: 0 }, unseen_changes: 3 });
  eq([s?.lastJob, s?.daysPending, s?.unseenChanges, s?.lastSuccessAt], [null, 1, 3, null]);
});

test('logikk: Mitt neste stevne hopper over trukket, flyttet, avlyst, motstridende og passerte', () => {
  const list = [
    reg({ id: 'past', day_date: '2026-12-01' }),
    reg({ id: 'withdrawn', day_date: '2026-12-06', user_status: 'withdrawn' }),
    reg({ id: 'moved', day_date: '2026-12-06', superseded_by: 'x' }),
    reg({ id: 'canceled', day_date: '2026-12-06', observation_state: 'event_canceled' }),
    reg({ id: 'conflict', day_date: '2026-12-06', match_kind: 'conflicting' }),
    reg({ id: 'b', day_date: '2026-12-09' }),
    reg({ id: 'a', day_date: '2026-12-07', start_time: '09:00' }),
  ].map((r) => rowToRegistration(r));
  const s = nextEventSummary(list, NOW);
  eq([s.next?.key, s.moreCount], ['a', 1]);
  eq(nextEventSummary([], NOW), { next: null, moreCount: 0 });
});

test('logikk: radkonvertering – ukjent forblir ukjent, mulig manglende markeres, ingen skytternavn', () => {
  const r = rowToRegistration(reg({ start_time: null, target_number: null, observation_state: 'possibly_missing', user_status: 'confirmed', user_status_at: '2026-12-05T11:00:00Z' }));
  eq([r.time, r.targetNumber, r.missingFromLatest, r.status, r.lastConfirmedAt, r.shooterName], [null, null, true, 'confirmed', '2026-12-05T11:00:00Z', '']);
});

test('logikk: admin-oversikt avvises ved manglende kjernefelt (ingen oppdiktede verdier)', () => {
  eq(parseAdminOverview(null), null);
  eq(parseAdminOverview({ settings: {}, scheduler: {}, days: {}, beta_users: {} }), null);
  const full = parseAdminOverview({
    settings: { integration_enabled: false, background_sync_enabled: false, pilot_krets: 'Mørekretsen', pilot_samlag_ids: ['10042'], time_horizon: 'NextThirtyDays', sync_interval_hours: 6, min_request_interval_ms: 5000, max_requests_per_24h: 100, max_requests_per_run: 25, max_serious_errors: 3, consecutive_serious_errors: 0, locked: false },
    scheduler: { now: '2026-12-05T12:00:00Z', integration_enabled: false, background_sync_enabled: false, lock_active: false, active_auto_sync_users: 0, requests_24h: 0, max_requests_per_24h: 100, sync_interval_hours: 6, last_cycle_started_at: null, last_scheduled_run: null, last_heartbeat_at: null, last_heartbeat_decision: null, heartbeats_24h: 0, last_sync_at: null },
    beta_users: { total: 0, active: 0 }, events: 0, days: { examined: 0, pending: 0, structure_changed: 0 }, registrations: 0,
    requests_24h: 0, budget_remaining: 100, errors_24h: { http_429: 1, bad: 'x' }, jobs: [{ id: 'j', status: 'completed', trigger: 'manual' }, { nope: 1 }],
  });
  eq([full?.settings.integrationEnabled, full?.settings.backgroundSyncEnabled, full?.budgetRemaining, full?.errors24h, full?.jobs.length], [false, false, 100, { http_429: 1 }, 1]);
  eq([full?.scheduler.configured, full?.scheduler.nextSyncKind, full?.scheduler.nextSyncAt, full?.scheduler.continuationPending], [false, 'off', null, false]);
});

test('logikk: scheduler-monitor – konfigurert kun ved heartbeat siste 15 min, neste DFS-synk er ikke neste heartbeat', () => {
  const base = { now: '2026-12-05T12:00:00Z', integration_enabled: true, background_sync_enabled: true, lock_active: false, active_auto_sync_users: 1, requests_24h: 4, max_requests_per_24h: 100, sync_interval_hours: 6, last_cycle_started_at: '2026-12-05T09:00:00Z', last_scheduled_run: { started_at: '2026-12-05T09:00:00Z', status: 'completed', stop_reason: null, run_mode: 'due' }, last_heartbeat_at: '2026-12-05T11:56:00Z', last_heartbeat_decision: 'not_due', heartbeats_24h: 40, last_sync_at: '2026-12-05T09:03:00Z' };
  const m = parseSchedulerMonitor(base);
  eq([m.configured, m.nextSyncKind, m.nextSyncAt, m.lastSyncAt, m.heartbeats24h, m.continuationPending], [true, 'interval', '2026-12-05T15:00:00.000Z', '2026-12-05T09:03:00Z', 40, false]);
  eq(parseSchedulerMonitor({ ...base, last_heartbeat_at: '2026-12-05T11:40:00Z' }).configured, false, 'stille scheduler');
  const partial = parseSchedulerMonitor({ ...base, last_scheduled_run: { ...base.last_scheduled_run, status: 'partial', stop_reason: 'run_request_cap' } });
  eq([partial.continuationPending, partial.nextSyncKind], [true, 'continuation']);
  eq(parseSchedulerMonitor({ ...base, active_auto_sync_users: 0 }).nextSyncKind, 'no_users');
  ok(!JSON.stringify(m).toLowerCase().includes('secret'), 'ingen hemmelighet i monitoren');
});

test('logikk: innstillingsskjema speiler databasegrensene', () => {
  const good = { pilotKrets: 'Mørekretsen', pilotSamlagIds: '10042, 10041', timeHorizon: 'NextThirtyDays', syncIntervalHours: 6, minRequestIntervalMs: 5000, maxRequestsPer24h: 100, maxRequestsPerRun: 25, maxSeriousErrors: 3 };
  const v = validateSettingsDraft(good);
  ok(v.ok && JSON.stringify((v as { payload: Record<string, unknown> }).payload.pilot_samlag_ids) === '["10042","10041"]', 'gyldig');
  for (const bad of [{ syncIntervalHours: 5 }, { minRequestIntervalMs: 4999 }, { maxRequestsPer24h: 101 }, { maxRequestsPerRun: 51 }, { maxSeriousErrors: 0 }, { pilotSamlagIds: 'abc' }, { pilotSamlagIds: '' }, { timeHorizon: 'Evig' }, { pilotKrets: ' ' }]) {
    ok(!validateSettingsDraft({ ...good, ...bad }).ok, `skal avvises: ${JSON.stringify(bad)}`);
  }
});

test('logikk: Finn stevner – passerte skjules, flerdagers vises til siste dag, samlag- og tekstfilter', () => {
  const ev = (o: Partial<DfsEventRow>): DfsEventRow => ({ id: 'x', external_event_id: '1', name: 'Stevne', organizer: 'Lag', event_type: 'Bane', start_date: '2026-12-10', end_date: null, deadline_date: null, deadline_time: null, registration_count: null, previous_registration_count: null, canceled: false, info_url: null, registration_url: null, samlag_ids: ['10042'], last_seen_at: '2026-12-05T00:00:00Z', ...o });
  const rows = [ev({ id: 'old', start_date: '2026-12-01' }), ev({ id: 'multi', start_date: '2026-12-04', end_date: '2026-12-06' }), ev({ id: 'other', samlag_ids: ['10043'], name: 'Sunnmørsstevnet' }), ev({ id: 'cx', canceled: true })];
  const f = { query: '', onlyMySamlag: false, mySamlag: [], includeCanceled: false };
  eq(filterEvents(rows, f, '2026-12-05').map((e) => e.id), ['multi', 'other']);
  eq(filterEvents(rows, { ...f, onlyMySamlag: true, mySamlag: ['10042'] }, '2026-12-05').map((e) => e.id), ['multi']);
  eq(filterEvents(rows, { ...f, query: 'sunnmør' }, '2026-12-05').map((e) => e.id), ['other']);
  eq(filterEvents(rows, { ...f, includeCanceled: true }, '2026-12-05').length, 3);
});

test('logikk: lenker vises bare for https på mittdfs.no', () => {
  eq([safeDfsUrl('https://www.mittdfs.no/x?eventId=1'), safeDfsUrl('http://www.mittdfs.no/x'), safeDfsUrl('https://evil.no/mittdfs.no'), safeDfsUrl('javascript:alert(1)'), safeDfsUrl(null)], ['https://www.mittdfs.no/x?eventId=1', null, null, null, null]);
});

test('kildekode: beta-avkryssing skriver kun via admin-funksjon; dashbord-tilgang er betastyrt', () => {
  ok(adminLicensesSource.includes('<AdminDfsBetaAccess userId={selectedUser.id} />'), 'avkryssing i brukerdetalj');
  ok(adminLicensesSource.includes("dfs_beta_enabled: 'DFS Beta aktivert'"), 'revisjonsetikett');
  ok(matchHomeSource.includes('useNextDfsEvent()') && matchHomeSource.includes('next={nextDfsEvent.next}'), 'dashbord');
  ok(!/dfs_beta_users['"]\)\s*\.\s*(insert|update|upsert)/.test(adminLicensesSource + monitorSource), 'ingen direkte skriving til dfs_beta_users');
});

test('kildekode: monitor starter aldri synk uten bekreftelse og har ingen tidtaker', () => {
  ok(/pending === 'sync'[\s\S]*syncNow\(\)/.test(monitorSource), 'synk kun via bekreftelsesdialog');
  ok(!/setInterval|setTimeout/.test(monitorSource), 'ingen frontend-tidtaker');
  ok(monitorSource.includes("invoke('dfs-sync', { body: { trigger: 'manual' } })"), 'manuell trigger');
});

// P3-A.4.2-justering: kontrollen «intervallendring planlegges om (cron.schedule)» er erstattet. Det finnes ikke lenger
// noen planlagt jobb i databasen; forfall avgjøres i serverfunksjonen ut fra intervallet ved hver heartbeat.
test('kildekode: planlagt migrering – brytere av, siste vellykkede synk, ingen pg_cron/pg_net/tick/database-hemmelighet', () => {
  ok(migrationSource.includes('integration_enabled boolean NOT NULL DEFAULT false') && migrationSource.includes('background_sync_enabled boolean NOT NULL DEFAULT false') && migrationSource.includes('enabled boolean NOT NULL DEFAULT false'), 'standard av');
  ok(migrationSource.includes("'last_success_at'"), 'siste vellykkede');
  ok(migrationSource.indexOf('*/') > migrationSource.indexOf('## 5. Viktige merknader'), 'innledende kommentar lukkes ikke for tidlig');
  const sql = migrationSource.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--.*$/gm, '');
  ok(!/create\s+extension/i.test(sql), 'ingen nye utvidelser');
  ok(!/\bcron\.|\bnet\.|pg_cron|pg_net/i.test(sql), 'ingen pg_cron eller pg_net');
  ok(!/dfs_cron_tick|dfs_integration_secrets|dfs_unschedule|vault\./i.test(sql), 'ingen tick, ingen hemmelighet i databasen');
  ok(sql.includes('CREATE OR REPLACE FUNCTION public.dfs_admin_set_background(p_enabled boolean)'), 'bakgrunnsbryter uten adresse/nøkkel');
  ok(/public\.dfs_scheduler_heartbeat\(\), public\.dfs_scheduler_record\(bigint, text, uuid\) TO service_role/.test(sql) && /dfs_scheduler_heartbeat\(\), public\.dfs_scheduler_record\(bigint, text, uuid\) FROM authenticated/.test(sql), 'heartbeat kun for serverrollen');
  ok(monitorSource.includes("rpc('dfs_admin_set_background', { p_enabled: on })") && !/VITE_SUPABASE_ANON_KEY|p_anon_key|p_function_url/.test(monitorSource), 'monitor sender ingen nøkler');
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
