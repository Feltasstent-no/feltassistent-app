/*
# P2-B.5: AI-Resultatimport – panel recovery, duplicate check, lifecycle and read limits

Additive only. No existing rows, sessions, imports or readings are changed by this migration.

1. New table `scorecard_panel_candidates` (temporary)
- One row per source image whose reading returned several panels (multi-person live view) and where
  the user has not yet chosen a panel. Lets the user choose after a reload/app switch without a new
  paid reading.
- Columns: id, image_id (FK source image, cascade), import_id (FK import, cascade), user_id (owner),
  file_sha256 (hash of the image it was read from), ai_model, prompt_version, reading_schema_version,
  panels (jsonb array, 2-12 panels), usage (jsonb), reader_warnings (jsonb array), created_at,
  expires_at (now + settings.panel_candidate_hours, default 24 h).
- Removed automatically when: a reading (observation) is stored for the image (panel chosen),
  the import leaves 'pending' (saved, cancelled, failed, expired), the image is removed, or it expires.

2. Settings (`scorecard_import_settings`, new columns with defaults)
- `max_parallel_reads` (default 2, 1-6): how many images «Les alle» reads at the same time.
- `pending_retention_hours` (default 168 = 7 days): unfinished imports older than this are expired.
- `panel_candidate_hours` (default 24): lifetime of stored panel candidates.

3. New functions (SECURITY DEFINER, authenticated only, owner-checked via auth.uid())
- `result_import_stash_panels(image, model, prompt, schema, panels, usage, warnings)`: stores the panel
  candidates of one image of an own pending import (replaces an earlier stash for the same image).
- `result_import_discard_panels(image)`: removes candidates of one own image.
- `result_import_find_duplicates(import, fingerprint)`: user-scoped duplicate check for a collection:
  images already used in an own completed import (exact file duplicates) and own completed imports with
  the same result fingerprint (possible duplicates). Never blocks; the UI lets the user decide.
- `result_import_retarget(import, session)`: turns an own pending new-session collection into a
  supplement of an own active or completed session, keeping images and readings (no new AI call).
- `result_import_expire_own_stale()`: lifecycle step for the caller's own data only: pending imports
  older than the retention period are marked failed ('expired'), which enqueues their images for the
  existing cleanup; imports targeting a still active session are left alone; expired panel candidates
  of the caller are deleted. No other user's data is touched; no mass cleanup.

4. Replaced function
- `scorecard_import_find_duplicates` (legacy single image import): the exact check now also finds the
  same file used in an own completed multi-image import. Response format unchanged.

5. Triggers
- After insert on scorecard_source_observations: delete panel candidates of that image.
- After status change of scorecard_imports away from 'pending': delete its panel candidates.

6. Security
- RLS enabled on scorecard_panel_candidates; owner SELECT only (authenticated). No INSERT/UPDATE/DELETE
  grants: writes only through the functions above. Other shooters' panels are kept at most until the
  panel is chosen or the expiry time, never in permanent result tables.
- EXECUTE on the new functions revoked from PUBLIC and anon, granted to authenticated.
*/

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='scorecard_import_settings' AND column_name='max_parallel_reads') THEN
    ALTER TABLE public.scorecard_import_settings ADD COLUMN max_parallel_reads integer NOT NULL DEFAULT 2 CHECK (max_parallel_reads BETWEEN 1 AND 6);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='scorecard_import_settings' AND column_name='pending_retention_hours') THEN
    ALTER TABLE public.scorecard_import_settings ADD COLUMN pending_retention_hours integer NOT NULL DEFAULT 168 CHECK (pending_retention_hours BETWEEN 1 AND 2160);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='scorecard_import_settings' AND column_name='panel_candidate_hours') THEN
    ALTER TABLE public.scorecard_import_settings ADD COLUMN panel_candidate_hours integer NOT NULL DEFAULT 24 CHECK (panel_candidate_hours BETWEEN 1 AND 168);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.scorecard_panel_candidates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  image_id uuid NOT NULL UNIQUE REFERENCES public.scorecard_source_images(id) ON DELETE CASCADE,
  import_id uuid NOT NULL REFERENCES public.scorecard_imports(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  file_sha256 text NOT NULL,
  ai_model text,
  prompt_version text,
  reading_schema_version integer,
  panels jsonb NOT NULL,
  usage jsonb,
  reader_warnings jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS scorecard_panel_candidates_user_idx ON public.scorecard_panel_candidates (user_id, expires_at);
CREATE INDEX IF NOT EXISTS scorecard_panel_candidates_import_idx ON public.scorecard_panel_candidates (import_id);

ALTER TABLE public.scorecard_panel_candidates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.scorecard_panel_candidates FROM anon, authenticated;
GRANT SELECT ON public.scorecard_panel_candidates TO authenticated;
DROP POLICY IF EXISTS "Owners read own panel candidates" ON public.scorecard_panel_candidates;
CREATE POLICY "Owners read own panel candidates" ON public.scorecard_panel_candidates
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.result_import_stash_panels(
  p_image_id uuid, p_ai_model text, p_prompt_version text, p_reading_schema_version text,
  p_panels jsonb, p_usage jsonb, p_reader_warnings jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := public.scorecard_import_assert_allowed();
  v_img public.scorecard_source_images%ROWTYPE;
  v_hours integer;
BEGIN
  IF p_panels IS NULL OR jsonb_typeof(p_panels) <> 'array' OR jsonb_array_length(p_panels) < 2
    OR jsonb_array_length(p_panels) > 12 OR octet_length(p_panels::text) > 1048576
    OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_panels) e WHERE jsonb_typeof(e.value) <> 'object') THEN
    RAISE EXCEPTION 'invalid_payload: panels';
  END IF;
  IF p_usage IS NOT NULL AND (jsonb_typeof(p_usage) <> 'object' OR octet_length(p_usage::text) > 4096) THEN
    RAISE EXCEPTION 'invalid_payload: usage';
  END IF;
  IF p_reader_warnings IS NOT NULL AND (jsonb_typeof(p_reader_warnings) <> 'array' OR octet_length(p_reader_warnings::text) > 8192) THEN
    RAISE EXCEPTION 'invalid_payload: warnings';
  END IF;

  SELECT s.* INTO v_img FROM public.scorecard_source_images s
    JOIN public.scorecard_imports i ON i.id = s.import_id
    WHERE s.id = p_image_id AND s.user_id = v_uid AND i.user_id = v_uid AND i.status = 'pending'
    FOR UPDATE OF s;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'import_not_pending';
  END IF;

  SELECT panel_candidate_hours INTO v_hours FROM public.scorecard_import_settings WHERE id = true;
  INSERT INTO public.scorecard_panel_candidates (
    image_id, import_id, user_id, file_sha256, ai_model, prompt_version, reading_schema_version,
    panels, usage, reader_warnings, expires_at
  ) VALUES (
    v_img.id, v_img.import_id, v_uid, v_img.file_sha256, left(p_ai_model, 100), left(p_prompt_version, 20),
    CASE WHEN p_reading_schema_version ~ '^\d{1,3}$' THEN p_reading_schema_version::integer END,
    p_panels, p_usage, coalesce(p_reader_warnings, '[]'::jsonb), now() + make_interval(hours => coalesce(v_hours, 24))
  )
  ON CONFLICT (image_id) DO UPDATE SET
    ai_model = EXCLUDED.ai_model, prompt_version = EXCLUDED.prompt_version,
    reading_schema_version = EXCLUDED.reading_schema_version, panels = EXCLUDED.panels,
    usage = EXCLUDED.usage, reader_warnings = EXCLUDED.reader_warnings,
    created_at = now(), expires_at = EXCLUDED.expires_at;

  UPDATE public.scorecard_source_images SET status = 'needs_review', updated_at = now() WHERE id = v_img.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.result_import_discard_panels(p_image_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := public.scorecard_import_assert_allowed();
BEGIN
  DELETE FROM public.scorecard_panel_candidates WHERE image_id = p_image_id AND user_id = v_uid;
END;
$$;

CREATE OR REPLACE FUNCTION public.scorecard_panel_candidates_on_observation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  DELETE FROM public.scorecard_panel_candidates WHERE image_id = NEW.image_id;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.scorecard_panel_candidates_on_observation() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS scorecard_panel_candidates_on_observation ON public.scorecard_source_observations;
CREATE TRIGGER scorecard_panel_candidates_on_observation
  AFTER INSERT ON public.scorecard_source_observations
  FOR EACH ROW EXECUTE FUNCTION public.scorecard_panel_candidates_on_observation();

CREATE OR REPLACE FUNCTION public.scorecard_panel_candidates_on_import_status()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.status <> 'pending' AND OLD.status = 'pending' THEN
    DELETE FROM public.scorecard_panel_candidates WHERE import_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.scorecard_panel_candidates_on_import_status() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS scorecard_panel_candidates_on_import_status ON public.scorecard_imports;
CREATE TRIGGER scorecard_panel_candidates_on_import_status
  AFTER UPDATE OF status ON public.scorecard_imports
  FOR EACH ROW EXECUTE FUNCTION public.scorecard_panel_candidates_on_import_status();

CREATE OR REPLACE FUNCTION public.result_import_find_duplicates(p_import_id uuid, p_result_fingerprint text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := public.scorecard_import_assert_allowed();
  v_imp public.scorecard_imports%ROWTYPE;
  v_exact jsonb;
  v_possible jsonb;
BEGIN
  SELECT * INTO v_imp FROM public.scorecard_imports WHERE id = p_import_id AND user_id = v_uid;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'import_not_found';
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object('image_id', x.image_id, 'session_id', x.session_id)), '[]'::jsonb)
    INTO v_exact
    FROM (
      SELECT DISTINCT ON (s.id) s.id AS image_id, coalesce(oi.training_session_id, si.training_session_id) AS session_id
      FROM public.scorecard_source_images s
      LEFT JOIN public.scorecard_source_images o
        ON o.user_id = v_uid AND o.file_sha256 = s.file_sha256 AND o.import_id <> v_imp.id
      LEFT JOIN public.scorecard_imports oi ON oi.id = o.import_id AND oi.status = 'completed'
      LEFT JOIN public.scorecard_imports si
        ON si.user_id = v_uid AND si.import_kind = 'single' AND si.status = 'completed' AND si.file_sha256 = s.file_sha256
      WHERE s.import_id = v_imp.id AND (oi.id IS NOT NULL OR si.id IS NOT NULL)
      ORDER BY s.id
    ) x;

  SELECT coalesce(jsonb_agg(DISTINCT i.training_session_id), '[]'::jsonb) INTO v_possible
    FROM public.scorecard_imports i
    WHERE i.user_id = v_uid AND i.status = 'completed' AND i.id <> v_imp.id
      AND p_result_fingerprint IS NOT NULL AND i.result_fingerprint = p_result_fingerprint
      AND i.training_session_id IS DISTINCT FROM v_imp.target_session_id;

  RETURN jsonb_build_object('exact', v_exact, 'possible_session_ids', v_possible);
