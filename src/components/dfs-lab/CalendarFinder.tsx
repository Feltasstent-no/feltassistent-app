import { useMemo, useState } from 'react';
import { AlertTriangle, Ban, CalendarSearch, ExternalLink, MapPin, Radio, Users } from 'lucide-react';
import { calendarTotals, type DfsCalendarResult } from '../../lib/dfs/calendar-parser';
import { calendarTypes, filterCalendarEvents, LINK_TEXT, linkCalendar, type CalendarFilters, type LinkStatus } from '../../lib/dfs/calendar-filter';
import type { EventCoverage } from '../../lib/dfs/coverage';
import { buildDfsCalendarUrl, DFS_PERIOD_TEXT, DFS_PERIODS, samlagIdsFor, type DfsGeography, type DfsPeriod } from '../../lib/dfs/geography';
import { EXTERNAL_LINK_PROPS } from '../../lib/stevneportal-links';
import { formatDfsDate } from '../stevneportal/MyRegistrations';

const field = 'w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';

const LINK_STYLE: Record<LinkStatus, string> = {
  not_examined: 'bg-slate-100 text-slate-600',
  partial: 'bg-amber-50 text-amber-900',
  full: 'bg-emerald-50 text-emerald-800',
};

/** Finn stevner (admin lab only): local filtering of one uploaded calendar document. No network. */
const REJECTED_COLUMN = { registration: 'påmelding', info: 'stevneinfo', live: 'LIVE', map: 'kart' } as const;
const REJECTED_REASON = {
  not_https: 'adressen bruker http, ikke https',
  script_link: 'skriptlenke (f.eks. javascript:), ikke en nettadresse',
  not_dfs_host: 'peker utenfor Mitt DFS',
  credentials: 'inneholder brukernavn/passord',
  invalid: 'ugyldig adresse',
} as const;

