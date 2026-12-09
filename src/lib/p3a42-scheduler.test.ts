import { checkSchedulerSecret, decideScheduledRun, handleSchedulerHeartbeat, parseSchedulerFacts, runSyncJob, SCHEDULER_SECRET_HEADER } from './dfs/server/scheduler';
import { runDfsSync } from './dfs/server/sync-job';
import { setup } from './p3a4-fake-db';
import indexSource from '../../supabase/functions/dfs-sync/index.ts?raw';
import configToml from '../../supabase/config.toml?raw';
import migrationSource from '../../docs/p3a4/p3a4_dfs_beta_migration.sql?raw';
import rollbackSource from '../../docs/p3a4/p3a4_dfs_beta_rollback.sql?raw';

/*
 * P3-A.4.2 ekstern scheduler. Kategorier: «logikk» (rene funksjoner), «serverfunksjon (simulert database + simulert
 * nettverk)» der den ekte heartbeat-behandleren, jobbkjøreren og databaselaget kjøres mot en falsk klient i minnet, og
 * «kildekode» (statisk kontroll). Ingen ekte database, ingen ekte DFS-forespørsler, ingen distribusjon, ingen nettleser.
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

const SECRET = 'S'.repeat(40);
const SERVICE = 'service-role-key-'.padEnd(48, 'x');
const MIN = 60_000;
const HOUR = 3_600_000;

/** Scheduler suites start with no lock held: every run must take the lock itself. */
const sched = (opts: { maxPer24h?: number } = {}) => setup({ ...opts, lockedBy: null });
const beat = (h: ReturnType<typeof sched>) => handleSchedulerHeartbeat(h.runner());

test('logikk: scheduler-autentisering – gyldig, mangler, ugyldig, ikke konfigurert, for kort, lik plattformnøkkel', async () => {
  eq(await checkSchedulerSecret(SECRET, SECRET, [SERVICE]), 'ok');
  eq(await checkSchedulerSecret(null, SECRET, [SERVICE]), 'missing');
  eq(await checkSchedulerSecret('', SECRET, [SERVICE]), 'missing');
  eq(await checkSchedulerSecret('feil', SECRET, [SERVICE]), 'invalid');
  eq(await checkSchedulerSecret(SECRET + 'x', SECRET, [SERVICE]), 'invalid');
  eq(await checkSchedulerSecret(SECRET, undefined, [SERVICE]), 'not_configured');
  eq(await checkSchedulerSecret('kort', 'kort', [SERVICE]), 'not_configured');
  eq(await checkSchedulerSecret(SERVICE, SERVICE, [SERVICE]), 'not_configured', 'service_role-nøkkelen godtas aldri som scheduler-hemmelighet');
});

test('kildekode: dfs-sync – scheduler autentiseres før databaseklient, riktige statuskoder, hemmelighet aldri i svar/logg/URL', () => {
  const code = indexSource.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  ok(code.indexOf('checkSchedulerSecret(') < code.indexOf('createClient(url, serviceKey'), 'autentisering før databaseklient');
  ok(/"not_configured"\) return json\([^)]*503\)/.test(code) && /"missing"\) return json\([^)]*401\)/.test(code) && /!== "ok"\) return json\([^)]*403\)/.test(code), '503/401/403');
  ok(!/console\.|searchParams|DFS_SCHEDULER_SECRET"\)[^;]*json/.test(code), 'ingen logging, ingen hemmelighet i URL eller svar');
  ok((code.match(/DFS_SCHEDULER_SECRET/g) ?? []).length === 1, 'hemmeligheten leses ett sted, fra miljøvariabel');
  ok(!/dfs_integration_secrets|x-dfs-cron-token|net\.http/.test(code), 'ingen database-hemmelighet eller pg_net');
  ok(code.includes('[serviceKey, anonKey]'), 'plattformnøkler er forbudt som hemmelighet');
  ok(/from\("app_admins"\)[\s\S]*runSyncJob\(deps, trigger, user\.id, null\)/.test(code), 'manuell synk krever fortsatt admin');
  ok(SCHEDULER_SECRET_HEADER === 'x-dfs-scheduler-secret', 'egen header, ikke Authorization');
  ok(/\[functions\.dfs-sync\]\s*verify_jwt = false/.test(configToml), 'verify_jwt = false: scheduleren trenger ingen Supabase-nøkkel');
});

