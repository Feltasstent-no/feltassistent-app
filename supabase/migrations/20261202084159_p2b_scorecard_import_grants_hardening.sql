/*
# P2-B: tighten table privileges for scorecard import tables

1. Why
- The project's default privileges gave `anon` and `authenticated` ALL privileges
  (INSERT, UPDATE, TRUNCATE, REFERENCES, TRIGGER) on newly created tables.
- TRUNCATE is not subject to row level security, so it must never be granted to client roles.

2. Changes
- `scorecard_imports`, `training_shots`: revoke everything from `anon` and `authenticated`,
  then grant only SELECT and DELETE to `authenticated` (RLS keeps both owner-scoped).
- All writes keep going through the SECURITY DEFINER import functions.

3. Notes
- No data is changed. Existing tables are not touched by this migration.
- Safe to re-run.
*/

REVOKE ALL ON TABLE public.scorecard_imports FROM anon, authenticated;
REVOKE ALL ON TABLE public.training_shots FROM anon, authenticated;
GRANT SELECT, DELETE ON TABLE public.scorecard_imports TO authenticated;
GRANT SELECT, DELETE ON TABLE public.training_shots TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.scorecard_imports TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.training_shots TO service_role;