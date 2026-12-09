/*
# P3-A.4.2 – Øvelse av RLS, rettigheter og scheduler-funksjoner (ruller ALLTID tilbake)

Kjøres som ÉN execute_sql: innholdet i p3a4_dfs_beta_migration.sql + denne blokken.
Blokken avsluttes med RAISE EXCEPTION 'RESULT: ...' slik at ALT (tabeller, funksjoner, testdata) rulles tilbake.
Bruker én admin (a) og to vanlige brukere (u1, u2) fra auth.users. Ingen ekte data endres. Ingen nettverkskall:
filen inneholder ingen kall til net- eller cron-skjema, og øvelsen kontrollerer at de ikke finnes etterpå heller.
Første kjøring (P3-A.4.2): sperreblokken i migreringen skjæres ut før kjøring. Andre kjøring: eksakt endelig fil.
*/

DO $t$
DECLARE a uuid; u1 uuid; u2 uuid; r text := ''; n int; v jsonb; ev uuid; reg1 uuid; reg2 uuid; job uuid; job2 uuid; stale uuid; hb bigint;
BEGIN
  SELECT user_id INTO a FROM public.app_admins ORDER BY user_id LIMIT 1;
  SELECT id INTO u1 FROM auth.users u WHERE NOT EXISTS (SELECT 1 FROM public.app_admins x WHERE x.user_id = u.id) ORDER BY id LIMIT 1;
  SELECT id INTO u2 FROM auth.users u WHERE NOT EXISTS (SELECT 1 FROM public.app_admins x WHERE x.user_id = u.id) AND u.id <> u1 ORDER BY id LIMIT 1;

  -- A. Ingen avhengigheter
  r := r || 'A extensions=' || (SELECT string_agg(extname, ',' ORDER BY extname) FROM pg_extension)
    || ' cron_schema=' || EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron')::text
    || ' net_schema=' || EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'net')::text
    || ' secrets_table=' || (to_regclass('public.dfs_integration_secrets') IS NOT NULL)::text
    || ' tick_fn=' || (to_regprocedure('public.dfs_cron_tick()') IS NOT NULL)::text
    || ' unschedule_fn=' || (to_regprocedure('public.dfs_unschedule()') IS NOT NULL)::text
    || ' old_bg_fn=' || (to_regprocedure('public.dfs_admin_set_background(boolean, text, text)') IS NOT NULL)::text
    || ' vault_refs=' || (SELECT count(*) FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace WHERE s.nspname = 'public' AND p.proname LIKE 'dfs\_%' AND (p.prosrc ILIKE '%vault.%' OR p.prosrc ILIKE '%net.http%' OR p.prosrc ILIKE '%cron.%')) || '; ';

  -- B. Standardverdier
  r := r || 'B defaults=' || (SELECT integration_enabled::text || '/' || background_sync_enabled::text || '/' || sync_interval_hours || 'h/' || max_requests_per_24h || '/' || min_request_interval_ms || 'ms' FROM public.dfs_integration_settings) || '; ';

  -- C. Vanlig bruker: ingen selvaktivering, ingen admin, ingen scheduler
  PERFORM set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);
  r := r || 'C u1_beta=' || (public.dfs_my_beta()->>'beta') || ' ';
  BEGIN INSERT INTO public.dfs_user_preferences (samlag_ids) VALUES ('{10042}'); r := r || 'FAIL pref_nonbeta '; EXCEPTION WHEN OTHERS THEN r := r || 'ok pref_nonbeta_denied '; END;
  BEGIN PERFORM public.dfs_admin_set_beta(u1, true); r := r || 'FAIL self_activate '; EXCEPTION WHEN OTHERS THEN r := r || 'ok self_activate_denied '; END;
  BEGIN INSERT INTO public.dfs_beta_users (user_id, enabled) VALUES (u1, true); r := r || 'FAIL beta_insert '; EXCEPTION WHEN OTHERS THEN r := r || 'ok beta_insert_denied '; END;
  BEGIN PERFORM public.dfs_admin_overview(); r := r || 'FAIL overview_user '; EXCEPTION WHEN OTHERS THEN r := r || 'ok overview_user_denied '; END;
  BEGIN PERFORM public.dfs_admin_set_background(true); r := r || 'FAIL user_background '; EXCEPTION WHEN OTHERS THEN r := r || 'ok user_background_denied '; END;
  BEGIN PERFORM public.dfs_scheduler_heartbeat(); r := r || 'FAIL user_heartbeat '; EXCEPTION WHEN OTHERS THEN r := r || 'ok user_heartbeat_denied '; END;
  BEGIN PERFORM public.dfs_scheduler_record(1, 'x', NULL); r := r || 'FAIL user_record '; EXCEPTION WHEN OTHERS THEN r := r || 'ok user_record_denied '; END;
  BEGIN PERFORM public.dfs_scheduler_facts(); r := r || 'FAIL user_facts '; EXCEPTION WHEN OTHERS THEN r := r || 'ok user_facts_denied '; END;
  BEGIN INSERT INTO public.dfs_scheduler_heartbeats DEFAULT VALUES; r := r || 'FAIL user_hb_insert '; EXCEPTION WHEN OTHERS THEN r := r || 'ok user_hb_insert_denied '; END;
  EXECUTE 'RESET ROLE';
  r := r || '; ';

  -- D. Admin: innstillinger, bakgrunnsbryter uten adresse/nøkkel, revisjon
  PERFORM set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);
  PERFORM public.dfs_admin_set_beta(u1, true);
  BEGIN PERFORM public.dfs_admin_update_settings('{"lock_job_id":"x"}'); r := r || 'FAIL settings_key '; EXCEPTION WHEN OTHERS THEN r := r || 'D ok settings_key_rejected '; END;
  BEGIN PERFORM public.dfs_admin_update_settings('{"max_requests_per_24h":500}'); r := r || 'FAIL budget_cap '; EXCEPTION WHEN OTHERS THEN r := r || 'ok budget_cap_enforced '; END;
  BEGIN PERFORM public.dfs_admin_update_settings('{"sync_interval_hours":5}'); r := r || 'FAIL interval_5 '; EXCEPTION WHEN OTHERS THEN r := r || 'ok interval_5_rejected '; END;
  BEGIN PERFORM public.dfs_admin_set_background(true); r := r || 'FAIL bg_without_integration '; EXCEPTION WHEN OTHERS THEN r := r || 'ok bg_requires_integration '; END;
  PERFORM public.dfs_admin_update_settings('{"integration_enabled":true}');
  PERFORM public.dfs_admin_set_background(true);
  v := public.dfs_admin_overview();
  r := r || 'bg_on=' || (v->'settings'->>'background_sync_enabled') || ' beta_active=' || (v->'beta_users'->>'active')
    || ' sch_keys=' || (SELECT string_agg(k, ',' ORDER BY k) FROM jsonb_object_keys(v->'scheduler') k)
    || ' leaks=' || (v::text ~* 'secret|token|service_role|anon_key')::text || ' ';
  PERFORM public.dfs_admin_set_background(false);
  r := r || 'bg_off=' || (public.dfs_admin_overview()->'settings'->>'background_sync_enabled') || ' admin_hb_visible=' || (SELECT count(*) FROM public.dfs_scheduler_heartbeats)::text;
  EXECUTE 'RESET ROLE';
  r := r || ' audit_rows=' || (SELECT count(*) FROM public.admin_audit_logs WHERE action LIKE 'dfs_%' AND admin_user_id = a AND created_at >= now()) || '; ';

  -- E. RLS mellom brukere
  INSERT INTO public.dfs_events (external_event_id, name, start_date) VALUES ('999001', 'Syntetisk', '2026-12-28') RETURNING id INTO ev;
  INSERT INTO public.dfs_event_days (event_id, day_index, day_date, status) VALUES (ev, 0, '2026-12-28', 'examined');
  INSERT INTO public.dfs_registrations (user_id, event_id, registration_key, match_kind, last_observed_at, target_number) VALUES (u1, ev, 'k1', 'name_club', now(), 5) RETURNING id INTO reg1;
  INSERT INTO public.dfs_registrations (user_id, event_id, registration_key, match_kind, last_observed_at, target_number) VALUES (u2, ev, 'k2', 'name_club', now(), 7) RETURNING id INTO reg2;
  INSERT INTO public.dfs_registration_changes (user_id, registration_id, kind, summary, observed_at) VALUES (u1, reg1, 'new', 'Ny', now()), (u2, reg2, 'new', 'Ny', now());
  INSERT INTO public.dfs_scheduler_heartbeats DEFAULT VALUES;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);
  r := r || 'E u1: regs=' || (SELECT count(*) FROM public.dfs_registrations) || ' changes=' || (SELECT count(*) FROM public.dfs_registration_changes) || ' events=' || (SELECT count(*) FROM public.dfs_events)
    || ' settings=' || (SELECT count(*) FROM public.dfs_integration_settings) || ' jobs=' || (SELECT count(*) FROM public.dfs_sync_jobs) || ' beta_rows=' || (SELECT count(*) FROM public.dfs_beta_users)
    || ' heartbeats=' || (SELECT count(*) FROM public.dfs_scheduler_heartbeats) || ' ';
  BEGIN INSERT INTO public.dfs_registrations (user_id, registration_key, match_kind, last_observed_at) VALUES (u1, 'fake', 'verified_id', now()); r := r || 'FAIL fake_obs '; EXCEPTION WHEN OTHERS THEN r := r || 'ok fake_obs_denied '; END;
  BEGIN UPDATE public.dfs_registrations SET target_number = 1; r := r || 'FAIL reg_update '; EXCEPTION WHEN OTHERS THEN r := r || 'ok reg_update_denied '; END;
  BEGIN INSERT INTO public.dfs_events (external_event_id) VALUES ('1'); r := r || 'FAIL event_insert '; EXCEPTION WHEN OTHERS THEN r := r || 'ok event_insert_denied '; END;
  BEGIN PERFORM public.dfs_reserve_request(gen_random_uuid(), 'calendar', NULL, NULL); r := r || 'FAIL reserve '; EXCEPTION WHEN OTHERS THEN r := r || 'ok reserve_denied '; END;
  BEGIN PERFORM public.dfs_try_lock(gen_random_uuid(), 60); r := r || 'FAIL lock '; EXCEPTION WHEN OTHERS THEN r := r || 'ok lock_denied '; END;
  BEGIN PERFORM public.dfs_set_registration_status(reg2, 'withdrawn'); r := r || 'FAIL other_status '; EXCEPTION WHEN OTHERS THEN r := r || 'ok other_status_denied '; END;
  PERFORM public.dfs_set_registration_status(reg1, 'confirmed');
  INSERT INTO public.dfs_user_preferences (samlag_ids) VALUES ('{10042,10041}');
  n := public.dfs_mark_changes_seen(NULL);
  r := r || 'own_ok seen=' || n || ' ';
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', u2, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);
  r := r || 'u2: regs=' || (SELECT count(*) FROM public.dfs_registrations) || ' events=' || (SELECT count(*) FROM public.dfs_events) || ' prefs_visible=' || (SELECT count(*) FROM public.dfs_user_preferences) || ' ';
  BEGIN PERFORM public.dfs_admin_set_beta(u2, true); r := r || 'FAIL u2_self_beta '; EXCEPTION WHEN OTHERS THEN r := r || 'ok u2_self_beta_denied '; END;
  BEGIN UPDATE public.dfs_beta_users SET enabled = true WHERE user_id = u1; r := r || 'FAIL u2_beta_update '; EXCEPTION WHEN OTHERS THEN r := r || 'ok u2_beta_update_denied '; END;
  BEGIN PERFORM public.dfs_set_registration_status(reg2, 'confirmed'); r := r || 'FAIL u2_status '; EXCEPTION WHEN OTHERS THEN r := r || 'ok u2_status_nonbeta_denied '; END;
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  PERFORM set_config('role', 'anon', true);
  BEGIN PERFORM 1 FROM public.dfs_events; r := r || 'FAIL anon_events '; EXCEPTION WHEN OTHERS THEN r := r || 'ok anon_events_denied '; END;
  BEGIN PERFORM public.dfs_my_beta(); r := r || 'FAIL anon_rpc '; EXCEPTION WHEN OTHERS THEN r := r || 'ok anon_rpc_denied '; END;
  BEGIN PERFORM public.dfs_scheduler_heartbeat(); r := r || 'FAIL anon_heartbeat '; EXCEPTION WHEN OTHERS THEN r := r || 'ok anon_heartbeat_denied '; END;
  EXECUTE 'RESET ROLE';
  r := r || '; ';

  -- F. Serverrolle: heartbeat, forfall-fakta, lås, budsjett, forlatte jobber (ingen nettverk)
  r := r || 'F svc_exec hb=' || has_function_privilege('service_role', 'public.dfs_scheduler_heartbeat()', 'EXECUTE')::text
    || ' rec=' || has_function_privilege('service_role', 'public.dfs_scheduler_record(bigint, text, uuid)', 'EXECUTE')::text
    || ' auth_hb=' || has_function_privilege('authenticated', 'public.dfs_scheduler_heartbeat()', 'EXECUTE')::text
    || ' anon_hb=' || has_function_privilege('anon', 'public.dfs_scheduler_heartbeat()', 'EXECUTE')::text || ' ';
  PERFORM set_config('role', 'service_role', true);
  n := (SELECT count(*) FROM public.dfs_request_log);
  v := public.dfs_scheduler_heartbeat();
  hb := (v->>'heartbeat_id')::bigint;
  PERFORM public.dfs_scheduler_record(hb, 'integration_disabled', NULL);
  r := r || 'hb_facts int=' || (v->>'integration_enabled') || ' bg=' || (v->>'background_sync_enabled') || ' users=' || (v->>'active_auto_sync_users') || ' interval=' || (v->>'sync_interval_hours')
    || ' lock=' || (v->>'lock_active') || ' last_run=' || COALESCE(v->>'last_scheduled_run', 'null') || ' requests_by_hb=' || ((SELECT count(*) FROM public.dfs_request_log) - n) || ' ';
  EXECUTE 'RESET ROLE';
  r := r || 'hb_logged=' || (SELECT decision FROM public.dfs_scheduler_heartbeats WHERE id = hb) || ' ';

  INSERT INTO public.dfs_sync_jobs (trigger, run_mode, status, started_at) VALUES ('scheduled', 'due', 'partial', now() - interval '10 minutes') RETURNING id INTO job;
  UPDATE public.dfs_sync_jobs SET stop_reason = 'run_request_cap', finished_at = now() - interval '8 minutes', requests_made = 3 WHERE id = job;
  INSERT INTO public.dfs_sync_jobs (trigger, run_mode, status, started_at) VALUES ('scheduled', 'continuation', 'running', now() - interval '20 minutes') RETURNING id INTO stale;
  PERFORM set_config('role', 'service_role', true);
  v := public.dfs_scheduler_heartbeat();
  EXECUTE 'RESET ROLE';
  r := r || 'partial_seen=' || (v->'last_scheduled_run'->>'stop_reason') || ' cycle_start_is_due_job=' || ((v->>'last_cycle_started_at')::timestamptz = (SELECT started_at FROM public.dfs_sync_jobs WHERE id = job))::text
    || ' stale_marked=' || (SELECT status || '/' || stop_reason FROM public.dfs_sync_jobs WHERE id = stale) || ' ';

  INSERT INTO public.dfs_sync_jobs (trigger, run_mode, status) VALUES ('scheduled', 'due', 'running') RETURNING id INTO job;
  INSERT INTO public.dfs_sync_jobs (trigger, run_mode, status) VALUES ('scheduled', 'due', 'running') RETURNING id INTO job2;
  PERFORM set_config('role', 'service_role', true);
  r := r || 'lock1=' || public.dfs_try_lock(job, 300)::text || ' overlap_lock=' || public.dfs_try_lock(job2, 300)::text || ' ';
  UPDATE public.dfs_sync_jobs SET started_at = now() - interval '20 minutes' WHERE id = job;
  v := public.dfs_scheduler_heartbeat();
  r := r || 'locked_fact=' || (v->>'lock_active') || ' holder_not_abandoned=' || ((SELECT status FROM public.dfs_sync_jobs WHERE id = job) = 'running')::text || ' ';
  v := public.dfs_reserve_request(job, 'calendar', NULL, NULL);
  r := r || 'reserve1=' || (v->>'ok') || ' ';
  v := public.dfs_reserve_request(job, 'entry_list', '999001', 0);
  r := r || 'reserve_too_soon=' || (v->>'reason') || ' ';
  v := public.dfs_reserve_request(job2, 'calendar', NULL, NULL);
  r := r || 'reserve_foreign=' || (v->>'reason') || ' ';
  EXECUTE 'RESET ROLE';
  UPDATE public.dfs_integration_settings SET lock_expires_at = now() - interval '1 second' WHERE id = 1;
  PERFORM set_config('role', 'service_role', true);
  r := r || 'expired_takeover=' || public.dfs_try_lock(job2, 300)::text || ' ';
  PERFORM public.dfs_release_lock(job);
  r := r || 'old_release_keeps_new=' || ((SELECT lock_job_id FROM public.dfs_integration_settings) = job2)::text || ' ';
  v := public.dfs_reserve_request(job, 'calendar', NULL, NULL);
  r := r || 'old_job=' || (v->>'reason') || ' ';
  PERFORM public.dfs_release_lock(job2);
  EXECUTE 'RESET ROLE';
  r := r || 'released=' || ((SELECT lock_job_id FROM public.dfs_integration_settings) IS NULL)::text || ' ';

  UPDATE public.dfs_integration_settings SET max_requests_per_24h = 1 WHERE id = 1;
  PERFORM set_config('role', 'service_role', true);
  PERFORM public.dfs_try_lock(job2, 300);
  v := public.dfs_reserve_request(job2, 'calendar', NULL, NULL);
  r := r || 'budget_across_jobs=' || (v->>'reason') || ' ';
  PERFORM public.dfs_release_lock(job2);
  r := r || 'serious=' || public.dfs_record_serious_error('a')::text || ',' || public.dfs_record_serious_error('b')::text || ',' || public.dfs_record_serious_error('c')::text;
  EXECUTE 'RESET ROLE';
  r := r || ' paused=' || ((SELECT auto_paused_until FROM public.dfs_integration_settings) > now())::text || '; ';

  -- G. Vakt mot eldre observasjoner
  UPDATE public.dfs_registrations SET target_number = 99, last_observed_at = now() - interval '1 day', user_id = u2 WHERE id = reg1;
  r := r || 'G guard target=' || (SELECT target_number FROM public.dfs_registrations WHERE id = reg1) || ' owner_kept=' || ((SELECT user_id FROM public.dfs_registrations WHERE id = reg1) = u1)::text || '; ';

  -- H. Global stopp og hovedbryter
  PERFORM set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);
  PERFORM public.dfs_admin_resume();
  PERFORM public.dfs_admin_set_background(true);
  PERFORM public.dfs_admin_stop_all();
  v := public.dfs_admin_overview();
  r := r || 'H after_stop int=' || (v->'settings'->>'integration_enabled') || ' bg=' || (v->'settings'->>'background_sync_enabled') || ' locked=' || (v->'settings'->>'locked') || ' ';
  PERFORM public.dfs_admin_set_beta(u1, false);
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);
  r := r || 'u1_after_revoke beta=' || (public.dfs_my_beta()->>'beta') || ' events=' || (SELECT count(*) FROM public.dfs_events) || ' regs_kept=' || (SELECT count(*) FROM public.dfs_registrations) || ' ';
  EXECUTE 'RESET ROLE';
  PERFORM set_config('role', 'service_role', true);
  v := public.dfs_scheduler_heartbeat();
  EXECUTE 'RESET ROLE';
  r := r || 'hb_after_stop int=' || (v->>'integration_enabled') || ' users=' || (v->>'active_auto_sync_users') || '; ';

  -- I. Fortsatt ingen avhengigheter etter all aktivitet
  r := r || 'I extensions=' || (SELECT count(*) FROM pg_extension) || ' cron=' || EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron')::text || ' net=' || EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'net')::text;

  RAISE EXCEPTION 'RESULT: %', r;
END $t$;
