import { useEffect, useState } from 'react';
import { Loader2, Save, SlidersHorizontal } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { samlagName } from '../../../lib/dfs/beta-service';

export interface DfsPreferences {
  samlag_ids: string[];
  organizer_filter: string[];
  auto_sync: boolean;
  show_next_event: boolean;
}

/** Starting point before the user has saved anything: automatic search stays off until they choose it themselves. */
export const DEFAULT_PREFERENCES: DfsPreferences = { samlag_ids: [], organizer_filter: [], auto_sync: false, show_next_event: true };

const CHECK_ROW = 'flex items-start gap-3 rounded-lg -mx-2 px-2 py-2 min-h-[44px] text-sm text-slate-800 cursor-pointer select-none hover:bg-slate-50 transition';
const CHECK_BOX = 'mt-0.5 h-5 w-5 shrink-0 cursor-pointer rounded border-slate-300 text-blue-600 accent-blue-600 focus:ring-2 focus:ring-blue-500';

export function BetaPreferences({ pilotSamlag, initial, saved, onSaved }: { pilotSamlag: string[]; initial: DfsPreferences; saved: boolean; onSaved: (p: DfsPreferences) => void }) {
  const [draft, setDraft] = useState<DfsPreferences>(initial);
  const [organizers, setOrganizers] = useState(initial.organizer_filter.join(', '));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setDraft(initial);
    setOrganizers(initial.organizer_filter.join(', '));
  }, [initial]);

  const toggleSamlag = (id: string) =>
    setDraft((d) => ({ ...d, samlag_ids: d.samlag_ids.includes(id) ? d.samlag_ids.filter((x) => x !== id) : [...d.samlag_ids, id] }));

  const save = async () => {
    const organizer_filter = organizers.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 20).map((s) => s.slice(0, 100));
    const next = { ...draft, organizer_filter };
    setSaving(true);
    setMessage(null);
    const { error } = await supabase.from('dfs_user_preferences').upsert({ ...next, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
    setSaving(false);
    if (error) {
      setMessage({ ok: false, text: 'Preferansene ble ikke lagret.' });
      return;
    }
    setMessage({ ok: true, text: 'Lagret.' });
    onSaved(next);
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-4" aria-label="Mine stevnepreferanser">
      <h2 className="flex items-center gap-2 font-semibold text-slate-900"><SlidersHorizontal className="w-5 h-5 text-blue-700" /> Mine stevnepreferanser</h2>
      {!saved && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Ikke bekreftet ennå. Velg det du ønsker og trykk Lagre – først da regnes valget som ditt eget.
        </p>
      )}

      <fieldset>
        <legend className="text-sm font-medium text-slate-800 mb-1.5">Samlag jeg følger</legend>
        <div className="flex flex-wrap gap-2">
          {pilotSamlag.map((id) => {
            const on = draft.samlag_ids.includes(id);
            return (
              <button key={id} type="button" aria-pressed={on} onClick={() => toggleSamlag(id)} className={`max-w-full break-words rounded-full border px-3 py-1.5 text-xs font-semibold transition ${on ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-blue-400'}`}>
                {samlagName(id)}
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-slate-500 mt-1">Brukes til filteret i Finn stevner. Bare samlag i pilotområdet kan velges.</p>
      </fieldset>

      <label className="block">
        <span className="block text-sm font-medium text-slate-800 mb-1">Arrangører (valgfritt)</span>
        <input value={organizers} onChange={(e) => setOrganizers(e.target.value)} placeholder="F.eks. Ørsta Skyttarlag, Volda Skyttarlag" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none transition" />
        <span className="block text-[11px] text-slate-500 mt-0.5">Kommaseparert, maks 20.</span>
      </label>

      <div className="space-y-1">
        <label className={CHECK_ROW}>
          <input type="checkbox" checked={draft.auto_sync} onChange={(e) => setDraft((d) => ({ ...d, auto_sync: e.target.checked }))} className={CHECK_BOX} />
          <span className="min-w-0">Se etter mine påmeldinger automatisk<span className="block text-[11px] text-slate-500">På: serveren ser etter navnet ditt i stevnelistene noen ganger i døgnet. Av: bare når administrator starter synk manuelt. Uten lagret valg: ikke i det hele tatt.</span></span>
        </label>
        <label className={CHECK_ROW}>
          <input type="checkbox" checked={draft.show_next_event} onChange={(e) => setDraft((d) => ({ ...d, show_next_event: e.target.checked }))} className={CHECK_BOX} />
          <span className="min-w-0">Vis «Mitt neste stevne» på forsiden</span>
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={save} disabled={saving} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition">
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Lagre
        </button>
        {message && <span className={`text-xs font-medium ${message.ok ? 'text-emerald-700' : 'text-red-700'}`}>{message.text}</span>}
      </div>
    </section>
  );
}
