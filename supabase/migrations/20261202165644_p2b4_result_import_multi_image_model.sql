/*
# P2-B.2–B.4: AI-Resultatimport – multi-image model, traceability and partial results (additive)

Plain English: one import ("samling") can now hold several private result images. Every AI reading of
an image is kept as an unchanged observation. Stored series and shots can point back to the image they
came from, keep the original shot number shown on the monitor (e.g. 21–25), and say whether the series is
fully documented or only an aggregate. Imports can create a new session or supplement an active or a saved
session. Nothing existing is dropped, renamed or retyped.

1. New tables
- `scorecard_import_settings` (single row): `max_images_per_import` (default 12), `max_total_bytes`
  (default 60 MB). Configurable limits; readable by signed-in users, changed only by the database owner.
- `scorecard_source_images`: one private original per row. `import_id` (cascade), `user_id`,
  `image_order`, `storage_path` (unique, `<uid>/<import>/image-<id>.<ext>`), `file_sha256`, `mime_type`,
  `file_size_bytes`, `original_filename`, `status` (not_analyzed | analyzing | analyzed | needs_review |
  failed | selected | processed), `crop` (manual crop metadata, the file is never changed), timestamps.
  Unique (import_id, file_sha256): the same picture cannot be added twice to one import.
- `scorecard_source_observations`: immutable AI/manual reading of one image (only the selected panel).
  `image_id`, `import_id`, `user_id`, `file_sha256` (for reuse lookup), `origin` (ai | reused | manual),
  `ai_model`, `prompt_version`, `reading_schema_version`, `reading` (≤512 KB), `panel` (selected panel
  info only, no other shooters), `usage` (tokens/cost), `created_at`.

2. New columns (all nullable or with safe defaults)
- scorecard_imports: `import_kind` (single | collection, default single), `import_mode` (new_session |
  supplement_active | supplement_saved, default new_session), `target_session_id`, `source_type`,
  `source_id`, `source_uncertain`, `completeness`, `selected_panel`.
- training_sessions: `result_completeness` (null = manual/legacy), `inner_hits_complete` (default true).
- training_series: `scorecard_import_id`, `source_image_id`, `documentation` (complete | aggregate_only |
  partial_shots), `shot_count_known` (default true).
- training_shots: `original_shot_number` (1–999), `source_image_id`.

3. Security
- RLS on both new tables, owner-only SELECT; no client INSERT/UPDATE/DELETE grants (writes go through
  SECURITY DEFINER functions in the next migration). Settings: SELECT for authenticated.
- Storage: new INSERT policy lets the owner upload exactly the path of an own source image whose import
  is still pending. Existing read/delete policies (own folder) already cover the new paths.

4. Cleanup
- AFTER DELETE trigger on source images enqueues their file (cascades from import/session/account delete).
- `scorecard_cleanup_claim` now (a) treats paths still used by a source image of a pending/completed
  import as referenced, (b) also counts source-image paths when detecting orphans, (c) accepts both
  `original.<ext>` and `image-<uuid>.<ext>` paths. Same limits (own folder, ≤50, 1 h grace).

5. Notes
1. Existing imports and sessions are untouched; legacy single-image import keeps working.
2. No historical migration drift is repaired.
*/

CREATE TABLE IF NOT EXISTS public.scorecard_import_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  max_images_per_import integer NOT NULL DEFAULT 12 CHECK (max_images_per_import BETWEEN 1 AND 50),
  max_total_bytes bigint NOT NULL DEFAULT 62914560 CHECK (max_total_bytes BETWEEN 1048576 AND 524288000),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.scorecard_import_settings (id) VALUES (true) ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.scorecard_import_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.scorecard_import_settings FROM anon, authenticated;
