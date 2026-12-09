/*
# P3-A.4 – DFS Beta (PLANLAGT MIGRERING – IKKE UTFØRT)

Status: Ikke utført. Ligger bevisst utenfor supabase/migrations/ fordi verifisert databasebackup mangler
(«ZIP-backup er ikke bekreftelse på fullstendig databasebackup»). Øvd i DEV med automatisk tilbakerulling.
Skal kjøres via apply_migration med filnavn `p3a4_dfs_beta` først etter skriftlig godkjenning + verifisert backup.

## 1. Formål
Additiv datamodell for automatisk stevneintegrasjon (DFS Beta): brytere, beta-tilgang per bruker,
brukerpreferanser, stevnemetadata, stevnedager, egne påmeldinger (ingen deltakerlister), endringer,
jobbstatus, trafikklogg med felles døgnbudsjett og heartbeat-logg for en EKSTERN scheduler, alt AV som standard.
P3-A.4.2: ingen pg_cron, ingen pg_net, ingen intern tick-funksjon, ingen scheduler-hemmelighet i databasen og
ingen nye utvidelser. Scheduler-hemmeligheten ligger kun som miljøvariabel DFS_SCHEDULER_SECRET i serverfunksjonen.

## 2. Nye tabeller
1. `dfs_integration_settings` – én rad (id=1). Brytere (integration_enabled, background_sync_enabled = false),
   pilotområde (Mørekretsen: 10042,10041,10043,10040), tidshorisont (NextThirtyDays), intervall (6 t),
   min. 5000 ms mellom forespørsler, maks 100 per rullerende 24 t, maks per kjøring, auto-pause, blokkering
   (Retry-After), lås. Lesbar kun for admin. Endres kun via admin-funksjoner.
2. `dfs_scheduler_heartbeats` – én rad per autentisert heartbeat fra ekstern scheduler (tidspunkt, beslutning,
   eventuell jobb). Holdes adskilt fra dfs_request_log (DFS-forespørsler). 7 dagers oppbevaring. Kun admin leser.
3. `dfs_beta_users` – hvem som har DFS Beta. Bruker ser egen rad, admin ser alle. Kun admin-funksjon skriver.
4. `dfs_user_preferences` – egne preferanser (samlag, arrangørfilter, automatisk synk, vis neste stevne).
   Bare aktive beta-brukere kan lagre.
5. `dfs_events` – offentlig stevnemetadata (navn, arrangør, datoer, frist, antall påmeldte, avlyst). Ingen navn
   på deltakere. Lesbar for aktive beta-brukere og admin. Skrives kun av serverjobben.
6. `dfs_event_days` – dager per stevne med undersøkelsesstatus, tidspunkt, antall lag/skiver/påmeldte og
   hash-fingeravtrykk av lagoppsettet (ikke innhold).
7. `dfs_registrations` – brukerens egne funn (dato, tid, lag, skive, klasse, klubb). Ikke skytternavn.
   observation_state: present / possibly_missing / event_canceled. user_status: unconfirmed / confirmed / withdrawn.
   superseded_by (aldri sletting), external_registration_id (fremtidig offisiell ID). Unik (user_id, registration_key).
8. `dfs_registration_changes` – interne endringsvarsler (ingen SMS/e-post/push). Unik (registration_id, kind, observed_at).
9. `dfs_sync_jobs` – status per kjøring, run_mode ('due' = ordinær forfalt synk, 'continuation' = fortsettelse av
   delvis jobb, NULL = manuell/live-test). Kun admin leser.
10. `dfs_request_log` – én rad per reservert forespørsel (felles budsjett manuelt + automatisk). 30 dagers oppbevaring.

## 3. Funksjoner
- Admin: dfs_admin_set_beta, dfs_admin_update_settings, dfs_admin_stop_all, dfs_admin_set_background,
  dfs_admin_overview, dfs_admin_resume. Alle sjekker app_admins på serveren og skriver admin_audit_logs.
- Bruker: dfs_my_beta, dfs_my_status, dfs_set_registration_status, dfs_mark_changes_seen.
- Kun serverjobb (service_role): dfs_try_lock, dfs_release_lock, dfs_reserve_request, dfs_record_serious_error,
  dfs_set_blocked, dfs_scheduler_heartbeat (opprydding + heartbeat + fakta for forfallskontroll),
  dfs_scheduler_record (beslutning for heartbeat). Intern: dfs_scheduler_facts (ikke kallbar for anon/authenticated).
- Vakt: trigger som hindrer at eldre observasjoner overskriver nyere i dfs_registrations.

## 4. Sikkerhet
- RLS på alle tabeller. Ingen tabell har INSERT/UPDATE/DELETE-rettighet for anon/authenticated unntatt egne preferanser.
- Bruker kan ikke aktivere seg selv, skrive observasjoner, eller starte jobber. Jobber startes kun av admin
  (serverfunksjon sjekker admin) eller ekstern scheduler (dedikert hemmelighet i miljøvariabel, ikke i databasen).
- SECURITY DEFINER-funksjoner: REVOKE fra PUBLIC/anon; tjenestefunksjoner også fra authenticated.
- P3-A.4.1 BLOKKERENDE FUNN (verifisert 05.12.2026, kun rettighetsoppslag i tilbakerullet transaksjon):
  pg_net eies av supabase_admin; schema net, net.http_*-funksjonene og tabellene http_request_queue/_http_response
  er gitt til PUBLIC (=U, standard EXECUTE, =arwdDxtm). REVOKE som postgres har ingen effekt, og Supabase støtter
  ikke endring av disse rettighetene per prosjekt (Supabase KB «Revoking access to pg_net objects has no effect»).
  P3-A.4.2 LØSNING: ekstern scheduler valgt. pg_cron, pg_net, pgcrypto-linjen, dfs_integration_secrets,
  dfs_unschedule, dfs_cron_tick og alle kall til cron- og net-skjemaene er fjernet fra filen. Sperren ble fjernet
  etter bestått øvelse med tilbakerulling (RUN1B); denne eksakte filen er deretter øvd på nytt (RUN2, se
  MIGRERINGSPLAN.md). Filen er fortsatt IKKE kjørt permanent.

## 5. Viktige merknader
1. Ingen eksisterende tabell endres. Ingen data slettes. Ingen planlagt jobb opprettes i databasen.
2. Ingen utvidelser installeres (gen_random_uuid er innebygd i PostgreSQL 13+).
3. Idempotent: IF NOT EXISTS / DROP POLICY IF EXISTS / CREATE OR REPLACE.
4. Tilbakerulling: se docs/p3a4/p3a4_dfs_beta_rollback.sql.
*/