END;
$$;

CREATE OR REPLACE FUNCTION public.result_import_retarget(p_import_id uuid, p_target_session_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := public.scorecard_import_assert_allowed();
  v_imp public.scorecard_imports%ROWTYPE;
  v_status text;
  v_mode text;
BEGIN
  SELECT * INTO v_imp FROM public.scorecard_imports WHERE id = p_import_id AND user_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'import_not_found';
  END IF;
  IF v_imp.status <> 'pending' OR v_imp.import_kind <> 'collection' THEN
    RAISE EXCEPTION 'import_not_pending';
  END IF;
  IF v_imp.import_mode <> 'new_session' THEN
    IF v_imp.target_session_id = p_target_session_id THEN
      RETURN jsonb_build_object('import_id', v_imp.id, 'import_mode', v_imp.import_mode, 'target_session_id', v_imp.target_session_id);
    END IF;
    RAISE EXCEPTION 'idempotency_conflict';
  END IF;
  SELECT status INTO v_status FROM public.training_sessions WHERE id = p_target_session_id AND user_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'invalid_reference: session';
  END IF;
  v_mode := CASE v_status WHEN 'active' THEN 'supplement_active' WHEN 'completed' THEN 'supplement_saved' END;
  IF v_mode IS NULL THEN
    RAISE EXCEPTION 'session_state';
  END IF;
  UPDATE public.scorecard_imports
    SET import_mode = v_mode, target_session_id = p_target_session_id, updated_at = now()
    WHERE id = v_imp.id;
  RETURN jsonb_build_object('import_id', v_imp.id, 'import_mode', v_mode, 'target_session_id', p_target_session_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.result_import_expire_own_stale()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := public.scorecard_import_assert_allowed();
  v_hours integer;
  v_expired integer;
  v_panels integer;
BEGIN
  SELECT pending_retention_hours INTO v_hours FROM public.scorecard_import_settings WHERE id = true;
  WITH stale AS (
    UPDATE public.scorecard_imports i
      SET status = 'failed', failure_reason = 'expired', updated_at = now()
      WHERE i.user_id = v_uid AND i.status = 'pending'
        AND i.updated_at < now() - make_interval(hours => coalesce(v_hours, 168))
        AND NOT EXISTS (SELECT 1 FROM public.training_sessions t
                        WHERE t.id = i.target_session_id AND t.user_id = v_uid AND t.status = 'active')
      RETURNING i.id
  )
  SELECT count(*) INTO v_expired FROM stale;

  WITH gone AS (
    DELETE FROM public.scorecard_panel_candidates WHERE user_id = v_uid AND expires_at < now() RETURNING id
  )
  SELECT count(*) INTO v_panels FROM gone;

  RETURN jsonb_build_object('expired_imports', v_expired, 'expired_panel_candidates', v_panels);
END;
$$;

CREATE OR REPLACE FUNCTION public.scorecard_import_find_duplicates(p_file_sha256 text, p_result_fingerprint text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := public.scorecard_import_assert_allowed();
  v_exact uuid;
  v_possible jsonb;
BEGIN
  SELECT i.training_session_id INTO v_exact
  FROM public.scorecard_imports i
  WHERE i.user_id = v_uid AND i.status = 'completed' AND i.file_sha256 = p_file_sha256
  LIMIT 1;

  IF v_exact IS NULL THEN
    SELECT i.training_session_id INTO v_exact
    FROM public.scorecard_source_images s
    JOIN public.scorecard_imports i ON i.id = s.import_id
    WHERE s.user_id = v_uid AND i.user_id = v_uid AND i.status = 'completed' AND s.file_sha256 = p_file_sha256
    LIMIT 1;
  END IF;

  SELECT coalesce(jsonb_agg(DISTINCT i.training_session_id), '[]'::jsonb) INTO v_possible
  FROM public.scorecard_imports i
  WHERE i.user_id = v_uid AND i.status = 'completed'
    AND p_result_fingerprint IS NOT NULL AND i.result_fingerprint = p_result_fingerprint
    AND i.training_session_id IS DISTINCT FROM v_exact;

  RETURN jsonb_build_object('exact_session_id', v_exact, 'possible_session_ids', v_possible);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.result_import_stash_panels(uuid, text, text, text, jsonb, jsonb, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.result_import_discard_panels(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.result_import_find_duplicates(uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.result_import_retarget(uuid, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.result_import_expire_own_stale() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.scorecard_import_find_duplicates(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.result_import_stash_panels(uuid, text, text, text, jsonb, jsonb, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.result_import_discard_panels(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.result_import_find_duplicates(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.result_import_retarget(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.result_import_expire_own_stale() TO authenticated;
GRANT EXECUTE ON FUNCTION public.scorecard_import_find_duplicates(text, text) TO authenticated;
