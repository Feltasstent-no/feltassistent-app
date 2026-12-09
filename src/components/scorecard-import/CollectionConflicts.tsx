import { AlertTriangle, Check } from 'lucide-react';
import type { Consolidation, Resolutions } from '../../lib/scorecard/consolidation';

interface Props {
  consolidation: Consolidation;
  resolutions: Resolutions;
  onResolve: (conflictId: string, choice: number) => void;
}

const imagesText = (orders: number[]) => (orders.length === 1 ? `Bilde ${orders[0]}` : `Bilde ${orders.join(', ')}`);

/** Which series an image shows is settled before single shots are compared. */
const isShotLevel = (id: string) => id.startsWith('shot:');

/** Where the images disagree, the user picks the value. Nothing is chosen silently. Informational notes live in the details. */
export function CollectionConflicts({ consolidation, resolutions, onResolve }: Props) {
  const { warnings } = consolidation;
  const seriesLevel = consolidation.conflicts.filter((c) => !isShotLevel(c.id));
  const shotLevel = consolidation.conflicts.filter((c) => isShotLevel(c.id));
  const conflicts = [...seriesLevel, ...shotLevel];
  if (conflicts.length === 0 && warnings.length === 0) return null;

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4" aria-label="Sammenstilling">
      <div>
        <h2 className="text-base font-semibold text-slate-900">Avvik mellom bildene</h2>
        <p className="text-xs text-slate-500 mt-0.5">Originalbildene og lesingene endres ikke. Valgene gjelder bare resultatet som lagres.</p>
      </div>

      {conflicts.map((c, index) => {
        const chosen = resolutions[c.id] ?? c.defaultChoice;
        const heading =
          index === 0 && seriesLevel.length > 0
            ? 'Serier – avklares først'
            : index === seriesLevel.length && shotLevel.length > 0
              ? 'Enkeltskudd i samme serie'
              : null;
        return (
          <div key={c.id} className="space-y-2">
          {heading && <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{heading}</h3>}
          <fieldset className={`rounded-lg border p-3 ${chosen === null ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-white'}`}>
            <legend className="px-1 text-sm font-semibold text-slate-900 flex items-center gap-1.5">
              {chosen === null && <AlertTriangle className="w-4 h-4 text-amber-600" />}
              {c.title}
              <span className={`ml-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${c.kind === 'documentation' ? 'bg-sky-100 text-sky-800' : 'bg-slate-100 text-slate-700'}`}>
                {c.kind === 'documentation' ? 'Dokumentasjon' : 'Resultat'}
              </span>
            </legend>
            {c.kind === 'documentation' && (
              <p className="mb-1 text-[11px] text-slate-600">Gjelder bare retningen. Poeng, desimaler og innertiere er de samme uansett valg.</p>
            )}
            <div className="mt-1 grid gap-2 sm:grid-cols-2">
              {c.options.map((o, i) => (
                <button
                  key={i}
                  type="button"
                  aria-pressed={chosen === i}
                  onClick={() => onResolve(c.id, i)}
                  className={`min-h-[44px] flex items-center justify-between gap-2 rounded-lg border-2 px-3 py-2 text-left text-sm transition ${
                    chosen === i ? 'border-emerald-600 bg-emerald-50 text-emerald-900' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <span>
                    <span className="block font-semibold tabular-nums">{o.label}</span>
                    {o.imageOrders.length > 0 && <span className="block text-[11px] text-slate-500">{imagesText(o.imageOrders)}</span>}
                  </span>
                  {chosen === i && <Check className="w-4 h-4 shrink-0" />}
                </button>
              ))}
            </div>
          </fieldset>
          </div>
        );
      })}

      {warnings.length > 0 && (
        <ul className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {warnings.map((w, i) => (
            <li key={i} className="flex gap-2">
              <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              {w}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
