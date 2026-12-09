import { useState } from 'react';
import { Loader2, MapPin, Save } from 'lucide-react';
import { TIME_HORIZONS, validateSettingsDraft, type DfsAdminOverview, type SettingsDraft } from '../../lib/dfs/beta-service';

const input = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none transition';

function draftFrom(s: DfsAdminOverview['settings']): SettingsDraft {
  return {
    pilotKrets: s.pilotKrets,
    pilotSamlagIds: s.pilotSamlagIds.join(', '),
    timeHorizon: s.timeHorizon,
    syncIntervalHours: s.syncIntervalHours,
    minRequestIntervalMs: s.minRequestIntervalMs,
    maxRequestsPer24h: s.maxRequestsPer24h,
    maxRequestsPerRun: s.maxRequestsPerRun,
    maxSeriousErrors: s.maxSeriousErrors,
  };
}

export function DfsSettingsForm({ settings, onSave }: { settings: DfsAdminOverview['settings']; onSave: (payload: Record<string, unknown>) => Promise<string | null> }) {
  const [draft, setDraft] = useState<SettingsDraft>(() => draftFrom(settings));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const set = <K extends keyof SettingsDraft>(k: K, v: SettingsDraft[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const numberField = (k: keyof SettingsDraft, label: string, hint: string, min: number, max: number) => (
    <label className="block">
      <span className="block text-xs font-medium text-slate-700 mb-1">{label}</span>
      <input type="number" min={min} max={max} className={input} value={draft[k] as number} onChange={(e) => set(k, Number(e.target.value) as never)} />
      <span className="block text-[11px] text-slate-500 mt-0.5">{hint}</span>
    </label>
  );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = validateSettingsDraft(draft);
    if (!v.ok) {
      setMessage({ ok: false, text: v.error });
      return;
    }
    setSaving(true);
    const err = await onSave(v.payload);
    setSaving(false);
    setMessage(err ? { ok: false, text: err } : { ok: true, text: 'Innstillingene er lagret.' });
  };

  return (
    <form onSubmit={submit} className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
        <MapPin className="w-4 h-4 text-slate-600" /> Pilotområde og grenser
      </h3>
      <div className="grid sm:grid-cols-2 gap-3">
        <label className="block">
          <span className="block text-xs font-medium text-slate-700 mb-1">Krets</span>
          <input className={input} value={draft.pilotKrets} maxLength={80} onChange={(e) => set('pilotKrets', e.target.value)} />
        </label>
        <label className="block">
          <span className="block text-xs font-medium text-slate-700 mb-1">Tidshorisont</span>
          <select className={input} value={draft.timeHorizon} onChange={(e) => set('timeHorizon', e.target.value)}>
            {TIME_HORIZONS.map((h) => (
              <option key={h.value} value={h.value}>{h.label}</option>
            ))}
          </select>
        </label>
        <label className="block sm:col-span-2">
          <span className="block text-xs font-medium text-slate-700 mb-1">Samlags-ID-er (DFS-regioner)</span>
          <input className={input} value={draft.pilotSamlagIds} onChange={(e) => set('pilotSamlagIds', e.target.value)} />
          <span className="block text-[11px] text-slate-500 mt-0.5">Kommaseparert. Mørekretsen: 10042, 10041, 10043, 10040.</span>
        </label>
      </div>
      <div className="grid sm:grid-cols-3 gap-3">
        {numberField('syncIntervalHours', 'Intervall (timer)', '6–24', 6, 24)}
        {numberField('minRequestIntervalMs', 'Pause mellom forespørsler (ms)', 'Minst 5000', 5000, 600000)}
        {numberField('maxRequestsPer24h', 'Døgnbudsjett', '1–100 forespørsler', 1, 100)}
        {numberField('maxRequestsPerRun', 'Maks per kjøring', '1–50', 1, 50)}
        {numberField('maxSeriousErrors', 'Auto-pause etter feil', '1–10 alvorlige feil på rad', 1, 10)}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition">
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Lagre
        </button>
        {message && <span className={`text-xs font-medium ${message.ok ? 'text-emerald-700' : 'text-red-700'}`}>{message.text}</span>}
      </div>
    </form>
  );
}
