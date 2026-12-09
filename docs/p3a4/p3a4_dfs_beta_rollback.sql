/*
# P3-A.4.2 – DFS Beta: TILBAKERULLING (kun ved behov, kun etter godkjenning)

Fjerner alt som p3a4_dfs_beta_migration.sql opprettet – og ingenting annet.
- Migreringen oppretter ingen utvidelser, ingen planlagte jobber og ingen hemmeligheter i databasen. Tilbakerullingen
  rører derfor ingen utvidelser og ingen planlagte jobber.
- Tabellen dfs_class_configs (eldre, ballistikk/klasseoppsett) berøres IKKE. Alle navn er eksplisitte.
- admin_audit_logs beholdes urørt (revisjonsspor med dfs_*-handlinger blir stående).
- Data i dfs_*-tabellene (stevnemetadata, egne funn, preferanser, jobblogg, heartbeats) går tapt. Eksporter først ved behov
  (se SIKRINGSPAKKE.md, avsnitt «Manuell eksport»).
- Objekter fra den forkastede P3-A.4.1-utgaven (dfs_cron_tick, dfs_unschedule, dfs_integration_secrets,
  dfs_admin_set_background(boolean, text, text)) fjernes med IF EXISTS i tilfelle de finnes; normalt finnes de ikke.

Mykt alternativ uten datatap (anbefalt først):
  1. Stopp den eksterne scheduleren (se EKSTERN-SCHEDULER.md, «Stoppe»).
  2. Kjør `SELECT public.dfs_admin_stop_all();` som admin – integrasjon og bakgrunnssynk slås av, låsen frigis, alle data beholdes.
  3. Fjern miljøvariabelen DFS_SCHEDULER_SECRET fra serverfunksjonen – da avvises alle heartbeats med 503.

Ekstern scheduler må stoppes FØR denne filen kjøres; ellers får den 503-svar (ufarlig, men støy i overvåkingen).
*/

-- 1. Funksjoner (serverjobb, scheduler, admin, bruker)
DROP FUNCTION IF EXISTS public.dfs_scheduler_record(bigint, text, uuid);
DROP FUNCTION IF EXISTS public.dfs_scheduler_heartbeat();
DROP FUNCTION IF EXISTS public.dfs_scheduler_facts();
DROP FUNCTION IF EXISTS public.dfs_set_blocked(timestamptz, text);
DROP FUNCTION IF EXISTS public.dfs_record_serious_error(text);
DROP FUNCTION IF EXISTS public.dfs_reserve_request(uuid, text, text, integer);
DROP FUNCTION IF EXISTS public.dfs_release_lock(uuid);
DROP FUNCTION IF EXISTS public.dfs_try_lock(uuid, integer);
DROP FUNCTION IF EXISTS public.dfs_mark_changes_seen(uuid[]);
DROP FUNCTION IF EXISTS public.dfs_set_registration_status(uuid, text, uuid);
DROP FUNCTION IF EXISTS public.dfs_my_status();
DROP FUNCTION IF EXISTS public.dfs_my_beta();
DROP FUNCTION IF EXISTS public.dfs_admin_overview();
DROP FUNCTION IF EXISTS public.dfs_admin_set_background(boolean);
DROP FUNCTION IF EXISTS public.dfs_admin_resume();
DROP FUNCTION IF EXISTS public.dfs_admin_stop_all();
DROP FUNCTION IF EXISTS public.dfs_admin_update_settings(jsonb);
DROP FUNCTION IF EXISTS public.dfs_admin_set_beta(uuid, boolean);
DROP TRIGGER IF EXISTS dfs_registrations_guard ON public.dfs_registrations;
DROP FUNCTION IF EXISTS public.dfs_registrations_guard();

-- Rester fra forkastet P3-A.4.1-utgave (finnes normalt ikke)
DROP FUNCTION IF EXISTS public.dfs_cron_tick();
DROP FUNCTION IF EXISTS public.dfs_unschedule();
DROP FUNCTION IF EXISTS public.dfs_admin_set_background(boolean, text, text);

-- 2. Tabeller i avhengighetsrekkefølge (policyer, indekser og rettigheter følger med tabellene)
DROP TABLE IF EXISTS public.dfs_scheduler_heartbeats;
DROP TABLE IF EXISTS public.dfs_request_log;
DROP TABLE IF EXISTS public.dfs_sync_jobs;
DROP TABLE IF EXISTS public.dfs_registration_changes;
DROP TABLE IF EXISTS public.dfs_registrations;
DROP TABLE IF EXISTS public.dfs_event_days;
DROP TABLE IF EXISTS public.dfs_events;
DROP TABLE IF EXISTS public.dfs_user_preferences;
DROP TABLE IF EXISTS public.dfs_beta_users;
DROP TABLE IF EXISTS public.dfs_integration_secrets;
DROP TABLE IF EXISTS public.dfs_integration_settings;

-- 3. Hjelpefunksjonene brukes av policyene over og fjernes derfor sist
DROP FUNCTION IF EXISTS public.dfs_assert_admin();
DROP FUNCTION IF EXISTS public.dfs_is_active_beta();
DROP FUNCTION IF EXISTS public.dfs_is_admin();

-- 4. Etterkontroll (skal gi 0 / 0 / 0):
-- SELECT count(*) FROM pg_tables WHERE schemaname = 'public' AND tablename LIKE 'dfs\_%' AND tablename <> 'dfs_class_configs';
-- SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname LIKE 'dfs\_%';
-- SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename LIKE 'dfs\_%' AND tablename <> 'dfs_class_configs';
