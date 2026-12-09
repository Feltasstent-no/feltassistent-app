import { CalendarClock } from 'lucide-react';
import type { DfsRegistration } from '../../lib/dfs/types';
import { formatDfsDate } from './MyRegistrations';

/** Compact «Mitt neste stevne» line for the Stevneportal tile. Shown only when a registration is passed in. */
export function NextEventPreview({ registration, moreCount = 0 }: { registration: DfsRegistration; moreCount?: number }) {
  const details = [registration.time ? `kl. ${registration.time}` : null, registration.targetNumber !== null ? `skive ${registration.targetNumber}` : null].filter(Boolean).join(' · ');
  return (
    <div className="mt-4 flex items-center gap-3 rounded-lg bg-white border border-blue-200 px-3 py-2" aria-label="Mitt neste stevne">
      <CalendarClock className="w-5 h-5 text-blue-700 shrink-0" />
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-700">Mitt neste stevne · {formatDfsDate(registration.date)}</p>
        <p className="text-sm font-semibold text-slate-900 truncate">{registration.eventName ?? 'Ukjent stevne'}</p>
        {details && <p className="text-xs text-slate-600">{details}</p>}
        <p className="text-[11px] text-slate-500">
          {registration.status === 'confirmed' ? 'Bekreftet av deg' : 'Ikke bekreftet'}
          {moreCount > 0 ? ` · ${moreCount} flere kommende` : ''}
        </p>
      </div>
    </div>
  );
}
