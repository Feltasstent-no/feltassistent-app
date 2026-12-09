/*
# P2-B security: remove TRUNCATE from client roles

## Plain-English summary
The browser roles (anon = not signed in, authenticated = signed in) could empty whole
application tables with TRUNCATE. TRUNCATE ignores row level security, so any visitor
holding the public key could in principle wipe every user's data. The app never uses
TRUNCATE. This migration removes that right and stops new tables from getting it.

## 1. Changes
- REVOKE TRUNCATE on every table in schema public from anon and authenticated.
- Default privileges: new tables created in public by postgres (and, where the migration
  role is allowed to, by supabase_admin) no longer grant TRUNCATE to anon/authenticated.

## 2. Not changed
- No data is touched; no TRUNCATE is executed.
- SELECT/INSERT/UPDATE/DELETE grants, RLS policies, functions and the service_role are unchanged.
- System schemas (auth, storage, realtime, vault, ...) are not touched; client roles hold no
  TRUNCATE there.
- REFERENCES and TRIGGER grants (also unused by the app) are left for a separate review.

## 3. Notes
Idempotent: revoking a privilege that is not held is a no-op.
*/

DO $$
DECLARE
  t record;
BEGIN
  FOR t IN
    SELECT c.relname
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
  LOOP
    EXECUTE format('REVOKE TRUNCATE ON TABLE public.%I FROM anon, authenticated', t.relname);
  END LOOP;
END $$;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE TRUNCATE ON TABLES FROM anon, authenticated;

DO $$
BEGIN
  EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public REVOKE TRUNCATE ON TABLES FROM anon, authenticated';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'default privileges for supabase_admin not changed (insufficient privilege)';
END $$;
