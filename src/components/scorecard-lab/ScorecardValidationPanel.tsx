import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import type { ScorecardValidation, ValidationIssue } from '../../lib/scorecard/types';
import { inputClass, parseCountInput } from './labels';

interface Props {
  validation: ScorecardValidation;
  reportedTotal: number | null;
  reportedInnerTens: number | null;
  onReportedChange: (patch: { reportedTotal?: number | null; reportedInnerTens?: number | null }) => void;
  /** Counting shots without a read direction; documentation only, never a result error. */
  missingDirections?: number;
}


const STATUS = {
  ok: { icon: CheckCircle2, text: 'Resultatet stemmer', tone: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  warnings: { icon: AlertTriangle, text: 'Resultatet stemmer, men har merknader', tone: 'bg-amber-50 text-amber-800 border-amber-200' },
  errors: { icon: XCircle, text: 'Avvik må kontrolleres', tone: 'bg-red-50 text-red-800 border-red-200' },
} as const;

export function ScorecardValidationPanel({ validation, reportedTotal, reportedInnerTens, onReportedChange, missingDirections = 0 }: Props) {
  const status = STATUS[validation.status];
  const StatusIcon = status.icon;
  const errors = validation.issues.filter((i) => i.severity === 'error');
  const warnings = validation.issues.filter((i) => i.severity === 'warning');
  const totalMismatch = validation.issues.some((i) => i.code === 'total_mismatch');
  const innerMismatch = validation.issues.some((i) => i.code === 'total_inner_mismatch');

  return (
    <section className="bg-white rounded-xl border border-slate-200 p-4">
      <div className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium ${status.tone}`}>
        <StatusIcon className="w-4 h-4 shrink-0" />
        {status.text}
      </div>
      {validation.status !== 'errors' && missingDirections > 0 && (
        <p className="mt-2 text-xs text-slate-600">Enkelte skudd mangler retningsinformasjon. Det påvirker ikke resultatet.</p>
      )}

      <div className="grid grid-cols-2 gap-4 mt-4">
        <TotalBlock label="Totalt" value={validation.countingTotal} mismatch={totalMismatch}>
          <input
            type="number"
            inputMode="numeric"
            value={reportedTotal ?? ''}
            onChange={(e) => onReportedChange({ reportedTotal: parseCountInput(e.target.value) })}
            placeholder="Total i kilden"
            aria-label="Total i kilden"
            className={`${inputClass} tabular-nums`}
          />
        </TotalBlock>
        <TotalBlock label="Innertiere" value={validation.countingInnerTensKnown ? validation.countingInnerTens : 'ukjent'} mismatch={innerMismatch}>
          <input
            type="number"
            inputMode="numeric"
            value={reportedInnerTens ?? ''}
            onChange={(e) => onReportedChange({ reportedInnerTens: parseCountInput(e.target.value) })}
            placeholder="Innertiere i kilden"
            aria-label="Innertiere i kilden"
            className={`${inputClass} tabular-nums`}
          />
        </TotalBlock>
      </div>

      <p className="mt-3 text-xs text-slate-500 tabular-nums">
        {validation.countingShotCount} tellende skudd dokumentert enkeltvis
        {validation.aggregateSeriesCount > 0 && ` · ${validation.aggregateSeriesCount} serie(r) med bare seriesum`}
        {validation.countingDecimalTotal !== null && ` · desimalsum ${validation.countingDecimalTotal.toFixed(1).replace('.', ',')}`}
      </p>

      {(errors.length > 0 || warnings.length > 0) && (
        <div className="mt-4 space-y-3">
          <IssueList title="Feil" issues={errors} />
          <IssueList title="Advarsler" issues={warnings} />
        </div>
      )}

      <p className="mt-4 text-xs text-slate-500 leading-relaxed">
        Kontrollen endrer aldri verdiene. Rett skudd eller summene fra kilden selv dersom noe er avlest feil.
      </p>
    </section>
  );
}

function TotalBlock({ label, value, mismatch, children }: { label: string; value: number | string; mismatch: boolean; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs text-slate-500">{label} (beregnet)</p>
      <p className={`text-3xl font-semibold tabular-nums leading-tight mb-2 ${mismatch ? 'text-red-700' : 'text-slate-900'}`}>{value}</p>
      {children}
    </div>
  );
}

function IssueList({ title, issues }: { title: string; issues: ValidationIssue[] }) {
  if (issues.length === 0) return null;
  const isError = issues[0].severity === 'error';

  const jump = (issue: ValidationIssue) => {
    if (!issue.seriesId) return;
    document.getElementById(`series-${issue.seriesId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div>
      <h3 className={`text-xs font-semibold uppercase tracking-wide mb-1.5 ${isError ? 'text-red-700' : 'text-amber-700'}`}>
        {title} ({issues.length})
      </h3>
      <ul className="space-y-1">
        {issues.map((issue, i) => (
          <li key={`${issue.code}-${issue.shotId ?? issue.seriesId ?? ''}-${i}`}>
            <button
              type="button"
              onClick={() => jump(issue)}
              disabled={!issue.seriesId}
              className={`w-full text-left text-sm rounded-md px-2.5 py-1.5 transition ${
                isError ? 'text-red-800 bg-red-50 hover:bg-red-100' : 'text-amber-800 bg-amber-50 hover:bg-amber-50'
              } disabled:cursor-default`}
            >
              {issue.message}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
