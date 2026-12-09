import { useState } from 'react';
import { CheckCircle2, Loader2, ShieldQuestion } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { DEFAULT_PREFERENCES, type DfsPreferences } from './BetaPreferences';

/**
 * First-time activation (P3-A.5 §7). Admin beta access is not consent: matching against DFS lists only starts after the
 * user saves their own choice here or under Preferanser. Nothing is changed in the profile.
 */
export function BetaActivation({ onActivated, onOpenPreferences }: { onActivated: (p: DfsPreferences) => void; onOpenPreferences: () => void }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  const activate = async () => {
    const next: DfsPreferences = { ...DEFAULT_PREFERENCES, auto_sync: true };
    setSaving(true);
    setError(false);
    const { error: e } = await supabase.from('dfs_user_preferences').upsert({ ...next, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
    setSaving(false);
    if (e) {
      setError(true);
      return;
    }
    onActivated(next);
  };

  return (
    <section className="rounded-xl border border-amber-200 bg-amber-50 p-4" aria-label="Aktiver Mine stevner">
      <p className="flex items-center gap-2 text-sm font-semibold text-amber-900">
        <ShieldQuestion className="w-4 h-4 shrink-0" /> Bekreft før vi ser etter påmeldingene dine
      </p>
      <p className="mt-1 text-xs leading-relaxed text-slate-700">
        Du har fått tilgang til betaen, men du har ikke valgt selv ennå. Inntil du bekrefter, leter Feltassistenten ikke etter navnet ditt i
        stevnelistene fra Mitt DFS. Påmeldinger som allerede er funnet, blir liggende – ingenting slettes, og profilen din endres ikke.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={activate}
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Aktiver automatisk søk
        </button>
        <button type="button" onClick={onOpenPreferences} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition">
          Velg selv i Preferanser
        </button>
      </div>
      {error && <p className="mt-2 text-xs font-medium text-red-700">Valget ble ikke lagret. Prøv igjen.</p>}
    </section>
  );
}
