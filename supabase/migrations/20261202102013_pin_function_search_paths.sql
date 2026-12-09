/*
# Pin the lookup path on trigger and helper routines

1. Security changes
- Nine routines ran with a mutable `search_path`, which lets objects in another
  schema shadow the tables and functions they reference. Each one now has a fixed
  `search_path = public, pg_temp`.
- Routines affected: update_updated_at_column, handle_new_user, handle_new_user_setup,
  update_click_tables_updated_at, update_weapons_updated_at,
  update_weapon_barrels_updated_at, update_weapon_shot_logs_updated_at,
  update_match_sub_holds_updated_at.
  (has_active_license was pinned in a separate migration.)

2. Important notes
1. Behaviour is unchanged; only name resolution is pinned.
2. Applied with a dynamic loop so the statement is safe to re-run and skips
   routines that do not exist.
*/

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'update_updated_at_column',
        'handle_new_user',
        'handle_new_user_setup',
        'update_click_tables_updated_at',
        'update_weapons_updated_at',
        'update_weapon_barrels_updated_at',
        'update_weapon_shot_logs_updated_at',
        'update_match_sub_holds_updated_at'
      )
  LOOP
    EXECUTE format('ALTER FUNCTION %s SET search_path = public, pg_temp', r.sig);
  END LOOP;
END $$;
