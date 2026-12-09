import { useEffect, useState } from 'react';
import { AlertCircle, Loader2, Save, X } from 'lucide-react';
import { getUserWeapons } from '../../lib/active-setup-service';
import { draftFromSession, planSessionEdit, saveSessionEdit, type SessionEditDraft } from '../../lib/session-edit';
import type { TrainingSession, Weapon } from '../../types/database';

interface Props {
  session: TrainingSession;
  onSaved: (session: TrainingSession) => void;
  onClose: () => void;
}

const field = 'w-full px-3 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent text-slate-900 bg-white';

/** Edits only the session's own details. Series, shots, program, imports and originals are never touched. */
export function EditSessionModal({ session, onSaved, onClose }: Props) {
  const [draft, setDraft] = useState<SessionEditDraft>(() => draftFromSession(session));
  const [weapons, setWeapons] = useState<Weapon[] | null>(null);
  const [weaponError, setWeaponError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getUserWeapons(session.user_id)
      .then((list) => alive && setWeapons(list))
      .catch(() => alive && (setWeapons([]), setWeaponError(true)));
    return () => {
      alive = false;
    };
  }, [session.user_id]);

  const plan = planSessionEdit(session, draft, weapons ?? []);
  const hasChanges = Object.keys(plan.update).length > 0;
  const set = (patch: Partial<SessionEditDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const currentMissing = !!session.weapon_id && weapons !== null && !weapons.some((w) => w.id === session.weapon_id);

  const handleSave = async () => {
    if (!plan.ok || !hasChanges || saving) return;
    setSaving(true);
    setError(null);
    const r = await saveSessionEdit(session, plan);
    setSaving(false);
    if (!r.ok) return setError(r.message);
    onSaved(r.session);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/50" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Rediger økt"
        className="bg-white rounded-t-2xl sm:rounded-xl shadow-xl w-full max-w-md max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 bg-white flex items-center justify-between p-4 border-b border-slate-200">
          <h2 className="text-lg font-bold text-slate-900">{session.session_type === 'range_match' ? 'Rediger banestevne' : 'Rediger treningsøkt'}</h2>
          <button onClick={onClose} aria-label="Lukk" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <label className="block">
            <span className="block text-sm font-medium text-slate-700 mb-1.5">Tittel</span>
            <input value={draft.title} onChange={(e) => set({ title: e.target.value })} className={field} />
          </label>

          <label className="block">
            <span className="block text-sm font-medium text-slate-700 mb-1.5">Dato</span>
            <input type="date" value={draft.sessionDate} onChange={(e) => set({ sessionDate: e.target.value })} className={field} />
          </label>

          <fieldset>
            <legend className="block text-sm font-medium text-slate-700 mb-1.5">Type</legend>
            <div className="grid grid-cols-2 gap-2" role="radiogroup">
              {([
                ['training', 'Trening'],
                ['range_match', 'Banestevne'],
              ] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={draft.sessionType === value}
                  onClick={() => set({ sessionType: value })}
                  className={`rounded-lg border py-2.5 text-sm font-semibold transition ${
                    draft.sessionType === value ? 'border-emerald-600 bg-emerald-50 text-emerald-900' : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {plan.typeChanged && (
              <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                {draft.sessionType === 'range_match'
                  ? 'Økten flyttes til banestevner og telles med i stevnestatistikken. Serier, skudd og resultat er uendret.'
                  : 'Økten flyttes til treninger og telles med i treningsstatistikken. Serier, skudd og resultat er uendret.'}
              </p>
            )}
          </fieldset>

          <label className="block">
            <span className="block text-sm font-medium text-slate-700 mb-1.5">Våpen</span>
            <select
              value={draft.weaponId ?? ''}
              onChange={(e) => set({ weaponId: e.target.value || null })}
              disabled={weapons === null}
              className={field}
            >
              <option value="">Ikke valgt</option>
              {currentMissing && <option value={session.weapon_id!}>Nåværende våpen (ikke aktivt)</option>}
              {(weapons ?? []).map((w) => (
                <option key={w.id} value={w.id}>
                  {w.weapon_name}
                </option>
              ))}
            </select>
            {weaponError && <p className="mt-1 text-xs text-amber-800">Våpenlisten kunne ikke hentes.</p>}
            {plan.weaponChanged && (
              <p className="mt-1 text-xs text-slate-600">
                Endrer bare hvilket våpen økten er knyttet til. Skuddteller og ammunisjon justeres ikke.
                {session.barrel_id && ' Valgt løp fjernes fordi det hører til forrige våpen.'}
              </p>
            )}
          </label>

          <label className="block">
            <span className="block text-sm font-medium text-slate-700 mb-1.5">Notater</span>
            <textarea value={draft.notes} onChange={(e) => set({ notes: e.target.value })} rows={3} className={`${field} resize-none`} />
          </label>

          {(error || (!plan.ok && hasChanges)) && (
            <p className="flex items-start gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              {error ?? plan.errors[0]}
            </p>
          )}
        </div>

        <div className="sticky bottom-0 bg-white flex gap-3 p-4 border-t border-slate-200">
          <button onClick={onClose} className="flex-1 px-4 py-2.5 border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 transition font-medium">
            Avbryt
          </button>
          <button
            onClick={handleSave}
            disabled={!plan.ok || !hasChanges || saving}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition font-medium disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Lagre
          </button>
        </div>
      </div>
    </div>
  );
}
