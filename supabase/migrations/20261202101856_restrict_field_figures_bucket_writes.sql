/*
# Restrict writes to the shared field-figures storage bucket

1. Security changes
- The bucket `field-figures` holds the shared figure images shown to all users and
  is publicly readable. Its write policies previously allowed ANY signed-in user to
  upload, overwrite or delete any object in it.
- The upload, update and delete policies are replaced with versions that require the
  caller to be a member of `app_admins`, matching the admin-only figure management
  screen that is the only place in the app which uploads these files.
- Public read access is left unchanged so figures keep rendering for everyone.

2. Important notes
1. No stored objects are modified or removed.
*/

DROP POLICY IF EXISTS "Authenticated users can upload field figures" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can update field figures" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can delete field figures" ON storage.objects;

CREATE POLICY "Admins can upload field figures"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'field-figures'
  AND EXISTS (SELECT 1 FROM public.app_admins a WHERE a.user_id = auth.uid())
);

CREATE POLICY "Admins can update field figures"
ON storage.objects FOR UPDATE
TO authenticated
USING (
  bucket_id = 'field-figures'
  AND EXISTS (SELECT 1 FROM public.app_admins a WHERE a.user_id = auth.uid())
)
WITH CHECK (
  bucket_id = 'field-figures'
  AND EXISTS (SELECT 1 FROM public.app_admins a WHERE a.user_id = auth.uid())
);

CREATE POLICY "Admins can delete field figures"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'field-figures'
  AND EXISTS (SELECT 1 FROM public.app_admins a WHERE a.user_id = auth.uid())
);
