/*
# Protect privileged profile columns (demo and disabled state)

1. Security changes
- Revoke UPDATE on `profiles.is_demo`, `profiles.is_disabled`, `profiles.disabled_at`,
  `profiles.disabled_by` from `anon` and `authenticated`. The row policy
  "Users can update own profile" previously allowed every user to write these
  columns on their own row, which let a user grant themselves demo (full access)
  status and let a deactivated user reactivate themselves.
- Re-grant UPDATE on all remaining profile columns to `authenticated` so the
  ordinary profile editing screen keeps working.
- Add two SECURITY DEFINER functions, callable only by members of `app_admins`,
  for the admin screen to change these columns:
  `admin_set_profile_demo(uuid, boolean)` and
  `admin_set_profile_disabled(uuid, boolean)`.
- EXECUTE on both is revoked from PUBLIC and `anon` and granted to `authenticated`;
  the functions themselves verify the caller is an admin and raise otherwise.

2. Important notes
1. No data is modified or removed.
2. `admin_set_profile_disabled` refuses to disable the caller's own account,
   matching the existing admin UI rule.
*/

REVOKE UPDATE ON TABLE public.profiles FROM anon;
REVOKE UPDATE ON TABLE public.profiles FROM authenticated;

GRANT UPDATE (
  full_name, phone, email, dfs_shooter_id, club_name, shooter_class, birth_year,
  avatar_url, created_at, updated_at, shooter_class_id, onboarding_completed,
  shooting_type, caliber_type, usage_intent, user_mode
) ON TABLE public.profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_profile_demo(p_user_id uuid, p_value boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM app_admins WHERE user_id = auth.uid()) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;

  UPDATE profiles
  SET is_demo = p_value,
      updated_at = now()
  WHERE id = p_user_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_profile_disabled(p_user_id uuid, p_value boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM app_admins WHERE user_id = auth.uid()) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;

  IF p_value AND p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'cannot_disable_self' USING ERRCODE = '42501';
  END IF;

  UPDATE profiles
  SET is_disabled = p_value,
      disabled_at = CASE WHEN p_value THEN now() ELSE NULL END,
      disabled_by = CASE WHEN p_value THEN auth.uid() ELSE NULL END,
      updated_at = now()
  WHERE id = p_user_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_set_profile_demo(uuid, boolean) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_set_profile_disabled(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_profile_demo(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_profile_disabled(uuid, boolean) TO authenticated;
