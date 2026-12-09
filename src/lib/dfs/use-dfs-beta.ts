import { useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { useAuth } from '../../contexts/AuthContext';
import { fetchMyBeta, nextEventSummary, REGISTRATION_COLUMNS, rowToRegistration, type BetaRegistration, type DfsMyBeta, type DfsRegistrationRow } from './beta-service';

/** `null` while loading or when the user has no active beta; any backend problem counts as «no beta». */
export function useDfsBeta(): { beta: DfsMyBeta | null; loading: boolean } {
  const { user } = useAuth();
  const [state, setState] = useState<{ beta: DfsMyBeta | null; loading: boolean }>({ beta: null, loading: true });

  useEffect(() => {
    if (!user) {
      setState({ beta: null, loading: false });
      return;
    }
    let active = true;
    fetchMyBeta(supabase).then((beta) => active && setState({ beta, loading: false }));
    return () => {
      active = false;
    };
  }, [user]);

  return state;
}

/** «Mitt neste stevne» for the dashboard. Stays empty for non-beta users, on errors and when the user turned it off. */
export function useNextDfsEvent(): { next: BetaRegistration | null; moreCount: number } {
  const { beta } = useDfsBeta();
  const [state, setState] = useState<{ next: BetaRegistration | null; moreCount: number }>({ next: null, moreCount: 0 });

  useEffect(() => {
    if (!beta) {
      setState({ next: null, moreCount: 0 });
      return;
    }
    let active = true;
    (async () => {
      const pref = await supabase.from('dfs_user_preferences').select('show_next_event').maybeSingle();
      if (pref.error || pref.data?.show_next_event === false) return;
      const regs = await supabase.from('dfs_registrations').select(REGISTRATION_COLUMNS).gte('day_date', new Date(Date.now() - 86400000).toISOString().slice(0, 10)).order('day_date').limit(100);
      if (!active || regs.error || !Array.isArray(regs.data)) return;
      setState(nextEventSummary((regs.data as unknown as DfsRegistrationRow[]).map((r) => rowToRegistration(r)), new Date()));
    })();
    return () => {
      active = false;
    };
  }, [beta]);

  return state;
}