-- ---------- Tabeller ----------

CREATE TABLE IF NOT EXISTS public.dfs_integration_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  integration_enabled boolean NOT NULL DEFAULT false,
  background_sync_enabled boolean NOT NULL DEFAULT false,
  pilot_krets text NOT NULL DEFAULT 'Mørekretsen',
  pilot_samlag_ids text[] NOT NULL DEFAULT ARRAY['10042','10041','10043','10040'],
  time_horizon text NOT NULL DEFAULT 'NextThirtyDays' CHECK (time_horizon IN ('NextSevenDays','NextThirtyDays','NextSix','PrevThree','Alle')),
  sync_interval_hours integer NOT NULL DEFAULT 6 CHECK (sync_interval_hours BETWEEN 6 AND 24),
  min_request_interval_ms integer NOT NULL DEFAULT 5000 CHECK (min_request_interval_ms >= 5000),
  max_requests_per_24h integer NOT NULL DEFAULT 100 CHECK (max_requests_per_24h BETWEEN 1 AND 100),
  max_requests_per_run integer NOT NULL DEFAULT 25 CHECK (max_requests_per_run BETWEEN 1 AND 50),
  max_serious_errors integer NOT NULL DEFAULT 3 CHECK (max_serious_errors BETWEEN 1 AND 10),
  consecutive_serious_errors integer NOT NULL DEFAULT 0,
  auto_paused_until timestamptz,
  auto_pause_reason text,
  blocked_until timestamptz,
  blocked_cause text,
  lock_job_id uuid,
  lock_expires_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  CONSTRAINT dfs_pilot_ids_valid CHECK (cardinality(pilot_samlag_ids) BETWEEN 1 AND 20 AND array_to_string(pilot_samlag_ids, ',') ~ '^[0-9]{1,8}(,[0-9]{1,8})*$')
);
INSERT INTO public.dfs_integration_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;


CREATE TABLE IF NOT EXISTS public.dfs_beta_users (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  enabled_at timestamptz,
  enabled_by uuid,
  disabled_at timestamptz,
  disabled_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.dfs_user_preferences (
  user_id uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  samlag_ids text[] NOT NULL DEFAULT '{}',
  organizer_filter text[] NOT NULL DEFAULT '{}',
  auto_sync boolean NOT NULL DEFAULT true,
  show_next_event boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dfs_pref_samlag_valid CHECK (cardinality(samlag_ids) <= 20 AND (cardinality(samlag_ids) = 0 OR array_to_string(samlag_ids, ',') ~ '^[0-9]{1,8}(,[0-9]{1,8})*$')),
  CONSTRAINT dfs_pref_organizer_valid CHECK (cardinality(organizer_filter) <= 20 AND length(array_to_string(organizer_filter, '|')) <= 2000)
);

CREATE TABLE IF NOT EXISTS public.dfs_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  external_event_id text NOT NULL UNIQUE CHECK (external_event_id ~ '^[0-9]{1,12}$'),
  name text,
  organizer text,
  event_type text,
  start_date date,
  end_date date,
  deadline_date date,
  deadline_time text,
  registration_count integer,
  previous_registration_count integer,
  canceled boolean NOT NULL DEFAULT false,
  info_url text,
  registration_url text,
  samlag_ids text[] NOT NULL DEFAULT '{}',
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS dfs_events_start_idx ON public.dfs_events (start_date);

CREATE TABLE IF NOT EXISTS public.dfs_event_days (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.dfs_events(id) ON DELETE CASCADE,
  day_index integer NOT NULL CHECK (day_index BETWEEN 0 AND 30),
  day_date date,
  exercise text,
  status text NOT NULL DEFAULT 'not_examined' CHECK (status IN ('not_examined','examined','failed','structure_changed')),
  last_checked_at timestamptz,
  last_attempt_at timestamptz,
  layout_fingerprint text,
  relays integer,
  slots integer,
  entered integer,
  last_issue text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, day_index)
);

