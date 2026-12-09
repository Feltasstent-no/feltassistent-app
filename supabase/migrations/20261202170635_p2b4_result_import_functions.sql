/*
# P2-B.4: AI-Resultatimport – functions for multi-image collections, supplements and partial results

1. New functions (SECURITY DEFINER, authenticated only, every call goes through
   scorecard_import_assert_allowed: signed in + feature flag + DEV allowlist)
- `result_import_open(key, mode, target)`: creates or returns a pending collection import.
  Modes: new_session | supplement_active (own active session) | supplement_saved (own completed
  session). Same key with another mode/target -> idempotency_conflict. For supplements an existing
  pending collection for the same session is returned (recovery after reload / other device).
- `result_import_add_image(import, sha, filename, mime, size)`: registers one source image and returns
  its private storage path `<uid>/<import>/image-<id>.<ext>`. Enforces the configurable limits in
  scorecard_import_settings (image count, total bytes). Same sha in the same import -> same row.
- `result_import_remove_image(image)`: removes an image from a pending collection (cleanup is enqueued).
- `result_import_set_image_status(image, status)`: client may set analyzing/failed/needs_review/not_analyzed.
- `result_import_record_observation(...)`: stores one immutable reading of one image
  (origin ai | reused | manual). Only the chosen panel is stored.
- `result_import_set_crop(image, crop)`: stores manual crop metadata (fractions 0..1); the file is never changed.

2. Replaced functions
- `scorecard_imports_cleanup_on_status`: failed imports now also enqueue all their source images;
  a retry (failed -> pending/completed) cancels those jobs again.
- `scorecard_import_finalize`: schema_version '1' keeps the legacy behaviour (single image, new
  session). schema_version '2' adds:
  - collection imports (all registered images must exist in storage),
  - supplement of an own active or saved session (row lock, appended series, no new session),
  - duplicate protection: an image already used in a completed import is rejected (duplicate_image),
  - partial results: aggregate-only series, unknown shot count (shot_count 0 + shot_count_known false),
    series with only some individual shots (documentation partial_shots), unknown inner tens (NULL,
    never 0),
  - original shot numbers (1..999) stored separately from the internal order 1..n,
  - series -> source image traceability, source type/id, completeness and chosen panel on the import.

3. Security
- No table grants change. All writes go through these functions with owner checks (auth.uid()).
- EXECUTE revoked from PUBLIC and anon; granted to authenticated.

4. Notes
1. Totals for supplements are recomputed from counting series only (role NULL/program/omgang).
   Active sessions keep their timer/status untouched; totals are set when the session is completed.
2. Max score / percentage are only set when every counting shot count is known.
*/

