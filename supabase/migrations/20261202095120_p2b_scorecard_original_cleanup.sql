/*
# P2-B: traceable, idempotent cleanup of private scorecard originals

1. New table `scorecard_original_cleanup`
- `id` uuid pk; `user_id` uuid owner (no FK on purpose: an FK would make account deletion fail
  when the cascade enqueues a job for a user being deleted)
- `import_id` uuid (no FK; the import row is usually gone), `storage_path` text unique
- `reason` session_deleted | import_deleted | import_failed | import_cancelled | orphan
- `status` pending | done | cancelled | failed; `attempts`, `last_error`, timestamps

2. Triggers on `scorecard_imports`
- AFTER DELETE (also fires for session-delete and account-delete cascades): enqueue the path.
- AFTER UPDATE OF status: failed -> enqueue (import_failed / import_cancelled);
  failed -> pending (retry with same key) -> cancel the job so the retry keeps its file.

3. Functions (authenticated only, SECURITY DEFINER, own rows only)
- `scorecard_cleanup_claim(p_limit)`: re-checks every own pending job and cancels any whose path
  still belongs to a pending/completed import (never deletes a valid import's file); enqueues own
  orphan objects (no import row, older than 1 hour); returns at most 50 own pending paths matching
  `<uid>/<uuid>/original.<ext>` and counts the attempt.
- `scorecard_cleanup_complete(p_job_id, p_error)`: marks done only when the object is verifiably
  gone; otherwise records the error; after 5 attempts status = failed. Repeated calls are no-ops.

4. Security
- RLS on; owner SELECT only; no client writes. Deletion of the file itself happens through the
  Storage API with the existing owner DELETE policy (Storage and Postgres share no transaction,
  hence the job list with status and retry).

5. Safety mechanism (no mass cleanup)
1. Only the signed-in user's own folder, max 50 per run, strict path pattern.
2. Valid imports (pending/completed) are never touched; orphans need a 1-hour grace period.
3. No scheduled/global job; nothing runs for other users.
*/

CREATE TABLE IF NOT EXISTS public.scorecard_original_cleanup (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  import_id uuid,
  storage_path text NOT NULL UNIQUE,
  reason text NOT NULL CHECK (reason IN ('session_deleted', 'import_deleted', 'import_failed', 'import_cancelled', 'orphan')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'cancelled', 'failed')),
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
CREATE INDEX IF NOT EXISTS scorecard_original_cleanup_user_status_idx ON public.scorecard_original_cleanup (user_id, status);

ALTER TABLE public.scorecard_original_cleanup ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.scorecard_original_cleanup FROM anon, authenticated;
GRANT SELECT ON public.scorecard_original_cleanup TO authenticated;