CREATE TABLE IF NOT EXISTS public.dfs_registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event_id uuid REFERENCES public.dfs_events(id) ON DELETE SET NULL,
  registration_key text NOT NULL,
  external_event_id text,
  external_registration_id text,
  event_name text,
  organizer text,
  exercise_id text,
  exercise text,
  day_date date,
  start_time text,
  relay_order integer,
  relay_official_number integer,
  target_number integer,
  class_name text,
  club text,
  match_kind text NOT NULL CHECK (match_kind IN ('verified_id','name_club','ambiguous','conflicting')),
  match_reason text,
  class_mismatch boolean NOT NULL DEFAULT false,
  observation_state text NOT NULL DEFAULT 'present' CHECK (observation_state IN ('present','possibly_missing','event_canceled')),
  user_status text NOT NULL DEFAULT 'unconfirmed' CHECK (user_status IN ('unconfirmed','confirmed','withdrawn')),
  user_status_at timestamptz,
  superseded_by uuid REFERENCES public.dfs_registrations(id) ON DELETE SET NULL,
  first_observed_at timestamptz NOT NULL DEFAULT now(),
  last_observed_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, registration_key)
);
CREATE INDEX IF NOT EXISTS dfs_registrations_user_date_idx ON public.dfs_registrations (user_id, day_date);
CREATE INDEX IF NOT EXISTS dfs_registrations_event_idx ON public.dfs_registrations (event_id);

CREATE TABLE IF NOT EXISTS public.dfs_registration_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  registration_id uuid REFERENCES public.dfs_registrations(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('new','updated','possibly_missing','reappeared','reconcile','event_canceled')),
  fields text[] NOT NULL DEFAULT '{}',
  summary text NOT NULL,
  observed_at timestamptz NOT NULL,
  seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (registration_id, kind, observed_at)
);
CREATE INDEX IF NOT EXISTS dfs_changes_user_idx ON public.dfs_registration_changes (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.dfs_sync_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trigger text NOT NULL CHECK (trigger IN ('manual','scheduled','live_test')),
  run_mode text CHECK (run_mode IN ('due','continuation')),
  requested_by uuid,
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running','completed','partial','skipped','stopped','failed')),
  stop_reason text,
  adapter_version text,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  requests_made integer NOT NULL DEFAULT 0,
  events_identified integer NOT NULL DEFAULT 0,
  days_examined integer NOT NULL DEFAULT 0,
  days_pending integer NOT NULL DEFAULT 0,
  own_found integer NOT NULL DEFAULT 0,
  own_changed integer NOT NULL DEFAULT 0,
  errors integer NOT NULL DEFAULT 0,
  partial_events integer NOT NULL DEFAULT 0,
  last_error text
);
CREATE INDEX IF NOT EXISTS dfs_sync_jobs_started_idx ON public.dfs_sync_jobs (started_at DESC);

CREATE TABLE IF NOT EXISTS public.dfs_request_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  job_id uuid REFERENCES public.dfs_sync_jobs(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('calendar','entry_list')),
  external_event_id text,
  day_index integer,
  reserved_at timestamptz NOT NULL DEFAULT now(),
  status_code integer,
  outcome text,
  bytes integer,
  duration_ms integer
);
CREATE INDEX IF NOT EXISTS dfs_request_log_reserved_idx ON public.dfs_request_log (reserved_at DESC);

CREATE TABLE IF NOT EXISTS public.dfs_scheduler_heartbeats (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  received_at timestamptz NOT NULL DEFAULT now(),
  decision text,
  job_id uuid REFERENCES public.dfs_sync_jobs(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS dfs_scheduler_heartbeats_received_idx ON public.dfs_scheduler_heartbeats (received_at DESC);

-- ---------- Hjelpefunksjoner ----------

CREATE OR REPLACE FUNCTION public.dfs_is_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $$ SELECT auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.app_admins a WHERE a.user_id = auth.uid()) $$;

CREATE OR REPLACE FUNCTION public.dfs_is_active_beta()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $$ SELECT auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.dfs_beta_users b WHERE b.user_id = auth.uid() AND b.enabled) $$;

CREATE OR REPLACE FUNCTION public.dfs_assert_admin()
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.app_admins a WHERE a.user_id = v_uid) THEN RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501'; END IF;
  RETURN v_uid;
END $$;

-- ---------- RLS ----------

ALTER TABLE public.dfs_integration_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dfs_beta_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dfs_user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dfs_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dfs_event_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dfs_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dfs_registration_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dfs_sync_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dfs_request_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dfs_scheduler_heartbeats ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.dfs_integration_settings, public.dfs_beta_users, public.dfs_user_preferences,
  public.dfs_events, public.dfs_event_days, public.dfs_registrations, public.dfs_registration_changes, public.dfs_sync_jobs,
  public.dfs_request_log, public.dfs_scheduler_heartbeats FROM anon, authenticated;

GRANT SELECT ON public.dfs_integration_settings, public.dfs_beta_users, public.dfs_events, public.dfs_event_days,
  public.dfs_registrations, public.dfs_registration_changes, public.dfs_sync_jobs, public.dfs_request_log,
  public.dfs_scheduler_heartbeats TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.dfs_user_preferences TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.dfs_integration_settings, public.dfs_events, public.dfs_event_days,
  public.dfs_registrations, public.dfs_registration_changes, public.dfs_sync_jobs, public.dfs_request_log TO service_role;
GRANT SELECT ON public.dfs_beta_users, public.dfs_user_preferences TO service_role;
GRANT DELETE ON public.dfs_request_log, public.dfs_sync_jobs TO service_role;

