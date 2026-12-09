import { supabase } from '../supabase';
import type { DfsProfile } from './types';

/** Reads the existing «Min profil» fields used for matching. Never writes; a failed read gives an empty profile. */
export async function getDfsProfile(userId: string): Promise<DfsProfile> {
  const { data, error } = await supabase.from('profiles').select('full_name, club_name, shooter_class, dfs_shooter_id').eq('id', userId).maybeSingle();
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  if (error || !data) return { fullName: null, club: null, className: null, dfsShooterId: null };
  return { fullName: str(data.full_name), club: str(data.club_name), className: str(data.shooter_class), dfsShooterId: str(data.dfs_shooter_id) };
}
