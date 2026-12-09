import { History } from 'lucide-react';
import { formatDateTime, JOB_STATUS_TEXT, TRIGGER_TEXT, type AdminJob } from '../../lib/dfs/beta-service';

const TONE: Record<string, string> = {
  completed: 'bg-emerald-50 text-emerald-800',
  partial: 'bg-amber-50 text-amber-900',
  running: 'bg-blue-50 text-blue-800',
  skipped: 'bg-slate-100 text-slate-700',
  stopped: 'bg-amber-50 text-amber-900',
  failed: 'bg-red-50 text-red-800',
};

export function DfsJobHistory({ jobs }: { jobs: AdminJob[] }) {
  return (
    <section className="bg-white border border-slate-200 rounded-xl p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 mb-3">
        <History className="w-4 h-4 text-slate-600" /> Synkroniseringshistorikk
        <span className="text-xs font-normal text-slate-500">(siste 10)</span>
      </h3>
      {jobs.length === 0 ? (
        <p className="text-sm text-slate-500">Ingen kjøringer registrert. Ingen forespørsler er sendt til DFS.</p>
      ) : (
        <ul className="divide-y divide-slate-200">
          {jobs.map((j) => (
            <li key={j.id} className="py-2.5 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`text-[11px] font-semibold rounded-full px-2 py-0.5 ${TONE[j.status] ?? 'bg-slate-100 text-slate-700'}`}>{JOB_STATUS_TEXT[j.status] ?? j.status}</span>
                <span className="text-xs font-medium text-slate-700">{TRIGGER_TEXT[j.trigger] ?? j.trigger}</span>
                <span className="text-xs text-slate-500">{formatDateTime(j.startedAt)}{j.finishedAt ? ` – ${formatDateTime(j.finishedAt)}` : ''}</span>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                {j.requestsMade} forespørsler · {j.eventsIdentified} stevner · {j.daysExamined} dager undersøkt i jobben · {j.daysPending} gjenstår i jobben · {j.ownFound} egne funn · {j.ownChanged} endret
                {j.errors > 0 ? ` · ${j.errors} feil` : ''}
              </p>
              {(j.stopReason || j.lastError) && (
                <p className="mt-0.5 text-xs text-amber-800">
                  {j.stopReason ? `Stoppårsak: ${j.stopReason}` : ''}
                  {j.stopReason && j.lastError ? ' · ' : ''}
                  {j.lastError ? `Siste feil: ${j.lastError}` : ''}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
