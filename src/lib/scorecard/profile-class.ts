import { supabase } from '../supabase';

export interface ProfileClass {
  classKey: string | null;
  name: string | null;
}

/** The class and name from «Min profil». Read only; a failed lookup means no profile class. */
export async function getProfileClass(userId: string): Promise<ProfileClass> {
  const { data, error } = await supabase.from('profiles').select('shooter_class, full_name').eq('id', userId).maybeSingle();
  if (error || !data) return { classKey: null, name: null };
  return {
    classKey: typeof data.shooter_class === 'string' && data.shooter_class ? data.shooter_class : null,
    name: typeof data.full_name === 'string' && data.full_name.trim() ? data.full_name : null,
  };
}
