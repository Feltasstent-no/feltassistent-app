import { Copy, Layers } from 'lucide-react';
import { absenceText, type DocumentDuplicate, type DuplicateKind, type EventCoverage } from '../../lib/dfs/coverage';
import type { ReconciliationCandidate } from '../../lib/dfs/registrations';

const DUPLICATE_TEXT: Record<DuplicateKind, string> = {
  unique: 'Unik',
  identical_content: 'Identisk innhold som et tidligere dokument – ignoreres',
  identical_layout: 'Samme lagoppsett som et tidligere dokument (annen lagring) – ignoreres',
  same_day_changed: 'Samme stevnedag med endret lagoppsett – nyere versjon',
};

/** Overview of unique days per event and duplicate documents in this lab session. */
export function CoverageReport({ coverage, duplicates, names, ownFound }: { coverage: EventCoverage[]; duplicates: DocumentDuplicate[]; names: Record<string, string>; ownFound: Set<string> }) {
  if (coverage.length === 0) return null;
  return (
    <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3" aria-label="Dekning">
      <h2 className="font-semibold text-slate-900 flex items-center gap-2"><Layers className="w-5 h-5 text-blue-700" /> Dekning per stevnedag</h2>
      {coverage.map((c) => (
        <div key={c.externalEventId ?? c.documentIds[0]} className="rounded-lg border border-slate-200 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-slate-900">{c.eventName ?? 'Ukjent stevne'} <span className="text-xs font-normal text-slate-500">{c.externalEventId ? `ID ${c.externalEventId}` : 'ID mangler – slås aldri sammen med andre dokumenter'}</span></p>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${c.status === 'full' ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-900'}`}>{c.status === 'full' ? 'Alle dager undersøkt' : 'Delvis undersøkt'}</span>
          </div>
          <ul className="flex flex-wrap gap-1.5">
            {c.days.map((d) => (
              <li key={`${d.exerciseId}-${d.date}`} className={`rounded-full px-2 py-0.5 text-xs font-medium ${d.imported ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'}`} title={d.label}>
                {d.date ?? '?'} · {d.exercise ?? 'ukjent øvelse'} · {d.imported ? `importert (${d.documentIds.length})` : 'ikke undersøkt'}
              </li>
            ))}
          </ul>
          {c.externalEventId && !ownFound.has(c.externalEventId) && <p className="text-xs text-slate-600">Egen påmelding: {absenceText(c)}</p>}
        </div>
      ))}
      {duplicates.some((d) => d.kind !== 'unique') && (
        <ul className="space-y-1">
          {duplicates.filter((d) => d.kind !== 'unique').map((d) => (
            <li key={d.id} className="flex items-start gap-1.5 text-xs text-amber-900">
              <Copy className="w-3.5 h-3.5 shrink-0 mt-px" /> {names[d.id]}: {DUPLICATE_TEXT[d.kind]}{d.ofId ? ` (jf. ${names[d.ofId]})` : ''}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Possible moves the user must decide on; nothing is merged or deleted automatically. */
export function ReconciliationList({ candidates, onDecide }: { candidates: ReconciliationCandidate[]; onDecide: (id: string, decision: 'moved' | 'separate') => void }) {
  if (candidates.length === 0) return null;
  return (
    <section className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2" aria-label="Mulige flyttinger">
      <h2 className="font-semibold text-amber-950">Mulige flyttinger – din avgjørelse</h2>
      {candidates.map((c) => (
        <div key={c.id} className="rounded-lg bg-white border border-amber-200 p-3 space-y-2">
          <p className="text-xs text-slate-700">{c.reason}</p>
          {c.decision === 'open' ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => onDecide(c.id, 'moved')} className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition">Påmeldingen er flyttet</button>
              <button type="button" onClick={() => onDecide(c.id, 'separate')} className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition">To separate påmeldinger</button>
            </div>
          ) : (
            <p className="text-xs font-semibold text-slate-800">{c.decision === 'moved' ? 'Markert som flyttet. Den eldre påmeldingen beholdes, merket som erstattet.' : 'Markert som to separate påmeldinger.'}</p>
          )}
        </div>
      ))}
    </section>
  );
}
