/*
# P2-B: Scorecard import data model (additive)

## Plain-English summary
Adds storage for scorecards (gravlapper) that an admin imports with AI reading.
An import becomes an ordinary training session or range match (training_sessions),
with its series in training_series and, when available, every single shot in the
new training_shots table. Nothing existing is changed or removed; manual sessions
keep working exactly as before because every new column is optional.

## 1. New tables
### scorecard_imports (one row per import attempt)
- id, user_id (owner, defaults to the signed-in user)
- training_session_id (set when the import is completed; deleting the session deletes the import row)
- status: pending | completed | failed
- source_system: megalink | kongsberg | unknown
- original_filename, mime_type (jpeg/png/webp), file_size_bytes, file_sha256, storage_path (private bucket)
- ai_model, prompt_version, reading_schema_version
- original_reading (the AI reading exactly as returned; immutable, enforced by trigger)
- confirmed_result, classification (the user-confirmed result and programme/class choice)
- program_id, rule_version, rule_revision, program_snapshot (frozen copy of the programme at import time)
- result_fingerprint (deterministic identity of the result, used to warn about possible duplicates)
- idempotency_key (unique per user; repeated requests return the same import)
- shot_logging_status (always 'not_requested' in P2-B: no ammo/shot-counter updates)
- failure_reason, imported_at, confirmed_at, created_at, updated_at
### training_shots (child of training_series)
- shot_number (unique per series), original_notation (as printed), value_status (valid | miss | invalid)
- score (0-10, null when invalid), decimal_score (null when not printed), is_inner_ten (from notation marker only)
- direction (coarse arrow, nullable), direction_uncertain, position, position_source
- source_type: scorecard_ai | scorecard_manual | electronic. No coordinates are stored.

## 2. Modified tables
- training_series: new nullable columns series_role, original_label, program_series_ref, decimal_score.
  Existing rows keep null values and are unaffected.

## 3. Security
- RLS enabled on both new tables. Owners can SELECT and DELETE their own rows (shots via the parent series).
- No INSERT/UPDATE privileges for clients: all writes go through SECURITY DEFINER functions
  (separate migration) that validate input and take the owner from auth.uid().
- Private bucket scorecard-originals (not public, 25 MB, jpeg/png/webp). Objects live under
  {user_id}/{import_id}/; users can read/upload/delete only inside their own folder, uploads only
  for their own pending import, and no UPDATE policy exists so an original is never overwritten.

## 4. Important notes
1. Purely additive: no DROP, no data change, no type change.
2. Idempotent: safe to re-run.
3. Storage and database are not one transaction; see status handling in the import functions.
*/

CREATE TABLE IF NOT EXISTS public.scorecard_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  training_session_id uuid REFERENCES public.training_sessions(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'failed')),
  source_system text NOT NULL DEFAULT 'unknown' CHECK (source_system IN ('megalink', 'kongsberg', 'unknown')),
  original_filename text NOT NULL CHECK (char_length(original_filename) BETWEEN 1 AND 255),
  mime_type text NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  file_size_bytes integer NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 26214400),
  file_sha256 text NOT NULL CHECK (file_sha256 ~ '^[0-9a-f]{64}$'),
  storage_path text,
  ai_model text,
  prompt_version text,
  reading_schema_version integer,
  original_reading jsonb NOT NULL,
  confirmed_result jsonb,
  classification jsonb,
  program_id text,
  rule_version text,
  rule_revision integer,
  program_snapshot jsonb,
  result_fingerprint text,
  idempotency_key uuid NOT NULL,
  shot_logging_status text NOT NULL DEFAULT 'not_requested' CHECK (shot_logging_status IN ('not_requested')),
  failure_reason text,
  imported_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT scorecard_imports_completed_has_session CHECK (status <> 'completed' OR training_session_id IS NOT NULL),
  CONSTRAINT scorecard_imports_user_idem_key UNIQUE (user_id, idempotency_key)
);

CREATE UNIQUE INDEX IF NOT EXISTS scorecard_imports_user_sha_completed
  ON public.scorecard_imports (user_id, file_sha256) WHERE status = 'completed';
CREATE INDEX IF NOT EXISTS scorecard_imports_user_fingerprint
  ON public.scorecard_imports (user_id, result_fingerprint);
CREATE INDEX IF NOT EXISTS scorecard_imports_session
  ON public.scorecard_imports (training_session_id);

CREATE OR REPLACE FUNCTION public.scorecard_imports_guard_original()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.original_reading IS DISTINCT FROM OLD.original_reading
     OR NEW.file_sha256 IS DISTINCT FROM OLD.file_sha256
     OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'original_reading_immutable';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.scorecard_imports_guard_original() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS scorecard_imports_guard_original ON public.scorecard_imports;