CREATE OR REPLACE FUNCTION public.result_import_open(p_idempotency_key uuid, p_mode text, p_target_session_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := public.scorecard_import_assert_allowed();
  v_imp public.scorecard_imports%ROWTYPE;
  v_status text;
BEGIN
  IF p_idempotency_key IS NULL OR p_mode IS NULL OR p_mode NOT IN ('new_session', 'supplement_active', 'supplement_saved') THEN
    RAISE EXCEPTION 'invalid_payload: mode';
  END IF;
  IF p_mode = 'new_session' AND p_target_session_id IS NOT NULL THEN
    RAISE EXCEPTION 'invalid_payload: target';
  END IF;
  IF p_mode <> 'new_session' THEN
    SELECT status INTO v_status FROM public.training_sessions WHERE id = p_target_session_id AND user_id = v_uid;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'invalid_reference: session';
    END IF;
    IF (p_mode = 'supplement_active' AND v_status <> 'active') OR (p_mode = 'supplement_saved' AND v_status <> 'completed') THEN
      RAISE EXCEPTION 'session_state';
    END IF;
  END IF;

  SELECT * INTO v_imp FROM public.scorecard_imports WHERE user_id = v_uid AND idempotency_key = p_idempotency_key;
  IF FOUND THEN
    IF v_imp.import_kind <> 'collection' OR v_imp.import_mode <> p_mode OR v_imp.target_session_id IS DISTINCT FROM p_target_session_id THEN
      RAISE EXCEPTION 'idempotency_conflict';
    END IF;
  ELSIF p_mode <> 'new_session' THEN
    SELECT * INTO v_imp FROM public.scorecard_imports
      WHERE user_id = v_uid AND import_kind = 'collection' AND status = 'pending'
        AND import_mode = p_mode AND target_session_id = p_target_session_id
      ORDER BY created_at DESC LIMIT 1;
  END IF;

  IF v_imp.id IS NULL THEN
    INSERT INTO public.scorecard_imports (
      user_id, status, source_system, original_filename, mime_type, file_size_bytes, file_sha256,
      storage_path, original_reading, idempotency_key, import_kind, import_mode, target_session_id
    ) VALUES (
      v_uid, 'pending', 'unknown', 'resultatbilder', 'image/jpeg', 1,
      encode(sha256(convert_to('collection:' || p_idempotency_key::text, 'UTF8')), 'hex'),
      NULL, '{}'::jsonb, p_idempotency_key, 'collection', p_mode, p_target_session_id
    ) RETURNING * INTO v_imp;
  END IF;

  RETURN jsonb_build_object('import_id', v_imp.id, 'status', v_imp.status, 'import_mode', v_imp.import_mode,
    'target_session_id', v_imp.target_session_id, 'training_session_id', v_imp.training_session_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.result_import_add_image(
  p_import_id uuid, p_file_sha256 text, p_original_filename text, p_mime_type text, p_file_size_bytes integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := public.scorecard_import_assert_allowed();
  v_imp public.scorecard_imports%ROWTYPE;
  v_img public.scorecard_source_images%ROWTYPE;
  v_max_images integer;
  v_max_bytes bigint;
  v_count integer;
  v_bytes bigint;
  v_last integer;
  v_id uuid := gen_random_uuid();
  v_name text;
BEGIN
  SELECT * INTO v_imp FROM public.scorecard_imports WHERE id = p_import_id AND user_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'import_not_found';
  END IF;
  IF v_imp.status <> 'pending' OR v_imp.import_kind <> 'collection' THEN
    RAISE EXCEPTION 'import_not_pending';
  END IF;
  IF p_file_sha256 IS NULL OR p_file_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid_payload: sha256';
  END IF;
  IF p_mime_type IS NULL OR p_mime_type NOT IN ('image/jpeg', 'image/png', 'image/webp') THEN
    RAISE EXCEPTION 'invalid_payload: mime_type';
  END IF;
  IF p_file_size_bytes IS NULL OR p_file_size_bytes < 1 OR p_file_size_bytes > 26214400 THEN
    RAISE EXCEPTION 'invalid_payload: file_size';
  END IF;

  SELECT * INTO v_img FROM public.scorecard_source_images WHERE import_id = v_imp.id AND file_sha256 = p_file_sha256;
  IF FOUND THEN
    RETURN jsonb_build_object('image_id', v_img.id, 'storage_path', v_img.storage_path, 'image_order', v_img.image_order, 'status', v_img.status, 'existing', true);
  END IF;

  SELECT max_images_per_import, max_total_bytes INTO v_max_images, v_max_bytes
    FROM public.scorecard_import_settings WHERE id = true;
  v_max_images := coalesce(v_max_images, 12);
  v_max_bytes := coalesce(v_max_bytes, 62914560);
  SELECT count(*), coalesce(sum(file_size_bytes), 0), coalesce(max(image_order), 0)
    INTO v_count, v_bytes, v_last FROM public.scorecard_source_images WHERE import_id = v_imp.id;
  IF v_count >= v_max_images OR v_last >= 50 THEN
    RAISE EXCEPTION 'limit_images';
  END IF;
  IF v_bytes + p_file_size_bytes > v_max_bytes THEN
    RAISE EXCEPTION 'limit_bytes';
  END IF;

  v_name := left(nullif(btrim(regexp_replace(coalesce(p_original_filename, ''), '[[:cntrl:]]', '', 'g')), ''), 255);
  INSERT INTO public.scorecard_source_images (
    id, import_id, user_id, image_order, storage_path, file_sha256, mime_type, file_size_bytes, original_filename
  ) VALUES (
    v_id, v_imp.id, v_uid, v_last + 1,
    v_uid::text || '/' || v_imp.id::text || '/image-' || v_id::text || '.' ||
      CASE p_mime_type WHEN 'image/png' THEN 'png' WHEN 'image/webp' THEN 'webp' ELSE 'jpg' END,
    p_file_sha256, p_mime_type, p_file_size_bytes, coalesce(v_name, 'resultatbilde')
  ) RETURNING * INTO v_img;

  UPDATE public.scorecard_imports SET updated_at = now() WHERE id = v_imp.id;
  RETURN jsonb_build_object('image_id', v_img.id, 'storage_path', v_img.storage_path, 'image_order', v_img.image_order, 'status', v_img.status, 'existing', false);
END;
$$;

CREATE OR REPLACE FUNCTION public.result_import_remove_image(p_image_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := public.scorecard_import_assert_allowed();
  v_import uuid;
BEGIN
  SELECT i.id INTO v_import FROM public.scorecard_source_images s
    JOIN public.scorecard_imports i ON i.id = s.import_id
    WHERE s.id = p_image_id AND s.user_id = v_uid AND i.user_id = v_uid AND i.status = 'pending'
    FOR UPDATE OF i;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  DELETE FROM public.scorecard_source_images WHERE id = p_image_id;
  UPDATE public.scorecard_imports SET updated_at = now() WHERE id = v_import;
END;
$$;

CREATE OR REPLACE FUNCTION public.result_import_set_image_status(p_image_id uuid, p_status text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := public.scorecard_import_assert_allowed();
BEGIN
  IF p_status IS NULL OR p_status NOT IN ('analyzing', 'failed', 'needs_review', 'not_analyzed') THEN
    RAISE EXCEPTION 'invalid_payload: status';
  END IF;
  UPDATE public.scorecard_source_images s SET status = p_status, updated_at = now()
    FROM public.scorecard_imports i
    WHERE s.id = p_image_id AND s.user_id = v_uid AND i.id = s.import_id AND i.user_id = v_uid AND i.status = 'pending';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'import_not_pending';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.result_import_record_observation(
  p_image_id uuid, p_origin text, p_ai_model text, p_prompt_version text, p_reading_schema_version text,
  p_reading jsonb, p_panel jsonb, p_usage jsonb, p_needs_review boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := public.scorecard_import_assert_allowed();
  v_img public.scorecard_source_images%ROWTYPE;
  v_id uuid;
BEGIN
  IF p_origin IS NULL OR p_origin NOT IN ('ai', 'reused', 'manual') THEN
    RAISE EXCEPTION 'invalid_payload: origin';
  END IF;
  IF p_reading IS NULL OR jsonb_typeof(p_reading) <> 'object' OR octet_length(p_reading::text) > 524288 THEN
    RAISE EXCEPTION 'invalid_payload: reading';
  END IF;
  IF p_panel IS NOT NULL AND (jsonb_typeof(p_panel) <> 'object' OR octet_length(p_panel::text) > 8192) THEN
    RAISE EXCEPTION 'invalid_payload: panel';
  END IF;
  IF p_usage IS NOT NULL AND (jsonb_typeof(p_usage) <> 'object' OR octet_length(p_usage::text) > 4096) THEN
    RAISE EXCEPTION 'invalid_payload: usage';
  END IF;

  SELECT s.* INTO v_img FROM public.scorecard_source_images s
    JOIN public.scorecard_imports i ON i.id = s.import_id
    WHERE s.id = p_image_id AND s.user_id = v_uid AND i.user_id = v_uid AND i.status = 'pending'
    FOR UPDATE OF s;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'import_not_pending';
  END IF;

  INSERT INTO public.scorecard_source_observations (
    image_id, import_id, user_id, file_sha256, origin, ai_model, prompt_version, reading_schema_version, reading, panel, usage
  ) VALUES (
    v_img.id, v_img.import_id, v_uid, v_img.file_sha256, p_origin, left(p_ai_model, 100), left(p_prompt_version, 20),
    left(p_reading_schema_version, 10), p_reading, p_panel, p_usage
  ) RETURNING id INTO v_id;

  UPDATE public.scorecard_source_images
    SET status = CASE WHEN coalesce(p_needs_review, false) THEN 'needs_review' ELSE 'analyzed' END, updated_at = now()
    WHERE id = v_img.id;
  RETURN jsonb_build_object('observation_id', v_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.result_import_set_crop(p_image_id uuid, p_crop jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := public.scorecard_import_assert_allowed();
  v_x numeric; v_y numeric; v_w numeric; v_h numeric;
BEGIN
  IF p_crop IS NOT NULL THEN
    IF jsonb_typeof(p_crop) <> 'object'
      OR jsonb_typeof(p_crop->'x') IS DISTINCT FROM 'number' OR jsonb_typeof(p_crop->'y') IS DISTINCT FROM 'number'
      OR jsonb_typeof(p_crop->'width') IS DISTINCT FROM 'number' OR jsonb_typeof(p_crop->'height') IS DISTINCT FROM 'number' THEN
      RAISE EXCEPTION 'invalid_payload: crop';
    END IF;
    v_x := (p_crop->>'x')::numeric; v_y := (p_crop->>'y')::numeric;
    v_w := (p_crop->>'width')::numeric; v_h := (p_crop->>'height')::numeric;
    IF v_x < 0 OR v_y < 0 OR v_w <= 0 OR v_h <= 0 OR v_x + v_w > 1.0001 OR v_y + v_h > 1.0001 THEN
      RAISE EXCEPTION 'invalid_payload: crop';
    END IF;
  END IF;
  UPDATE public.scorecard_source_images s
    SET crop = CASE WHEN p_crop IS NULL THEN NULL
                    ELSE jsonb_build_object('x', v_x, 'y', v_y, 'width', v_w, 'height', v_h) END,
        updated_at = now()
    FROM public.scorecard_imports i
    WHERE s.id = p_image_id AND s.user_id = v_uid AND i.id = s.import_id AND i.user_id = v_uid
      AND i.status IN ('pending', 'completed');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'image_not_found';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.scorecard_imports_cleanup_on_status()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_path text;
  v_reason text;
BEGIN
  IF NEW.status = 'failed' AND OLD.status IS DISTINCT FROM 'failed' THEN
    v_reason := CASE WHEN NEW.failure_reason = 'cancelled' THEN 'import_cancelled' ELSE 'import_failed' END;
    PERFORM public.scorecard_cleanup_enqueue(NEW.user_id, NEW.id, NEW.storage_path, v_reason);
    FOR v_path IN SELECT storage_path FROM public.scorecard_source_images WHERE import_id = NEW.id LOOP
      PERFORM public.scorecard_cleanup_enqueue(NEW.user_id, NEW.id, v_path, v_reason);
    END LOOP;
  ELSIF NEW.status IN ('pending', 'completed') AND OLD.status = 'failed' THEN
    UPDATE public.scorecard_original_cleanup
      SET status = 'cancelled', updated_at = now()
      WHERE status = 'pending'
        AND (storage_path = NEW.storage_path
             OR storage_path IN (SELECT storage_path FROM public.scorecard_source_images WHERE import_id = NEW.id));
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.scorecard_imports_cleanup_on_status() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.scorecard_import_finalize(p_import_id uuid, p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := public.scorecard_import_assert_allowed();
  v_imp public.scorecard_imports%ROWTYPE;
  v_target public.training_sessions%ROWTYPE;
  v_version text;
  v_mode text;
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
  v_counting integer := 0;
  v_known boolean;
  v_doc text;
  v_src_image uuid;
  v_orig integer;
  v_orig_seen integer[];
  v_counts_known boolean := true;
  v_inner_complete boolean := true;
  v_completeness text;
  v_source jsonb;
  v_shot_source text;
  v_obs_model text;
  v_obs_prompt text;
  v_obs_schema text;
BEGIN
  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' OR octet_length(p_payload::text) > 1048576 THEN
    RAISE EXCEPTION 'invalid_payload: size';
  END IF;

  SELECT * INTO v_imp FROM public.scorecard_imports WHERE id = p_import_id AND user_id = v_uid FOR UPDATE;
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
  v_version := p_payload->>'schema_version';
  IF v_version IS NULL OR v_version NOT IN ('1', '2') OR (v_version = '1' AND v_imp.import_kind <> 'single') THEN
    RAISE EXCEPTION 'invalid_payload: schema_version';
  END IF;
  v_mode := v_imp.import_mode;

  IF v_imp.import_kind = 'single' THEN
    IF NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'scorecard-originals' AND o.name = v_imp.storage_path) THEN
      RAISE EXCEPTION 'file_missing';
    END IF;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM public.scorecard_source_images WHERE import_id = v_imp.id)
      OR EXISTS (SELECT 1 FROM public.scorecard_source_images s WHERE s.import_id = v_imp.id
                 AND NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'scorecard-originals' AND o.name = s.storage_path)) THEN
      RAISE EXCEPTION 'file_missing';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.scorecard_source_images s
      WHERE s.import_id = v_imp.id AND (
        EXISTS (SELECT 1 FROM public.scorecard_source_images o JOIN public.scorecard_imports oi ON oi.id = o.import_id
                WHERE o.user_id = v_uid AND o.file_sha256 = s.file_sha256 AND oi.status = 'completed' AND oi.id <> v_imp.id)
        OR EXISTS (SELECT 1 FROM public.scorecard_imports oi
                   WHERE oi.user_id = v_uid AND oi.import_kind = 'single' AND oi.status = 'completed' AND oi.file_sha256 = s.file_sha256))) THEN
      RAISE EXCEPTION 'duplicate_image';
    END IF;
  END IF;
  IF (p_payload->>'shot_logging') IS DISTINCT FROM 'not_requested' THEN
    RAISE EXCEPTION 'invalid_payload: shot_logging';
  END IF;

  v_sess := coalesce(p_payload->'session', '{}'::jsonb);
  IF jsonb_typeof(v_sess) <> 'object' THEN
    RAISE EXCEPTION 'invalid_payload: session';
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

  v_source := CASE WHEN jsonb_typeof(p_payload->'source') = 'object' THEN p_payload->'source' ELSE '{}'::jsonb END;
  v_completeness := CASE WHEN v_version = '2' AND v_source->>'completeness' IN ('complete', 'partial', 'in_progress', 'aggregates_only', 'partial_shots', 'unknown')
                         THEN v_source->>'completeness' END;

  IF v_imp.import_kind = 'collection' THEN
    SELECT ob.ai_model, ob.prompt_version, ob.reading_schema_version INTO v_obs_model, v_obs_prompt, v_obs_schema
      FROM public.scorecard_source_observations ob
      WHERE ob.import_id = v_imp.id AND ob.origin IN ('ai', 'reused')
      ORDER BY ob.created_at DESC LIMIT 1;
    v_shot_source := CASE WHEN v_obs_model IS NULL THEN 'scorecard_manual' ELSE 'scorecard_ai' END;
  ELSE
    v_shot_source := CASE WHEN v_imp.ai_model IS NULL THEN 'scorecard_manual' ELSE 'scorecard_ai' END;
  END IF;

  IF v_mode = 'new_session' THEN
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
  ELSE
    SELECT * INTO v_target FROM public.training_sessions
      WHERE id = v_imp.target_session_id AND user_id = v_uid FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'invalid_reference: session';
    END IF;
    IF v_target.status NOT IN ('active', 'completed') THEN
      RAISE EXCEPTION 'session_state';
    END IF;
    v_session_id := v_target.id;
    v_type := v_target.session_type;
    SELECT coalesce(max(order_index) + 1, 0) INTO v_order FROM public.training_series WHERE session_id = v_session_id;
  END IF;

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

    v_known := true;
    IF v_version = '2' THEN
      IF coalesce(jsonb_typeof(v_series->'shot_count_known'), 'null') NOT IN ('null', 'boolean') THEN
        RAISE EXCEPTION 'invalid_payload: shot_count_known';
      END IF;
      v_known := coalesce((v_series->'shot_count_known')::boolean, true);
    END IF;

    IF NOT v_known THEN
      IF v_n > 0 OR v_shot_count <> 0 OR v_rep_score IS NULL THEN
        RAISE EXCEPTION 'invalid_payload: aggregate_series';
      END IF;
      v_doc := 'aggregate_only';
    ELSIF v_n = 0 THEN
      IF v_shot_count < 1 OR v_rep_score IS NULL OR v_rep_score > v_shot_count * 10
        OR coalesce(v_rep_inner, 0) > v_shot_count THEN
        RAISE EXCEPTION 'invalid_payload: aggregate_series';
      END IF;
      v_doc := 'aggregate_only';
    ELSIF v_n = v_shot_count THEN
      v_doc := 'complete';
    ELSIF v_version = '2' AND v_n < v_shot_count THEN
      IF v_rep_score IS NULL OR v_rep_score > v_shot_count * 10 OR coalesce(v_rep_inner, 0) > v_shot_count THEN
        RAISE EXCEPTION 'invalid_payload: partial_series';
      END IF;
      v_doc := 'partial_shots';
    ELSE
      RAISE EXCEPTION 'invalid_payload: shot_count_mismatch';
    END IF;

    v_src_image := NULL;
    IF v_version = '2' AND nullif(v_series->>'source_image_id', '') IS NOT NULL THEN
      IF (v_series->>'source_image_id') !~ '^[0-9a-fA-F-]{36}$' THEN
        RAISE EXCEPTION 'invalid_payload: source_image_id';
      END IF;
      v_src_image := (v_series->>'source_image_id')::uuid;
      IF NOT EXISTS (SELECT 1 FROM public.scorecard_source_images WHERE id = v_src_image AND import_id = v_imp.id) THEN
        RAISE EXCEPTION 'invalid_reference: source_image';
      END IF;
    END IF;

    INSERT INTO public.training_series (
      session_id, user_id, order_index, shot_count, score, inner_hits, distance_m,
      series_role, original_label, program_series_ref, completed, completed_at,
      scorecard_import_id, source_image_id, documentation, shot_count_known
    ) VALUES (
      v_session_id, v_uid, v_order, v_shot_count, v_rep_score, v_rep_inner, v_distance,
      v_role, left(v_series->>'original_label', 100), left(v_series->>'program_series_ref', 100), true, now(),
      v_imp.id, v_src_image, v_doc, v_known
    ) RETURNING id INTO v_series_id;

    v_sum := 0; v_inner := 0; v_dec_sum := 0; v_all_dec := v_n > 0; v_has_invalid := false; v_expected := 1;
    v_orig_seen := ARRAY[]::integer[];
    FOR v_shot IN SELECT value FROM jsonb_array_elements(v_shots) LOOP
      IF (v_shot->>'shot_number') IS DISTINCT FROM v_expected::text THEN
        RAISE EXCEPTION 'invalid_payload: shot_number';
      END IF;
      v_orig := NULL;
      IF v_version = '2' AND nullif(v_shot->>'original_shot_number', '') IS NOT NULL THEN
        IF (v_shot->>'original_shot_number') !~ '^\d{1,3}$' THEN
          RAISE EXCEPTION 'invalid_payload: original_shot_number';
        END IF;
        v_orig := (v_shot->>'original_shot_number')::integer;
        IF v_orig < 1 OR v_orig = ANY (v_orig_seen) THEN
          RAISE EXCEPTION 'invalid_payload: original_shot_number';
        END IF;
        v_orig_seen := v_orig_seen || v_orig;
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
      IF v_direction IS NOT NULL AND v_direction NOT IN ('C', 'N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW') THEN
        RAISE EXCEPTION 'invalid_payload: direction';
      END IF;
      IF coalesce(jsonb_typeof(v_shot->'direction_uncertain'), 'null') NOT IN ('null', 'boolean') THEN
        RAISE EXCEPTION 'invalid_payload: direction_uncertain';
      END IF;
      IF nullif(v_shot->>'position_source', '') IS NOT NULL AND v_shot->>'position_source' NOT IN ('card', 'user') THEN
        RAISE EXCEPTION 'invalid_payload: position_source';
      END IF;
      IF v_status IS NULL OR v_status NOT IN ('valid', 'miss', 'invalid') THEN
        RAISE EXCEPTION 'invalid_payload: value_status';
      END IF;
      IF v_status = 'invalid' THEN
        v_has_invalid := true;
      END IF;

      INSERT INTO public.training_shots (
        training_series_id, shot_number, original_notation, value_status, score, decimal_score,
        is_inner_ten, direction, direction_uncertain, position, position_source, source_type,
        original_shot_number, source_image_id
      ) VALUES (
        v_series_id, v_expected, v_notation, v_status, v_score, v_dec,
        v_is_inner, v_direction, CASE WHEN jsonb_typeof(v_shot->'direction_uncertain') = 'boolean'
          THEN v_direction IS NOT NULL AND (v_shot->'direction_uncertain')::boolean
          ELSE v_direction IS NOT NULL END,
        left(nullif(v_shot->>'position', ''), 30), nullif(v_shot->>'position_source', ''),
        v_shot_source, v_orig, v_src_image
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
      IF v_doc = 'complete' THEN
        IF v_rep_score IS DISTINCT FROM v_sum OR coalesce(v_rep_inner, 0) <> v_inner THEN
          RAISE EXCEPTION 'invalid_payload: series_sum_mismatch';
        END IF;
        UPDATE public.training_series SET decimal_score = CASE WHEN v_all_dec THEN v_dec_sum END WHERE id = v_series_id;
      ELSIF v_sum > v_rep_score OR (v_rep_inner IS NOT NULL AND v_inner > v_rep_inner) THEN
        RAISE EXCEPTION 'invalid_payload: series_sum_mismatch';
      END IF;
    END IF;

    IF v_role IN ('program', 'omgang') THEN
      v_counting := v_counting + 1;
      v_main_shots := v_main_shots + v_shot_count;
      v_main_score := v_main_score + coalesce(v_rep_score, 0);
      v_main_inner := v_main_inner + coalesce(v_rep_inner, 0);
      IF NOT v_known THEN
        v_counts_known := false;
      END IF;
      IF v_rep_inner IS NULL AND v_doc <> 'complete' THEN
        v_inner_complete := false;
      END IF;
    END IF;
    v_order := v_order + 1;
  END LOOP;

  IF (v_version = '1' AND v_main_shots = 0) OR (v_version = '2' AND v_counting = 0) THEN
    RAISE EXCEPTION 'invalid_payload: no_counting_series';
  END IF;
  IF (p_payload->'totals'->>'main_score') IS DISTINCT FROM v_main_score::text
    OR (p_payload->'totals'->>'main_inner') IS DISTINCT FROM v_main_inner::text
    OR (p_payload->'totals'->>'main_shots') IS DISTINCT FROM v_main_shots::text THEN
    RAISE EXCEPTION 'invalid_payload: totals_mismatch';
  END IF;

  IF v_mode = 'new_session' THEN
    v_max := v_main_shots * 10;
    UPDATE public.training_sessions
      SET total_shots = v_main_shots,
          total_score = v_main_score,
          total_inner_hits = v_main_inner,
          max_score_possible = CASE WHEN v_type = 'range_match' AND v_counts_known AND v_max > 0 THEN v_max END,
          score_percentage = CASE WHEN v_type = 'range_match' AND v_counts_known AND v_max > 0
                                  THEN round(v_main_score::numeric * 100 / v_max, 2) END,
          result_completeness = CASE WHEN v_version = '2' THEN v_completeness END,
          inner_hits_complete = v_inner_complete
      WHERE id = v_session_id;
  ELSE
    IF v_target.status = 'completed' THEN
      SELECT coalesce(sum(shot_count), 0), coalesce(sum(score), 0), coalesce(sum(inner_hits), 0), coalesce(bool_and(shot_count_known), true)
        INTO v_main_shots, v_main_score, v_main_inner, v_counts_known
        FROM public.training_series
        WHERE session_id = v_session_id AND (series_role IS NULL OR series_role IN ('program', 'omgang'));
      v_max := v_main_shots * 10;
      UPDATE public.training_sessions
        SET total_shots = v_main_shots,
            total_score = v_main_score,
            total_inner_hits = v_main_inner,
            max_score_possible = CASE WHEN v_type = 'range_match' AND v_counts_known AND v_max > 0 THEN v_max END,
            score_percentage = CASE WHEN v_type = 'range_match' AND v_counts_known AND v_max > 0
                                    THEN round(v_main_score::numeric * 100 / v_max, 2) END
        WHERE id = v_session_id;
    END IF;
    UPDATE public.training_sessions
      SET inner_hits_complete = inner_hits_complete AND v_inner_complete,
          result_completeness = CASE WHEN v_completeness IS NOT NULL AND v_completeness <> 'complete' THEN 'partial'
                                     ELSE result_completeness END
      WHERE id = v_session_id;
  END IF;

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
        source_type = CASE WHEN v_source->>'type' IN ('scorecard', 'monitor', 'live', 'unknown') THEN v_source->>'type' END,
        source_id = CASE WHEN v_source->>'id' IN ('megalink_scorecard', 'kongsberg_scorecard', 'megalink_monitor', 'kongsberg_monitor',
                                                   'megalink_live', 'kongsberg_w5_live', 'unknown', 'mixed') THEN v_source->>'id' END,
        source_uncertain = CASE WHEN jsonb_typeof(v_source->'uncertain') = 'boolean' THEN (v_source->'uncertain')::boolean END,
        completeness = v_completeness,
        selected_panel = CASE WHEN jsonb_typeof(v_source->'panel') = 'object' AND octet_length((v_source->'panel')::text) <= 4096
                              THEN v_source->'panel' END,
        source_system = CASE WHEN v_imp.import_kind = 'collection' AND v_source->>'vendor' IN ('megalink', 'kongsberg', 'unknown')
                             THEN v_source->>'vendor' ELSE source_system END,
        ai_model = CASE WHEN v_imp.import_kind = 'collection' THEN v_obs_model ELSE ai_model END,
        prompt_version = CASE WHEN v_imp.import_kind = 'collection' THEN v_obs_prompt ELSE prompt_version END,
        reading_schema_version = CASE WHEN v_imp.import_kind = 'collection' THEN v_obs_schema ELSE reading_schema_version END,
        failure_reason = NULL,
        confirmed_at = now(),
        updated_at = now()
    WHERE id = v_imp.id;

  UPDATE public.scorecard_source_images s
    SET status = CASE WHEN EXISTS (SELECT 1 FROM public.training_series t WHERE t.scorecard_import_id = v_imp.id AND t.source_image_id = s.id)
                      THEN 'selected' ELSE 'processed' END,
        updated_at = now()
    WHERE s.import_id = v_imp.id;

  RETURN jsonb_build_object('status', 'completed', 'training_session_id', v_session_id);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.result_import_open(uuid, text, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.result_import_add_image(uuid, text, text, text, integer) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.result_import_remove_image(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.result_import_set_image_status(uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.result_import_record_observation(uuid, text, text, text, text, jsonb, jsonb, jsonb, boolean) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.result_import_set_crop(uuid, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.scorecard_import_finalize(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.result_import_open(uuid, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.result_import_add_image(uuid, text, text, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.result_import_remove_image(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.result_import_set_image_status(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.result_import_record_observation(uuid, text, text, text, text, jsonb, jsonb, jsonb, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.result_import_set_crop(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.scorecard_import_finalize(uuid, jsonb) TO authenticated;
