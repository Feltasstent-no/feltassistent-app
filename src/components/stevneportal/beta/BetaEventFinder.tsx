import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, ExternalLink, Loader2, Search, Users } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { EXTERNAL_LINK_PROPS } from '../../../lib/stevneportal-links';
import { EVENT_COLUMNS, filterEvents, formatDateTime, localIsoDate, safeDfsUrl, type DfsEventRow } from '../../../lib/dfs/beta-service';
import { formatDfsDate } from '../MyRegistrations';

function dateRange(e: DfsEventRow): string {
  if (!e.start_date) return 'Ukjent dato';
  if (!e.end_date || e.end_date === e.start_date) return formatDfsDate(e.start_date);
  return `${formatDfsDate(e.start_date, false)} – ${formatDfsDate(e.end_date, false)}`;
}

export function BetaEventFinder({ mySamlag }: { mySamlag: string[] }) {
  const [rows, setRows] = useState<DfsEventRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('');
  const [onlyMySamlag, setOnlyMySamlag] = useState(mySamlag.length > 0);
  const [includeCanceled, setIncludeCanceled] = useState(false);

  useEffect(() => {
    let active = true;
    supabase
      .from('dfs_events')
      .select(EVENT_COLUMNS)
      .gte('start_date', localIsoDate(new Date(Date.now() - 31 * 86400000)))
      .order('start_date', { ascending: true })
      .limit(300)
      .then(({ data, error }) => {
        if (!active) return;
        if (error || !Array.isArray(data)) setFailed(true);
        else setRows(data as unknown as DfsEventRow[]);
      });
    return () => {
      active = false;
    };
  }, []);

  const shown = useMemo(() => (rows ? filterEvents(rows, { query, onlyMySamlag, mySamlag, includeCanceled }, localIsoDate(new Date())) : []), [rows, query, onlyMySamlag, mySamlag, includeCanceled]);

  if (failed) return <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">Kunne ikke hente stevner. Prøv igjen senere.</p>;
  if (!rows) {
    return (
      <div className="flex items-center gap-2 text-sm text-slate-500 py-6 justify-center">
        <Loader2 className="w-4 h-4 animate-spin" /> Henter stevner …
      </div>
    );
  }

  return (
    <section className="space-y-3" aria-label="Finn stevner">
      <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2">
        <label className="relative block">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Søk på stevne, arrangør eller type" className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none transition" />
        </label>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700">
          <label className="inline-flex items-center gap-1.5">
            <input type="checkbox" checked={onlyMySamlag} disabled={mySamlag.length === 0} onChange={(e) => setOnlyMySamlag(e.target.checked)} className="rounded border-slate-300 text-blue-600" />
            Bare mine samlag{mySamlag.length === 0 ? ' (velg i preferanser)' : ''}
          </label>
          <label className="inline-flex items-center gap-1.5">
            <input type="checkbox" checked={includeCanceled} onChange={(e) => setIncludeCanceled(e.target.checked)} className="rounded border-slate-300 text-blue-600" />
            Vis avlyste
          </label>
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-slate-500 bg-white border border-slate-200 rounded-xl p-4">Ingen stevner er hentet ennå. Listen fylles når første synkronisering er fullført.</p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-slate-500 bg-white border border-slate-200 rounded-xl p-4">Ingen stevner passer filteret.</p>
      ) : (
        <ul className="space-y-2">
          {shown.map((e) => {
            const info = safeDfsUrl(e.info_url);
            const reg = safeDfsUrl(e.registration_url);
            const delta = e.registration_count !== null && e.previous_registration_count !== null ? e.registration_count - e.previous_registration_count : 0;
            return (
              <li key={e.id} className={`bg-white border rounded-xl p-3 ${e.canceled ? 'border-red-200 opacity-75' : 'border-slate-200'}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-blue-700"><CalendarDays className="w-3.5 h-3.5" /> {dateRange(e)}</p>
                    <p className={`font-semibold text-slate-900 ${e.canceled ? 'line-through' : ''}`}>{e.name ?? 'Ukjent stevne'}</p>
                    <p className="text-sm text-slate-600">{e.organizer ?? 'Ukjent arrangør'}{e.event_type ? ` · ${e.event_type}` : ''}</p>
                  </div>
                  {e.canceled && <span className="text-[11px] font-semibold text-red-800 bg-red-50 rounded-full px-2 py-0.5">Avlyst</span>}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                  <span>Påmeldingsfrist: {e.deadline_date ? `${formatDfsDate(e.deadline_date, false)}${e.deadline_time ? ` kl. ${e.deadline_time}` : ''}` : 'ukjent'}</span>
                  <span className="inline-flex items-center gap-1">
                    <Users className="w-3.5 h-3.5" /> {e.registration_count ?? 'ukjent antall'} påmeldt
                    {delta !== 0 && <span className={`font-semibold ${delta > 0 ? 'text-emerald-700' : 'text-amber-800'}`}>({delta > 0 ? '+' : ''}{delta})</span>}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  {info && <a href={info} {...EXTERNAL_LINK_PROPS} className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline">Stevneinformasjon <ExternalLink className="w-3 h-3" /></a>}
                  {reg && !e.canceled && <a href={reg} {...EXTERNAL_LINK_PROPS} className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline">Påmelding i Mitt DFS <ExternalLink className="w-3 h-3" /></a>}
                  <span className="ml-auto text-[11px] text-slate-500">Sist sett {formatDateTime(e.last_seen_at)}</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