test('serverfunksjon (simulert database): heartbeat uten forfall – null DFS-forespørsler, ingen jobb, heartbeat logget separat', async () => {
  const h = sched();
  eq((await beat(h)).body.status, 'completed', 'første heartbeat er forfalt');
  const jobs = h.db.tables.dfs_sync_jobs.length;
  const requests = h.db.tables.dfs_request_log.length;
  const fetched = h.fetchLog.length;
  for (let i = 0; i < 10; i++) {
    h.advance(5 * MIN);
    const r = await beat(h);
    eq([r.status, r.body.status, r.body.reason, r.body.dfsRequests], [200, 'idle', 'not_due', 0], `heartbeat ${i}`);
  }
  eq([h.db.tables.dfs_sync_jobs.length, h.db.tables.dfs_request_log.length, h.fetchLog.length], [jobs, requests, fetched], 'ingen ny jobb eller trafikk');
  const beats = h.db.tables.dfs_scheduler_heartbeats;
  eq([beats.length, beats[0].decision, beats[10].decision], [11, 'run_due', 'not_due']);
});

test('serverfunksjon (simulert database): forfalt synk etter intervall (standard 6 t), lås frigis etterpå', async () => {
  const h = sched();
  await beat(h);
  h.advance(5 * HOUR + 55 * MIN);
  eq((await beat(h)).body.reason, 'not_due', '5 t 55 min');
  h.advance(5 * MIN);
  const r = await beat(h);
  eq([r.body.status, r.body.mode, r.body.dfsRequests], ['completed', 'due', 5]);
  eq([h.db.settings.lock_job_id, h.db.tables.dfs_sync_jobs.filter((j) => j.trigger === 'scheduled').map((j) => j.run_mode)], [null, ['due', 'due']]);
});

test('serverfunksjon (simulert database): delvis jobb fortsetter ved neste heartbeat uten å hente ferdige dager på nytt', async () => {
  const h = sched();
  h.db.settings.max_requests_per_run = 3;
  const first = await beat(h);
  eq([first.body.status, first.body.stopReason, first.body.dfsRequests], ['partial', 'run_request_cap', 3]);
  const firstLists = h.fetchLog.slice(1, 3);
  const examinedAfterFirst = h.db.tables.dfs_event_days.filter((d) => d.status === 'examined').length;
  eq(examinedAfterFirst, 2, 'bare undersøkte dager er markert');
  h.advance(5 * MIN);
  const second = await beat(h);
  eq([second.body.mode, second.body.status, second.body.dfsRequests], ['continuation', 'completed', 3], 'kalender + 2 gjenstående dager');
  ok(!h.fetchLog.slice(4).some((u) => firstLists.includes(u)), 'ferdige dager hentes ikke på nytt');
  eq(h.db.tables.dfs_event_days.filter((d) => d.status === 'examined').length, 4);
  h.advance(5 * MIN);
  eq((await beat(h)).body.reason, 'not_due', 'etter fullført fortsettelse venter neste ordinære intervall');
});

test('serverfunksjon (simulert database): utløpt lås tas over; eldre jobb mister låsen, stopper og kan ikke frigi den nye', async () => {
  const h = sched();
  Object.assign(h.db.settings, { lock_job_id: 'ghost', lock_expires_at: new Date(Date.parse('2026-11-01T11:00:00Z')).toISOString() });
  const r = await beat(h);
  eq([r.body.status, r.body.mode], ['completed', 'due'], 'utløpt lås hindrer ikke ny kjøring');
  h.db.settings.lock_job_id = 'newer';
  h.db.settings.lock_expires_at = new Date(Date.parse('2026-11-02T00:00:00Z')).toISOString();
  h.advance(6 * HOUR);
  const old = await runDfsSync({ ...h.deps, store: h.freshStore() }, 'manual');
  eq([old.status, old.stopReason], ['stopped', 'lock_lost'], 'gammel jobb (job1) stopper ved tapt lås');
  await h.db.client.rpc('dfs_release_lock', { p_job_id: 'job1' });
  eq(h.db.settings.lock_job_id, 'newer', 'eldre jobb frigir ikke nyere jobbs lås');
});

