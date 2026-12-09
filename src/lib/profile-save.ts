import type { SupabaseClient } from '@supabase/supabase-js';

export interface ProfileForm {
  full_name: string;
  phone: string;
  dfs_shooter_id: string;
  club_name: string;
  shooter_class_id: string;
  birth_year: string;
}

export function buildProfileChanges(form: ProfileForm, classes: { id: string; code: string }[]) {
  const selectedClass = classes.find((sc) => sc.id === form.shooter_class_id);
  const birthYear = form.birth_year ? parseInt(form.birth_year, 10) : NaN;
  // An id missing from the loaded list (list not loaded yet, or class deactivated) leaves the class untouched.
  const classChanges = !form.shooter_class_id
    ? { shooter_class_id: null, shooter_class: null }
    : selectedClass
      ? { shooter_class_id: selectedClass.id, shooter_class: selectedClass.code || null }
      : {};
  return {
    full_name: form.full_name || null,
    phone: form.phone || null,
    dfs_shooter_id: form.dfs_shooter_id || null,
    club_name: form.club_name || null,
    ...classChanges,
    birth_year: Number.isFinite(birthYear) ? birthYear : null,
  };
}

/*
 * Plain UPDATE for an existing row: the DB grants UPDATE on profile columns but not on `id`,
 * and an upsert rewrites `id` (ON CONFLICT DO UPDATE SET id = …), which is rejected with 42501.
 */
export async function saveOwnProfile(
  client: Pick<SupabaseClient, 'from'>,
  userId: string,
  changes: ReturnType<typeof buildProfileChanges>,
  profileExists: boolean,
): Promise<{ error: string | null }> {
  if (profileExists) {
    const { data, error } = await client.from('profiles').update(changes).eq('id', userId).select('id');
    if (error) return { error: error.message };
    if (!Array.isArray(data) || data.length !== 1) return { error: 'Fant ikke profilen' };
    return { error: null };
  }
  const { error } = await client.from('profiles').insert({ id: userId, ...changes });
  return { error: error ? error.message : null };
}