GRANT SELECT ON public.scorecard_import_settings TO authenticated;
DROP POLICY IF EXISTS "Signed-in users read import settings" ON public.scorecard_import_settings;
CREATE POLICY "Signed-in users read import settings" ON public.scorecard_import_settings
  FOR SELECT TO authenticated USING (true);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='scorecard_imports' AND column_name='import_kind') THEN
    ALTER TABLE public.scorecard_imports ADD COLUMN import_kind text NOT NULL DEFAULT 'single' CHECK (import_kind IN ('single', 'collection'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='scorecard_imports' AND column_name='import_mode') THEN
    ALTER TABLE public.scorecard_imports ADD COLUMN import_mode text NOT NULL DEFAULT 'new_session' CHECK (import_mode IN ('new_session', 'supplement_active', 'supplement_saved'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='scorecard_imports' AND column_name='target_session_id') THEN
    ALTER TABLE public.scorecard_imports ADD COLUMN target_session_id uuid REFERENCES public.training_sessions(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='scorecard_imports' AND column_name='source_type') THEN
    ALTER TABLE public.scorecard_imports ADD COLUMN source_type text CHECK (source_type IN ('scorecard', 'monitor', 'live', 'unknown'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='scorecard_imports' AND column_name='source_id') THEN
    ALTER TABLE public.scorecard_imports ADD COLUMN source_id text CHECK (source_id IN ('megalink_scorecard', 'kongsberg_scorecard', 'megalink_monitor', 'kongsberg_monitor', 'megalink_live', 'kongsberg_w5_live', 'unknown', 'mixed'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='scorecard_imports' AND column_name='source_uncertain') THEN
    ALTER TABLE public.scorecard_imports ADD COLUMN source_uncertain boolean;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='scorecard_imports' AND column_name='completeness') THEN
    ALTER TABLE public.scorecard_imports ADD COLUMN completeness text CHECK (completeness IN ('complete', 'partial', 'in_progress', 'aggregates_only', 'partial_shots', 'unknown'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='scorecard_imports' AND column_name='selected_panel') THEN
    ALTER TABLE public.scorecard_imports ADD COLUMN selected_panel jsonb;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='training_sessions' AND column_name='result_completeness') THEN
    ALTER TABLE public.training_sessions ADD COLUMN result_completeness text CHECK (result_completeness IN ('complete', 'partial', 'in_progress', 'aggregates_only', 'partial_shots', 'unknown'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='training_sessions' AND column_name='inner_hits_complete') THEN
    ALTER TABLE public.training_sessions ADD COLUMN inner_hits_complete boolean NOT NULL DEFAULT true;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS scorecard_imports_target_session ON public.scorecard_imports (target_session_id);

CREATE TABLE IF NOT EXISTS public.scorecard_source_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  import_id uuid NOT NULL REFERENCES public.scorecard_imports(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  image_order integer NOT NULL CHECK (image_order BETWEEN 1 AND 50),
  storage_path text NOT NULL UNIQUE,
  file_sha256 text NOT NULL CHECK (file_sha256 ~ '^[0-9a-f]{64}$'),
  mime_type text NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  file_size_bytes integer NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 26214400),
  original_filename text NOT NULL CHECK (char_length(original_filename) BETWEEN 1 AND 255),
  status text NOT NULL DEFAULT 'not_analyzed' CHECK (status IN ('not_analyzed', 'analyzing', 'analyzed', 'needs_review', 'failed', 'selected', 'processed')),
  crop jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT scorecard_source_images_import_sha UNIQUE (import_id, file_sha256)
);
CREATE INDEX IF NOT EXISTS scorecard_source_images_import ON public.scorecard_source_images (import_id, image_order);
CREATE INDEX IF NOT EXISTS scorecard_source_images_user_sha ON public.scorecard_source_images (user_id, file_sha256);

CREATE TABLE IF NOT EXISTS public.scorecard_source_observations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  image_id uuid NOT NULL REFERENCES public.scorecard_source_images(id) ON DELETE CASCADE,
  import_id uuid NOT NULL REFERENCES public.scorecard_imports(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  file_sha256 text NOT NULL CHECK (file_sha256 ~ '^[0-9a-f]{64}$'),
  origin text NOT NULL CHECK (origin IN ('ai', 'reused', 'manual')),
  ai_model text,
  prompt_version text,
  reading_schema_version integer,
  reading jsonb NOT NULL CHECK (jsonb_typeof(reading) = 'object' AND octet_length(reading::text) <= 524288),
  panel jsonb,
  usage jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS scorecard_source_observations_image ON public.scorecard_source_observations (image_id, created_at);
CREATE INDEX IF NOT EXISTS scorecard_source_observations_reuse ON public.scorecard_source_observations (user_id, file_sha256, prompt_version);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='training_series' AND column_name='scorecard_import_id') THEN
    ALTER TABLE public.training_series ADD COLUMN scorecard_import_id uuid REFERENCES public.scorecard_imports(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='training_series' AND column_name='source_image_id') THEN
    ALTER TABLE public.training_series ADD COLUMN source_image_id uuid REFERENCES public.scorecard_source_images(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='training_series' AND column_name='documentation') THEN
    ALTER TABLE public.training_series ADD COLUMN documentation text CHECK (documentation IN ('complete', 'aggregate_only', 'partial_shots'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='training_series' AND column_name='shot_count_known') THEN
    ALTER TABLE public.training_series ADD COLUMN shot_count_known boolean NOT NULL DEFAULT true;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='training_shots' AND column_name='original_shot_number') THEN
    ALTER TABLE public.training_shots ADD COLUMN original_shot_number integer CHECK (original_shot_number BETWEEN 1 AND 999);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='training_shots' AND column_name='source_image_id') THEN
    ALTER TABLE public.training_shots ADD COLUMN source_image_id uuid REFERENCES public.scorecard_source_images(id) ON DELETE SET NULL;
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS training_series_scorecard_import ON public.training_series (scorecard_import_id);

ALTER TABLE public.scorecard_source_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scorecard_source_observations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.scorecard_source_images FROM anon, authenticated;
REVOKE ALL ON public.scorecard_source_observations FROM anon, authenticated;
GRANT SELECT ON public.scorecard_source_images TO authenticated;
GRANT SELECT ON public.scorecard_source_observations TO authenticated;

DROP POLICY IF EXISTS "Owners read own source images" ON public.scorecard_source_images;
CREATE POLICY "Owners read own source images" ON public.scorecard_source_images
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Owners read own source observations" ON public.scorecard_source_observations;
CREATE POLICY "Owners read own source observations" ON public.scorecard_source_observations
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Scorecard originals: owner upload for pending source image" ON storage.objects;
CREATE POLICY "Scorecard originals: owner upload for pending source image" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (
    bucket_id = 'scorecard-originals'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND EXISTS (
      SELECT 1 FROM public.scorecard_source_images s
      JOIN public.scorecard_imports i ON i.id = s.import_id
      WHERE s.user_id = auth.uid() AND i.user_id = auth.uid() AND i.status = 'pending'
        AND s.storage_path = storage.objects.name
    )
  );

CREATE OR REPLACE FUNCTION public.scorecard_source_images_cleanup_on_delete()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM public.scorecard_cleanup_enqueue(OLD.user_id, OLD.import_id, OLD.storage_path, 'import_deleted');
  RETURN OLD;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.scorecard_source_images_cleanup_on_delete() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS scorecard_source_images_cleanup_on_delete ON public.scorecard_source_images;
CREATE TRIGGER scorecard_source_images_cleanup_on_delete AFTER DELETE ON public.scorecard_source_images
  FOR EACH ROW EXECUTE FUNCTION public.scorecard_source_images_cleanup_on_delete();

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
      AND (EXISTS (SELECT 1 FROM public.scorecard_imports i
                   WHERE i.storage_path = c.storage_path AND i.status IN ('pending', 'completed'))
        OR EXISTS (SELECT 1 FROM public.scorecard_source_images s
                   JOIN public.scorecard_imports i ON i.id = s.import_id
                   WHERE s.storage_path = c.storage_path AND i.status IN ('pending', 'completed')));

  INSERT INTO public.scorecard_original_cleanup (user_id, storage_path, reason)
  SELECT v_uid, o.name, 'orphan'
    FROM storage.objects o
    WHERE o.bucket_id = 'scorecard-originals'
      AND (storage.foldername(o.name))[1] = v_uid::text
      AND o.created_at < now() - interval '1 hour'
      AND NOT EXISTS (SELECT 1 FROM public.scorecard_imports i WHERE i.storage_path = o.name)
      AND NOT EXISTS (SELECT 1 FROM public.scorecard_source_images s WHERE s.storage_path = o.name)
    LIMIT 50
  ON CONFLICT (storage_path) DO NOTHING;

  WITH picked AS (
    SELECT id FROM public.scorecard_original_cleanup
      WHERE user_id = v_uid AND status = 'pending' AND attempts < 5
        AND storage_path ~ ('^' || v_uid::text || '/[0-9a-f-]{36}/(original|image-[0-9a-f-]{36})\.[a-z]{3,4}$')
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
