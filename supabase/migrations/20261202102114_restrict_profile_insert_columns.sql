/*
# Remove privileged profile columns from the client INSERT grant

1. Security changes
- `profiles.is_demo`, `is_disabled`, `disabled_at` and `disabled_by` were still part
  of the table-level INSERT grant held by `anon` and `authenticated`. The profile row
  is created by a signup trigger, so the client never inserts these columns.
- INSERT is now granted only on the columns the app actually writes, to both roles,
  closing the insert path to the privileged columns as well as the update path.

2. Important notes
1. No data is modified.
2. The signup trigger runs with owner rights and is unaffected.
*/

REVOKE INSERT ON TABLE public.profiles FROM anon;
REVOKE INSERT ON TABLE public.profiles FROM authenticated;

GRANT INSERT (
  id, full_name, phone, email, dfs_shooter_id, club_name, shooter_class, birth_year,
  avatar_url, created_at, updated_at, shooter_class_id, onboarding_completed,
  shooting_type, caliber_type, usage_intent, user_mode
) ON TABLE public.profiles TO anon, authenticated;
