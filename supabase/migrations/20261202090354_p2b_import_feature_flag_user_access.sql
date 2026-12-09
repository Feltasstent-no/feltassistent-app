/*
# P2-B: Server feature flag and ordinary-user access to scorecard import

## Plain-English summary
Scorecard import was admin only. Signed-in users may now import their own scorecards,
but only while the server flag "scorecard_import" is switched on. The flag lives in the
database and can only be changed by the service role (dashboard / server), never by the app.
New databases start with the flag OFF.

## 1. New table
- app_feature_flags
  - key (text, primary key)
  - enabled (boolean, default false)
  - updated_at (timestamptz)
  Readable by signed-in users (so the app can hide the entry point); no client writes.

## 2. New table
- scorecard_analysis_usage: one row per AI reading started by the edge function
  (user_id, mode admin|user, model, prompt_version, created_at, estimated_cost_usd).
  Used for the per-user daily limit. Written only by the service role; users may read their own rows.

## 3. Functions
- scorecard_import_assert_allowed(): signed in AND flag enabled, else raises
  not_authenticated / feature_disabled. Not callable by clients directly.
- scorecard_import_find_duplicates / begin / mark_failed / finalize: re-created unchanged
  except that they call scorecard_import_assert_allowed() instead of the admin check.
  Ownership is still always auth.uid(); every validation is kept.
- scorecard_analysis_reserve(user, mode, model, prompt, limit): service role only. Atomically
  counts the user's readings in the last 24 hours and records a new one if under the limit.
- scorecard_import_assert_admin() is kept (no DROP) but is no longer used by the import functions.

## 4. Security
- RLS on both new tables; GRANT SELECT only. EXECUTE on the new functions revoked from PUBLIC, anon
  and authenticated (reserve: granted to service_role only).
*/