DROP POLICY IF EXISTS "Owners read own cleanup jobs" ON public.scorecard_original_cleanup;
CREATE POLICY "Owners read own cleanup jobs" ON public.scorecard_original_cleanup
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.scorecard_cleanup_enqueue(p_user uuid, p_import uuid, p_path text, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF p_path IS NULL THEN
    RETURN;
  END IF;
  INSERT INTO public.scorecard_original_cleanup (user_id, import_id, storage_path, reason)
  VALUES (p_user, p_import, p_path, p_reason)
  ON CONFLICT (storage_path) DO UPDATE
    SET status = 'pending', reason = EXCLUDED.reason, attempts = 0, last_error = NULL, updated_at = now()
    WHERE scorecard_original_cleanup.status IN ('cancelled', 'failed');
END;
$$;
REVOKE EXECUTE ON FUNCTION public.scorecard_cleanup_enqueue(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.scorecard_imports_cleanup_on_delete()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM public.scorecard_cleanup_enqueue(
    OLD.user_id, OLD.id, OLD.storage_path,
    CASE WHEN OLD.training_session_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.training_sessions WHERE id = OLD.training_session_id)
      THEN 'session_deleted' ELSE 'import_deleted' END);
  RETURN OLD;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.scorecard_imports_cleanup_on_delete() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.scorecard_imports_cleanup_on_status()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.status = 'failed' AND OLD.status IS DISTINCT FROM 'failed' THEN
    PERFORM public.scorecard_cleanup_enqueue(NEW.user_id, NEW.id, NEW.storage_path,
      CASE WHEN NEW.failure_reason = 'cancelled' THEN 'import_cancelled' ELSE 'import_failed' END);
  ELSIF NEW.status IN ('pending', 'completed') AND OLD.status = 'failed' THEN
    UPDATE public.scorecard_original_cleanup
      SET status = 'cancelled', updated_at = now()
      WHERE storage_path = NEW.storage_path AND status = 'pending';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.scorecard_imports_cleanup_on_status() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS scorecard_imports_cleanup_on_delete ON public.scorecard_imports;
CREATE TRIGGER scorecard_imports_cleanup_on_delete AFTER DELETE ON public.scorecard_imports
  FOR EACH ROW EXECUTE FUNCTION public.scorecard_imports_cleanup_on_delete();
DROP TRIGGER IF EXISTS scorecard_imports_cleanup_on_status ON public.scorecard_imports;
CREATE TRIGGER scorecard_imports_cleanup_on_status AFTER UPDATE OF status ON public.scorecard_imports
  FOR EACH ROW EXECUTE FUNCTION public.scorecard_imports_cleanup_on_status();

CREATE OR REPLACE FUNCTION public.scorecard_cleanup_claim(p_limit integer DEFAULT 20)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_jobs jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;

  UPDATE public.scorecard_original_cleanup c
    SET status = 'cancelled', last_error = 'still_referenced', updated_at = now()
    WHERE c.user_id = v_uid AND c.status = 'pending'
      AND EXISTS (SELECT 1 FROM public.scorecard_imports i
                  WHERE i.storage_path = c.storage_path AND i.status IN ('pending', 'completed'));

  INSERT INTO public.scorecard_original_cleanup (user_id, storage_path, reason)
  SELECT v_uid, o.name, 'orphan'
    FROM storage.objects o
    WHERE o.bucket_id = 'scorecard-originals'
      AND (storage.foldername(o.name))[1] = v_uid::text
      AND o.created_at < now() - interval '1 hour'
      AND NOT EXISTS (SELECT 1 FROM public.scorecard_imports i WHERE i.storage_path = o.name)
    LIMIT 50
  ON CONFLICT (storage_path) DO NOTHING;

  WITH picked AS (
    SELECT id FROM public.scorecard_original_cleanup
      WHERE user_id = v_uid AND status = 'pending' AND attempts < 5
        AND storage_path ~ ('^' || v_uid::text || '/[0-9a-f-]{36}/original\.[a-z]{3,4}$')
      ORDER BY created_at
      LIMIT greatest(1, least(coalesce(p_limit, 20), 50))
  ), upd AS (
    UPDATE public.scorecard_original_cleanup c
      SET attempts = c.attempts + 1, updated_at = now()
      FROM picked WHERE c.id = picked.id
      RETURNING c.id, c.storage_path
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'storage_path', storage_path)), '[]'::jsonb)
    INTO v_jobs FROM upd;
  RETURN v_jobs;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.scorecard_cleanup_claim(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.scorecard_cleanup_claim(integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.scorecard_cleanup_complete(p_job_id uuid, p_error text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_job public.scorecard_original_cleanup;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;
  SELECT * INTO v_job FROM public.scorecard_original_cleanup
    WHERE id = p_job_id AND user_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'job_not_found';
  END IF;
  IF v_job.status <> 'pending' THEN
    RETURN v_job.status;
  END IF;
  IF p_error IS NULL AND NOT EXISTS (
    SELECT 1 FROM storage.objects WHERE bucket_id = 'scorecard-originals' AND name = v_job.storage_path) THEN
    UPDATE public.scorecard_original_cleanup
      SET status = 'done', last_error = NULL, completed_at = now(), updated_at = now() WHERE id = p_job_id;
    RETURN 'done';
  END IF;
  UPDATE public.scorecard_original_cleanup
    SET last_error = left(coalesce(p_error, 'object_still_present'), 200),
        status = CASE WHEN attempts >= 5 THEN 'failed' ELSE 'pending' END,
        updated_at = now()
    WHERE id = p_job_id
    RETURNING status INTO v_job.status;
  RETURN v_job.status;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.scorecard_cleanup_complete(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.scorecard_cleanup_complete(uuid, text) TO authenticated;