export function CalendarFinder({ fileName, result, geography, coverage }: { fileName: string; result: DfsCalendarResult; geography: DfsGeography; coverage: EventCoverage[] }) {
  const [filters, setFilters] = useState<CalendarFilters>({ includeCanceled: true });
  const [krets, setKrets] = useState('');
  const [teamId, setTeamId] = useState('');
  const [period, setPeriod] = useState<DfsPeriod>('NextThirtyDays');
  const totals = calendarTotals(result.events);
  const types = calendarTypes(result.events);
  const team = geography.teams.find((t) => t.id === teamId) ?? null;
  const filtered = useMemo(() => filterCalendarEvents(result.events, { ...filters, teamNames: team ? [team.name] : [] }), [result.events, filters, team]);
  const links = linkCalendar(filtered, coverage);
  const samlagIds = krets ? (geography.samlag.some((s) => s.id === krets) ? [krets] : samlagIdsFor(geography, { kretsNames: [krets] })) : [];
  const set = (patch: Partial<CalendarFilters>) => setFilters((f) => ({ ...f, ...patch }));

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-4" aria-label="Finn stevner">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs text-slate-500 truncate">{fileName}</p>
          <h2 className="font-semibold text-slate-900 flex items-center gap-2"><CalendarSearch className="w-5 h-5 text-blue-700" /> Finn stevner – kalender</h2>
          <p className="text-xs text-slate-500">Bare i adminlaben. Antall påmeldte er totalt for stevnet, ikke unike personer.</p>
        </div>
        <div className="grid grid-cols-4 gap-2 text-center">
          {([['Stevner', totals.events], ['Unike ID', totals.uniqueEventIds], ['Påmeldte', totals.registrations], ['Avlyst', totals.canceled]] as const).map(([l, v]) => (
            <div key={l} className="rounded-lg bg-slate-50 px-2 py-1">
              <p className="text-base font-bold text-slate-900">{v}</p>
              <p className="text-[10px] uppercase tracking-wide text-slate-500">{l}</p>
            </div>
          ))}
        </div>
      </div>

      {result.issues.length > 0 && (
        <ul className="space-y-1">
          {result.issues.map((i) => (
            <li key={i.code} className="flex items-start gap-1.5 text-xs text-amber-800"><AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" /> {i.message} ({i.count})</li>
          ))}
          {result.rejectedLinks.map((l, i) => (
            <li key={`r${i}`} className="text-[11px] text-slate-600 pl-5">Avvist lenke: {REJECTED_COLUMN[l.column]} for stevne {l.eventId ?? 'uten ID'} – {REJECTED_REASON[l.reason]}{l.host ? ` (${l.host})` : ''}</li>
          ))}
        </ul>
      )}

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2">
        <label className="text-xs font-medium text-slate-700">Krets / samlag
          <select className={`${field} mt-1`} value={krets} onChange={(e) => setKrets(e.target.value)}>
            <option value="">Alle</option>
            {geography.kretser.map((k) => <option key={k.name} value={k.name}>{k.name}</option>)}
            {geography.samlag.map((s) => <option key={s.id} value={s.id}>{s.kretsName ? `${s.kretsName} – ` : ''}{s.name}</option>)}
          </select>
        </label>
        <label className="text-xs font-medium text-slate-700">Skytterlag (arrangør)
          <select className={`${field} mt-1`} value={teamId} onChange={(e) => setTeamId(e.target.value)}>
            <option value="">Alle</option>
            {geography.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <label className="text-xs font-medium text-slate-700">Fra dato
          <input type="date" className={`${field} mt-1`} value={filters.fromDate ?? ''} onChange={(e) => set({ fromDate: e.target.value || null })} />
        </label>
        <label className="text-xs font-medium text-slate-700">Til dato
          <input type="date" className={`${field} mt-1`} value={filters.toDate ?? ''} onChange={(e) => set({ toDate: e.target.value || null })} />
        </label>
        <label className="text-xs font-medium text-slate-700">Type
          <select className={`${field} mt-1`} value={filters.type ?? ''} onChange={(e) => set({ type: e.target.value || null })}>
            <option value="">Alle</option>
            {types.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <label className="text-xs font-medium text-slate-700">Arrangør inneholder
          <input className={`${field} mt-1`} value={filters.organizer ?? ''} onChange={(e) => set({ organizer: e.target.value || null })} />
        </label>
        <label className="text-xs font-medium text-slate-700">Stevnenavn inneholder
          <input className={`${field} mt-1`} value={filters.name ?? ''} onChange={(e) => set({ name: e.target.value || null })} />
        </label>
        <label className="text-xs font-medium text-slate-700">Påmelding åpen per
          <input type="date" className={`${field} mt-1`} value={filters.openOn ?? ''} onChange={(e) => set({ openOn: e.target.value || null })} />
        </label>
      </div>
      <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
        <input type="checkbox" checked={!!filters.includeCanceled} onChange={(e) => set({ includeCanceled: e.target.checked })} /> Vis avlyste stevner
      </label>

      <div className="rounded-lg bg-slate-50 p-3 space-y-2">
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs font-medium text-slate-700">Periode for fremtidig henting
            <select className={`${field} mt-1`} value={period} onChange={(e) => setPeriod(e.target.value as DfsPeriod)}>
              {DFS_PERIODS.map((p) => <option key={p} value={p}>{DFS_PERIOD_TEXT[p]}</option>)}
            </select>
          </label>
        </div>
        <p className="text-[11px] text-slate-600 break-all">Kalenderadresse som vil bli brukt senere (hentes ikke nå): {buildDfsCalendarUrl({ samlagIds, time: period }) ?? 'velg minst ett samlag eller én krets'}</p>
        <p className="text-[11px] text-slate-500">Kalenderradene oppgir ikke krets eller samlag. Krets/samlag avgrenser derfor bare kalenderadressen, ikke listen under.</p>
      </div>

      <p className="text-xs text-slate-600">{links.length} av {totals.events} stevner vises, sortert etter dato.</p>
      <ul className="space-y-2">
        {links.map(({ event: e, status, coverage: c }, i) => (
          <li key={`${e.externalEventId ?? 'x'}-${i}`} className={`rounded-lg border p-3 ${e.canceled ? 'border-red-200 bg-red-50/40' : 'border-slate-200'}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-blue-700">
                  {formatDfsDate(e.startDate)}{e.endDate && e.endDate !== e.startDate ? ` – ${formatDfsDate(e.endDate)}` : ''}
                </p>
                <p className={`font-semibold truncate ${e.canceled ? 'text-slate-500 line-through' : 'text-slate-900'}`}>{e.name}</p>
                <p className="text-sm text-slate-600 truncate">{e.organizer ?? 'Ukjent arrangør'}{e.type ? ` · ${e.type}` : ''}{e.externalEventId ? ` · ID ${e.externalEventId}` : ' · ID mangler'}</p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {e.canceled && <span className="inline-flex items-center gap-1 rounded-full bg-red-100 text-red-800 px-2 py-0.5 text-[11px] font-semibold"><Ban className="w-3 h-3" /> Avlyst</span>}
                <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 text-blue-800 px-2 py-0.5 text-[11px] font-semibold"><Users className="w-3 h-3" /> {e.registrationCount ?? 'ukjent'}</span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${LINK_STYLE[status]}`}>{LINK_TEXT[status]}</span>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span className="text-slate-600">Frist: {e.deadlineDate ? `${formatDfsDate(e.deadlineDate, false)}${e.deadlineTime ? ` kl. ${e.deadlineTime}` : ''}` : e.deadlineRaw ?? 'ukjent'}</span>
              {e.registrationUrl && <a href={e.registrationUrl} {...EXTERNAL_LINK_PROPS} className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline">Påmelding <ExternalLink className="w-3 h-3" /></a>}
              {e.infoUrl && <a href={e.infoUrl} {...EXTERNAL_LINK_PROPS} className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline">Stevneinformasjon <ExternalLink className="w-3 h-3" /></a>}
              {e.liveUrl && <a href={e.liveUrl} {...EXTERNAL_LINK_PROPS} className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"><Radio className="w-3 h-3" /> Live</a>}
              {e.mapUrl && <a href={e.mapUrl} {...EXTERNAL_LINK_PROPS} className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"><MapPin className="w-3 h-3" /> Kart</a>}
            </div>
            {c && (
              <p className="mt-1.5 text-[11px] text-slate-600">
                Undersøkte dager: {c.days.filter((d) => d.imported).map((d) => d.date ?? '?').join(', ') || 'ingen'}
                {c.status === 'partial' && ` · ikke undersøkt: ${c.days.filter((d) => !d.imported).map((d) => d.date ?? '?').join(', ')}`}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
