import { AlertTriangle } from 'lucide-react';
import type { HistoryView } from '../../lib/scorecard/history-view';
import type { ConsolidatedMain } from '../../lib/scorecard/history-sources';

interface Props {
  view: HistoryView;
  /** Percent of maximum, shown for range matches only. */
  percentage: number | null;
  /** Set when the saved series no longer add up to the imported result. */
  changedAfterImport: boolean;
  /** Set when later imports supplemented the session; it then replaces the first import's main result. */
  consolidated?: ConsolidatedMain | null;
}

const shotsLabel = (label: string, shots: number) => (label.includes(String(shots)) ? null : `${shots} skudd`);

/** Main result first, then the program's subresults. Each figure is shown once. */
export function SessionImportResult({ view, percentage, changedAfterImport, consolidated }: Props) {
  const { subresults, extras, warnings } = view;
  const firstImport = view.main;
  const main = consolidated
    ? { label: 'Hovedresultat for økten', sum: consolidated.sum, innerTens: consolidated.innerTens, shots: consolidated.shots }
    : firstImport;

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-5 mb-4" aria-label="Resultat">
      {main ? (
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{main.label}</p>
            <p className="mt-1 text-4xl font-bold tabular-nums text-slate-900 leading-none">
              {main.sum}
              <span className="text-2xl font-semibold text-slate-500">/{main.innerTens ?? '?'}*</span>
            </p>
            {shotsLabel(main.label, main.shots) && <p className="mt-1 text-xs text-slate-500">{shotsLabel(main.label, main.shots)}</p>}
            {consolidated && (
              <p className="mt-1 text-xs text-slate-500">
                Sammenstilt fra alle bekreftede importer uten dobbelttelling
                {consolidated.innerTens === null && ' · innertiere ikke kjent for alle serier'}
                {consolidated.partial && ' · delvis dokumentert'}
                {firstImport && ` · første import: ${firstImport.sum}/${firstImport.innerTens ?? '?'}*`}
                {' · originalimportene er uendret'}
              </p>
            )}
          </div>
          {percentage !== null && (
            <p className="text-right">
              <span className="block text-2xl font-bold tabular-nums text-emerald-600">{percentage.toFixed(1).replace('.', ',')} %</span>
              <span className="text-xs text-slate-500">av maks</span>
            </p>
          )}
        </div>
      ) : (
        <p className="text-sm text-slate-600">Hovedresultatet ble ikke lagret med importen.</p>
      )}

      {subresults.length > 0 && consolidated && (
        <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">Delresultater fra første import</p>
      )}
      {subresults.length > 0 && (
        <ul className="mt-4 divide-y divide-slate-200 border-t border-slate-100">
          {subresults.map((s) => (
            <li key={s.label} className="flex items-baseline justify-between gap-3 py-2 text-sm">
              <span className="text-slate-600">{s.label}</span>
              <span className="tabular-nums font-semibold text-slate-900">
                {s.sum}
                <span className="font-medium text-slate-500">/{s.innerTens ?? '?'}*</span>
                {shotsLabel(s.label, s.shots) && <span className="ml-2 text-xs font-normal text-slate-500">{shotsLabel(s.label, s.shots)}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}

      {extras.length > 0 && (
        <p className="mt-3 text-xs text-slate-500">Tilleggskonkurranse holdt utenfor hovedresultatet: {extras.join(', ')}</p>
      )}

      {(warnings.length > 0 || changedAfterImport) && (
        <ul className="mt-4 space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {changedAfterImport && (
            <li className="flex gap-2">
              <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              Seriene er endret etter importen. Skivene og resultatet over viser det som ble bekreftet ved import.
            </li>
          )}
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
