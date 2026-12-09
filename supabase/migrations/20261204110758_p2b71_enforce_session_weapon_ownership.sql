/*
# Enforce weapon and barrel ownership on training sessions (P2-B.7.1)

1. Purpose
- The database itself now rejects linking a training session or range match to a weapon owned by
  another user, or to a barrel that does not belong to the chosen weapon of the same user.
- Sessions without a weapon (weapon_id NULL, barrel_id NULL) remain allowed.

2. Changes
- New trigger function `public.training_sessions_enforce_weapon_owner()` (SECURITY DEFINER, fixed search_path).
- New trigger `training_sessions_enforce_weapon_owner` BEFORE INSERT OR UPDATE OF user_id, weapon_id, barrel_id
  on `public.training_sessions`.
- No tables, columns, policies or existing data are changed.

3. Rules
- weapon_id set (on insert, or changed on update, or owner changed): the weapon must exist and belong to the session owner.
- barrel_id set (on insert, or barrel/weapon/owner changed to a non-null weapon): the barrel must belong to the
  session's weapon, and that weapon must belong to the session owner. A barrel without a weapon is rejected.
- When an existing weapon is deleted, the existing ON DELETE SET NULL cascade still works: clearing weapon_id
  never triggers a barrel check for an unchanged barrel.

4. Security
- EXECUTE revoked from PUBLIC, anon and authenticated; the function only runs as a trigger.
- Violations raise SQLSTATE 23514 (check_violation), so the whole statement is rolled back; no partial rows remain.

5. Data check before migration
- 38 sessions checked read-only: 0 foreign weapons, 0 foreign barrels, 0 barrels on another weapon,
  0 barrels without weapon. No data correction needed.
*/

CREATE OR REPLACE FUNCTION public.training_sessions_enforce_weapon_owner()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_is_insert boolean := TG_OP = 'INSERT';
  v_owner_changed boolean := NOT v_is_insert AND NEW.user_id IS DISTINCT FROM OLD.user_id;
  v_weapon_changed boolean := NOT v_is_insert AND NEW.weapon_id IS DISTINCT FROM OLD.weapon_id;
  v_barrel_changed boolean := NOT v_is_insert AND NEW.barrel_id IS DISTINCT FROM OLD.barrel_id;
BEGIN
  IF NEW.weapon_id IS NOT NULL AND (v_is_insert OR v_weapon_changed OR v_owner_changed) THEN
    IF NOT EXISTS (SELECT 1 FROM public.weapons w WHERE w.id = NEW.weapon_id AND w.user_id = NEW.user_id) THEN
      RAISE EXCEPTION 'invalid_reference: weapon' USING ERRCODE = '23514';
    END IF;
  END IF;

  IF NEW.barrel_id IS NOT NULL
     AND (v_is_insert OR v_barrel_changed OR v_owner_changed OR (v_weapon_changed AND NEW.weapon_id IS NOT NULL)) THEN
    IF NEW.weapon_id IS NULL OR NOT EXISTS (
      SELECT 1
      FROM public.weapon_barrels b
      JOIN public.weapons w ON w.id = b.weapon_id
      WHERE b.id = NEW.barrel_id AND b.weapon_id = NEW.weapon_id AND w.user_id = NEW.user_id
    ) THEN
      RAISE EXCEPTION 'invalid_reference: barrel' USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.training_sessions_enforce_weapon_owner() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS training_sessions_enforce_weapon_owner ON public.training_sessions;
CREATE TRIGGER training_sessions_enforce_weapon_owner
  BEFORE INSERT OR UPDATE OF user_id, weapon_id, barrel_id ON public.training_sessions
  FOR EACH ROW EXECUTE FUNCTION public.training_sessions_enforce_weapon_owner();
