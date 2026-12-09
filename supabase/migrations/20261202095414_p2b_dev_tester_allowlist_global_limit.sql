/*
# P2-B: server-enforced DEV tester allowlist and global daily AI limit

1. New table `scorecard_import_testers`
- `user_id` uuid pk -> auth.users (cascade), `note` text, `added_at` timestamptz
- Explicitly approved users for scorecard import / AI reading while the allowlist is active.

2. New feature flag `scorecard_import_testers_only` (default ON = deny unless listed)
- ON: only users in scorecard_import_testers may import or use AI reading (DEV setting).
- OFF: every signed-in user may (only when the main flag scorecard_import is also ON).

3. Functions
- `scorecard_import_is_allowed(uuid)`: main flag AND (allowlist off OR user listed). Internal +
  service_role (edge function).
- `scorecard_import_assert_allowed()`: now raises `not_allowed` (42501) for unlisted users;
  used by every import RPC (begin, mark_failed, find_duplicates, finalize).
- `scorecard_import_access()`: returns {enabled, allowed} for the signed-in user, so the app can
  hide the entry point; the server still enforces it.
- `scorecard_analysis_reserve_user(...)`: service_role only. Atomically (one global advisory lock)
  checks access, a global count limit and a global USD limit over the last 24 h across all users,
  and the per-user limit, then reserves a usage row. Returns {allowed, id} or {allowed:false, reason}.

4. Security
- RLS on the tester table; a user can only see whether they themselves are listed. No client writes;
  testers are added by the project owner (SQL / dashboard).

5. Notes
1. The old scorecard_analysis_reserve is left in place (service_role only) and is no longer used.
2. Rejections happen before any AI call, so they cost nothing.
*/

CREATE TABLE IF NOT EXISTS public.scorecard_import_testers (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  note text CHECK (note IS NULL OR char_length(note) <= 200),
  added_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.scorecard_import_testers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.scorecard_import_testers FROM anon, authenticated;
GRANT SELECT ON public.scorecard_import_testers TO authenticated;
GRANT SELECT ON public.scorecard_import_testers TO service_role;

DROP POLICY IF EXISTS "Testers see own listing" ON public.scorecard_import_testers;
CREATE POLICY "Testers see own listing" ON public.scorecard_import_testers
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

INSERT INTO public.app_feature_flags (key, enabled) VALUES ('scorecard_import_testers_only', true)
  ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.scorecard_import_is_allowed(p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT p_user IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.app_feature_flags WHERE key = 'scorecard_import' AND enabled)
    AND (NOT EXISTS (SELECT 1 FROM public.app_feature_flags WHERE key = 'scorecard_import_testers_only' AND NOT enabled)
           IS FALSE
         OR EXISTS (SELECT 1 FROM public.scorecard_import_testers WHERE user_id = p_user));
$$;
REVOKE EXECUTE ON FUNCTION public.scorecard_import_is_allowed(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.scorecard_import_is_allowed(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.scorecard_import_assert_allowed()
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.app_feature_flags f WHERE f.key = 'scorecard_import' AND f.enabled) THEN
    RAISE EXCEPTION 'feature_disabled' USING ERRCODE = '42501';
  END IF;
  IF NOT public.scorecard_import_is_allowed(v_uid) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  RETURN v_uid;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.scorecard_import_assert_allowed() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.scorecard_import_access()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT jsonb_build_object(
    'enabled', EXISTS (SELECT 1 FROM public.app_feature_flags WHERE key = 'scorecard_import' AND enabled),
    'allowed', public.scorecard_import_is_allowed(auth.uid()));
$$;
REVOKE EXECUTE ON FUNCTION public.scorecard_import_access() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.scorecard_import_access() TO authenticated;

CREATE OR REPLACE FUNCTION public.scorecard_analysis_reserve_user(
  p_user_id uuid, p_model text, p_prompt_version text,
  p_user_limit integer, p_global_limit integer, p_global_usd numeric
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_used integer;
  v_global integer;
  v_cost numeric;
  v_id uuid;
BEGIN
  IF NOT public.scorecard_import_is_allowed(p_user_id) THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'not_allowed');
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('scorecard_analysis:global'));
  SELECT count(*), coalesce(sum(estimated_cost_usd), 0) INTO v_global, v_cost
    FROM public.scorecard_analysis_usage
    WHERE mode = 'user' AND created_at > now() - interval '24 hours';
  IF v_global >= p_global_limit THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'global_limit');
  END IF;
  IF v_cost >= p_global_usd THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'global_cost');
  END IF;
  SELECT count(*) INTO v_used FROM public.scorecard_analysis_usage
    WHERE user_id = p_user_id AND mode = 'user' AND created_at > now() - interval '24 hours';
  IF v_used >= p_user_limit THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'user_limit');
  END IF;
  INSERT INTO public.scorecard_analysis_usage (user_id, mode, model, prompt_version)
    VALUES (p_user_id, 'user', p_model, p_prompt_version) RETURNING id INTO v_id;
  RETURN jsonb_build_object('allowed', true, 'id', v_id);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.scorecard_analysis_reserve_user(uuid, text, text, integer, integer, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.scorecard_analysis_reserve_user(uuid, text, text, integer, integer, numeric) TO service_role;