import { runDfsSync } from './dfs/server/sync-job';
import { setup } from './p3a4-fake-db';
import indexSource from '../../supabase/functions/dfs-sync/index.ts?raw';
import storeSource from '../../supabase/functions/dfs-sync/store.ts?raw';
import schedulerSource from './dfs/server/scheduler.ts?raw';
import buildScript from '../../scripts/build-dfs-edge-core.mjs?raw';

/*
 * P3-A.4 serverfunksjonen dfs-sync. Kategori «serverfunksjon (simulert database + simulert nettverk)»: den ekte jobben
 * kjøres mot det ekte databaselaget (store.ts) med en falsk Supabase-klient i minnet og falsk DFS. Ingen ekte database,
 * ingen ekte forespørsler, ingen distribusjon. «kildekode» = statisk kontroll av serverfunksjonen.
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


test('serverfunksjon (simulert database + simulert nettverk): full runde lagrer stevne, dager, egne påmeldinger og trafikklogg', async () => {
  const h = setup();
  const r = await runDfsSync(h.deps, 'manual');
  eq([r.status, r.requestsMade, r.daysExamined, r.ownFound], ['completed', 5, 4, 4]);
  const t = h.db.tables;
  eq([t.dfs_events.length, t.dfs_event_days.length, t.dfs_registrations.length, t.dfs_registration_changes.length, t.dfs_request_log.length], [1, 4, 4, 7, 5]);
  eq(['new', 'reconcile'].map((k) => t.dfs_registration_changes.filter((c) => c.kind === k).length), [4, 3], 'flerdagersstevne: 4 nye + 3 avstemmingsforslag (P3-A.3-regel)');
  eq(t.dfs_event_days.map((d) => d.status), ['examined', 'examined', 'examined', 'examined']);
  ok(t.dfs_request_log.every((x) => x.outcome === 'ok' && x.status_code === 200), 'hver forespørsel fullført i loggen');
  eq(t.dfs_sync_jobs[0].days_examined, 4, 'fremdrift lagret');
  ok(t.dfs_registrations.every((x) => x.user_id === 'u1'), 'bare aktiv beta-bruker (u2 er av)');
});

test('serverfunksjon (simulert database): ingen skytternavn, HTML eller andre deltakere lagres', async () => {
  const h = setup();
  await runDfsSync(h.deps, 'manual');
  const t = h.db.tables;
  const stored = JSON.stringify([t.dfs_events, t.dfs_event_days, t.dfs_registration_changes, t.dfs_request_log, t.dfs_registrations.map(({ registration_key: _k, ...rest }) => rest)]);
  ok(!/Kari|Testdal|Testskyttar|<html|<table/i.test(stored), 'ingen navn eller HTML utenfor nøkkelen');
  ok(!t.dfs_registrations.some((x) => 'shooter_name' in x), 'ingen navnekolonne');
});

test('serverfunksjon (simulert database): neste kjøring ser tilstanden fra før – ingen duplikater, endret antall registreres, brukerens valg beholdes', async () => {
  const h = setup();
  await runDfsSync(h.deps, 'manual');
  const t = h.db.tables;
  t.dfs_registrations[0].user_status = 'confirmed';
  h.advance(6 * 3_600_000);
  h.setCount(25);
  const again = await runDfsSync({ ...h.deps, store: h.freshStore() }, 'scheduled');
  eq([again.status, t.dfs_registrations.length, t.dfs_registration_changes.length], ['completed', 4, 7], 'ingen dupliserte rader eller varsler');
  eq([t.dfs_events[0].registration_count, t.dfs_events[0].previous_registration_count], [25, 24], 'forrige antall bevart');
  eq(t.dfs_registrations[0].user_status, 'confirmed', 'jobben overskriver aldri brukerens status');
});

test('serverfunksjon (simulert database): Postgres-tidsformat normaliseres; kontrollbrytere leses fra databasen', async () => {
  const h = setup();
  const s = h.db.tables.dfs_integration_settings[0];
  s.auto_paused_until = '2099-01-01T00:00:00.000Z';
  const store = h.freshStore();
  const c = await store.loadControl();
  ok(c.pausedUntil === '2099-01-01T00:00:00.000Z', `normalisert: ${c.pausedUntil}`);
  eq((await runDfsSync({ ...h.deps, store }, 'manual')).stopReason, 'auto_paused');
  s.auto_paused_until = null;
  s.integration_enabled = false;
  eq([(await runDfsSync({ ...h.deps, store: h.freshStore() }, 'manual')).stopReason, h.fetchLog.length], ['integration_disabled', 0]);
});

test('serverfunksjon (simulert database): felles døgnbudsjett i databasen stopper jobben', async () => {
  const h = setup({ maxPer24h: 3 });
  const r = await runDfsSync(h.deps, 'manual');
  eq([r.status, r.stopReason, h.db.tables.dfs_request_log.length], ['partial', 'budget_exhausted', 3]);
  ok(h.db.tables.dfs_event_days.filter((d) => d.status === 'examined').length === 2, 'bare undersøkte dager markert');
});

test('serverfunksjon (simulert database): avlyst stevne merker egne påmeldinger én gang, sletter ingenting', async () => {
  const h = setup();
  await runDfsSync(h.deps, 'manual');
  const store = h.freshStore();
  eq(await store.markCanceled(['262976']), 4);
  eq(await store.markCanceled(['262976']), 0, 'idempotent');
  const t = h.db.tables;
  eq([t.dfs_registrations.length, t.dfs_registrations.every((x) => x.observation_state === 'event_canceled'), t.dfs_registration_changes.filter((c) => c.kind === 'event_canceled').length], [4, true, 4]);
});

// P3-A.4.2-justering: kravet om «x-dfs-cron-token» + sameSecret() og lås i index.ts er erstattet av egen scheduler-hemmelighet
// fra miljøvariabel (checkSchedulerSecret) og lås i den felles jobbkjøreren scheduler.ts. Samme sikkerhetskrav, nytt sted.
test('kildekode: dfs-sync krever admin eller scheduler-hemmelighet, CORS på alle svar, lås frigis, ingen AI eller DFS-kall ved oppstart', () => {
  const code = indexSource.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  ok(code.includes('req.method === "OPTIONS"') && code.includes('status: 200, headers: corsHeaders'), 'preflight');
  const responses = code.match(/new Response\(/g)?.length ?? 0;
  eq(responses, 2, 'kun preflight og json-hjelperen lager svar');
  ok(/const json = [\s\S]*?corsHeaders/.test(code), 'json-svar har CORS');
  ok(code.includes('from("app_admins")') && code.includes('auth.getUser()'), 'admin-sjekk på server');
  ok(code.includes('SCHEDULER_SECRET_HEADER') && code.includes('checkSchedulerSecret(') && code.includes('Deno.env.get("DFS_SCHEDULER_SECRET")'), 'scheduler krever egen hemmelighet fra miljøvariabel');
  ok(/dfs_try_lock[\s\S]*finally[\s\S]*if \(locked\) await d\.db\.rpc\('dfs_release_lock'/.test(schedulerSource), 'lås tas og frigis bare av eieren');
  ok(!/openai|anthropic|gemini|scorecard-analyze/i.test(code + storeSource), 'ingen AI');
  const topLevel = code.split('Deno.serve(')[0];
  ok(!/\bfetch\(|runDfsSync\(/.test(topLevel), 'ingen nettverk før forespørsel');
  ok(!/shooter_name|shooterName:\s*str|html:/.test(storeSource), 'lagret ikke navn/HTML');
  ok(buildScript.includes('supabase/functions/dfs-sync/core.js'), 'kjernen genereres fra src/lib/dfs/server');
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