DROP POLICY IF EXISTS "dfs_settings_admin_select" ON public.dfs_integration_settings;
CREATE POLICY "dfs_settings_admin_select" ON public.dfs_integration_settings FOR SELECT TO authenticated USING (public.dfs_is_admin());

DROP POLICY IF EXISTS "dfs_beta_select_own_or_admin" ON public.dfs_beta_users;
CREATE POLICY "dfs_beta_select_own_or_admin" ON public.dfs_beta_users FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.dfs_is_admin());

DROP POLICY IF EXISTS "dfs_pref_select_own" ON public.dfs_user_preferences;
CREATE POLICY "dfs_pref_select_own" ON public.dfs_user_preferences FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "dfs_pref_insert_own_beta" ON public.dfs_user_preferences;
CREATE POLICY "dfs_pref_insert_own_beta" ON public.dfs_user_preferences FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id AND public.dfs_is_active_beta());
DROP POLICY IF EXISTS "dfs_pref_update_own_beta" ON public.dfs_user_preferences;
CREATE POLICY "dfs_pref_update_own_beta" ON public.dfs_user_preferences FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id AND public.dfs_is_active_beta());
DROP POLICY IF EXISTS "dfs_pref_delete_own" ON public.dfs_user_preferences;
CREATE POLICY "dfs_pref_delete_own" ON public.dfs_user_preferences FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "dfs_events_select_beta_or_admin" ON public.dfs_events;
CREATE POLICY "dfs_events_select_beta_or_admin" ON public.dfs_events FOR SELECT TO authenticated USING (public.dfs_is_active_beta() OR public.dfs_is_admin());
DROP POLICY IF EXISTS "dfs_days_select_beta_or_admin" ON public.dfs_event_days;
CREATE POLICY "dfs_days_select_beta_or_admin" ON public.dfs_event_days FOR SELECT TO authenticated USING (public.dfs_is_active_beta() OR public.dfs_is_admin());

DROP POLICY IF EXISTS "dfs_regs_select_own" ON public.dfs_registrations;
CREATE POLICY "dfs_regs_select_own" ON public.dfs_registrations FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "dfs_changes_select_own" ON public.dfs_registration_changes;
CREATE POLICY "dfs_changes_select_own" ON public.dfs_registration_changes FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "dfs_jobs_admin_select" ON public.dfs_sync_jobs;
CREATE POLICY "dfs_jobs_admin_select" ON public.dfs_sync_jobs FOR SELECT TO authenticated USING (public.dfs_is_admin());
DROP POLICY IF EXISTS "dfs_requests_admin_select" ON public.dfs_request_log;
CREATE POLICY "dfs_requests_admin_select" ON public.dfs_request_log FOR SELECT TO authenticated USING (public.dfs_is_admin());
DROP POLICY IF EXISTS "dfs_heartbeats_admin_select" ON public.dfs_scheduler_heartbeats;
CREATE POLICY "dfs_heartbeats_admin_select" ON public.dfs_scheduler_heartbeats FOR SELECT TO authenticated USING (public.dfs_is_admin());
-- dfs_scheduler_heartbeats skrives kun av dfs_scheduler_heartbeat/dfs_scheduler_record (definer, kun service_role).

-- ---------- Vakt: eldre observasjon overskriver aldri nyere ----------

CREATE OR REPLACE FUNCTION public.dfs_registrations_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public','pg_temp'
AS $$
BEGIN
  IF NEW.last_observed_at < OLD.last_observed_at THEN
    NEW.observation_state := OLD.observation_state;
    NEW.day_date := OLD.day_date; NEW.start_time := OLD.start_time; NEW.relay_order := OLD.relay_order;
    NEW.relay_official_number := OLD.relay_official_number; NEW.target_number := OLD.target_number;
    NEW.class_name := OLD.class_name; NEW.last_observed_at := OLD.last_observed_at;
  END IF;
  NEW.user_id := OLD.user_id;
  NEW.registration_key := OLD.registration_key;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS dfs_registrations_guard ON public.dfs_registrations;
CREATE TRIGGER dfs_registrations_guard BEFORE UPDATE ON public.dfs_registrations FOR EACH ROW EXECUTE FUNCTION public.dfs_registrations_guard();

-- ---------- Admin-funksjoner ----------

CREATE OR REPLACE FUNCTION public.dfs_admin_set_beta(p_user_id uuid, p_enabled boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $$
DECLARE v_admin uuid := public.dfs_assert_admin();
BEGIN
  IF p_user_id IS NULL OR NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p_user_id) THEN
    RAISE EXCEPTION 'unknown_user' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.dfs_beta_users AS b (user_id, enabled, enabled_at, enabled_by, disabled_at, disabled_by, updated_at)
  VALUES (p_user_id, p_enabled, CASE WHEN p_enabled THEN now() END, CASE WHEN p_enabled THEN v_admin END,
          CASE WHEN NOT p_enabled THEN now() END, CASE WHEN NOT p_enabled THEN v_admin END, now())
  ON CONFLICT (user_id) DO UPDATE SET
    enabled = EXCLUDED.enabled,
    enabled_at = CASE WHEN EXCLUDED.enabled THEN now() ELSE b.enabled_at END,
    enabled_by = CASE WHEN EXCLUDED.enabled THEN v_admin ELSE b.enabled_by END,
    disabled_at = CASE WHEN NOT EXCLUDED.enabled THEN now() ELSE b.disabled_at END,
    disabled_by = CASE WHEN NOT EXCLUDED.enabled THEN v_admin ELSE b.disabled_by END,
    updated_at = now();
  INSERT INTO public.admin_audit_logs (admin_user_id, target_user_id, action, details)
  VALUES (v_admin, p_user_id, CASE WHEN p_enabled THEN 'dfs_beta_enabled' ELSE 'dfs_beta_disabled' END, jsonb_build_object('feature', 'dfs_beta'));
