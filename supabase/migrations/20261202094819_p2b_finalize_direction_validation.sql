/*
# P2-B: controlled validation of shot direction in scorecard_import_finalize

1. Changes
- Patches only the shot section of public.scorecard_import_finalize (rest of the function unchanged):
  - direction must be null or one of C,N,NE,E,SE,S,SW,W,NW, else `invalid_payload: direction`
  - direction_uncertain must be a JSON boolean when present, else `invalid_payload: direction_uncertain`
  - missing/null direction_uncertain: false when no direction, TRUE when a direction is given
    (an unknown certainty is never stored as certain)
  - direction null + direction_uncertain true is stored as false (there is no direction to qualify)
  - position_source must be null, card or user, else `invalid_payload: position_source`
2. Security
- Unchanged: SECURITY DEFINER, pinned search_path, existing EXECUTE grants (CREATE OR REPLACE keeps them).
3. Notes
1. The function runs in one transaction; any validation error rolls back the whole save.
2. The patch rewrites the current definition text and fails loudly if the expected text is not found,
   so it never silently applies to an unexpected version.
*/

DO $mig$
DECLARE
  d text := pg_get_functiondef('public.scorecard_import_finalize(uuid,jsonb)'::regprocedure);
  old_assign text := $o$v_direction := nullif(v_shot->>'direction', '');$o$;
  new_assign text := $n$v_direction := nullif(v_shot->>'direction', '');
      IF v_direction IS NOT NULL AND v_direction NOT IN ('C', 'N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW') THEN
        RAISE EXCEPTION 'invalid_payload: direction';
      END IF;
      IF coalesce(jsonb_typeof(v_shot->'direction_uncertain'), 'null') NOT IN ('null', 'boolean') THEN
        RAISE EXCEPTION 'invalid_payload: direction_uncertain';
      END IF;
      IF nullif(v_shot->>'position_source', '') IS NOT NULL AND v_shot->>'position_source' NOT IN ('card', 'user') THEN
        RAISE EXCEPTION 'invalid_payload: position_source';
      END IF;$n$;
  old_value text := $o$(v_shot->>'direction_uncertain') = 'true',$o$;
  new_value text := $n$CASE WHEN jsonb_typeof(v_shot->'direction_uncertain') = 'boolean'
          THEN v_direction IS NOT NULL AND (v_shot->'direction_uncertain')::boolean
          ELSE v_direction IS NOT NULL END,$n$;
BEGIN
  IF position('invalid_payload: direction_uncertain' in d) > 0 THEN
    RETURN;
  END IF;
  IF position(old_assign in d) = 0 OR position(old_value in d) = 0 THEN
    RAISE EXCEPTION 'finalize definition not as expected; patch not applied';
  END IF;
  d := replace(replace(d, old_assign, new_assign), old_value, new_value);
  EXECUTE d;
END
$mig$;