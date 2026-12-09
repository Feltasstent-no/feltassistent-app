import { useEffect, useState } from 'react';
import { Layers, Loader2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { computeCoverage, type CoverageDayRow, type CoverageEventRow, type DfsCoverage } from '../../lib/dfs/round-coverage';

/** Monitor: whole-round coverage from stored days, kept apart from the per-job numbers in the history below. */
export function DfsCoveragePanel({ refreshKey }: { refreshKey: string }) {
  const [state, setState] = useState<{ value: DfsCoverage | null; failed: boolean } | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const [ev, days] = await Promise.all([
        supabase.from('dfs_events').select('id,start_date,end_date,canceled,first_seen_at').limit(1000),
        supabase.from('dfs_event_days').select('event_id,day_date,status,last_checked_at,last_attempt_at').limit(5000),
      ]);
      if (!active) return;
      if (ev.error || days.error || !Array.isArray(ev.data) || !Array.isArray(days.data)) {
        setState({ value: null, failed: true });
        return;
      }
      setState({ value: computeCoverage(ev.data as CoverageEventRow[], days.data as CoverageDayRow[], new Date()), failed: false });
    })();
    return () => {
      active = false;
    };
  }, [refreshKey]);

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 mb-1"><Layers className="w-4 h-4 text-slate-600" /> Kjent dekning i hele runden</h3>
      <p className="text-[11px] text-slate-500 mb-3">Fra lagrede stevnedager. «Fullført» jobb betyr at jobben ble ferdig med sin kø – ikke at hele kalenderen er dekket.</p>
      {!state ? (
        <p className="flex items-center gap-2 text-xs text-slate-500"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Beregner …</p>
      ) : state.failed || !state.value ? (
        <p className="text-xs text-red-700">Kunne ikke hente dekningstall.</p>
      ) : (
        <Grid c={state.value} />
      )}
    </section>
  );
}

function Grid({ c }: { c: DfsCoverage }) {
  const items: [string, number, string][] = [
    ['Kommende stevner i terminlisten', c.upcomingEvents, 'Ikke avlyste, i valgt tidsrom'],
    ['Stevner uten kjente dager', c.eventsWithoutKnownDays, 'Påmelding ikke åpnet eller ikke lest ennå – ukjent, ikke tomt'],
    ['Kjente kommende dager', c.knownUpcomingDays, 'Dager vi vet om'],
    ['Undersøkt', c.examined, c.examinedStale > 0 ? `${c.examinedStale} eldre enn 24 t` : 'Alle sjekket siste døgn'],
    ['Aldri undersøkt', c.neverExamined, 'Venter i køen'],
    ['Feilet – utsatt', c.deferred, 'Venter på ny-forsøk-pause'],
    ['Feilet – klar for nytt forsøk', c.retryReady, 'Tas i neste runde'],
    ['Passerte dager', c.pastDays, 'Telles ikke som gjenstående'],
  ];
  return (
    <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      {items.map(([k, v, sub]) => (
        <div key={k} className="min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
          <dt className="text-[11px] font-medium text-slate-600 break-words">{k}</dt>
          <dd className="text-lg font-semibold text-slate-900 tabular-nums">{v}</dd>
          <dd className="text-[11px] text-slate-500 break-words">{sub}</dd>
        </div>
      ))}
    </dl>
  );
}