END $$;

CREATE OR REPLACE FUNCTION public.dfs_admin_update_settings(p jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $$
DECLARE
  v_admin uuid := public.dfs_assert_admin();
  v_allowed text[] := ARRAY['integration_enabled','pilot_samlag_ids','pilot_krets','time_horizon','sync_interval_hours','min_request_interval_ms','max_requests_per_24h','max_requests_per_run','max_serious_errors'];
  v_key text;
BEGIN
  IF p IS NULL OR jsonb_typeof(p) <> 'object' THEN RAISE EXCEPTION 'invalid_settings' USING ERRCODE = '22023'; END IF;
  FOR v_key IN SELECT jsonb_object_keys(p) LOOP
    IF NOT v_key = ANY (v_allowed) THEN RAISE EXCEPTION 'invalid_setting_%', v_key USING ERRCODE = '22023'; END IF;
  END LOOP;
  UPDATE public.dfs_integration_settings SET
    integration_enabled = COALESCE((p->>'integration_enabled')::boolean, integration_enabled),
    background_sync_enabled = CASE WHEN (p->>'integration_enabled')::boolean IS FALSE THEN false ELSE background_sync_enabled END,
    pilot_samlag_ids = COALESCE((SELECT array_agg(x) FROM jsonb_array_elements_text(p->'pilot_samlag_ids') x), pilot_samlag_ids),
    pilot_krets = COALESCE(left(p->>'pilot_krets', 80), pilot_krets),
    time_horizon = COALESCE(p->>'time_horizon', time_horizon),
    sync_interval_hours = COALESCE((p->>'sync_interval_hours')::int, sync_interval_hours),
    min_request_interval_ms = COALESCE((p->>'min_request_interval_ms')::int, min_request_interval_ms),
    max_requests_per_24h = COALESCE((p->>'max_requests_per_24h')::int, max_requests_per_24h),
    max_requests_per_run = COALESCE((p->>'max_requests_per_run')::int, max_requests_per_run),
    max_serious_errors = COALESCE((p->>'max_serious_errors')::int, max_serious_errors),
    updated_at = now(), updated_by = v_admin
  WHERE id = 1;
  INSERT INTO public.admin_audit_logs (admin_user_id, action, details) VALUES (v_admin, 'dfs_settings_updated', p);
END $$;

CREATE OR REPLACE FUNCTION public.dfs_admin_stop_all()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $$
DECLARE v_admin uuid := public.dfs_assert_admin();
BEGIN
  UPDATE public.dfs_integration_settings SET integration_enabled = false, background_sync_enabled = false, lock_job_id = NULL, lock_expires_at = NULL, updated_at = now(), updated_by = v_admin WHERE id = 1;
  INSERT INTO public.admin_audit_logs (admin_user_id, action, details) VALUES (v_admin, 'dfs_stop_all', '{}'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION public.dfs_admin_resume()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $$
DECLARE v_admin uuid := public.dfs_assert_admin();
BEGIN
  UPDATE public.dfs_integration_settings SET auto_paused_until = NULL, auto_pause_reason = NULL, consecutive_serious_errors = 0, updated_at = now(), updated_by = v_admin WHERE id = 1;
  INSERT INTO public.admin_audit_logs (admin_user_id, action, details) VALUES (v_admin, 'dfs_resume_after_pause', '{}'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION public.dfs_admin_set_background(p_enabled boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $$
DECLARE v_admin uuid := public.dfs_assert_admin();
BEGIN
  IF p_enabled IS NULL THEN RAISE EXCEPTION 'invalid_settings' USING ERRCODE = '22023'; END IF;
  IF p_enabled AND NOT (SELECT integration_enabled FROM public.dfs_integration_settings WHERE id = 1) THEN
    RAISE EXCEPTION 'integration_disabled' USING ERRCODE = '22023';
  END IF;
  UPDATE public.dfs_integration_settings SET background_sync_enabled = p_enabled, updated_at = now(), updated_by = v_admin WHERE id = 1;
  INSERT INTO public.admin_audit_logs (admin_user_id, action, details) VALUES (v_admin, CASE WHEN p_enabled THEN 'dfs_background_enabled' ELSE 'dfs_background_disabled' END, '{}'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION public.dfs_admin_overview()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $$
DECLARE
  v_admin uuid := public.dfs_assert_admin();
  s public.dfs_integration_settings;
  v_used int;
BEGIN
  SELECT * INTO s FROM public.dfs_integration_settings WHERE id = 1;
  SELECT count(*) INTO v_used FROM public.dfs_request_log WHERE reserved_at > now() - interval '24 hours';
  RETURN jsonb_build_object(
    'settings', jsonb_build_object(
      'integration_enabled', s.integration_enabled, 'background_sync_enabled', s.background_sync_enabled,
      'pilot_krets', s.pilot_krets, 'pilot_samlag_ids', to_jsonb(s.pilot_samlag_ids), 'time_horizon', s.time_horizon,
      'sync_interval_hours', s.sync_interval_hours, 'min_request_interval_ms', s.min_request_interval_ms,
      'max_requests_per_24h', s.max_requests_per_24h, 'max_requests_per_run', s.max_requests_per_run,
      'max_serious_errors', s.max_serious_errors, 'consecutive_serious_errors', s.consecutive_serious_errors,
      'auto_paused_until', s.auto_paused_until, 'auto_pause_reason', s.auto_pause_reason,
      'blocked_until', s.blocked_until, 'blocked_cause', s.blocked_cause,
      'locked', s.lock_job_id IS NOT NULL AND s.lock_expires_at > now()),
    'scheduler', public.dfs_scheduler_facts() || jsonb_build_object(
      'last_heartbeat_at', (SELECT max(received_at) FROM public.dfs_scheduler_heartbeats),
      'last_heartbeat_decision', (SELECT decision FROM public.dfs_scheduler_heartbeats ORDER BY received_at DESC, id DESC LIMIT 1),
      'heartbeats_24h', (SELECT count(*) FROM public.dfs_scheduler_heartbeats WHERE received_at > now() - interval '24 hours'),
      'last_sync_at', (SELECT max(COALESCE(finished_at, started_at)) FROM public.dfs_sync_jobs WHERE requests_made > 0)),
    'beta_users', jsonb_build_object('total', (SELECT count(*) FROM public.dfs_beta_users), 'active', (SELECT count(*) FROM public.dfs_beta_users WHERE enabled)),
    'events', (SELECT count(*) FROM public.dfs_events),
    'days', jsonb_build_object(
      'examined', (SELECT count(*) FROM public.dfs_event_days WHERE status = 'examined'),
      'pending', (SELECT count(*) FROM public.dfs_event_days WHERE status <> 'examined'),
      'structure_changed', (SELECT count(*) FROM public.dfs_event_days WHERE status = 'structure_changed')),
    'registrations', (SELECT count(*) FROM public.dfs_registrations),
    'requests_24h', v_used,
    'budget_remaining', greatest(s.max_requests_per_24h - v_used, 0),
    'errors_24h', (SELECT COALESCE(jsonb_object_agg(outcome, n), '{}'::jsonb) FROM (SELECT COALESCE(outcome, 'pending') AS outcome, count(*) n FROM public.dfs_request_log WHERE reserved_at > now() - interval '24 hours' AND outcome IS DISTINCT FROM 'ok' GROUP BY 1) e),
    'jobs', (SELECT COALESCE(jsonb_agg(to_jsonb(j) - 'requested_by' ORDER BY j.started_at DESC), '[]'::jsonb) FROM (SELECT * FROM public.dfs_sync_jobs ORDER BY started_at DESC LIMIT 10) j)
  );
END $$;

-- ---------- Brukerfunksjoner ----------

CREATE OR REPLACE FUNCTION public.dfs_my_beta()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $$
  SELECT jsonb_build_object(
    'beta', public.dfs_is_active_beta(),
    'integration_enabled', public.dfs_is_active_beta() AND (SELECT integration_enabled FROM public.dfs_integration_settings WHERE id = 1),
    'pilot_krets', CASE WHEN public.dfs_is_active_beta() THEN (SELECT pilot_krets FROM public.dfs_integration_settings WHERE id = 1) END,
    'pilot_samlag_ids', CASE WHEN public.dfs_is_active_beta() THEN (SELECT to_jsonb(pilot_samlag_ids) FROM public.dfs_integration_settings WHERE id = 1) END)
$$;

CREATE OR REPLACE FUNCTION public.dfs_my_status()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $$
DECLARE v_uid uuid := auth.uid(); v_job public.dfs_sync_jobs;
BEGIN
  IF v_uid IS NULL OR NOT public.dfs_is_active_beta() THEN RETURN jsonb_build_object('beta', false); END IF;
  SELECT * INTO v_job FROM public.dfs_sync_jobs WHERE status <> 'skipped' ORDER BY started_at DESC LIMIT 1;
  RETURN jsonb_build_object(
    'beta', true,
    'integration_enabled', (SELECT integration_enabled FROM public.dfs_integration_settings WHERE id = 1),
    'last_job', CASE WHEN v_job.id IS NULL THEN NULL ELSE jsonb_build_object('status', v_job.status, 'started_at', v_job.started_at, 'finished_at', v_job.finished_at, 'stop_reason', v_job.stop_reason) END,
    'last_success_at', (SELECT max(j.finished_at) FROM public.dfs_sync_jobs j WHERE j.status IN ('completed','partial')),
    'own_events_days', (SELECT jsonb_build_object(
        'examined', count(*) FILTER (WHERE d.status = 'examined'),
        'pending', count(*) FILTER (WHERE d.status <> 'examined'),
        'stale', count(*) FILTER (WHERE d.last_checked_at < now() - interval '24 hours'))
      FROM public.dfs_event_days d WHERE d.event_id IN (SELECT r.event_id FROM public.dfs_registrations r WHERE r.user_id = v_uid)),
    'unseen_changes', (SELECT count(*) FROM public.dfs_registration_changes c WHERE c.user_id = v_uid AND c.seen_at IS NULL));
END $$;

CREATE OR REPLACE FUNCTION public.dfs_set_registration_status(p_id uuid, p_status text, p_superseded_by uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT public.dfs_is_active_beta() THEN RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501'; END IF;
  IF p_status NOT IN ('unconfirmed','confirmed','withdrawn') THEN RAISE EXCEPTION 'invalid_status' USING ERRCODE = '22023'; END IF;
  IF p_superseded_by IS NOT NULL AND (p_superseded_by = p_id OR NOT EXISTS (SELECT 1 FROM public.dfs_registrations WHERE id = p_superseded_by AND user_id = v_uid)) THEN
    RAISE EXCEPTION 'invalid_superseded_by' USING ERRCODE = '22023';
  END IF;
  UPDATE public.dfs_registrations SET user_status = p_status, user_status_at = now(), superseded_by = p_superseded_by
  WHERE id = p_id AND user_id = v_uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.dfs_mark_changes_seen(p_ids uuid[] DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $$
DECLARE v_uid uuid := auth.uid(); v_n int;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000'; END IF;
  UPDATE public.dfs_registration_changes SET seen_at = now()
  WHERE user_id = v_uid AND seen_at IS NULL AND (p_ids IS NULL OR id = ANY (p_ids));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END $$;

-- ---------- Kun serverjobb ----------

CREATE OR REPLACE FUNCTION public.dfs_try_lock(p_job_id uuid, p_ttl_seconds integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $$
BEGIN
  UPDATE public.dfs_integration_settings SET lock_job_id = p_job_id, lock_expires_at = now() + make_interval(secs => least(greatest(p_ttl_seconds, 30), 900))
  WHERE id = 1 AND (lock_job_id IS NULL OR lock_expires_at < now());
  RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION public.dfs_release_lock(p_job_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $$ UPDATE public.dfs_integration_settings SET lock_job_id = NULL, lock_expires_at = NULL WHERE id = 1 AND lock_job_id = p_job_id $$;

CREATE OR REPLACE FUNCTION public.dfs_reserve_request(p_job_id uuid, p_kind text, p_event text, p_day integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $$
DECLARE s public.dfs_integration_settings; v_used int; v_last timestamptz; v_wait int; v_id bigint;
BEGIN
  SELECT * INTO s FROM public.dfs_integration_settings WHERE id = 1 FOR UPDATE;
  IF NOT s.integration_enabled THEN RETURN jsonb_build_object('ok', false, 'reason', 'disabled', 'wait_ms', 0); END IF;
  IF s.auto_paused_until > now() THEN RETURN jsonb_build_object('ok', false, 'reason', 'paused', 'wait_ms', 0); END IF;
  IF s.blocked_until > now() THEN RETURN jsonb_build_object('ok', false, 'reason', 'blocked', 'wait_ms', 0); END IF;
  IF s.lock_job_id IS DISTINCT FROM p_job_id THEN RETURN jsonb_build_object('ok', false, 'reason', 'lock_lost', 'wait_ms', 0); END IF;
  SELECT count(*), max(reserved_at) INTO v_used, v_last FROM public.dfs_request_log WHERE reserved_at > now() - interval '24 hours';
  IF v_used >= s.max_requests_per_24h THEN RETURN jsonb_build_object('ok', false, 'reason', 'budget', 'wait_ms', 0); END IF;
  IF v_last IS NOT NULL AND v_last + make_interval(secs => s.min_request_interval_ms / 1000.0) > clock_timestamp() THEN
    v_wait := ceil(extract(epoch FROM (v_last + make_interval(secs => s.min_request_interval_ms / 1000.0) - clock_timestamp())) * 1000);
    RETURN jsonb_build_object('ok', false, 'reason', 'interval', 'wait_ms', v_wait);
  END IF;
  INSERT INTO public.dfs_request_log (job_id, kind, external_event_id, day_index, reserved_at)
  VALUES (p_job_id, p_kind, p_event, p_day, clock_timestamp()) RETURNING id INTO v_id;
  UPDATE public.dfs_integration_settings SET lock_expires_at = greatest(lock_expires_at, now() + interval '120 seconds') WHERE id = 1;
  RETURN jsonb_build_object('ok', true, 'request_id', v_id::text);
END $$;

CREATE OR REPLACE FUNCTION public.dfs_record_serious_error(p_cause text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $$
DECLARE v_n int; v_max int;
BEGIN
  UPDATE public.dfs_integration_settings SET consecutive_serious_errors = consecutive_serious_errors + 1 WHERE id = 1
  RETURNING consecutive_serious_errors, max_serious_errors INTO v_n, v_max;
  IF v_n >= v_max THEN
    UPDATE public.dfs_integration_settings SET auto_paused_until = now() + interval '24 hours', auto_pause_reason = left(p_cause, 120) WHERE id = 1;
    RETURN true;
  END IF;
  RETURN false;
END $$;

CREATE OR REPLACE FUNCTION public.dfs_set_blocked(p_until timestamptz, p_cause text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $$ UPDATE public.dfs_integration_settings SET blocked_until = least(p_until, now() + interval '7 days'), blocked_cause = left(p_cause, 120) WHERE id = 1 $$;

-- Fakta for forfallskontrollen. Selve beslutningen tas i serverfunksjonen (src/lib/dfs/server/scheduler.ts).
CREATE OR REPLACE FUNCTION public.dfs_scheduler_facts()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $$
  SELECT jsonb_build_object(
    'now', now(),
    'integration_enabled', s.integration_enabled,
    'background_sync_enabled', s.background_sync_enabled,
    'auto_paused_until', s.auto_paused_until,
    'blocked_until', s.blocked_until,
    'lock_active', s.lock_job_id IS NOT NULL AND s.lock_expires_at > now(),
    'active_auto_sync_users', (SELECT count(*) FROM public.dfs_beta_users b LEFT JOIN public.dfs_user_preferences p ON p.user_id = b.user_id WHERE b.enabled AND COALESCE(p.auto_sync, true)),
    'requests_24h', (SELECT count(*) FROM public.dfs_request_log WHERE reserved_at > now() - interval '24 hours'),
    'max_requests_per_24h', s.max_requests_per_24h,
    'sync_interval_hours', s.sync_interval_hours,
    'last_cycle_started_at', (SELECT max(started_at) FROM public.dfs_sync_jobs WHERE trigger = 'scheduled' AND run_mode = 'due' AND status <> 'skipped'),
    'last_scheduled_run', (SELECT jsonb_build_object('started_at', j.started_at, 'status', j.status, 'stop_reason', j.stop_reason, 'run_mode', j.run_mode)
      FROM public.dfs_sync_jobs j WHERE j.trigger = 'scheduled' AND j.status NOT IN ('skipped','running') ORDER BY j.started_at DESC LIMIT 1))
  FROM public.dfs_integration_settings s WHERE s.id = 1
$$;

-- Kalles av dfs-sync etter godkjent scheduler-hemmelighet. Rydder, markerer forlatte jobber, logger heartbeat.
-- Gjør aldri nettverkskall.
CREATE OR REPLACE FUNCTION public.dfs_scheduler_heartbeat()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $$
DECLARE v_id bigint;
BEGIN
  DELETE FROM public.dfs_request_log WHERE reserved_at < now() - interval '30 days';
  DELETE FROM public.dfs_sync_jobs WHERE started_at < now() - interval '90 days';
  DELETE FROM public.dfs_scheduler_heartbeats WHERE received_at < now() - interval '7 days';
  UPDATE public.dfs_sync_jobs SET status = 'failed', stop_reason = 'abandoned', finished_at = now()
  WHERE status = 'running' AND started_at < now() - interval '15 minutes'
    AND id IS DISTINCT FROM (SELECT lock_job_id FROM public.dfs_integration_settings WHERE id = 1 AND lock_expires_at > now());
  INSERT INTO public.dfs_scheduler_heartbeats DEFAULT VALUES RETURNING id INTO v_id;
  RETURN public.dfs_scheduler_facts() || jsonb_build_object('heartbeat_id', v_id);
END $$;

CREATE OR REPLACE FUNCTION public.dfs_scheduler_record(p_heartbeat_id bigint, p_decision text, p_job_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $$ UPDATE public.dfs_scheduler_heartbeats SET decision = left(p_decision, 60), job_id = p_job_id WHERE id = p_heartbeat_id $$;

-- ---------- Rettigheter på funksjoner ----------

REVOKE EXECUTE ON FUNCTION public.dfs_is_admin(), public.dfs_is_active_beta(), public.dfs_assert_admin(),
  public.dfs_admin_set_beta(uuid, boolean), public.dfs_admin_update_settings(jsonb), public.dfs_admin_stop_all(), public.dfs_admin_resume(),
  public.dfs_admin_set_background(boolean), public.dfs_admin_overview(), public.dfs_my_beta(), public.dfs_my_status(),
  public.dfs_set_registration_status(uuid, text, uuid), public.dfs_mark_changes_seen(uuid[]),
  public.dfs_try_lock(uuid, integer), public.dfs_release_lock(uuid), public.dfs_reserve_request(uuid, text, text, integer),
  public.dfs_record_serious_error(text), public.dfs_set_blocked(timestamptz, text), public.dfs_registrations_guard(),
  public.dfs_scheduler_facts(), public.dfs_scheduler_heartbeat(), public.dfs_scheduler_record(bigint, text, uuid)
  FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.dfs_is_admin(), public.dfs_is_active_beta(),
  public.dfs_admin_set_beta(uuid, boolean), public.dfs_admin_update_settings(jsonb), public.dfs_admin_stop_all(), public.dfs_admin_resume(),
  public.dfs_admin_set_background(boolean), public.dfs_admin_overview(), public.dfs_my_beta(), public.dfs_my_status(),
  public.dfs_set_registration_status(uuid, text, uuid), public.dfs_mark_changes_seen(uuid[]) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.dfs_assert_admin(), public.dfs_try_lock(uuid, integer), public.dfs_release_lock(uuid),
  public.dfs_reserve_request(uuid, text, text, integer), public.dfs_record_serious_error(text), public.dfs_set_blocked(timestamptz, text),
  public.dfs_scheduler_facts(), public.dfs_scheduler_heartbeat(), public.dfs_scheduler_record(bigint, text, uuid) FROM authenticated;

GRANT EXECUTE ON FUNCTION public.dfs_try_lock(uuid, integer), public.dfs_release_lock(uuid), public.dfs_reserve_request(uuid, text, text, integer),
  public.dfs_record_serious_error(text), public.dfs_set_blocked(timestamptz, text),
  public.dfs_scheduler_heartbeat(), public.dfs_scheduler_record(bigint, text, uuid) TO service_role;
