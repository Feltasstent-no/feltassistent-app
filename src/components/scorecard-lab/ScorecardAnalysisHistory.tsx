import { Check, FilePlus2, GitCompare, Sparkles } from 'lucide-react';
import { compareResults } from '../../lib/scorecard/compare';
import type { LabResult } from '../../lib/scorecard/lab-session';
import { validateScorecard } from '../../lib/scorecard/validation';

interface Props {
  history: LabResult[];
  activeKey: string;
  onSelect: (key: string) => void;
}

const nf = new Intl.NumberFormat('nb-NO');
const cost = (v: number | null) =>
  v === null ? 'ukjent' : `$${v.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 6 })}`;

export function ScorecardAnalysisHistory({ history, activeKey, onSelect }: Props) {
  if (history.length < 2) return null;
  const active = history.find((h) => h.key === activeKey) ?? history[0];

  return (
    <section className="bg-white rounded-xl border border-slate-200 overflow-hidden" aria-label="Sammenlign avlesninger">
      <header className="px-4 py-3 border-b border-slate-200 flex items-center gap-2">
        <GitCompare className="w-4 h-4 text-sky-700" />
        <h2 className="text-sm font-semibold text-slate-900">Avlesninger av dette bildet</h2>
        <span className="text-xs text-slate-500">({history.length})</span>
      </header>
      <ul className="divide-y divide-slate-100">
        {history.map((h, i) => {
          const v = validateScorecard(h.current);
          const isActive = h.key === active.key;
          const diff = isActive ? null : compareResults(h.current, active.current);
          const cardOk = h.current.reportedTotal !== null && h.current.reportedTotal === v.countingTotal;
          const Icon = h.origin === 'ai' ? Sparkles : FilePlus2;
          return (
            <li key={h.key}>
              <button
                type="button"
                onClick={() => onSelect(h.key)}
                aria-pressed={isActive}
                className={`w-full text-left px-4 py-3 transition ${isActive ? 'bg-sky-50' : 'hover:bg-slate-50'}`}
              >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                    <Icon className={`w-4 h-4 ${h.origin === 'ai' ? 'text-sky-700' : 'text-emerald-600'}`} />
                    {i + 1}. {h.origin === 'ai' ? h.usage?.model ?? 'AI' : 'Manuell'}
                  </span>
                  {h.promptVersion && <span className="text-xs text-slate-600">instruksjon {h.promptVersion}</span>}
                  <span className="text-sm tabular-nums text-slate-900">
                    {v.countingTotal}/{v.countingInnerTens}
                  </span>
                  <span className={`text-xs ${cardOk ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {h.current.reportedTotal === null ? 'lapp-total mangler' : cardOk ? 'stemmer med lappen' : `lappen: ${h.current.reportedTotal}`}
                  </span>
                  {isActive && (
                    <span className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-sky-800">
                      <Check className="w-3.5 h-3.5" /> Vises
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-600 flex flex-wrap gap-x-3 gap-y-0.5 tabular-nums">
                  <span>{h.current.series.length} serier · {v.countingShotCount} tellende skudd</span>
                  {h.usage && (
                    <>
                      <span>{h.usage.durationMs !== null ? `${(h.usage.durationMs / 1000).toFixed(1)} s` : 'tid ukjent'}</span>
                      <span>
                        inn {nf.format(h.usage.inputTokens)}
                        {h.usage.cachedInputTokens > 0 && ` (${nf.format(h.usage.cachedInputTokens)} bufret)`}
                      </span>
                      <span>
                        ut {nf.format(h.usage.outputTokens)}
                        {h.usage.reasoningTokens > 0 && ` (${nf.format(h.usage.reasoningTokens)} resonnering)`}
                      </span>
                      <span className="font-medium text-slate-900">{cost(h.usage.estimatedCostUsd)}</span>
                    </>
                  )}
                </p>
                {diff && (
                  <p className="mt-1 text-xs text-slate-600">
                    Mot visningen:{' '}
                    {diff.differingShots === 0 && diff.unmatchedSeries === 0 && diff.sumDifference === 0 ? (
                      <span className="text-emerald-700">ingen forskjeller</span>
                    ) : (
                      <span className="text-amber-700">
                        {diff.differingShots} ulike skudd
                        {diff.unmatchedSeries > 0 && ` · ${diff.unmatchedSeries} serier ekstra/mangler`}
                        {diff.sumDifference !== 0 && ` · sum ${diff.sumDifference > 0 ? '+' : ''}${diff.sumDifference}`}
                        {diff.innerDifference !== 0 && ` · innertiere ${diff.innerDifference > 0 ? '+' : ''}${diff.innerDifference}`}
                      </span>
                    )}
                  </p>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