test('serverfunksjon (simulert database): overlappende heartbeats – bare én jobb henter fra DFS', async () => {
  const h = sched();
  const [a, b] = await Promise.all([beat(h), beat(h)]);
  const statuses = [a.body.status, b.body.status].sort();
  ok(statuses.includes('completed') && (statuses.includes('skipped') || statuses.includes('idle')), `statuser: ${statuses}`);
  eq(h.db.tables.dfs_request_log.length, 5, 'ingen doble forespørsler');
});

test('serverfunksjon (simulert database): forlatt kjørende jobb markeres og fortsettes kontrollert', async () => {
  const h = sched();
  h.db.tables.dfs_sync_jobs.push({ id: 'stale', trigger: 'scheduled', run_mode: 'due', status: 'running', started_at: new Date(Date.parse('2026-11-01T11:30:00Z')).toISOString() });
  const r = await beat(h);
  eq(h.db.tables.dfs_sync_jobs.find((j) => j.id === 'stale')?.stop_reason, 'abandoned');
  eq([r.body.mode, r.body.status], ['continuation', 'completed']);
});

test('serverfunksjon (simulert database): ingen aktive betabrukere / auto-synk av – ingen jobb, null forespørsler', async () => {
  const h = sched();
  h.db.tables.dfs_beta_users[0].enabled = false;
  eq([(await beat(h)).body.reason, h.fetchLog.length], ['no_active_beta_users', 0]);
  h.db.tables.dfs_beta_users[0].enabled = true;
  h.db.tables.dfs_user_preferences.push({ user_id: 'u1', auto_sync: false });
  eq([(await beat(h)).body.reason, h.fetchLog.length, h.db.tables.dfs_sync_jobs.length], ['no_active_beta_users', 0, 1]);
});

test('serverfunksjon (simulert database): global stopp, bakgrunn av, pause og Retry-After gir null forespørsler', async () => {
  const h = sched();
  const s = h.db.settings;
  s.integration_enabled = false;
  eq((await beat(h)).body.reason, 'integration_disabled');
  s.integration_enabled = true;
  s.background_sync_enabled = false;
  eq((await beat(h)).body.reason, 'background_disabled');
  s.background_sync_enabled = true;
  s.auto_paused_until = '2026-11-02T00:00:00.000Z';
  eq((await beat(h)).body.reason, 'auto_paused');
  s.auto_paused_until = null;
  s.blocked_until = '2026-11-02T00:00:00.000Z';
  eq((await beat(h)).body.reason, 'blocked_retry_after');
  eq([h.fetchLog.length, h.db.tables.dfs_request_log.length], [0, 0]);
});

test('serverfunksjon (simulert database): manuell synk virker med bakgrunn av, men ikke med hovedbryter av', async () => {
  const h = sched();
  h.db.settings.background_sync_enabled = false;
  const r = await runSyncJob(h.runner(), 'manual', 'admin-1', null);
  eq([r.body.status, r.body.requestsMade, h.db.settings.lock_job_id], ['completed', 5, null]);
  h.db.settings.integration_enabled = false;
  h.advance(10 * MIN);
  const off = await runSyncJob(h.runner(), 'manual', 'admin-1', null);
  eq([off.body.status, off.body.stopReason, h.db.tables.dfs_request_log.length], ['skipped', 'integration_disabled', 5]);
});

test('serverfunksjon (simulert database): døgnbudsjettet gjelder på tvers av kjøringer og heartbeats', async () => {
  const h = sched({ maxPer24h: 7 });
  eq((await beat(h)).body.dfsRequests, 5);
  h.advance(6 * HOUR);
  const second = await beat(h);
  eq([second.body.stopReason, second.body.dfsRequests], ['budget_exhausted', 2]);
  h.advance(5 * MIN);
  eq((await beat(h)).body.reason, 'budget_exhausted', 'fortsettelse venter på budsjett');
  eq(h.db.tables.dfs_request_log.length, 7, 'aldri over budsjettet');
  h.advance(18 * HOUR);
  eq((await beat(h)).body.mode, 'continuation', 'fortsetter når budsjettet er tilbake');
});

