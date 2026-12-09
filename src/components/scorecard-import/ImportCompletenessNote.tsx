import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { SOURCE_IDS } from '../../lib/scorecard/ai-contract';
import { mixedSourceLabel } from '../../lib/scorecard/history-sources';
import { documentedShotsText } from '../../lib/scorecard/program-choice';
import { summarizeCompleteness } from '../../lib/scorecard/result-completeness';
import type { ResultSourceDetection, ResultSourceId, ScorecardResult, ScorecardValidation } from '../../lib/scorecard/types';

export const SOURCE_LABELS: Record<ResultSourceId, string> = {
  megalink_scorecard: 'Megalink gravlapp',
  kongsberg_scorecard: 'Kongsberg gravlapp',
  megalink_monitor: 'Megalink monitor',
  kongsberg_monitor: 'Kongsberg monitor',
  megalink_live: 'Megalink Live',
  kongsberg_w5_live: 'Kongsberg W5 / livevisning',
  unknown: 'Ukjent kilde',
  mixed: 'Blandede resultatkilder',
};

const TYPE_OF: Record<ResultSourceId, ResultSourceDetection['type']> = {
  megalink_scorecard: 'scorecard',
  kongsberg_scorecard: 'scorecard',
  megalink_monitor: 'monitor',
  kongsberg_monitor: 'monitor',
  megalink_live: 'live',
  kongsberg_w5_live: 'live',
  unknown: 'unknown',
  mixed: 'unknown',
};

interface Props {
  result: ScorecardResult;
  validation: ScorecardValidation;
  onSourceChange: (detection: ResultSourceDetection) => void;
  /** Multi-image import only. */
  imageCount?: number;
  /** Disagreements between images; omitted for a single image. */
  conflictCount?: number;
}

/** One compact status line for the source; anything partial or unusual stays visible below it. */
export function ImportCompletenessNote({ result, validation, onSourceChange, imageCount, conflictCount }: Props) {
  const detection = result.sourceDetection;
  if (!detection) return null;
  const summary = summarizeCompleteness(result, validation);
  const partial = summary.lines.length > 1 || summary.individualShots !== summary.competitionShots;
  const uniqueSeries = result.series.filter((s) => s.kind === 'counting').length;
  const parts = [
    documentedShotsText(summary),
    `${uniqueSeries} ${uniqueSeries === 1 ? 'unik serie' : 'unike serier'}`,
  ];
  const mixed = detection.id === 'mixed' ? mixedSourceLabel(detection.parts, result.vendor) : null;

  return (
    <section className={`rounded-xl border px-4 py-3 space-y-2 ${partial ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-white'}`} aria-label="Kildestatus">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        {mixed ? (
          <span className="font-medium text-slate-900">
            {mixed.title}
            {mixed.detail && <span className="font-normal text-slate-600"> · {mixed.detail}</span>}
          </span>
        ) : (
        <select
          value={detection.id}
          onChange={(e) => {
            const id = e.target.value as ResultSourceId;
            onSourceChange({ id, type: TYPE_OF[id], uncertain: false });
          }}
          className="min-h-[36px] rounded-md border border-slate-300 bg-white px-2 py-1 text-sm font-medium text-slate-900"
          aria-label="Kilde for resultatet"
        >
          {SOURCE_IDS.map((id) => (
            <option key={id} value={id}>
              {SOURCE_LABELS[id]}
            </option>
          ))}
        </select>
        )}
        {imageCount !== undefined && !mixed && (
          <span className="text-slate-600">
            · {imageCount} {imageCount === 1 ? 'bilde' : 'bilder'}
          </span>
        )}
        {detection.uncertain && <span className="text-xs font-medium text-amber-800">Usikker – kontroller kilden</span>}
      </div>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-800">
        {partial ? <Info className="w-4 h-4 shrink-0 text-amber-700" /> : <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />}
        {parts.join(' · ')}
        {conflictCount !== undefined &&
          (conflictCount === 0 ? (
            <span className="text-emerald-800">· Ingen konflikter</span>
          ) : (
            <span className="inline-flex items-center gap-1 font-medium text-amber-800">
              · <AlertTriangle className="w-3.5 h-3.5" /> {conflictCount} {conflictCount === 1 ? 'konflikt' : 'konflikter'} å avklare
            </span>
          ))}
      </p>
      {partial && (
        <ul className="space-y-1">
          {summary.lines.map((line) => (
            <li key={line} className="flex gap-2 text-xs text-amber-900">
              <Info className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-700" />
              {line}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
