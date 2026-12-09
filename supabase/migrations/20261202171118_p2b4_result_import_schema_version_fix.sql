/*
# P2-B.4 fix: reading schema version is an integer column

1. Changes
- `result_import_record_observation`: the text parameter p_reading_schema_version is converted to an
  integer (NULL when it is not a 1-3 digit number) before it is stored in
  scorecard_source_observations.reading_schema_version (integer).
- `scorecard_import_finalize`: the local variable holding the observation schema version is declared
  as integer so it can be written to scorecard_imports.reading_schema_version (integer). The function
  body is otherwise unchanged; the declaration is patched in place from the current definition.

2. Security
- Unchanged: SECURITY DEFINER, search_path pinned, EXECUTE for authenticated only.
*/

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
    CASE WHEN p_reading_schema_version ~ '^\d{1,3}$' THEN p_reading_schema_version::integer END, p_reading, p_panel, p_usage
  ) RETURNING id INTO v_id;

  UPDATE public.scorecard_source_images
    SET status = CASE WHEN coalesce(p_needs_review, false) THEN 'needs_review' ELSE 'analyzed' END, updated_at = now()
    WHERE id = v_img.id;
  RETURN jsonb_build_object('observation_id', v_id);
END;
$$;

DO $$
DECLARE
  v_def text;
BEGIN
  v_def := pg_get_functiondef('public.scorecard_import_finalize(uuid, jsonb)'::regprocedure);
  IF position('v_obs_schema text;' in v_def) > 0 THEN
    EXECUTE replace(v_def, 'v_obs_schema text;', 'v_obs_schema integer;');
  END IF;
END $$;

REVOKE EXECUTE ON FUNCTION public.result_import_record_observation(uuid, text, text, text, text, jsonb, jsonb, jsonb, boolean) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.scorecard_import_finalize(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.result_import_record_observation(uuid, text, text, text, text, jsonb, jsonb, jsonb, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.scorecard_import_finalize(uuid, jsonb) TO authenticated;
