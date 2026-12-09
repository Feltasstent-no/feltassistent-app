/*
# Restrict the licence status lookup function

1. Security changes
- `has_active_license(p_user_id uuid, p_product_key text)` is SECURITY DEFINER and
  accepted any user id from any caller, including unauthenticated ones, turning it
  into an oracle for whether a given account is paying, trialing or demo.
- The function now answers only for the calling user, or for any user when the
  caller is a member of `app_admins`; otherwise it returns false.
- A fixed `search_path` is set.
- EXECUTE is revoked from PUBLIC and `anon` and granted to `authenticated` and
  `service_role`.

2. Important notes
1. The function signature and return type are unchanged.
2. No application code calls this function today, so no behaviour is lost.
*/

CREATE OR REPLACE FUNCTION public.has_active_license(p_user_id uuid, p_product_key text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN false
    WHEN auth.uid() <> p_user_id
      AND NOT EXISTS (SELECT 1 FROM app_admins a WHERE a.user_id = auth.uid())
      THEN false
    WHEN EXISTS (SELECT 1 FROM profiles p WHERE p.id = p_user_id AND p.is_demo) THEN true
    ELSE EXISTS (
      SELECT 1
      FROM licenses l
      JOIN products pr ON pr.id = l.product_id
      WHERE l.user_id = p_user_id
        AND pr.product_key = p_product_key
        AND l.status IN ('active', 'trialing')
        AND l.current_period_end > now()
    )
  END;
$$;

REVOKE EXECUTE ON FUNCTION public.has_active_license(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_active_license(uuid, text) TO authenticated, service_role;
