import { useEffect, useState } from 'react';
import { FlaskConical, Loader2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { classifyBackendError, NOT_INSTALLED_TEXT } from '../lib/dfs/beta-service';

type Load = { kind: 'loading' } | { kind: 'ready'; enabled: boolean } | { kind: 'unavailable'; text: string };

/** Per-user DFS Beta checkbox. Writes only through the admin function, which also records the audit entry. */
export function AdminDfsBetaAccess({ userId }: { userId: string }) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoad({ kind: 'loading' });
    setError(null);
    supabase
      .from('dfs_beta_users')
      .select('enabled')
      .eq('user_id', userId)
      .maybeSingle()
      .then(({ data, error: e }) => {
        if (!active) return;
        if (e) {
          setLoad({ kind: 'unavailable', text: classifyBackendError(e) === 'not_installed' ? NOT_INSTALLED_TEXT : 'Kunne ikke lese beta-tilgang.' });
          return;
        }
        setLoad({ kind: 'ready', enabled: data?.enabled === true });
      });
    return () => {
      active = false;
    };
  }, [userId]);

  const toggle = async (next: boolean) => {
    setSaving(true);
    setError(null);
    const { error: e } = await supabase.rpc('dfs_admin_set_beta', { p_user_id: userId, p_enabled: next });
    setSaving(false);
    if (e) {
      setError(classifyBackendError(e) === 'not_installed' ? NOT_INSTALLED_TEXT : 'Endringen ble ikke lagret.');
      return;
    }
    setLoad({ kind: 'ready', enabled: next });
  };

  const disabled = load.kind !== 'ready' || saving;
  const checked = load.kind === 'ready' && load.enabled;

  return (
    <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
      <label className={`flex items-start gap-3 ${disabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
        <input
          type="checkbox"
          className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 disabled:opacity-50"
          checked={checked}
          disabled={disabled}
          onChange={(e) => toggle(e.target.checked)}
        />
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-slate-900 break-words">
            <FlaskConical className="w-4 h-4 shrink-0 text-blue-700" />
            DFS Beta – tilgang til automatisk stevneintegrasjon
            {(load.kind === 'loading' || saving) && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-500" />}
          </span>
          <span className="block text-xs text-slate-600 mt-0.5">
            Gir brukeren Mine påmeldinger, Finn stevner og Mitt neste stevne. Brukeren kan ikke gi seg selv tilgang. Tilgang er ikke samtykke: automatisk søk etter brukerens påmeldinger starter først når brukeren selv har aktivert det i Mine stevner.
          </span>
          {load.kind === 'unavailable' && <span className="block text-xs font-medium text-amber-800 mt-1">{load.text}</span>}
          {error && <span className="block text-xs font-medium text-red-700 mt-1">{error}</span>}
        </span>
      </label>
    </div>
  );
}
