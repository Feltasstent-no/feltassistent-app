import { FilePlus2, FlaskConical, Sparkles } from 'lucide-react';
import type { ScorecardAiUsage } from '../../lib/scorecard/ai-contract';
import type { LabResult } from '../../lib/scorecard/lab-session';

const nf = new Intl.NumberFormat('nb-NO');

export function AiUsageSummary({ usage, className = '' }: { usage: ScorecardAiUsage; className?: string }) {
  const cost =
    usage.estimatedCostUsd === null
      ? 'ukjent'
      : `$${usage.estimatedCostUsd.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 6 })}`;
  return (
    <p className={`text-xs text-slate-600 flex flex-wrap gap-x-3 gap-y-1 ${className}`}>
      <span>Modell: <span className="font-medium text-slate-900">{usage.model}</span></span>
      <span>Inn: {nf.format(usage.inputTokens)}{usage.cachedInputTokens > 0 && ` (${nf.format(usage.cachedInputTokens)} bufret)`}</span>
      <span>Ut: {nf.format(usage.outputTokens)}{usage.reasoningTokens > 0 && ` (herav ${nf.format(usage.reasoningTokens)} resonnering)`}</span>
      <span>Kostnad: <span className="font-medium text-slate-900">{cost}</span></span>
      {usage.durationMs !== null && <span>Tid: {(usage.durationMs / 1000).toFixed(1)} s</span>}
    </p>
  );
}

export function ScorecardResultOrigin({ result }: { result: LabResult }) {
  if (result.origin === 'synthetic') {
    return (
      <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        <FlaskConical className="w-4 h-4 mt-0.5 shrink-0" />
        <p>
          <span className="font-semibold">{result.current.source.label}.</span> {result.current.source.note} Ikke knyttet til noe
          opplastet bilde.
        </p>
      </div>
    );
  }

  const bound = result.boundImageSha256 ? `bildet ${result.boundImageSha256.slice(0, 12)}…` : 'uten bilde';

  if (result.origin === 'manual') {
    return (
      <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
        <FilePlus2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600" />
        <p>
          <span className="font-semibold text-slate-900">Manuell registrering</span> · {bound}
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-sky-300 bg-sky-50 px-4 py-3 text-sm text-sky-800 space-y-2">
      <p className="flex items-start gap-2">
        <Sparkles className="w-4 h-4 mt-0.5 shrink-0" />
        <span>
          <span className="font-semibold">AI-avlesning</span>
          {result.promptVersion && <> · instruksjon {result.promptVersion}</>} · {bound}. Kontroller alle verdier mot bildet – ingenting er rettet
          automatisk.
        </span>
      </p>
      {result.usage && <AiUsageSummary usage={result.usage} />}
      {result.readerWarnings.length > 0 && (
        <ul className="list-disc pl-6 space-y-0.5">
          {result.readerWarnings.map((w, i) => (
            <li key={i}>{w}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