test('serverfunksjon (simulert database): ugyldig svar fra databasen gir 503 og null forespørsler', async () => {
  const h = sched();
  const broken = { from: h.db.client.from, rpc: async () => ({ data: { now: 'tull' }, error: null }) };
  const r = await handleSchedulerHeartbeat(h.runner({ db: broken }));
  eq([r.status, r.body.status, r.body.dfsRequests, h.fetchLog.length], [503, 'unavailable', 0, 0]);
  eq(parseSchedulerFacts({ now: '2026-11-01T00:00:00Z', integration_enabled: true, background_sync_enabled: true, active_auto_sync_users: 1, requests_24h: 0, max_requests_per_24h: 100, sync_interval_hours: 1 })?.syncIntervalHours, 6, 'intervall aldri under 6 t');
});

test('logikk: rekkefølge i forfallskontrollen – stoppbrytere går foran fortsettelse og forfall', () => {
  const f = parseSchedulerFacts({ now: '2026-11-01T12:00:00Z', integration_enabled: true, background_sync_enabled: true, active_auto_sync_users: 1, requests_24h: 0, max_requests_per_24h: 100, sync_interval_hours: 6, lock_active: false, last_scheduled_run: { status: 'partial', stop_reason: 'run_request_cap' } })!;
  eq(decideScheduledRun(f), { run: true, mode: 'continuation' });
  eq(decideScheduledRun({ ...f, lockActive: true }), { run: false, reason: 'locked' });
  eq(decideScheduledRun({ ...f, backgroundEnabled: false }), { run: false, reason: 'background_disabled' });
  eq(decideScheduledRun({ ...f, lastScheduledRun: { ...f.lastScheduledRun!, stopReason: 'blocked_by_dfs' }, lastCycleStartedAt: '2026-11-01T11:00:00.000Z' }), { run: false, reason: 'not_due' }, 'blokkering fortsettes ikke automatisk');
});

const entryFetches = (h: ReturnType<typeof sched>) => h.fetchLog.filter((u) => u.includes('pamelding'));
const unique = (xs: string[]) => new Set(xs).size === xs.length;
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
}

test('serverfunksjon (simulert database): tidsgrense i én kjøring – neste separate kall fortsetter uten å hente ferdige dager på nytt', async () => {
  const h = sched();
  const first = await handleSchedulerHeartbeat(h.runner({ maxRunMs: 7_000 }));
  eq([first.body.mode, first.body.stopReason], ['due', 'run_time_limit']);
  const examined = h.db.tables.dfs_event_days.filter((d) => d.status === 'examined').length;
  ok(examined < 4, 'første kjøring ble avbrutt før alt var undersøkt');
  for (let i = 0; i < 6 && h.db.tables.dfs_event_days.filter((d) => d.status === 'examined').length < 4; i++) {
    h.advance(5 * MIN);
    eq((await handleSchedulerHeartbeat(h.runner({ maxRunMs: 7_000 }))).body.mode, 'continuation', `fortsettelse ${i}`);
  }
  eq(h.db.tables.dfs_event_days.filter((d) => d.status === 'examined').length, 4, 'alle dager undersøkt over flere kall');
  ok(unique(entryFetches(h)), 'ingen stevnedag hentet to ganger');
  h.advance(5 * MIN);
  eq((await beat(h)).body.reason, 'not_due');
});

