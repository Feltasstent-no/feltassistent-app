import { useState } from 'react';
import { ChevronDown, Info } from 'lucide-react';
import type { SessionImport } from '../../lib/scorecard/import-service';
import { snapshotOf, type HistoryView } from '../../lib/scorecard/history-view';
import { correctionsStatus, exactSourceLabel, fixedTimeRows } from '../../lib/scorecard/history-sources';
import { formatSeconds } from '../../lib/scorecard/program';
import type { TrainingSeries, TrainingShotRow } from '../../types/database';

const VENDOR: Record<string, string> = { megalink: 'Megalink', kongsberg: 'Kongsberg', unknown: 'Ukjent anlegg' };

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('nb-NO') : null);

/** Source, rules and import facts. Collapsed at the bottom of the page; warnings are shown with the result instead. */
export function SessionImportTechnical({ record, view, shots, series = [] }: { record: SessionImport; view: HistoryView; shots: TrainingShotRow[]; series?: TrainingSeries[] }) {
  const [open, setOpen] = useState(false);
  const snap = snapshotOf(record.program_snapshot);
  const corrections = correctionsStatus(record);
  const source = exactSourceLabel(record) ?? VENDOR[record.source_system] ?? 'Ukjent anlegg';
  const times = fixedTimeRows(view.targets, series);

  const uncertainDirections = shots.filter((s) => s.direction_uncertain).length;
  const fixedTimes = [
    times.length === 0 && snap?.omgang?.fixedTimeSeconds != null ? `Omgang ${formatSeconds(snap.omgang.fixedTimeSeconds)}` : null,
    snap?.timing?.sighterTimeSeconds != null ? `Prøveskudd ${formatSeconds(snap.timing.sighterTimeSeconds)}` : null,
  ].filter((t): t is string => t !== null);

  const rows: [string, string][] = [
    ['Kilde', `${source} · ${record.ai_model ? 'lest automatisk' : 'registrert manuelt'}`],
    ...(day(record.imported_at) ? ([['Importert', day(record.imported_at)!]] as [string, string][]) : []),
    ...(record.confirmed_at ? ([['Bekreftet', day(record.confirmed_at)!]] as [string, string][]) : []),
    ['Program', view.programName ?? 'Fritt program'],
    ...(record.rule_version ? ([['Regelverk', `${record.rule_version}${record.rule_revision !== null ? `, rev. ${record.rule_revision}` : ''}`]] as [string, string][]) : []),
    ...(snap?.alternative ? ([['Programalternativ', snap.alternative]] as [string, string][]) : []),
    ...(view.verification ? ([['Verifisering', view.verification]] as [string, string][]) : []),
    ['Rettelser', corrections.text],
    ...(uncertainDirections > 0 ? ([['Usikker retning', `${uncertainDirections} skudd`]] as [string, string][]) : []),
    ['Ammunisjon', 'Ikke trukket fra beholdningen'],
    ...(fixedTimes.length > 0 ? ([['Faste tider', `${fixedTimes.join(' · ')} (maksimaltid, ikke brukt tid)`]] as [string, string][]) : []),
  ];

  return (
    <section className="bg-white border border-slate-200 rounded-xl mb-6">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="w-full min-h-[48px] flex items-center gap-2 px-4 py-3 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50 rounded-xl transition"
      >
        <Info className="w-4 h-4 text-slate-400" />
        <span className="flex-1">Import- og regelverksinformasjon</span>
        <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-3">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            {rows.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-slate-500">{k}</dt>
                <dd className="text-slate-900 break-words">{v}</dd>
              </div>
            ))}
          </dl>
          {times.length > 0 && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1">Faste serietider</p>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-500">
                    <th className="font-medium py-1">Serie</th>
                    <th className="font-medium py-1 text-right">Maks tid</th>
                    <th className="font-medium py-1 text-right">Brukt tid</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {times.map((t, i) => (
                    <tr key={i}>
                      <td className="py-1 text-slate-900">{t.name}</td>
                      <td className="py-1 text-right tabular-nums text-slate-900">{t.max}</td>
                      <td className={`py-1 text-right tabular-nums ${t.used === 'Ukjent' ? 'text-slate-500' : 'text-slate-900'}`}>{t.used}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-1 text-[11px] text-slate-500">Maks tid er fra regelverket for programmet og klassen. Brukt tid vises bare når den er registrert.</p>
            </div>
          )}
          {view.ruleNotes.length > 0 && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1">Merknader om regelverket</p>
              <ul className="space-y-1 text-xs text-slate-600 list-disc pl-4">
                {view.ruleNotes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
