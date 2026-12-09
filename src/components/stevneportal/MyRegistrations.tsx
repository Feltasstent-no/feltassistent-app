import type { ReactNode } from 'react';
import { AlertTriangle, CalendarClock, CheckCircle2, ExternalLink, Target } from 'lucide-react';
import type { DfsRegistration } from '../../lib/dfs/types';
import { sortChronologically } from '../../lib/dfs/registrations';
import { EXTERNAL_LINK_PROPS } from '../../lib/stevneportal-links';
import { CHANGE_TONE_CLASS, type ChangeLabel } from '../../lib/dfs/change-labels';

export function formatDfsDate(iso: string | null, withWeekday = true): string {
  if (!iso) return 'Ukjent dato';
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString('nb-NO', withWeekday ? { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' } : { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** The user's own entries, sorted by date and time. Fed by the admin lab today; by stored registrations later. */
function formatObserved(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? 'ukjent tidspunkt' : d.toLocaleString('nb-NO', { dateStyle: 'short', timeStyle: 'short' });
}
export function MyRegistrations({
  registrations,
  sourceLabel,
  onConfirm,
  actions,
  changeLabels,
  emptyText = 'Ingen påmeldinger funnet.',
}: {
  registrations: DfsRegistration[];
  sourceLabel: string;
  onConfirm?: (key: string) => void;
  /** Replaces the default confirm button with caller-defined actions. */
  actions?: (r: DfsRegistration) => ReactNode;
  /** Unseen change notices per registration key; the card is highlighted and shows these exact labels. */
  changeLabels?: Map<string, ChangeLabel[]>;
  emptyText?: string;
}) {
  const sorted = sortChronologically(registrations);
  return (
    <section className="bg-white border border-slate-200 rounded-xl p-4" aria-label="Mine påmeldinger">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 className="font-semibold text-slate-900 flex items-center gap-2">
          <CalendarClock className="w-5 h-5 text-blue-700" />
          Mine påmeldinger
        </h2>
        <span className="text-[11px] font-medium rounded-full bg-slate-100 text-slate-600 px-2 py-0.5">{sourceLabel}</span>
      </div>
      {sorted.length === 0 ? (
        <p className="text-sm text-slate-500">{emptyText}</p>
      ) : (
        <ul className="space-y-2">
          {sorted.map((r) => {
            const labels = changeLabels?.get(r.key) ?? [];
            return (
            <li key={r.key} className={`rounded-lg border bg-white p-3 ${labels.length ? 'border-blue-300 ring-1 ring-blue-200' : 'border-slate-200'}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-baseline gap-x-2 leading-tight">
                    <span className="text-sm font-semibold text-blue-700">{formatDfsDate(r.date)}</span>
                    {r.time ? (
                      <span className="text-base font-bold text-slate-900 tabular-nums">kl. {r.time}</span>
                    ) : (
                      <span className="text-xs font-medium text-slate-500">skytetid ukjent</span>
                    )}
                  </p>
                  <p className="mt-0.5 font-semibold text-slate-900 break-words">{r.eventName ?? 'Ukjent stevne'}</p>
                  <p className="text-sm text-slate-600 break-words">{r.organizer ?? 'Ukjent arrangør'}</p>
                </div>
                {r.targetNumber !== null && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-blue-200 bg-blue-50 text-blue-800 px-2 py-0.5 text-sm font-bold tabular-nums">
                    <Target className="w-3.5 h-3.5" /> Skive {r.targetNumber}
                  </span>
                )}
              </div>
              <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                <div><dt className="inline">Øvelse: </dt><dd className="inline font-medium text-slate-800">{r.exercise ?? 'Ukjent'}</dd></div>
                <div><dt className="inline">Klasse: </dt><dd className="inline font-medium text-slate-800">{r.className ?? 'Ukjent'}</dd></div>
                {r.relayOfficialNumber !== null && <div><dt className="inline">Lag: </dt><dd className="inline font-medium text-slate-800">{r.relayOfficialNumber}</dd></div>}
              </dl>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {labels.map((l) => (
                  <span key={l.text} className={`inline-flex items-center text-[11px] font-semibold border rounded-full px-2 py-0.5 ${CHANGE_TONE_CLASS[l.tone]}`}>{l.text}</span>
                ))}
                {r.status === 'confirmed' ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-800 bg-emerald-50 rounded-full px-2 py-0.5">
                    <CheckCircle2 className="w-3 h-3" /> Bekreftet
                  </span>
                ) : r.match === 'conflicting' ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-red-800 bg-red-50 rounded-full px-2 py-0.5">
                    <AlertTriangle className="w-3 h-3" /> Motstridende DFS-ID – ikke deg ifølge kilden
                  </span>
                ) : r.match === 'ambiguous' ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-900 bg-amber-50 rounded-full px-2 py-0.5">
                    <AlertTriangle className="w-3 h-3" /> Usikker identitet – bekreft at dette er deg
                  </span>
                ) : (
                  <span className="text-[11px] font-medium text-slate-600 bg-slate-100 rounded-full px-2 py-0.5">Ikke bekreftet</span>
                )}
                {r.supersededBy && <span className="text-[11px] font-medium text-slate-700 bg-slate-100 rounded-full px-2 py-0.5">Flyttet – erstattet av en nyere påmelding</span>}
                {r.missingFromLatest && <span className="text-[11px] font-medium text-amber-900 bg-amber-50 rounded-full px-2 py-0.5">Ikke funnet i siste dokument</span>}
                {r.classMismatch && <span className="text-[11px] font-medium text-amber-900 bg-amber-50 rounded-full px-2 py-0.5">Klasse avviker fra profilen</span>}
                {r.eventInfoUrl && (
                  <a href={r.eventInfoUrl} {...EXTERNAL_LINK_PROPS} className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline">
                    Stevneinformasjon <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {actions ? actions(r) : onConfirm && r.status !== 'confirmed' && r.match !== 'conflicting' && (
                  <button type="button" onClick={() => onConfirm(r.key)} className="ml-auto rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition">
                    Dette er meg
                  </button>
                )}
              </div>
              {r.status !== 'confirmed' && <p className="mt-1.5 text-[11px] text-slate-500">Treffgrunn: {r.matchReason}</p>}
              <p className="mt-0.5 text-[11px] text-slate-500 break-words">Kilde: lagoppsett fra Mitt DFS, sist sett {formatObserved(r.lastObservedAt)}{r.lastConfirmedAt ? ` · bekreftet ${formatObserved(r.lastConfirmedAt)}` : ''}</p>
            </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
