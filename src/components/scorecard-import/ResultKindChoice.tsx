import { Info } from 'lucide-react';
import { RESULT_KIND_LABELS, type ResultKind } from '../../lib/scorecard/field-result';

const KINDS: ResultKind[] = ['bane', 'felt', 'ukjent'];

/** The user can correct whether the image is a range or felt result; felt is never scored as range. */
export function ResultKindChoice({ detected, value, onChange }: { detected: ResultKind; value: ResultKind; onChange: (kind: ResultKind) => void }) {
  return (
    <section className="bg-white border border-slate-200 rounded-xl p-4" aria-label="Resultattype">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Resultattype</h2>
          <p className="text-xs text-slate-500">Avlest som {RESULT_KIND_LABELS[detected].toLowerCase()}. Rett hvis det er feil.</p>
        </div>
        <div role="radiogroup" aria-label="Resultattype" className="inline-flex rounded-lg border border-slate-300 p-0.5 bg-slate-50">
          {KINDS.map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={value === k}
              onClick={() => onChange(k)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition ${value === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
            >
              {RESULT_KIND_LABELS[k]}
            </button>
          ))}
        </div>
      </div>
      {value === 'felt' && (
        <p className="mt-3 flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
          <Info className="w-4 h-4 shrink-0 mt-px" />
          Lagring av feltresultater (treff og innertreff per hold) er ikke aktivert ennå. Feltresultater regnes aldri om til banepoeng, så dette bildet kan ikke lagres her nå.
        </p>
      )}
      {value === 'ukjent' && (
        <p className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <Info className="w-4 h-4 shrink-0 mt-px" />
          Velg om dette er et banestevne eller feltstevne før du går videre.
        </p>
      )}
    </section>
  );
}