test('serverfunksjon (simulert database): uventet avbrudd midt i jobb – lås holder til utløp, deretter forlatt og fortsatt uten dobbel trafikk', async () => {
  const h = sched();
  const base = h.runner().fetchDocument;
  const hit = deferred();
  let calls = 0;
  const killed = h.runner({
    fetchDocument: (url, kind) => {
      calls += 1;
      if (calls === 3) {
        hit.resolve();
        return new Promise(() => {});
      }
      return base(url, kind);
    },
  });
  void handleSchedulerHeartbeat(killed);
  await hit.promise;
  const crashed = h.db.tables.dfs_sync_jobs.find((j) => j.trigger === 'scheduled')!;
  eq([crashed.status, h.db.settings.lock_job_id], ['running', crashed.id], 'prosessen «døde» med lås og kjørende jobb');
  const before = h.db.tables.dfs_request_log.length;
  h.advance(MIN);
  eq((await beat(h)).body.reason, 'locked', 'gyldig lås – ingen parallell jobb');
  h.advance(4 * MIN);
  const later = await beat(h);
  ok(['locked', 'not_due'].includes(String(later.body.reason)), `fortsatt innenfor 15 min: ${later.body.reason}`);
  eq(h.db.tables.dfs_request_log.length, before, 'ingen DFS-trafikk mens låsen er gyldig');
  h.advance(11 * MIN);
  const resumed = await beat(h);
  eq([crashed.status, crashed.stop_reason], ['failed', 'abandoned'], 'forlatt jobb markeres');
  eq([resumed.body.mode, resumed.body.status], ['continuation', 'completed']);
  eq(h.db.tables.dfs_event_days.filter((d) => d.status === 'examined').length, 4);
  ok(unique(entryFetches(h)), 'ferdige dager hentes ikke på nytt');
});

test('serverfunksjon (simulert database): schedulerens HTTP-timeout – jobben fortsetter, ny heartbeat starter ingen parallell jobb eller ekstra trafikk', async () => {
  const h = sched();
  const base = h.runner().fetchDocument;
  const gate = deferred();
  const hit = deferred();
  let calls = 0;
  const slow = h.runner({
    fetchDocument: async (url, kind) => {
      calls += 1;
      if (calls === 2) {
        hit.resolve();
        await gate.promise;
      }
      return base(url, kind);
    },
  });
  const first = handleSchedulerHeartbeat(slow);
  await hit.promise;
  h.advance(30_000);
  const during = await beat(h);
  eq([during.body.status, during.body.reason, during.body.dfsRequests], ['idle', 'locked', 0], 'heartbeat etter schedulerens timeout (30 s), jobben kjører fortsatt');
  gate.resolve();
  const done = await first;
  eq([done.body.status, h.db.tables.dfs_request_log.length, h.db.settings.lock_job_id], ['completed', 5, null], 'avbrutt HTTP-svar påvirker ikke jobben');
  ok(unique(entryFetches(h)), 'ingen dobbel henting');
  eq(h.db.tables.dfs_sync_jobs.filter((j) => j.trigger === 'scheduled' && j.status !== 'skipped').length, 1, 'bare én jobb');
});

test('kildekode: dfs-sync knytter ikke jobben til klientforbindelsen – timeout hos scheduleren avbryter ikke fremdrift', () => {
  const code = indexSource.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  ok(!/req\.signal|request\.signal/.test(code), 'jobben avbrytes ikke av at klienten kobler fra');
  const ttl = Number(code.match(/LOCK_TTL_SECONDS = (\d+)/)?.[1]) * 1000;
  const run = Number(code.match(/MAX_RUN_MS = ([\d_]+)/)?.[1].replace(/_/g, ''));
  ok(ttl > run + 60_000, 'jobblåsen varer lenger enn maks kjøretid + én forespørsels timeout');
});

test('kildekode: migrering og rollback – ingen pg_net, ingen pg_cron, ingen database-hemmelighet', () => {
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--.*$/gm, '');
  ok(migrationSource.indexOf('*/') > migrationSource.indexOf('## 5. Viktige merknader'), 'innledende kommentar lukkes ikke for tidlig (kjørbar SQL skilles fra kommentarer)');
  const sql = strip(migrationSource);
  ok(!/RAISE EXCEPTION 'P3-A\.4\.1/.test(sql), 'migreringssperren er fjernet i endelig fil');
  ok(!/create\s+extension|pg_net|pg_cron|\bnet\.|\bcron\.|vault\.|dfs_integration_secrets|dfs_cron_tick/i.test(sql), 'migrering uten avhengigheter');
  ok(/CREATE TABLE IF NOT EXISTS public\.dfs_scheduler_heartbeats/.test(sql) && /dfs_heartbeats_admin_select[\s\S]{0,200}dfs_is_admin\(\)/.test(sql), 'heartbeat-tabell kun lesbar for admin');
  ok(!/\bcron\.|\bnet\.|DROP EXTENSION/i.test(strip(rollbackSource)), 'rollback rører ingen utvidelser');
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
