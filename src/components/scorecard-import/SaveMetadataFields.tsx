import { CalendarDays, Target, Trophy } from 'lucide-react';
import { dateSuggestion, defaultTitle, isDefaultTitle, WEAPON_ORIGIN_NOTES, type SaveDraft } from '../../lib/scorecard/import-metadata';
import type { ScorecardResult } from '../../lib/scorecard/types';
import type { Weapon } from '../../types/database';
import { inputClass } from '../scorecard-lab/labels';

interface Props {
  result: ScorecardResult;
  draft: SaveDraft;
  onChange: (draft: SaveDraft) => void;
  weapons: Weapon[];
  disabled: boolean;
  activeUnavailable: boolean;
  showNotes?: boolean;
}

/** Type, title, date and weapon for a new session. The page keeps the draft, so manual choices survive navigation. */
export function SaveMetadataFields({ result, draft, onChange, weapons, disabled, activeUnavailable, showNotes = false }: Props) {
  const date = dateSuggestion(result);
  const set = (patch: Partial<SaveDraft>) => onChange({ ...draft, ...patch });
  const setType = (sessionType: SaveDraft['sessionType']) =>
    set({ sessionType, title: isDefaultTitle(draft.title) ? defaultTitle(result, sessionType) : draft.title });
  const dateNote = draft.sessionDate === date.value ? date.note : null;
  const weaponNote = draft.weaponId ? WEAPON_ORIGIN_NOTES[draft.weaponOrigin] : null;

  return (
    <>
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Type økt">
        {([
          ['training', 'Trening', Target],
          ['range_match', 'Banestevne', Trophy],
        ] as const).map(([value, label, Icon]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={draft.sessionType === value}
            onClick={() => setType(value)}
            disabled={disabled}
            className={`flex items-center justify-center gap-2 rounded-lg border-2 py-3 text-sm font-semibold transition ${
              draft.sessionType === value ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-slate-200 text-slate-600 hover:border-slate-300'
            }`}
          >
            <Icon className="w-4 h-4" />
            {label}
          </button>
        ))}
      </div>
      <label className="block">
        <span className="text-xs font-medium text-slate-600">Tittel</span>
        <input value={draft.title} onChange={(e) => set({ title: e.target.value })} maxLength={200} disabled={disabled} className={`${inputClass} mt-1`} />
      </label>
      <div>
        <label className="block">
          <span className="text-xs font-medium text-slate-600">Dato</span>
          <input type="date" value={draft.sessionDate} onChange={(e) => set({ sessionDate: e.target.value })} disabled={disabled} className={`${inputClass} mt-1`} />
        </label>
        {date.conflict && date.options.length > 1 && (
          <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Datoer i kilden">
            {date.options.map((o) => (
              <button
                key={o.date}
                type="button"
                aria-pressed={draft.sessionDate === o.date}
                onClick={() => set({ sessionDate: o.date })}
                disabled={disabled}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                  draft.sessionDate === o.date ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-emerald-500'
                }`}
              >
                <CalendarDays className="w-3.5 h-3.5" />
                {new Date(`${o.date}T12:00:00`).toLocaleDateString('nb-NO')} · {o.label}
              </button>
            ))}
          </div>
        )}
        {dateNote && <p className={`mt-1 text-xs ${date.origin === 'result' || date.origin === 'event' ? 'text-slate-500' : 'text-amber-700'}`}>{dateNote}</p>}
      </div>
      {weapons.length > 0 && (
        <label className="block">
          <span className="text-xs font-medium text-slate-600">Våpen (valgfritt)</span>
          <select value={draft.weaponId} onChange={(e) => set({ weaponId: e.target.value, weaponOrigin: 'none' })} disabled={disabled} className={`${inputClass} mt-1`}>
            <option value="">Ikke valgt</option>
            {weapons.map((w) => (
              <option key={w.id} value={w.id}>
                {w.weapon_name}
              </option>
            ))}
          </select>
          {weaponNote && <span className="mt-1 block text-xs text-slate-500">{weaponNote}</span>}
          {!draft.weaponId && activeUnavailable && <span className="mt-1 block text-xs text-slate-500">Våpenet i aktivt oppsett finnes ikke lenger i våpenlisten.</span>}
        </label>
      )}
      {showNotes && (
        <label className="block">
          <span className="text-xs font-medium text-slate-600">Notater (valgfritt)</span>
          <textarea value={draft.notes} onChange={(e) => set({ notes: e.target.value })} rows={2} maxLength={2000} disabled={disabled} className={`${inputClass} mt-1 resize-none`} />
        </label>
      )}
    </>
  );
}