CREATE TABLE IF NOT EXISTS public.app_feature_flags (
  key text PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.app_feature_flags ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_feature_flags FROM anon, authenticated;
GRANT SELECT ON public.app_feature_flags TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.app_feature_flags TO service_role;

DROP POLICY IF EXISTS "Signed-in users can read feature flags" ON public.app_feature_flags;
CREATE POLICY "Signed-in users can read feature flags"
  ON public.app_feature_flags FOR SELECT TO authenticated USING (true);

INSERT INTO public.app_feature_flags (key, enabled) VALUES ('scorecard_import', false)
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.scorecard_analysis_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  mode text NOT NULL CHECK (mode IN ('admin', 'user')),
  model text NOT NULL,
  prompt_version text NOT NULL,
  estimated_cost_usd numeric,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS scorecard_analysis_usage_user_time_idx
  ON public.scorecard_analysis_usage (user_id, created_at DESC);
ALTER TABLE public.scorecard_analysis_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.scorecard_analysis_usage FROM anon, authenticated;
GRANT SELECT ON public.scorecard_analysis_usage TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.scorecard_analysis_usage TO service_role;

DROP POLICY IF EXISTS "Users can read own analysis usage" ON public.scorecard_analysis_usage;
CREATE POLICY "Users can read own analysis usage"
  ON public.scorecard_analysis_usage FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.scorecard_import_assert_allowed()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.app_feature_flags f WHERE f.key = 'scorecard_import' AND f.enabled) THEN
    RAISE EXCEPTION 'feature_disabled' USING ERRCODE = '42501';
  END IF;
  RETURN v_uid;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.scorecard_import_assert_allowed() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.scorecard_analysis_reserve(
  p_user_id uuid, p_mode text, p_model text, p_prompt_version text, p_daily_limit integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_used integer;
  v_id uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('scorecard_analysis:' || p_user_id::text));
  SELECT count(*) INTO v_used FROM public.scorecard_analysis_usage u
   WHERE u.user_id = p_user_id AND u.mode = p_mode AND u.created_at > now() - interval '24 hours';
  IF v_used >= p_daily_limit THEN
    RETURN jsonb_build_object('allowed', false, 'used', v_used, 'limit', p_daily_limit);
  END IF;
  INSERT INTO public.scorecard_analysis_usage (user_id, mode, model, prompt_version)
  VALUES (p_user_id, p_mode, p_model, p_prompt_version) RETURNING id INTO v_id;
  RETURN jsonb_build_object('allowed', true, 'id', v_id, 'used', v_used + 1, 'limit', p_daily_limit);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.scorecard_analysis_reserve(uuid, text, text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.scorecard_analysis_reserve(uuid, text, text, text, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.scorecard_import_find_duplicates(p_file_sha256 text, p_result_fingerprint text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := public.scorecard_import_assert_allowed();
  v_exact uuid;
  v_possible jsonb;
BEGIN
  SELECT i.training_session_id INTO v_exact
  FROM public.scorecard_imports i
  WHERE i.user_id = v_uid AND i.status = 'completed' AND i.file_sha256 = p_file_sha256
  LIMIT 1;

  SELECT coalesce(jsonb_agg(DISTINCT i.training_session_id), '[]'::jsonb) INTO v_possible
  FROM public.scorecard_imports i
  WHERE i.user_id = v_uid AND i.status = 'completed'
    AND p_result_fingerprint IS NOT NULL AND i.result_fingerprint = p_result_fingerprint
    AND i.training_session_id IS DISTINCT FROM v_exact;

  RETURN jsonb_build_object('exact_session_id', v_exact, 'possible_session_ids', v_possible);
END;
$$;

CREATE OR REPLACE FUNCTION public.scorecard_import_begin(
  p_idempotency_key uuid,
  p_file_sha256 text,
  p_original_filename text,
  p_mime_type text,
  p_file_size_bytes integer,
  p_source_system text,
  p_ai_model text,
  p_prompt_version text,
  p_reading_schema_version integer,
  p_original_reading jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := public.scorecard_import_assert_allowed();
  v_row public.scorecard_imports%ROWTYPE;
  v_dup uuid;
  v_ext text;
BEGIN
  IF p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'invalid_payload: idempotency_key';
  END IF;

  SELECT * INTO v_row FROM public.scorecard_imports
  WHERE user_id = v_uid AND idempotency_key = p_idempotency_key
  FOR UPDATE;

  IF FOUND THEN
    IF v_row.file_sha256 <> p_file_sha256 THEN
      RAISE EXCEPTION 'idempotency_conflict';
    END IF;
    IF v_row.status = 'failed' THEN
      UPDATE public.scorecard_imports
      SET status = 'pending', failure_reason = NULL, updated_at = now()
      WHERE id = v_row.id
      RETURNING * INTO v_row;
    END IF;
    RETURN jsonb_build_object('import_id', v_row.id, 'status', v_row.status,
      'storage_path', v_row.storage_path, 'training_session_id', v_row.training_session_id);
  END IF;

  IF p_original_reading IS NULL OR jsonb_typeof(p_original_reading) <> 'object'
     OR octet_length(p_original_reading::text) > 524288 THEN
    RAISE EXCEPTION 'invalid_payload: original_reading';
  END IF;

  SELECT i.training_session_id INTO v_dup
  FROM public.scorecard_imports i
  WHERE i.user_id = v_uid AND i.status = 'completed' AND i.file_sha256 = p_file_sha256
  LIMIT 1;
  IF FOUND THEN
    RETURN jsonb_build_object('status', 'duplicate_file', 'training_session_id', v_dup);
  END IF;

  v_ext := CASE p_mime_type WHEN 'image/jpeg' THEN 'jpg' WHEN 'image/png' THEN 'png' WHEN 'image/webp' THEN 'webp' END;
  IF v_ext IS NULL THEN
    RAISE EXCEPTION 'invalid_payload: mime_type';
  END IF;

  INSERT INTO public.scorecard_imports (
    user_id, status, source_system, original_filename, mime_type, file_size_bytes, file_sha256,
    ai_model, prompt_version, reading_schema_version, original_reading, idempotency_key
  ) VALUES (
    v_uid, 'pending', coalesce(p_source_system, 'unknown'), left(coalesce(nullif(btrim(p_original_filename), ''), 'gravlapp'), 255),
    p_mime_type, p_file_size_bytes, p_file_sha256,
    left(p_ai_model, 100), left(p_prompt_version, 50), p_reading_schema_version, p_original_reading, p_idempotency_key
  ) RETURNING * INTO v_row;

  UPDATE public.scorecard_imports
  SET storage_path = v_uid::text || '/' || v_row.id::text || '/original.' || v_ext
  WHERE id = v_row.id
  RETURNING * INTO v_row;

  RETURN jsonb_build_object('import_id', v_row.id, 'status', v_row.status,
    'storage_path', v_row.storage_path, 'training_session_id', NULL);
END;
$$;

CREATE OR REPLACE FUNCTION public.scorecard_import_mark_failed(p_import_id uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := public.scorecard_import_assert_allowed();
BEGIN
  UPDATE public.scorecard_imports
  SET status = 'failed',
      failure_reason = CASE WHEN p_reason IN ('upload_failed', 'finalize_failed', 'cancelled') THEN p_reason ELSE 'other' END,
      updated_at = now()
  WHERE id = p_import_id AND user_id = v_uid AND status = 'pending';
END;
$$;

CREATE OR REPLACE FUNCTION public.scorecard_import_finalize(p_import_id uuid, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := public.scorecard_import_assert_allowed();
  v_imp public.scorecard_imports%ROWTYPE;
  v_sess jsonb;
  v_type text;
  v_title text;
  v_date date;
  v_weapon uuid;
  v_distance integer;
  v_session_id uuid;
  v_series jsonb;
  v_shots jsonb;
  v_shot jsonb;
  v_series_id uuid;
  v_order integer := 0;
  v_role text;
  v_n integer;
  v_shot_count integer;
  v_rep_score integer;
  v_rep_inner integer;
  v_sum integer;
  v_inner integer;
  v_dec_sum numeric;
  v_all_dec boolean;
  v_has_invalid boolean;
  v_expected integer;
  v_status text;
  v_score integer;
  v_dec numeric;
  v_is_inner boolean;
  v_notation text;
  v_direction text;
  v_main_shots integer := 0;
  v_main_score integer := 0;
  v_main_inner integer := 0;
  v_max integer;
BEGIN
  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' OR octet_length(p_payload::text) > 1048576 THEN
    RAISE EXCEPTION 'invalid_payload: size';
  END IF;

  SELECT * INTO v_imp FROM public.scorecard_imports
  WHERE id = p_import_id AND user_id = v_uid
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'import_not_found';
  END IF;
  IF v_imp.status = 'completed' THEN
    RETURN jsonb_build_object('status', 'completed', 'training_session_id', v_imp.training_session_id);
  END IF;
  IF v_imp.status <> 'pending' THEN
    RAISE EXCEPTION 'import_not_pending';
  END IF;

  IF (p_payload->>'confirmed') IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'not_confirmed';
  END IF;
  IF (p_payload->>'schema_version') IS DISTINCT FROM '1' THEN
    RAISE EXCEPTION 'invalid_payload: schema_version';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'scorecard-originals' AND o.name = v_imp.storage_path) THEN
    RAISE EXCEPTION 'file_missing';
  END IF;
  IF (p_payload->>'shot_logging') IS DISTINCT FROM 'not_requested' THEN
    RAISE EXCEPTION 'invalid_payload: shot_logging';
  END IF;

  v_sess := p_payload->'session';
  IF v_sess IS NULL OR jsonb_typeof(v_sess) <> 'object' THEN
    RAISE EXCEPTION 'invalid_payload: session';
  END IF;
  v_type := v_sess->>'session_type';
  IF v_type IS NULL OR v_type NOT IN ('training', 'range_match') THEN
    RAISE EXCEPTION 'invalid_payload: session_type';
  END IF;
  v_title := btrim(coalesce(v_sess->>'title', ''));
  IF char_length(v_title) < 1 OR char_length(v_title) > 200 THEN
    RAISE EXCEPTION 'invalid_payload: title';
  END IF;
  IF coalesce(v_sess->>'session_date', '') !~ '^\d{4}-\d{2}-\d{2}$' THEN
    RAISE EXCEPTION 'invalid_payload: session_date';
  END IF;
  v_date := (v_sess->>'session_date')::date;
  IF nullif(v_sess->>'weapon_id', '') IS NOT NULL THEN
    IF (v_sess->>'weapon_id') !~ '^[0-9a-fA-F-]{36}$' THEN
      RAISE EXCEPTION 'invalid_payload: weapon_id';
    END IF;
    v_weapon := (v_sess->>'weapon_id')::uuid;
    IF NOT EXISTS (SELECT 1 FROM public.weapons w WHERE w.id = v_weapon AND w.user_id = v_uid) THEN
      RAISE EXCEPTION 'invalid_reference: weapon';
    END IF;
  END IF;
  IF nullif(v_sess->>'distance_m', '') IS NOT NULL THEN
    IF (v_sess->>'distance_m') !~ '^\d{1,4}$' THEN
      RAISE EXCEPTION 'invalid_payload: distance_m';
    END IF;
    v_distance := (v_sess->>'distance_m')::integer;
  END IF;

  IF jsonb_typeof(p_payload->'series') IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_payload->'series') < 1 OR jsonb_array_length(p_payload->'series') > 40 THEN
    RAISE EXCEPTION 'invalid_payload: series';
  END IF;

  INSERT INTO public.training_sessions (
    user_id, title, session_date, session_type, status, location, class_code, weapon_id, notes, completed_at
  ) VALUES (
    v_uid, v_title, v_date, v_type, 'completed',
    left(nullif(btrim(coalesce(v_sess->>'location', '')), ''), 200),
    left(nullif(btrim(coalesce(v_sess->>'class_code', '')), ''), 50),
    v_weapon,
    left(nullif(btrim(coalesce(v_sess->>'notes', '')), ''), 2000),
    now()
  ) RETURNING id INTO v_session_id;

  FOR v_series IN SELECT value FROM jsonb_array_elements(p_payload->'series') LOOP
    v_role := v_series->>'role';
    IF v_role IS NULL OR v_role NOT IN ('sighter', 'program', 'omgang', 'extra', 'unclassified') THEN
      RAISE EXCEPTION 'invalid_payload: series_role';
    END IF;
    v_shots := coalesce(v_series->'shots', '[]'::jsonb);
    IF jsonb_typeof(v_shots) <> 'array' OR jsonb_array_length(v_shots) > 100 THEN
      RAISE EXCEPTION 'invalid_payload: shots';
    END IF;
    v_n := jsonb_array_length(v_shots);
    IF coalesce(v_series->>'shot_count', '') !~ '^\d{1,3}$' THEN
      RAISE EXCEPTION 'invalid_payload: shot_count';
    END IF;
    v_shot_count := (v_series->>'shot_count')::integer;
    v_rep_score := CASE WHEN coalesce(v_series->>'score', '') ~ '^\d{1,4}$' THEN (v_series->>'score')::integer END;
    v_rep_inner := CASE WHEN coalesce(v_series->>'inner_hits', '') ~ '^\d{1,3}$' THEN (v_series->>'inner_hits')::integer END;
    IF v_n > 0 AND v_shot_count <> v_n THEN
      RAISE EXCEPTION 'invalid_payload: shot_count_mismatch';
    END IF;
    IF v_n = 0 THEN
      IF v_shot_count < 1 OR v_rep_score IS NULL OR v_rep_score > v_shot_count * 10
         OR coalesce(v_rep_inner, 0) > v_shot_count THEN
        RAISE EXCEPTION 'invalid_payload: aggregate_series';
      END IF;
    END IF;

    INSERT INTO public.training_series (
      session_id, user_id, order_index, shot_count, score, inner_hits, distance_m,
      series_role, original_label, program_series_ref, completed, completed_at
    ) VALUES (
      v_session_id, v_uid, v_order, v_shot_count, v_rep_score, v_rep_inner, v_distance,
      v_role, left(v_series->>'original_label', 100), left(v_series->>'program_series_ref', 100), true, now()
    ) RETURNING id INTO v_series_id;

    v_sum := 0; v_inner := 0; v_dec_sum := 0; v_all_dec := v_n > 0; v_has_invalid := false; v_expected := 1;
    FOR v_shot IN SELECT value FROM jsonb_array_elements(v_shots) LOOP
      IF (v_shot->>'shot_number') IS DISTINCT FROM v_expected::text THEN
        RAISE EXCEPTION 'invalid_payload: shot_number';
      END IF;
      v_notation := btrim(coalesce(v_shot->>'original_notation', ''));
      IF char_length(v_notation) < 1 OR char_length(v_notation) > 16 THEN
        RAISE EXCEPTION 'invalid_payload: notation';
      END IF;
      v_status := v_shot->>'value_status';
      v_score := CASE WHEN coalesce(v_shot->>'score', '') ~ '^\d{1,2}$' THEN (v_shot->>'score')::integer END;
      v_dec := CASE WHEN coalesce(v_shot->>'decimal_score', '') ~ '^\d{1,2}(\.\d)?$' THEN (v_shot->>'decimal_score')::numeric END;
      v_is_inner := (v_shot->>'is_inner_ten') = 'true';
      v_direction := nullif(v_shot->>'direction', '');
      IF v_status IS NULL OR v_status NOT IN ('valid', 'miss', 'invalid') THEN
        RAISE EXCEPTION 'invalid_payload: value_status';
      END IF;
      IF v_status = 'invalid' THEN
        v_has_invalid := true;
      END IF;

      INSERT INTO public.training_shots (
        training_series_id, shot_number, original_notation, value_status, score, decimal_score,
        is_inner_ten, direction, direction_uncertain, position, position_source, source_type
      ) VALUES (
        v_series_id, v_expected, v_notation, v_status, v_score, v_dec,
        v_is_inner, v_direction, (v_shot->>'direction_uncertain') = 'true',
        left(nullif(v_shot->>'position', ''), 30), nullif(v_shot->>'position_source', ''),
        CASE WHEN v_imp.ai_model IS NULL THEN 'scorecard_manual' ELSE 'scorecard_ai' END
      );

      v_sum := v_sum + coalesce(v_score, 0);
      IF v_is_inner THEN
        v_inner := v_inner + 1;
      END IF;
      IF v_dec IS NULL THEN
        v_all_dec := false;
      ELSE
        v_dec_sum := v_dec_sum + v_dec;
      END IF;
      v_expected := v_expected + 1;
    END LOOP;

    IF v_n > 0 THEN
      IF v_has_invalid AND v_role IN ('program', 'omgang', 'extra') THEN
        RAISE EXCEPTION 'invalid_payload: invalid_shot_in_counting_series';
      END IF;
      IF v_rep_score IS DISTINCT FROM v_sum OR coalesce(v_rep_inner, 0) <> v_inner THEN
        RAISE EXCEPTION 'invalid_payload: series_sum_mismatch';
      END IF;
      UPDATE public.training_series
      SET decimal_score = CASE WHEN v_all_dec THEN v_dec_sum END
      WHERE id = v_series_id;
    END IF;

    IF v_role IN ('program', 'omgang') THEN
      v_main_shots := v_main_shots + v_shot_count;
      v_main_score := v_main_score + coalesce(v_rep_score, 0);
      v_main_inner := v_main_inner + coalesce(v_rep_inner, 0);
    END IF;
    v_order := v_order + 1;
  END LOOP;

  IF v_main_shots = 0 THEN
    RAISE EXCEPTION 'invalid_payload: no_counting_series';
  END IF;
  IF (p_payload->'totals'->>'main_score') IS DISTINCT FROM v_main_score::text
     OR (p_payload->'totals'->>'main_inner') IS DISTINCT FROM v_main_inner::text
     OR (p_payload->'totals'->>'main_shots') IS DISTINCT FROM v_main_shots::text THEN
    RAISE EXCEPTION 'invalid_payload: totals_mismatch';
  END IF;

  v_max := v_main_shots * 10;
  UPDATE public.training_sessions
  SET total_shots = v_main_shots,
      total_score = v_main_score,
      total_inner_hits = v_main_inner,
      max_score_possible = CASE WHEN v_type = 'range_match' THEN v_max END,
      score_percentage = CASE WHEN v_type = 'range_match' THEN round(v_main_score::numeric * 100 / v_max, 2) END
  WHERE id = v_session_id;

  UPDATE public.scorecard_imports
  SET status = 'completed',
      training_session_id = v_session_id,
      confirmed_result = p_payload->'confirmed_result',
      classification = p_payload->'classification',
      program_id = left(p_payload->'program'->>'id', 100),
      rule_version = left(p_payload->'program'->>'rule_version', 10),
      rule_revision = CASE WHEN coalesce(p_payload->'program'->>'rule_revision', '') ~ '^\d{1,3}$' THEN (p_payload->'program'->>'rule_revision')::integer END,
      program_snapshot = p_payload->'program'->'snapshot',
      result_fingerprint = left(p_payload->>'result_fingerprint', 128),
      failure_reason = NULL,
      confirmed_at = now(),
      updated_at = now()
  WHERE id = v_imp.id;

  RETURN jsonb_build_object('status', 'completed', 'training_session_id', v_session_id);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.scorecard_import_find_duplicates(text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.scorecard_import_begin(uuid, text, text, text, integer, text, text, text, integer, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.scorecard_import_mark_failed(uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.scorecard_import_finalize(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.scorecard_import_find_duplicates(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.scorecard_import_begin(uuid, text, text, text, integer, text, text, text, integer, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.scorecard_import_mark_failed(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.scorecard_import_finalize(uuid, jsonb) TO authenticated;