CREATE TRIGGER scorecard_imports_guard_original
  BEFORE UPDATE ON public.scorecard_imports
  FOR EACH ROW EXECUTE FUNCTION public.scorecard_imports_guard_original();

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'training_series' AND column_name = 'series_role') THEN
    ALTER TABLE public.training_series ADD COLUMN series_role text
      CHECK (series_role IN ('sighter', 'program', 'omgang', 'extra', 'unclassified'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'training_series' AND column_name = 'original_label') THEN
    ALTER TABLE public.training_series ADD COLUMN original_label text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'training_series' AND column_name = 'program_series_ref') THEN
    ALTER TABLE public.training_series ADD COLUMN program_series_ref text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'training_series' AND column_name = 'decimal_score') THEN
    ALTER TABLE public.training_series ADD COLUMN decimal_score numeric(6,1);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.training_shots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  training_series_id uuid NOT NULL REFERENCES public.training_series(id) ON DELETE CASCADE,
  shot_number integer NOT NULL CHECK (shot_number BETWEEN 1 AND 200),
  original_notation text NOT NULL CHECK (char_length(original_notation) BETWEEN 1 AND 16),
  value_status text NOT NULL CHECK (value_status IN ('valid', 'miss', 'invalid')),
  score integer CHECK (score BETWEEN 0 AND 10),
  decimal_score numeric(3,1) CHECK (decimal_score >= 0 AND decimal_score < 11),
  is_inner_ten boolean NOT NULL DEFAULT false,
  direction text CHECK (direction IN ('C', 'N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW')),
  direction_uncertain boolean NOT NULL DEFAULT false,
  position text,
  position_source text CHECK (position_source IN ('card', 'user')),
  source_type text NOT NULL CHECK (source_type IN ('scorecard_ai', 'scorecard_manual', 'electronic')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT training_shots_series_number UNIQUE (training_series_id, shot_number),
  CONSTRAINT training_shots_status_score CHECK (
    (value_status = 'valid' AND score IS NOT NULL)
    OR (value_status = 'miss' AND score = 0 AND NOT is_inner_ten)
    OR (value_status = 'invalid' AND score IS NULL AND decimal_score IS NULL AND NOT is_inner_ten)
  ),
  CONSTRAINT training_shots_inner_is_ten CHECK (NOT is_inner_ten OR score = 10),
  CONSTRAINT training_shots_decimal_matches CHECK (decimal_score IS NULL OR (decimal_score >= score AND decimal_score < score + 1))
);

ALTER TABLE public.scorecard_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.training_shots ENABLE ROW LEVEL SECURITY;

GRANT SELECT, DELETE ON public.scorecard_imports TO authenticated;
GRANT SELECT, DELETE ON public.training_shots TO authenticated;

DROP POLICY IF EXISTS "Owners read own scorecard imports" ON public.scorecard_imports;
CREATE POLICY "Owners read own scorecard imports" ON public.scorecard_imports
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Owners delete own scorecard imports" ON public.scorecard_imports;
CREATE POLICY "Owners delete own scorecard imports" ON public.scorecard_imports
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Owners read own training shots" ON public.training_shots;
CREATE POLICY "Owners read own training shots" ON public.training_shots
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.training_series s WHERE s.id = training_shots.training_series_id AND s.user_id = auth.uid())
  );

DROP POLICY IF EXISTS "Owners delete own training shots" ON public.training_shots;
CREATE POLICY "Owners delete own training shots" ON public.training_shots
  FOR DELETE TO authenticated USING (
    EXISTS (SELECT 1 FROM public.training_series s WHERE s.id = training_shots.training_series_id AND s.user_id = auth.uid())
  );

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('scorecard-originals', 'scorecard-originals', false, 26214400, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Scorecard originals: owner read" ON storage.objects;
CREATE POLICY "Scorecard originals: owner read" ON storage.objects
  FOR SELECT TO authenticated USING (
    bucket_id = 'scorecard-originals' AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Scorecard originals: owner upload for pending import" ON storage.objects;
CREATE POLICY "Scorecard originals: owner upload for pending import" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (
    bucket_id = 'scorecard-originals'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND EXISTS (
      SELECT 1 FROM public.scorecard_imports i
      WHERE i.user_id = auth.uid() AND i.status = 'pending' AND i.storage_path = storage.objects.name
    )
  );

DROP POLICY IF EXISTS "Scorecard originals: owner delete" ON storage.objects;
CREATE POLICY "Scorecard originals: owner delete" ON storage.objects
  FOR DELETE TO authenticated USING (
    bucket_id = 'scorecard-originals' AND (storage.foldername(name))[1] = auth.uid()::text
  );
